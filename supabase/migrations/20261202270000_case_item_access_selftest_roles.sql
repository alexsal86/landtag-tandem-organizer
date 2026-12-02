-- Selbsttest „Vertraulichkeit: strenge Stufe bleibt außen vor, Teilnehmerrolle
-- steuert Schreiben“ (Szenario case-item-lifecycle, Schritt access-rules) meldet
--   Nicht erfüllt: ok
--
-- Ursache: die Datenbankfunktion private.case_item_access_selftest prüfte drei
-- Erwartungen, die den festgelegten Zugriffsregeln widersprechen:
--
--   * 'restrictedVisibleToViewer' verlangte, dass eine Teilnehmerperson mit der
--     Rolle `viewer` einen Vorgang der Stufe `restricted` lesen darf. Lesen
--     verlangt dort aber die Rolle `owner`/`editor` (user_can_access_case_item,
--     docs/case-items-intake-validation.md); die Prüfung konnte nie wahr werden.
--   * 'strictlyConfidentialHidden' und 'visibilityGuardPeer' wählten die zweite
--     Person ohne Rücksicht auf ihre Bürorolle. Ist sie Abgeordneter oder
--     Büroleitung (is_tenant_admin), darf sie die strenge Stufe sehen und
--     Sichtbarkeit ändern – die Erwartung „unsichtbar“ bzw. „darf nicht“ war
--     damit falsch, obwohl die Regeln griffen.
--
-- Diese Migration wählt bevorzugt eine zweite aktive Person ohne Büroleitung,
-- prüft die strenge Stufe und den Sichtbarkeits-Schutz gegen deren tatsächliche
-- Rolle und prüft `restricted` mit `viewer` (unsichtbar, nicht schreibbar) und
-- `editor` (sichtbar, schreibbar). Die Testdaten werden weiterhin am Ende
-- zurückgerollt; es entstehen keine echten Vorgänge.

create or replace function "private"."case_item_access_selftest"("p_tenant" "uuid") returns "jsonb"
    language "plpgsql" security definer
    set "search_path" to 'pg_catalog', 'public'
    as $$
declare
  v_author uuid := auth.uid();
  v_peer uuid;
  v_peer_is_admin boolean;
  v_public uuid;
  v_secret uuid;
  v_restricted uuid;
  v_checks jsonb;
begin
  if v_author is null or not public.is_tenant_member(p_tenant, v_author) then
    raise exception 'Keine Büromitgliedschaft' using errcode = '42501';
  end if;

  -- Bevorzugt eine Person ohne Büroleitung, damit die strenge Stufe und der
  -- Sichtbarkeits-Schutz überhaupt prüfbar sind; sonst die nächste aktive Person.
  select m.user_id into v_peer
  from public.user_tenant_memberships m
  where m.tenant_id = p_tenant and m.user_id <> v_author and m.is_active
  order by public.is_tenant_admin(m.user_id, p_tenant), m.user_id
  limit 1;

  if v_peer is null then
    return jsonb_build_object('ok', true, 'skipped', 'Keine zweite aktive Person im Büro – Zugriffsregeln nicht prüfbar.');
  end if;

  v_peer_is_admin := public.is_tenant_admin(v_peer, p_tenant);

  begin
    insert into public.case_items (user_id, tenant_id, subject, confidentiality_level, visible_to_all)
    values (v_author, p_tenant, '[SELFTEST] Vertraulichkeit intern', 'internal', true)
    returning id into v_public;

    insert into public.case_items (user_id, tenant_id, subject, confidentiality_level, visible_to_all)
    values (v_author, p_tenant, '[SELFTEST] Vertraulichkeit streng', 'strictly_confidential', true)
    returning id into v_secret;

    insert into public.case_items (user_id, tenant_id, subject, confidentiality_level, visible_to_all)
    values (v_author, p_tenant, '[SELFTEST] Vertraulichkeit eingeschränkt', 'restricted', true)
    returning id into v_restricted;

    v_checks := jsonb_build_object(
      'internalVisible', coalesce(public.user_can_access_case_item(v_peer, v_public), false),
      -- Strenge Stufe: nur Ersteller, zuständige Person und Büroleitung.
      'strictlyConfidentialAccessMatchesRole',
        coalesce(public.user_can_access_case_item(v_peer, v_secret), false) = v_peer_is_admin,
      'visibilityGuardOwner', coalesce(public.can_manage_case_item_visibility(v_author, v_public), false),
      'visibilityGuardPeer',
        coalesce(public.can_manage_case_item_visibility(v_peer, v_public), false) = v_peer_is_admin
    );

    -- Teilnehmendenrolle entscheidet: viewer liest und schreibt nicht, editor beides.
    insert into public.case_item_participants (case_item_id, user_id, role)
    values (v_restricted, v_peer, 'viewer');
    v_checks := v_checks || jsonb_build_object(
      'restrictedHiddenFromViewer',
        coalesce(public.user_can_access_case_item(v_peer, v_restricted), false) = v_peer_is_admin,
      'restrictedReadOnlyForViewer',
        coalesce(public.user_can_edit_case_item(v_peer, v_restricted), false) = v_peer_is_admin
    );

    update public.case_item_participants set role = 'editor'
    where case_item_id = v_restricted and user_id = v_peer;
    v_checks := v_checks || jsonb_build_object(
      'restrictedVisibleToEditor', coalesce(public.user_can_access_case_item(v_peer, v_restricted), false),
      'restrictedWritableForEditor', coalesce(public.user_can_edit_case_item(v_peer, v_restricted), false)
    );

    raise exception 'rollback selftest' using errcode = 'ZX023';
  exception
    when sqlstate 'ZX023' then null;
    when others then
      return jsonb_build_object('ok', false, 'message', sqlerrm, 'state', sqlstate);
  end;

  return jsonb_build_object(
    'ok', (v_checks->>'internalVisible')::boolean
      and (v_checks->>'strictlyConfidentialAccessMatchesRole')::boolean
      and (v_checks->>'visibilityGuardOwner')::boolean
      and (v_checks->>'visibilityGuardPeer')::boolean
      and (v_checks->>'restrictedHiddenFromViewer')::boolean
      and (v_checks->>'restrictedReadOnlyForViewer')::boolean
      and (v_checks->>'restrictedVisibleToEditor')::boolean
      and (v_checks->>'restrictedWritableForEditor')::boolean,
    'peerRole', case when v_peer_is_admin then 'admin' else 'member' end,
    'checks', v_checks
  );
end;
$$;

alter function "private"."case_item_access_selftest"("p_tenant" "uuid") owner to "postgres";

revoke all on function "private"."case_item_access_selftest"("p_tenant" "uuid") from public;
revoke all on function "private"."case_item_access_selftest"("p_tenant" "uuid") from anon;
grant execute on function "private"."case_item_access_selftest"("p_tenant" "uuid") to authenticated;
grant execute on function "private"."case_item_access_selftest"("p_tenant" "uuid") to service_role;
