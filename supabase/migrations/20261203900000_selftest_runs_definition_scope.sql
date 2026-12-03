-- Der graue Status "Neu zu testen" darf nicht am lokalen Browser-Bericht hängen:
-- Ein Lauf von einem anderen Rechner oder Kollegen belegt den heutigen
-- Testumfang nur, wenn er ihn selbst festhält. Deshalb speichert jeder Lauf
-- seinen Umfang (Schritte, Prüftexte und je Schritt erwartete Server-Prüfpunkte)
-- samt Fingerabdruck in `selftest_runs`; gemeinsamer Verlauf und System-Puls
-- vergleichen ihn mit der aktuellen Szenariodefinition.

alter table public.selftest_runs
  add column if not exists definition_fingerprint text,
  add column if not exists definition_components jsonb not null default '[]'::jsonb;

comment on column public.selftest_runs.definition_fingerprint is
  'Fingerabdruck des Testumfangs beim Lauf; weicht er vom heutigen Umfang ab, ist der Lauf veraltet.';
comment on column public.selftest_runs.definition_components is
  'Bestandteile des Testumfangs beim Lauf (Schritte, Prüftexte, stepchecks:<id>=<punkte>).';

-- Rückgabetyp ändert sich, deshalb neu anlegen statt ersetzen.
drop function if exists public.get_latest_selftest_runs(uuid);

create function public.get_latest_selftest_runs(p_tenant_id uuid)
returns table(
  scenario_id text,
  scenario_title text,
  status text,
  created_at timestamp with time zone,
  duration_ms integer,
  failed_steps integer,
  total_steps integer,
  app_version text,
  keep_data boolean,
  cleanup jsonb,
  steps jsonb,
  definition_fingerprint text,
  definition_components jsonb
)
language sql stable
set search_path to 'public', 'pg_temp'
as $$
  SELECT DISTINCT ON (r.scenario_id)
    r.scenario_id,
    r.scenario_title,
    r.status,
    r.created_at,
    r.duration_ms,
    r.failed_steps,
    r.total_steps,
    r.app_version,
    r.keep_data,
    r.cleanup,
    r.steps,
    r.definition_fingerprint,
    r.definition_components
  FROM public.selftest_runs r
  WHERE r.tenant_id = p_tenant_id
    AND p_tenant_id = ANY (public.get_user_tenant_ids(auth.uid()))
  ORDER BY r.scenario_id, r.created_at DESC, r.id DESC;
$$;

alter function public.get_latest_selftest_runs(uuid) owner to postgres;

comment on function public.get_latest_selftest_runs(uuid) is
  'Neuester Selbsttest-Lauf je Szenario eines Mandanten inklusive Name, Dauer, Schrittzahlen, App-Version, Demo-/Aufräumstatus, Schritt-Ergebnissen und Testumfang (RLS + explizite Mitgliedsprüfung).';

drop function if exists public.get_selftest_run_history(uuid, integer);

create function public.get_selftest_run_history(p_tenant_id uuid, p_runs_per_scenario integer default 8)
returns table(
  scenario_id text,
  status text,
  created_at timestamp with time zone,
  duration_ms integer,
  failed_steps integer,
  total_steps integer,
  definition_fingerprint text,
  definition_components jsonb
)
language sql stable
set search_path to 'public', 'pg_temp'
as $$
  SELECT scenario_id, status, created_at, duration_ms, failed_steps, total_steps,
         definition_fingerprint, definition_components
  FROM (
    SELECT
      r.scenario_id,
      r.status,
      r.created_at,
      r.duration_ms,
      r.failed_steps,
      r.total_steps,
      r.definition_fingerprint,
      r.definition_components,
      row_number() OVER (
        PARTITION BY r.scenario_id
        ORDER BY r.created_at DESC, r.id DESC
      ) AS rn
    FROM public.selftest_runs r
    WHERE r.tenant_id = p_tenant_id
      AND p_tenant_id = ANY (public.get_user_tenant_ids(auth.uid()))
  ) ranked
  WHERE rn <= GREATEST(1, LEAST(p_runs_per_scenario, 50))
  ORDER BY scenario_id, created_at DESC;
$$;

alter function public.get_selftest_run_history(uuid, integer) owner to postgres;

comment on function public.get_selftest_run_history(uuid, integer) is
  'Letzte Selbsttest-Läufe je Szenario eines Mandanten (Standard 8, maximal 50) für Verlauf, Testumfang und Dauertrend (RLS + explizite Mitgliedsprüfung).';
