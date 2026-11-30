-- 1.4 Eine Zeitleiste: case_item_timeline ist die Quelle, der JSON-Verlauf nur noch
--     ein serverseitig gepflegter Anzeige-Cache (append-only, nicht clientseitig schreibbar).
-- 2.1 Vertraulichkeit und Schreibrechte: confidential_level steuert den Zugriff,
--     visible_to_all lässt sich nicht mehr von jeder zugriffsberechtigten Person kippen,
--     und Schreiben folgt der Teilnehmerrolle.

-- ---------------------------------------------------------------------------
-- 1.4 Verlauf
-- ---------------------------------------------------------------------------

-- Einheitliche Abbildung Tabellenzeile -> Anzeigeereignis (auch für den Backfill).
CREATE OR REPLACE FUNCTION public.case_timeline_event_json(
  p_id uuid,
  p_event_type text,
  p_title text,
  p_description text,
  p_metadata jsonb,
  p_created_at timestamptz,
  p_actor_name text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path TO public
AS $$
  SELECT jsonb_strip_nulls(jsonb_build_object(
    'id', p_id,
    'type', CASE
      WHEN coalesce(nullif(p_metadata->>'timeline_type', ''), p_event_type) IN ('status', 'interaktion', 'entscheidung', 'system')
        THEN coalesce(nullif(p_metadata->>'timeline_type', ''), p_event_type)
      ELSE 'system'
    END,
    'title', p_title,
    'note', p_description,
    'actorName', nullif(p_actor_name, ''),
    'timestamp', CASE
      WHEN (p_metadata->>'timestamp') ~ '^\d{4}-\d{2}-\d{2}' THEN (p_metadata->>'timestamp')::timestamptz
      ELSE p_created_at
    END,
    'statusValue', nullif(p_metadata->>'statusValue', ''),
    'interactionType', nullif(p_metadata->>'interactionType', ''),
    'responsibleName', nullif(p_metadata->>'responsibleName', ''),
    'documents', CASE WHEN jsonb_typeof(p_metadata->'documents') = 'array' THEN p_metadata->'documents' END
  ));
$$;

-- Verlaufseinträge sind unveränderlich. Löschen ist nur dem kontrollierten
-- DSGVO-Pfad (purge_case_item_timeline) erlaubt.
CREATE OR REPLACE FUNCTION public.case_item_timeline_append_only()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO public
AS $$
BEGIN
  IF coalesce(current_setting('app.case_timeline_purge', true), '') = '1' THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;
  -- Wird der Vorgang selbst gelöscht (auch durch Aufräumen), räumt der Fremdschlüssel mit ab.
  IF TG_OP = 'DELETE' AND NOT EXISTS (SELECT 1 FROM public.case_items WHERE id = OLD.case_item_id) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'Verlaufseinträge sind unveränderlich; Korrekturen werden als neuer Eintrag erfasst.'
    USING ERRCODE = '42501';
END;
$$;

DROP TRIGGER IF EXISTS case_item_timeline_append_only ON public.case_item_timeline;
CREATE TRIGGER case_item_timeline_append_only
BEFORE UPDATE OR DELETE ON public.case_item_timeline
FOR EACH ROW EXECUTE FUNCTION public.case_item_timeline_append_only();

-- Neue Zeilen erscheinen sofort im Anzeige-Cache, den die Oberfläche liest.
CREATE OR REPLACE FUNCTION public.mirror_case_item_timeline_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO public
AS $$
DECLARE
  v_event jsonb;
BEGIN
  IF coalesce(current_setting('app.case_timeline_backfill', true), '') = '1' THEN
    RETURN NEW;
  END IF;

  v_event := public.case_timeline_event_json(
    NEW.id, NEW.event_type, NEW.title, NEW.description, NEW.metadata, NEW.created_at,
    (SELECT display_name FROM public.profiles WHERE user_id = NEW.created_by)
  );

  PERFORM set_config('app.case_timeline_write', '1', true);
  UPDATE public.case_items
     SET intake_payload = jsonb_set(
           coalesce(intake_payload, '{}'::jsonb),
           '{timeline_events}',
           CASE WHEN jsonb_typeof(intake_payload->'timeline_events') = 'array' THEN intake_payload->'timeline_events' ELSE '[]'::jsonb END
             || jsonb_build_array(v_event),
           true
         )
   WHERE id = NEW.case_item_id;
  PERFORM set_config('app.case_timeline_write', '0', true);

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS mirror_case_item_timeline_event ON public.case_item_timeline;
CREATE TRIGGER mirror_case_item_timeline_event
AFTER INSERT ON public.case_item_timeline
FOR EACH ROW EXECUTE FUNCTION public.mirror_case_item_timeline_event();

-- Der Anzeige-Cache in case_items.intake_payload ist ab jetzt serverseitig:
-- fehlt der Schlüssel, wird der alte Stand erhalten; ein abweichender Stand wird
-- abgewiesen, statt Geschichte zu überschreiben.
CREATE OR REPLACE FUNCTION public.guard_case_item_timeline_cache()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO public
AS $$
BEGIN
  IF NEW.intake_payload->'timeline_events' IS DISTINCT FROM OLD.intake_payload->'timeline_events'
     AND coalesce(current_setting('app.case_timeline_write', true), '') <> '1' THEN
    IF NEW.intake_payload->'timeline_events' IS NULL AND OLD.intake_payload ? 'timeline_events' THEN
      NEW.intake_payload := jsonb_set(coalesce(NEW.intake_payload, '{}'::jsonb), '{timeline_events}', OLD.intake_payload->'timeline_events', true);
    ELSE
      RAISE EXCEPTION 'Der Verlauf ist append-only; Einträge entstehen nur über case_item_timeline.'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_case_item_timeline_cache ON public.case_items;
CREATE TRIGGER guard_case_item_timeline_cache
BEFORE UPDATE ON public.case_items
FOR EACH ROW EXECUTE FUNCTION public.guard_case_item_timeline_cache();

-- Bestehende JSON-Einträge in die Tabelle übernehmen und den Cache danach exakt
-- aus der Tabelle neu aufbauen (idempotent; zieht auch Eskalationsereignisse nach,
-- die bisher nur in der Tabelle standen).
DO $$
BEGIN
  PERFORM set_config('app.case_timeline_backfill', '1', true);
  PERFORM set_config('app.case_timeline_write', '1', true);

  INSERT INTO public.case_item_timeline (case_item_id, tenant_id, event_type, title, description, metadata, created_by, created_at)
  SELECT
    ci.id,
    ci.tenant_id,
    'system',
    btrim(e->>'title'),
    nullif(e->>'note', ''),
    jsonb_strip_nulls(jsonb_build_object(
      'timeline_type', e->>'type',
      'timestamp', e->>'timestamp',
      'statusValue', e->>'statusValue',
      'interactionType', e->>'interactionType',
      'responsibleName', e->>'responsibleName',
      'documents', CASE WHEN jsonb_typeof(e->'documents') = 'array' THEN e->'documents' END
    )),
    ci.user_id,
    (e->>'timestamp')::timestamptz
  FROM public.case_items ci
  CROSS JOIN LATERAL jsonb_array_elements(
    CASE WHEN jsonb_typeof(ci.intake_payload->'timeline_events') = 'array' THEN ci.intake_payload->'timeline_events' ELSE '[]'::jsonb END
  ) e
  WHERE nullif(btrim(e->>'title'), '') IS NOT NULL
    AND (e->>'timestamp') ~ '^\d{4}-\d{2}-\d{2}'
    AND NOT EXISTS (
      SELECT 1 FROM public.case_item_timeline t
      WHERE t.case_item_id = ci.id
        AND t.title = btrim(e->>'title')
        AND t.created_at = (e->>'timestamp')::timestamptz
    );

  PERFORM set_config('app.case_timeline_backfill', '0', true);

  UPDATE public.case_items ci
     SET intake_payload = jsonb_set(
           coalesce(ci.intake_payload, '{}'::jsonb),
           '{timeline_events}',
           coalesce((
             SELECT jsonb_agg(
                      public.case_timeline_event_json(t.id, t.event_type, t.title, t.description, t.metadata, t.created_at, p.display_name)
                      ORDER BY t.created_at
                    )
             FROM public.case_item_timeline t
             LEFT JOIN public.profiles p ON p.user_id = t.created_by
             WHERE t.case_item_id = ci.id
           ), '[]'::jsonb),
           true
         )
   WHERE EXISTS (SELECT 1 FROM public.case_item_timeline t WHERE t.case_item_id = ci.id);

  PERFORM set_config('app.case_timeline_write', '0', true);
END $$;

-- Zugriff auf den Verlauf folgt dem Zugriff auf den Vorgang; Schreiben nur anhängend.
DROP POLICY IF EXISTS "Users can manage case item timeline in their tenant" ON public.case_item_timeline;
DROP POLICY IF EXISTS "Users can read timeline of accessible case items" ON public.case_item_timeline;
CREATE POLICY "Users can read timeline of accessible case items"
ON public.case_item_timeline FOR SELECT
USING (public.user_can_access_case_item(auth.uid(), case_item_id));

DROP POLICY IF EXISTS "Users can append timeline events to accessible case items" ON public.case_item_timeline;
CREATE POLICY "Users can append timeline events to accessible case items"
ON public.case_item_timeline FOR INSERT
WITH CHECK (
  public.user_can_access_case_item(auth.uid(), case_item_id)
  AND created_by = auth.uid()
);

REVOKE UPDATE, DELETE ON public.case_item_timeline FROM authenticated, anon;

-- Einziger Löschpfad: DSGVO. Setzt den Purge-Schalter, räumt Tabelle und Cache.
CREATE OR REPLACE FUNCTION public.purge_case_item_timeline(p_case_item_ids uuid[])
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO public
AS $$
DECLARE
  v_count integer;
BEGIN
  PERFORM set_config('app.case_timeline_purge', '1', true);
  DELETE FROM public.case_item_timeline WHERE case_item_id = ANY (p_case_item_ids);
  GET DIAGNOSTICS v_count = ROW_COUNT;
  PERFORM set_config('app.case_timeline_purge', '0', true);

  PERFORM set_config('app.case_timeline_write', '1', true);
  UPDATE public.case_items
     SET intake_payload = coalesce(intake_payload, '{}'::jsonb) - 'timeline_events'
   WHERE id = ANY (p_case_item_ids);
  PERFORM set_config('app.case_timeline_write', '0', true);

  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.purge_case_item_timeline(uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_case_item_timeline(uuid[]) TO service_role;

-- ---------------------------------------------------------------------------
-- 2.1 Vertraulichkeit, Sichtbarkeit, Schreibrechte
-- ---------------------------------------------------------------------------

-- Lesen: Ersteller, Zuständige und Büroleitung sehen alles. "restricted" gilt nur
-- für Ersteller/Zuständige/Büroleitung sowie Teilnehmende mit Rolle owner/editor.
-- "strictly_confidential" bleibt Ersteller/Zuständigen/Büroleitung vorbehalten.
-- visible_to_all öffnet nur noch die Stufen public/internal.
CREATE OR REPLACE FUNCTION public.user_can_access_case_item(_user_id uuid, _case_item_id uuid)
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
        OR (
          coalesce(ci.confidentiality_level, 'internal') IN ('public', 'internal')
          AND (
            ci.visible_to_all = true
            OR EXISTS (
              SELECT 1 FROM public.case_item_participants cip
              WHERE cip.case_item_id = ci.id AND cip.user_id = _user_id
            )
            OR EXISTS (
              SELECT 1 FROM public.case_files cf
              WHERE cf.id = ci.case_file_id
                AND (
                  cf.user_id = _user_id
                  OR cf.visibility = 'public'
                  OR EXISTS (
                    SELECT 1 FROM public.case_file_participants cfp
                    WHERE cfp.case_file_id = cf.id AND cfp.user_id = _user_id
                  )
                )
            )
          )
        )
        OR (
          ci.confidentiality_level = 'restricted'
          AND EXISTS (
            SELECT 1 FROM public.case_item_participants cip
            WHERE cip.case_item_id = ci.id
              AND cip.user_id = _user_id
              AND cip.role IN ('owner', 'editor')
          )
        )
      )
  );
