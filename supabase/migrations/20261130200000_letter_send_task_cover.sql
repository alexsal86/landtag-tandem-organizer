-- Versandaufgabe bei Abwesenheit an die Vertretung geben.
--
-- Die Freigabe legt die Aufgabe „Brief versenden“ bei der anlegenden Person an.
-- Ist diese nachweislich abwesend, bliebe die Arbeit dort liegen. Der Trigger
-- ersetzt deshalb nur bei einer offenen Versandaufgabe den zugewiesenen Menschen
-- durch die bereits ermittelte Vertretung oder Büroleitung. Ohne Abwesenheit oder
-- ohne Zuordnung bleibt die Aufgabe unverändert; es entsteht keine zweite Aufgabe
-- und keine neue Frist.

CREATE OR REPLACE FUNCTION public.cover_letter_send_task_assignee()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_responsible uuid;
  v_cover uuid;
BEGIN
  IF NEW.source_type IS DISTINCT FROM 'letter_send'
     OR NEW.source_id IS NULL
     OR NEW.tenant_id IS NULL
     OR NEW.assigned_to IS NULL THEN
    RETURN NEW;
  END IF;

  -- Dienstkonten und fremde Mandanten bleiben unverändert; die Zuordnung ist
  -- eine Auskunft für angemeldete Mitglieder des Brief-Mandanten.
  IF auth.uid() IS NULL OR NOT public.is_tenant_member(NEW.tenant_id, auth.uid()) THEN
    RETURN NEW;
  END IF;

  -- Nur die einfache Einzelzuweisung der Versandaufgabe wird umgeleitet.
  BEGIN
    v_responsible := NEW.assigned_to::uuid;
  EXCEPTION WHEN invalid_text_representation THEN
    RETURN NEW;
  END;

  SELECT uid INTO v_cover
  FROM public.letter_cover_assignments(NEW.tenant_id, ARRAY[v_responsible], '{}'::uuid[]) c
  CROSS JOIN LATERAL unnest(c.stand_in_user_ids) AS uid
  LIMIT 1;

  IF v_cover IS NOT NULL AND v_cover <> v_responsible THEN
    NEW.assigned_to := v_cover::text;
  END IF;

  RETURN NEW;
END;
$$;

ALTER FUNCTION public.cover_letter_send_task_assignee() OWNER TO postgres;

DROP TRIGGER IF EXISTS cover_letter_send_task_assignee ON public.tasks;
CREATE TRIGGER cover_letter_send_task_assignee
  BEFORE INSERT ON public.tasks
  FOR EACH ROW
  EXECUTE FUNCTION public.cover_letter_send_task_assignee();

COMMENT ON FUNCTION public.cover_letter_send_task_assignee() IS
  'Leitet eine neu angelegte Versandaufgabe (source_type letter_send) an die Vertretung oder Büroleitung um, wenn die zugewiesene Person nachweislich abwesend ist. Ohne Zuordnung bleibt die Aufgabe unverändert.';

REVOKE ALL ON FUNCTION public.cover_letter_send_task_assignee() FROM PUBLIC, anon;
