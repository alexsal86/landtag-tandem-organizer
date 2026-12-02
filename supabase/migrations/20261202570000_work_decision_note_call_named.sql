-- Selbsttest „Entscheidung atomar verknüpfen und Folgeaufgabe mit Herkunft
-- erzeugen“ (Szenario quick-note-lifecycle, Schritt decision-links) meldet
--   Code 42725 · function public.create_work_decision(uuid, jsonb, uuid[], uuid)
--   is not unique · Could not choose a best candidate function.
--
-- Ursache: Die mandantenpflichtige Überladung
-- create_work_decision(uuid, jsonb, uuid[], uuid, uuid) (seit 20261202320000)
-- ruft die interne Überladung mit vier Positionsargumenten auf:
--   public.create_work_decision(p_id, p_data, p_participants, p_note_id)
-- Seit die fünfte Überladung `p_note_id` als Vorgabewert trägt, passen auf vier
-- Argumente zwei Kandidaten — die vierstellige Überladung und die fünfstellige
-- mit ausgelassenem `p_note_id`. PostgreSQL wählt keinen davon und bricht ab,
-- bevor irgendetwas geschrieben wird. Der Fehler trifft jede Oberflächenaktion,
-- die über die mandantenpflichtige Überladung geht.
--
-- Diese Migration setzt die Überladung unverändert fort und nennt beim internen
-- Aufruf die Parameternamen. Benannt passt nur die vierstellige Überladung: Die
-- fünfstellige verlangt `p_tenant_id` ohne Vorgabewert und scheidet damit aus.

create or replace function public.create_work_decision(
  p_id uuid,
  p_data jsonb,
  p_participants uuid[],
  p_tenant_id uuid,
  p_note_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if auth.uid() is null then
    raise exception 'Anmeldung erforderlich' using errcode = '42501';
  end if;
  if p_tenant_id is null or not public.is_tenant_member(p_tenant_id, auth.uid()) then
    raise exception 'Keine Mitgliedschaft im gewählten Mandanten.' using errcode = '42501';
  end if;
  if coalesce((p_data->>'tenant_id')::uuid, '00000000-0000-0000-0000-000000000000'::uuid) <> p_tenant_id then
    raise exception 'Die Entscheidung muss im gewählten Mandanten angelegt werden.' using errcode = '42501';
  end if;

  -- Benannte Argumente: sonst ist der Aufruf zwischen dieser Überladung und der
  -- vierstelligen nicht eindeutig (42725).
  return public.create_work_decision(
    p_id => p_id,
    p_data => p_data,
    p_participants => p_participants,
    p_note_id => p_note_id
  );
end;
$$;

comment on function public.create_work_decision(uuid, jsonb, uuid[], uuid, uuid) is
  'Legt eine Entscheidung im gewählten Mandanten an und verknüpft optional eine Notiz. Ruft die mandantenlose Umsetzung mit benannten Argumenten auf, damit die Überladung eindeutig bleibt.';
