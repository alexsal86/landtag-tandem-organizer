-- Vervollständigt die vorbereitete Fraktionsentscheidungsengine.
--
-- Die vorbereitete Migration 20261204001900 bleibt unverändert, weil sie
-- bereits auf main liegt und über den Deploy-Workflow angewendet worden sein
-- kann. Diese Migration schließt nur die dort offenen Lücken:
--
-- 1. `can_access_decision` und `user_can_access_task_decision` sind die
--    zentralen Lesepfade für Entscheidungen, Anhänge, Kommentare, Reaktionen
--    und die Sichtbarkeitsprüfung der Listen. 20261204001900 hat den
--    erweiterten Mitgliedschaftshelfer nur in den Schreib- und Hilfsfunktionen
--    eingesetzt. Ohne diese Ergänzung würde eine freigeschaltete Fraktion
--    weiterhin an `is_tenant_member` scheitern: die RLS-Policy
--    `fraktion_decision_read` verlangt beides, `can_access_decision` bleibt
--    aber büro-only. Nach der Freischaltung wären Lesen, Anhänge und
--    Kommentare damit leer, obwohl die Aktionen erlaubt sind.
--
-- 2. Die unveränderliche Fassung wird aufbewahrt. Der Fremdschlüssel der
--    Fassungstabelle ist absichtlich aufschiebbar, damit die Fassung vor der
--    Entscheidung geschrieben werden kann. Ein direktes Löschen der
--    Entscheidung scheiterte dadurch erst beim Commit mit einem
--    Fremdschlüsselfehler (23503) und ohne verständliche Meldung. Die
--    ausdrückliche Sperre verweigert das endgültige Löschen sofort und
--    verweist auf ein neues Verfahren. Alternative Schreibpfade (RPC,
--    service_role, direkter DELETE) laufen alle über denselben Trigger.
--
-- Die Freischaltsperre bleibt unverändert: `private.fraktion_decision_release`
-- bleibt leer, es gibt keine Standardfreigabe und keine neuen Grants. Ohne
-- eine gesondert geprüfte Freischaltung bleiben alle sechs Aktionen gesperrt.
--
-- Die Ergänzung ist idempotent und läuft nach 20261204001900 sowie nach den
-- zwischenzeitlichen Änderungen auf main (20261204002100, 20261204002200).

-- 1. Zentrale Entscheidungs-Lesepfade an den erweiterten Helfer anschließen.
--    Die Ersetzung ist idempotent: eine bereits umgestellte Funktion enthält
--    kein `public.is_tenant_member(` mehr und wird nicht erneut geschrieben.
do $$
declare
  routine record;
  definition text;
begin
  for routine in
    select p.oid
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = any (array[
        'can_access_decision','user_can_access_task_decision',
        'decision_tenant_guard','decision_editable_for_actor','create_work_decision',
        'decision_response_record','add_decision_participants','edit_decision',
        'decide_decision','start_decision_implementation','get_decision_page',
        'get_my_work_decisions','respond_to_decision','withdraw_decision_response',
        'set_decision_status','reply_to_decision_response','set_decision_creator_response'
      ])
  loop
    definition := pg_get_functiondef(routine.oid);
    if position('public.is_tenant_member(' in definition) > 0
       or position('public.is_tenant_config_admin(' in definition) > 0 then
      definition := replace(definition, 'public.is_tenant_member(', 'private.decision_member(');
      definition := replace(definition, 'public.is_tenant_config_admin(', 'private.decision_manager(');
      execute definition;
    end if;
  end loop;
end
$$;

-- 2. Aufbewahrte Fassungen blockieren die endgültige Löschung ihrer
--    Entscheidung. Der Trigger greift auch für service_role und für direkte
--    DELETEs; die RLS-Sperre bleibt die erste Verteidigungslinie.
create function private.guard_fraktion_decision_delete()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $$
begin
  if exists (
    select 1
    from private.fraktion_decision_versions v
    where v.decision_id = old.id
  ) then
    raise exception
      'Die unveränderliche Fraktionsfassung wird aufbewahrt. Die Entscheidung kann nicht endgültig gelöscht werden; bitte ein neues Verfahren anlegen.'
      using errcode = '42501';
  end if;
  return old;
end
$$;
revoke all on function private.guard_fraktion_decision_delete()
  from public, anon, authenticated, service_role;

create trigger guard_fraktion_decision_delete
  before delete on public.task_decisions
  for each row execute function private.guard_fraktion_decision_delete();

comment on function private.guard_fraktion_decision_delete() is
  'Verweigert das endgültige Löschen einer Entscheidung, deren unveränderliche Fraktionsfassung aufbewahrt wird; gilt für RPC, service_role und direkte DELETEs.';
