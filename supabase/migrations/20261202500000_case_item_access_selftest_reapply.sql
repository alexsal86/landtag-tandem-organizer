-- Selbsttest „Vertraulichkeit: strenge Stufe bleibt außen vor, Teilnehmerrolle
-- steuert Schreiben“ (Szenario case-item-lifecycle, Schritt access-rules) meldet
-- weiterhin
--   Nicht erfüllt: ok
--
-- 20261202270000 hat die Teilprüfungen bereits an die tatsächliche Bürorolle der
-- zweiten Person gebunden. Weil der Schritt trotzdem am alten Ergebnis hängt,
-- liefert diese Migration dieselbe korrigierte Funktion unter einer neuen
-- Version erneut aus: `db push` überspringt eine Version, die auf dem Ziel
-- bereits als eingespielt gilt, aber nicht den hier erwarteten Funktionsrumpf
-- hat. Zusätzlich nennt die Funktion die verletzten Teilprüfungen selbst
-- (`failed`) und liefert `ok` nie als NULL, damit der Prüfpunkt künftig die
-- Regel benennt, statt nur „ok“ zu zeigen.
--
-- Die Regeln bleiben unverändert: bevorzugt wird eine zweite aktive Person ohne
-- Büroleitung; die strenge Stufe und der Sichtbarkeits-Schutz werden gegen ihre
-- tatsächliche Rolle geprüft, `restricted` mit `viewer` (unsichtbar, nicht
-- schreibbar) und `editor` (sichtbar, schreibbar). Die Testdaten werden
-- weiterhin zurückgerollt; es entstehen keine echten Vorgänge.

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
  v_failed text[];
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
      return jsonb_build_object(
        'ok', false,
        'failed', jsonb_build_array('exception'),
        'message', sqlerrm,
        'state', sqlstate
      );
  end;

  select coalesce(array_agg(key order by key), '{}'::text[])
  into v_failed
  from jsonb_each_text(v_checks)
  where value is distinct from 'true';

  return jsonb_build_object(
    'ok', coalesce(array_length(v_failed, 1), 0) = 0,
    'peerRole', case when v_peer_is_admin then 'admin' else 'member' end,
    'checks', v_checks,
    'failed', to_jsonb(v_failed),
    'message', case
      when coalesce(array_length(v_failed, 1), 0) = 0 then null
      else 'Verletzte Teilprüfungen: ' || array_to_string(v_failed, ', ')
    end
  );
end;
$$;

alter function "private"."case_item_access_selftest"("p_tenant" "uuid") owner to "postgres";

revoke all on function "private"."case_item_access_selftest"("p_tenant" "uuid") from public;
revoke all on function "private"."case_item_access_selftest"("p_tenant" "uuid") from anon;
grant execute on function "private"."case_item_access_selftest"("p_tenant" "uuid") to authenticated;
grant execute on function "private"."case_item_access_selftest"("p_tenant" "uuid") to service_role;
