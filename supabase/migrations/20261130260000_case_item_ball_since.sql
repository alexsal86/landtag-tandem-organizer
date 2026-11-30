-- Beginn der tatsächlichen Wartezeit eines Vorgangs.
--
-- „Heute zuerst“ priorisiert nach dem Anfang des konkreten Handlungsbedarfs. Die
-- letzte Änderung am Vorgang (`updated_at`) taugt dafür nicht: Wer Betreff,
-- Zusammenfassung, Priorität oder eine Notiz bearbeitet, würde ein seit Wochen
-- wartendes Nachfassen wieder auf null setzen. `ball_since` beginnt deshalb bei der
-- Anlage und wechselt nur, wenn die Zuständigkeit wechselt – der Ball also an eine
-- andere Stelle oder Person geht.

ALTER TABLE public.case_items
  ADD COLUMN IF NOT EXISTS ball_since timestamp with time zone;

-- Bestehende Vorgänge einmalig nachführen: Der letzte belegte Zuständigkeitswechsel im
-- Verlauf ist der Beginn der aktuellen Wartezeit; ohne solchen Eintrag bleibt die Anlage
-- der Ausgangspunkt. Eine bloße Sachbearbeitung verlängert die Wartezeit nie.
UPDATE public.case_items AS ci
SET ball_since = GREATEST(
  ci.created_at,
  COALESCE((
    SELECT max(event.created_at)
    FROM public.case_item_timeline AS event
    WHERE event.case_item_id = ci.id
      AND event.event_type = 'system'
      AND event.title IN (
        'Am Zug geändert',
        'Neuer Schritt festgelegt',
        'Schritt geändert',
        'Schritt entfernt',
        'An Vertretung übergeben'
      )
  ), ci.created_at)
)
WHERE ci.ball_since IS NULL;

ALTER TABLE public.case_items
  ALTER COLUMN ball_since SET DEFAULT now();

UPDATE public.case_items SET ball_since = created_at WHERE ball_since IS NULL;

ALTER TABLE public.case_items
  ALTER COLUMN ball_since SET NOT NULL;

COMMENT ON COLUMN public.case_items.ball_since IS
  'Beginn der aktuellen Zuständigkeit und damit der tatsächlichen Wartezeit; ändert sich nur bei einem Wechsel von ball_owner oder next_action_assignee_id, nie bei einer Sachbearbeitung.';

CREATE OR REPLACE FUNCTION public.set_case_item_ball_since()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    -- Bei der Anlage beginnt die Wartezeit mit dem Vorgang selbst.
    NEW.ball_since := COALESCE(NEW.created_at, now());
    RETURN NEW;
  END IF;

  -- Nur ein Wechsel der Zuständigkeit beginnt eine neue Wartezeit. Inhaltliche
  -- Änderungen am selben Vorgang lassen sie unverändert, auch wenn sie `updated_at`
  -- fortschreiben. Ein direktes Schreiben der Spalte wird verworfen: Der Wert ist
  -- abgeleitet und darf nicht von der Bearbeitung abhängen.
  IF NEW.ball_owner IS DISTINCT FROM OLD.ball_owner
     OR NEW.next_action_assignee_id IS DISTINCT FROM OLD.next_action_assignee_id THEN
    NEW.ball_since := now();
  ELSE
    NEW.ball_since := OLD.ball_since;
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION public.set_case_item_ball_since() OWNER TO postgres;

DROP TRIGGER IF EXISTS set_case_item_ball_since ON public.case_items;
CREATE TRIGGER set_case_item_ball_since
  BEFORE INSERT OR UPDATE ON public.case_items
  FOR EACH ROW
  EXECUTE FUNCTION public.set_case_item_ball_since();

REVOKE ALL ON FUNCTION public.set_case_item_ball_since() FROM PUBLIC, anon;