$$;

-- Schreiben: Ersteller, Zuständige, Büroleitung oder Teilnehmende mit owner/editor.
CREATE OR REPLACE FUNCTION public.user_can_edit_case_item(_user_id uuid, _case_item_id uuid)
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

-- Wer Sichtbarkeit und Vertraulichkeitsstufe ändern darf.
CREATE OR REPLACE FUNCTION public.can_manage_case_item_visibility(_user_id uuid, _case_item_id uuid)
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

CREATE OR REPLACE FUNCTION public.guard_case_item_visibility()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  IF (NEW.visible_to_all IS DISTINCT FROM OLD.visible_to_all
      OR NEW.confidentiality_level IS DISTINCT FROM OLD.confidentiality_level)
     AND NOT public.can_manage_case_item_visibility(auth.uid(), OLD.id) THEN
    RAISE EXCEPTION 'Nur Ersteller, zuständige Person oder Büroleitung dürfen Sichtbarkeit und Vertraulichkeitsstufe ändern.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_case_item_visibility ON public.case_items;
CREATE TRIGGER guard_case_item_visibility
BEFORE UPDATE OF visible_to_all, confidentiality_level ON public.case_items
FOR EACH ROW EXECUTE FUNCTION public.guard_case_item_visibility();

DROP POLICY IF EXISTS "Users can update accessible case items" ON public.case_items;
CREATE POLICY "Users can update case items they may edit"
ON public.case_items FOR UPDATE
USING (
  public.user_can_access_case_item(auth.uid(), id)
  AND public.user_can_edit_case_item(auth.uid(), id)
)
WITH CHECK (
  tenant_id = ANY (public.get_user_tenant_ids(auth.uid()))
  AND public.user_can_access_case_item(auth.uid(), id)
  AND public.user_can_edit_case_item(auth.uid(), id)
);

-- Nachweis der Regeln mit einer echten zweiten Person; rollt am Ende alles zurück.
CREATE OR REPLACE FUNCTION public.case_item_access_selftest(p_tenant uuid)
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

    -- Teilnehmendenrolle entscheidet über Schreiben, nicht über bloßes Lesen.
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

REVOKE ALL ON FUNCTION public.case_item_access_selftest(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.case_item_access_selftest(uuid) TO authenticated;
