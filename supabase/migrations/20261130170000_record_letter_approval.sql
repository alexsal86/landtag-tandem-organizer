-- Freigabe eines Briefes serverseitig und idempotent.
--
-- Bisher setzte der Browser den Briefstatus, erkannte die Entscheidung am Titel
-- ("Brief freigeben:") und legte Benachrichtigung sowie Versandaufgabe getrennt
-- an. Das RPC verbucht dieselben Wirkungen in einer Transaktion, liest den
-- Briefbezug aus der Spalte task_decisions.letter_id und ist bei Wiederholung
-- ohne zusätzliche Aufgabe oder Benachrichtigung erneut erfolgreich.

ALTER TABLE public.task_decisions
  ADD COLUMN IF NOT EXISTS letter_id uuid;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'task_decisions_letter_id_fkey'
      AND conrelid = 'public.task_decisions'::regclass
  ) THEN
    ALTER TABLE public.task_decisions
      ADD CONSTRAINT task_decisions_letter_id_fkey
      FOREIGN KEY (letter_id) REFERENCES public.letters(id) ON DELETE SET NULL;
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS task_decisions_letter_id_idx
  ON public.task_decisions (letter_id);

-- Altbestand aus dem bisherigen Marker übernehmen, aber nur für vorhandene Briefe.
UPDATE public.task_decisions d
   SET letter_id = l.id
  FROM public.letters l
 WHERE d.letter_id IS NULL
   AND l.id::text = (regexp_match(coalesce(d.description, ''), 'letter_approval_letter_id:([0-9a-fA-F-]{36})'))[1];

-- Genau eine Versandaufgabe je Brief; Grundlage für ON CONFLICT im RPC.
CREATE UNIQUE INDEX IF NOT EXISTS tasks_letter_send_unique
  ON public.tasks (source_id)
  WHERE source_type = 'letter_send' AND source_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.record_letter_approval(_decision_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_decision public.task_decisions;
  v_letter public.letters;
  v_title text;
  v_task_id uuid;
  v_notification_id uuid;
  v_already boolean := false;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Anmeldung fehlt' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_decision
    FROM public.task_decisions
   WHERE id = _decision_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Entscheidung nicht gefunden' USING ERRCODE = '22023';
  END IF;

  IF v_decision.tenant_id IS NULL
     OR NOT public.is_tenant_member(v_decision.tenant_id, auth.uid()) THEN
    RAISE EXCEPTION 'Kein Zugriff auf diese Entscheidung' USING ERRCODE = '42501';
  END IF;

  IF v_decision.letter_id IS NULL THEN
    RAISE EXCEPTION 'Diese Entscheidung ist keinem Brief zugeordnet' USING ERRCODE = '22023';
  END IF;

  -- Nur eine dokumentierte Zustimmung dieser Person darf freigeben. Die Antwort
  -- selbst wird weiterhin über den allgemeinen Entscheidungsweg gespeichert.
  IF NOT EXISTS (
    SELECT 1
      FROM public.task_decision_responses r
      JOIN public.task_decision_participants p ON p.id = r.participant_id
     WHERE r.decision_id = v_decision.id
       AND p.user_id = auth.uid()
       AND r.response_type = 'approve'
       AND r.parent_response_id IS NULL
  ) THEN
    RAISE EXCEPTION 'Nur eine dokumentierte Zustimmung darf den Brief freigeben'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_letter
    FROM public.letters
   WHERE id = v_decision.letter_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Brief nicht gefunden' USING ERRCODE = '22023';
  END IF;

  IF v_letter.tenant_id IS DISTINCT FROM v_decision.tenant_id THEN
    RAISE EXCEPTION 'Brief und Entscheidung gehören zu verschiedenen Mandanten'
      USING ERRCODE = '22023';
  END IF;

  v_title := coalesce(
    nullif(btrim(coalesce(v_letter.subject, '')), ''),
    nullif(btrim(coalesce(v_letter.title, '')), ''),
    'Unbenannt'
  );

  IF v_letter.status = 'approved' THEN
    -- Wiederholter Aufruf nach erfolgreicher Freigabe.
    v_already := true;
  ELSIF v_letter.status <> 'pending_approval' THEN
    RAISE EXCEPTION 'Freigabe ist aus Status % nicht möglich', v_letter.status
      USING ERRCODE = '22023';
  ELSE
    UPDATE public.letters
       SET status = 'approved',
           approved_at = now(),
           approved_by = auth.uid(),
           updated_at = now()
     WHERE id = v_letter.id;
  END IF;

  -- Dieselbe Aufgabe wie im bisherigen Client-Pfad, jetzt mit stabilem Briefbezug
  -- und durch den Teilindex gegen Doppelanlage gesichert.
  INSERT INTO public.tasks (
    title, description, status, priority, category,
    assigned_to, user_id, tenant_id, source_type, source_id
  ) VALUES (
    'Brief versenden: ' || v_title,
    'Der Brief "' || v_title || '" wurde freigegeben und kann jetzt versendet werden.',
    'todo', 'medium', 'personal',
    v_letter.created_by::text, auth.uid(), v_letter.tenant_id,
    'letter_send', v_letter.id
  )
  ON CONFLICT (source_id) WHERE source_type = 'letter_send' AND source_id IS NOT NULL
  DO NOTHING
  RETURNING id INTO v_task_id;

  IF v_task_id IS NULL THEN
    SELECT id INTO v_task_id
      FROM public.tasks
     WHERE source_type = 'letter_send' AND source_id = v_letter.id
     ORDER BY created_at
     LIMIT 1;
  END IF;

  -- Benachrichtigung nur beim tatsächlichen Übergang, nicht bei Wiederholung.
  IF NOT v_already
     AND v_letter.created_by IS NOT NULL
     AND v_letter.created_by <> auth.uid() THEN
    v_notification_id := public.create_notification(
      v_letter.created_by,
      'letter_review_completed',
      'Brief freigegeben',
      'Der Brief "' || v_title || '" wurde freigegeben.',
      jsonb_build_object('letter_id', v_letter.id, 'letter_title', v_title),
      'high',
      v_letter.tenant_id
    );
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'already_approved', v_already,
    'letter_id', v_letter.id,
    'status', 'approved',
    'task_id', v_task_id,
    'notification_id', v_notification_id
  );
END;
$$;

ALTER FUNCTION public.record_letter_approval(uuid) OWNER TO postgres;

COMMENT ON FUNCTION public.record_letter_approval(uuid) IS
  'Verbucht die Zustimmung zu einer Brief-Freigabentscheidung: prüft Anmeldung, Mandant, dokumentierte Zustimmung und Briefstatus, setzt approved, legt genau eine Versandaufgabe (letter_send) an, benachrichtigt den Ersteller einmalig und ist bei Wiederholung idempotent. Der Briefbezug kommt aus task_decisions.letter_id, nicht aus dem Titel.';

REVOKE ALL ON FUNCTION public.record_letter_approval(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_letter_approval(uuid) TO authenticated;
