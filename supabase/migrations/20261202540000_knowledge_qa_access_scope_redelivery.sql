-- Mandantenschärfe der Wissens- und Gesetzeslesepfade erneut ausliefern.
--
-- Befund aus dem Selbsttest:
--   Gesetzeskatalog, "Lesen bleibt auf das eigene Büro begrenzt": foreignEmpty
--   Gesetzesgedächtnis, "Fremde Gesetze und direkte Schreibpfade werden
--   abgewiesen": foreignLawsDenied
--
-- Beide Prüfungen fragen mit einem fremden Mandanten: die Tabelle `laws` mit
-- einem fremden tenant_id und `laws_list` mit einer fremden p_tenant. Erwartet
-- sind null Zeilen beziehungsweise ein Fehler 42501. Beobachtet wird beides
-- nicht, obwohl die Leseregel und die RPC im Repository die Mitgliedschaft
-- prüfen. Die gemeinsame Grundlage ist `knowledge_qa_can_access(p_tenant)`:
-- liefert sie für einen fremden Mandanten true, lässt die Policy
-- `laws_read ON laws USING (knowledge_qa_can_access(tenant_id))` fremde Zeilen
-- durch und `laws_list` überspringt seine 42501-Prüfung.
--
-- Bereits eingespielte Migrationsversionen werden von `db push` übersprungen.
-- Diese Migration liefert deshalb dieselbe, mandantengebundene Funktion unter
-- neuer Version erneut aus und setzt die Leseregel des Katalogs neu auf:
-- genau eine Policy, gebunden an `knowledge_qa_can_access(tenant_id)`, mit
-- aktivierter RLS und unveränderten Rechten. Die Funktion bleibt der einzige
-- Ort, an dem die Mitgliedschaft eines Mandanten geprüft wird.

create or replace function public.knowledge_qa_can_access(
  p_tenant uuid,
  p_action text default null
)
returns boolean
language sql
stable
security definer
set search_path to 'public', 'pg_temp'
as $$
  select auth.uid() is not null and exists (
    select 1 from user_tenant_memberships
    where tenant_id = p_tenant and user_id = auth.uid() and is_active
  ) and (p_action is null or is_tenant_action_allowed(auth.uid(), p_tenant, p_action));
$$;

alter function public.knowledge_qa_can_access(uuid, text) owner to postgres;
revoke all on function public.knowledge_qa_can_access(uuid, text) from public;
revoke all on function public.knowledge_qa_can_access(uuid, text) from anon;
grant execute on function public.knowledge_qa_can_access(uuid, text) to authenticated;
grant execute on function public.knowledge_qa_can_access(uuid, text) to service_role;

-- Nur die eine Lese-Regel: fremde Mandanten bleiben unsichtbar, egal welche
-- Policy frühere Stände hinterlassen haben.
do $$
declare
  v_policy record;
begin
  for v_policy in
    select policyname
    from pg_policies
    where schemaname = 'public' and tablename = 'laws'
  loop
    execute format('drop policy if exists %I on public.laws', v_policy.policyname);
  end loop;
end
$$;

alter table public.laws enable row level security;

create policy laws_read on public.laws
  for select to authenticated
  using (public.knowledge_qa_can_access(tenant_id));

revoke all on table public.laws from anon, authenticated;
grant select on table public.laws to authenticated;
grant all on table public.laws to service_role;

comment on function public.knowledge_qa_can_access(uuid, text)
  is 'Prüft die aktive Mitgliedschaft im Mandanten (und optional eine Aktion) für den angemeldeten Nutzer; Grundlage der Wissens-, Gesetzes- und Katalog-Leseregeln.';
