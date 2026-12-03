-- Serverseitige Grenze des Tageszettels prüfbar machen.
--
-- Befund aus dem Selbsttest (Szenario Tageszettel, Schritt "Schreiben in einen
-- fremden Mandanten wird serverseitig verweigert"):
--   Ist-Codes: code TENANT_SCOPE_CONFLICT
--
-- Ursache: Der Schritt rief `save_day_slip` mit fremdem `p_tenant_id` über den
-- App-Client auf. Dort weist bereits der Client-Guard jede Anfrage mit fremdem
-- Mandantenargument ab (`TENANT_SCOPE_CONFLICT`), bevor sie den Server
-- erreicht. Die serverseitige Entscheidung — `save_day_slip` prüft die
-- Mitgliedschaft und antwortet mit 42501 — wurde damit nie geprüft.
--
-- Diese Funktion prüft genau diese Entscheidung in der Datenbank: Sie ruft
-- `save_day_slip` mit einem fremden Mandanten auf, erwartet 42501 und räumt
-- jede Zeile ab, die ein fehlerhafter Serverweg angelegt hätte. Der
-- Client-Guard bleibt unangetastet fail-closed.

create or replace function public.day_slip_tenant_guard_selftest(p_tenant uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_actor uuid := auth.uid();
  v_foreign uuid := gen_random_uuid();
  v_code text;
  v_rows integer;
begin
  if v_actor is null or not public.is_tenant_member(p_tenant, v_actor) then
    raise exception 'Keine Büromitgliedschaft' using errcode = '42501';
  end if;

  begin
    perform public.save_day_slip(
      to_char(now() - interval '30 years', 'YYYY-MM-DD'),
      jsonb_build_object('html', '', 'plainText', ''),
      null,
      v_foreign
    );
  exception when others then
    v_code := sqlstate;
  end;

  select count(*) into v_rows
  from public.day_slips d
  where d.user_id = v_actor and d.tenant_id = v_foreign;

  delete from public.day_slips d
  where d.user_id = v_actor and d.tenant_id = v_foreign;

  return jsonb_build_object(
    'ok', v_code = '42501' and v_rows = 0,
    'code', v_code,
    'foreign_rows', v_rows,
    'message', case
      when v_code = '42501' and v_rows = 0 then 'Fremder Mandant serverseitig mit 42501 abgewiesen.'
      when v_code is null then 'Der fremde Mandant wurde angenommen.'
      else 'Unerwarteter Fehler statt Zugriffsverweigerung: ' || v_code
    end
  );
end;
$$;

alter function public.day_slip_tenant_guard_selftest(uuid) owner to postgres;
revoke all on function public.day_slip_tenant_guard_selftest(uuid) from public, anon;
grant execute on function public.day_slip_tenant_guard_selftest(uuid) to authenticated;

comment on function public.day_slip_tenant_guard_selftest(uuid) is
  'Prüft, dass save_day_slip einen fremden Mandanten serverseitig mit 42501 abweist, und räumt Testzeilen auf; ergänzt den fail-closed Client-Guard um die Serverentscheidung.';
