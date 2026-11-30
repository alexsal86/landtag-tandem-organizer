CREATE OR REPLACE FUNCTION private.user_can_edit_case_item(_user_id uuid, _case_item_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.case_items ci
    WHERE ci.id = _case_item_id
      AND ci.tenant_id = ANY (public.get_user_tenant_ids(_user_id))
      AND (
        ci.user_id = _user_id
        OR ci.owner_user_id = _user_id
        OR public.is_tenant_admin(_user_id, ci.tenant_id)
        OR EXISTS (
          SELECT 1 FROM public.case_item_participants cip
          WHERE cip.case_item_id = ci.id
            AND cip.user_id = _user_id
            AND cip.role IN ('owner', 'editor')
        )
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.user_can_edit_case_item(_user_id uuid, _case_item_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path TO public
AS $$
  SELECT private.user_can_edit_case_item(_user_id, _case_item_id);
$$;

CREATE OR REPLACE FUNCTION private.can_manage_case_item_visibility(_user_id uuid, _case_item_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.case_items ci
    WHERE ci.id = _case_item_id
      AND ci.tenant_id = ANY (public.get_user_tenant_ids(_user_id))
      AND (
        ci.user_id = _user_id
        OR ci.owner_user_id = _user_id
        OR public.is_tenant_admin(_user_id, ci.tenant_id)
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.can_manage_case_item_visibility(_user_id uuid, _case_item_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path TO public
AS $$
  SELECT private.can_manage_case_item_visibility(_user_id, _case_item_id);
$$;

REVOKE ALL ON FUNCTION private.user_can_edit_case_item(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.can_manage_case_item_visibility(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.user_can_edit_case_item(uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.can_manage_case_item_visibility(uuid, uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.user_can_edit_case_item(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.can_manage_case_item_visibility(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.user_can_edit_case_item(uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.can_manage_case_item_visibility(uuid, uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.case_item_timeline_append_only() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mirror_case_item_timeline_event() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_case_item_timeline_cache() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_case_item_visibility() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.case_item_timeline_append_only() TO service_role;
GRANT EXECUTE ON FUNCTION public.mirror_case_item_timeline_event() TO service_role;
GRANT EXECUTE ON FUNCTION public.guard_case_item_timeline_cache() TO service_role;
GRANT EXECUTE ON FUNCTION public.guard_case_item_visibility() TO service_role;

CREATE OR REPLACE FUNCTION private.case_item_access_selftest(p_tenant uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_author uuid := auth.uid();
  v_peer uuid;
  v_peer_is_admin boolean;
  v_public uuid;
  v_secret uuid;
  v_restricted uuid;
  v_checks jsonb;
BEGIN
  IF v_author IS NULL OR NOT public.is_tenant_member(p_tenant, v_author) THEN
    RAISE EXCEPTION 'Keine Büromitgliedschaft' USING ERRCODE = '42501';
  END IF;

  SELECT m.user_id INTO v_peer
  FROM public.user_tenant_memberships m
  WHERE m.tenant_id = p_tenant AND m.user_id <> v_author AND m.is_active
  ORDER BY (m.role IN ('abgeordneter', 'bueroleitung')), m.user_id
  LIMIT 1;

  IF v_peer IS NULL THEN
    RETURN jsonb_build_object('ok', true, 'skipped', 'Keine zweite aktive Person im Büro – Zugriffsregeln nicht prüfbar.');
  END IF;

  v_peer_is_admin := public.is_tenant_admin(v_peer, p_tenant);

  BEGIN
    INSERT INTO public.case_items (user_id, tenant_id, subject, confidentiality_level, visible_to_all)
    VALUES (v_author, p_tenant, '[SELFTEST] Vertraulichkeit intern', 'internal', true)
    RETURNING id INTO v_public;

    INSERT INTO public.case_items (user_id, tenant_id, subject, confidentiality_level, visible_to_all)
    VALUES (v_author, p_tenant, '[SELFTEST] Vertraulichkeit streng', 'strictly_confidential', true)
    RETURNING id INTO v_secret;

    INSERT INTO public.case_items (user_id, tenant_id, subject, confidentiality_level, visible_to_all)
    VALUES (v_author, p_tenant, '[SELFTEST] Vertraulichkeit eingeschränkt', 'restricted', true)
    RETURNING id INTO v_restricted;

    v_checks := jsonb_build_object(
      'internalVisible', public.user_can_access_case_item(v_peer, v_public),
      'strictlyConfidentialHidden', NOT public.user_can_access_case_item(v_peer, v_secret),
      'peerIsAdmin', v_peer_is_admin,
      'visibilityGuardOwner', public.can_manage_case_item_visibility(v_author, v_public),
      'visibilityGuardPeer', NOT public.can_manage_case_item_visibility(v_peer, v_public)
    );

    INSERT INTO public.case_item_participants (case_item_id, user_id, role)
    VALUES (v_restricted, v_peer, 'viewer');
    v_checks := v_checks || jsonb_build_object(
      'restrictedVisibleToViewer', public.user_can_access_case_item(v_peer, v_restricted),
      'restrictedReadOnlyForViewer', NOT public.user_can_edit_case_item(v_peer, v_restricted)
    );

    UPDATE public.case_item_participants SET role = 'editor'
    WHERE case_item_id = v_restricted AND user_id = v_peer;
    v_checks := v_checks || jsonb_build_object(
      'restrictedWritableForEditor', public.user_can_edit_case_item(v_peer, v_restricted)
    );

    RAISE EXCEPTION 'rollback selftest' USING ERRCODE = 'ZX023';
  EXCEPTION
    WHEN SQLSTATE 'ZX023' THEN NULL;
    WHEN OTHERS THEN RETURN jsonb_build_object('ok', false, 'message', SQLERRM);
  END;

  RETURN jsonb_build_object(
    'ok', (v_checks->>'internalVisible')::boolean
      AND (v_checks->>'strictlyConfidentialHidden')::boolean
      AND (v_checks->>'visibilityGuardOwner')::boolean
      AND (v_checks->>'visibilityGuardPeer')::boolean
      AND (v_checks->>'restrictedVisibleToViewer')::boolean
      AND (v_checks->>'restrictedReadOnlyForViewer')::boolean
      AND (v_checks->>'restrictedWritableForEditor')::boolean,
    'peerIsAdmin', v_peer_is_admin,
    'checks', v_checks
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.case_item_access_selftest(p_tenant uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
  SELECT private.case_item_access_selftest(p_tenant);
$$;

REVOKE ALL ON FUNCTION private.case_item_access_selftest(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.case_item_access_selftest(uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.case_item_access_selftest(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.case_item_access_selftest(uuid) TO authenticated, service_role;