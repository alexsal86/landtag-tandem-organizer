-- Übergabe nach der Freigabe und Rückkehr am ersten Arbeitstag.
--
-- Bisher war die Urlaubs-Checkliste ein Ankreuzfeld im Antragsformular: keine
-- Verantwortlichkeit, keine Frist, für die Vertretung unsichtbar, und die
-- Rückkehr bestand aus einem Toast. Jetzt gilt:
--   * Mit der Freigabe entstehen Übergabe-Punkte aus den aktiven Vorlagen, mit
--     Verantwortlicher (standardmäßig die Vertretung) und Frist (Tag vor
--     Urlaubsbeginn). Wer oder was offen ist, sieht die Vertretung.
--   * Am ersten Arbeitstag nach dem Urlaub entsteht genau eine Aufgabe
--     „Rückkehr aus Urlaub prüfen“ mit den offenen Übergaben der Vertretung und
--     den Fristen, die während der Abwesenheit liefen.

ALTER TABLE public.vacation_checklist_responses
  ADD COLUMN IF NOT EXISTS assigned_to uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS due_on date,
  ADD COLUMN IF NOT EXISTS completed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS note text;

CREATE TABLE IF NOT EXISTS public.leave_return_tasks (
  leave_request_id uuid PRIMARY KEY REFERENCES public.leave_requests(id) ON DELETE CASCADE,
  task_id uuid REFERENCES public.tasks(id) ON DELETE SET NULL,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  tenant_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.leave_return_tasks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Leave owners view return tasks" ON public.leave_return_tasks;
CREATE POLICY "Leave owners view return tasks" ON public.leave_return_tasks
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

-- Vertretung und administrierende Person sehen die Übergabe-Punkte des Antrags.
DROP POLICY IF EXISTS "Deputies view leave handover" ON public.vacation_checklist_responses;
CREATE POLICY "Deputies view leave handover" ON public.vacation_checklist_responses
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.leave_requests lr
    WHERE lr.id = leave_request_id AND lr.deputy_user_id = auth.uid()
  ));

DROP POLICY IF EXISTS "Deputies update leave handover" ON public.vacation_checklist_responses;
CREATE POLICY "Deputies update leave handover" ON public.vacation_checklist_responses
  FOR UPDATE TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.leave_requests lr
    WHERE lr.id = leave_request_id AND lr.deputy_user_id = auth.uid()
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.leave_requests lr
    WHERE lr.id = leave_request_id AND lr.deputy_user_id = auth.uid()
  ));

DROP POLICY IF EXISTS "Admins view leave handover" ON public.vacation_checklist_responses;
CREATE POLICY "Admins view leave handover" ON public.vacation_checklist_responses
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.leave_requests lr
    WHERE lr.id = leave_request_id AND public.is_admin_of(lr.user_id)
  ));

-- Übergabe-Punkte aus den aktiven Vorlagen anlegen bzw. ergänzen.
CREATE OR REPLACE FUNCTION public.create_leave_handover_items(_leave_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_leave public.leave_requests%ROWTYPE;
  v_tenant uuid;
  v_assignee uuid;
  v_due date;
  v_created integer := 0;
BEGIN
  SELECT * INTO v_leave FROM public.leave_requests WHERE id = _leave_id;
  IF NOT FOUND OR v_leave.status NOT IN ('approved', 'cancel_requested') THEN
    RETURN 0;
  END IF;

  v_tenant := public.get_user_primary_tenant_id(v_leave.user_id);
  IF v_tenant IS NULL THEN
    RETURN 0;
  END IF;
  v_assignee := coalesce(v_leave.deputy_user_id, v_leave.user_id);
  v_due := v_leave.start_date - 1;

  UPDATE public.vacation_checklist_responses r
  SET assigned_to = coalesce(r.assigned_to, v_assignee),
      due_on = coalesce(r.due_on, v_due)
  WHERE r.leave_request_id = v_leave.id;

  INSERT INTO public.vacation_checklist_responses
    (leave_request_id, checklist_item_id, completed, user_id, assigned_to, due_on)
  SELECT v_leave.id, t.id, false, v_leave.user_id, v_assignee, v_due
  FROM public.vacation_checklist_templates t
  WHERE t.tenant_id = v_tenant
    AND t.is_active
    AND NOT EXISTS (
      SELECT 1 FROM public.vacation_checklist_responses r
      WHERE r.leave_request_id = v_leave.id AND r.checklist_item_id = t.id
    );

  GET DIAGNOSTICS v_created = ROW_COUNT;
  RETURN v_created;
END;
$$;

CREATE OR REPLACE FUNCTION public.leave_handover_items(_leave_id uuid)
RETURNS TABLE(
  item_id uuid,
  label text,
  description text,
  assigned_to uuid,
  assignee_name text,
  due_on date,
  completed boolean,
  completed_at timestamptz,
  note text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_leave public.leave_requests%ROWTYPE;
BEGIN
  SELECT * INTO v_leave FROM public.leave_requests WHERE id = _leave_id;
  IF NOT FOUND OR auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Antrag nicht gefunden' USING ERRCODE = 'P0002';
  END IF;
  IF NOT (
    v_leave.user_id = auth.uid()
    OR v_leave.deputy_user_id = auth.uid()
    OR public.is_admin_of(v_leave.user_id)
  ) THEN
    RAISE EXCEPTION 'Keine Berechtigung für diese Übergabe' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT r.id, t.label, t.description, r.assigned_to,
         p.display_name, r.due_on, r.completed, r.completed_at, r.note
  FROM public.vacation_checklist_responses r
  JOIN public.vacation_checklist_templates t ON t.id = r.checklist_item_id
  LEFT JOIN public.profiles p ON p.user_id = r.assigned_to
  WHERE r.leave_request_id = v_leave.id
  ORDER BY t.sort_order, t.label;
END;
$$;

CREATE OR REPLACE FUNCTION public.complete_leave_handover_item(
  _item_id uuid,
  _completed boolean,
  _note text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_leave public.leave_requests%ROWTYPE;
BEGIN
  SELECT lr.* INTO v_leave
  FROM public.vacation_checklist_responses r
  JOIN public.leave_requests lr ON lr.id = r.leave_request_id
  WHERE r.id = _item_id;
  IF NOT FOUND OR auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Übergabe-Punkt nicht gefunden' USING ERRCODE = 'P0002';
  END IF;
  IF NOT (
    v_leave.user_id = auth.uid()
    OR v_leave.deputy_user_id = auth.uid()
    OR public.is_admin_of(v_leave.user_id)
  ) THEN
    RAISE EXCEPTION 'Keine Berechtigung für diesen Übergabe-Punkt' USING ERRCODE = '42501';
  END IF;

  UPDATE public.vacation_checklist_responses
  SET completed = coalesce(_completed, false),
      completed_at = CASE WHEN coalesce(_completed, false) THEN now() ELSE NULL END,
      completed_by = CASE WHEN coalesce(_completed, false) THEN auth.uid() ELSE NULL END,
      note = nullif(btrim(coalesce(_note, '')), '')
  WHERE id = _item_id;

  RETURN jsonb_build_object('id', _item_id, 'completed', coalesce(_completed, false));
END;
$$;

CREATE OR REPLACE FUNCTION public.schedule_leave_handover_item(
  _item_id uuid,
  _assigned_to uuid,
  _due_on date
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_leave public.leave_requests%ROWTYPE;
  v_tenant uuid;
BEGIN
  SELECT lr.* INTO v_leave
  FROM public.vacation_checklist_responses r
  JOIN public.leave_requests lr ON lr.id = r.leave_request_id
  WHERE r.id = _item_id;
  IF NOT FOUND OR auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Übergabe-Punkt nicht gefunden' USING ERRCODE = 'P0002';
  END IF;
  IF NOT (v_leave.user_id = auth.uid() OR public.is_admin_of(v_leave.user_id)) THEN
    RAISE EXCEPTION 'Nur die anfragende Person oder die Führungskraft plant die Übergabe' USING ERRCODE = '42501';
  END IF;

  v_tenant := public.get_user_primary_tenant_id(v_leave.user_id);
  IF _assigned_to IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.user_tenant_memberships m
    WHERE m.user_id = _assigned_to AND m.tenant_id = v_tenant AND m.is_active = true
  ) THEN
    RAISE EXCEPTION 'Verantwortliche Person gehört nicht zum Mandanten' USING ERRCODE = '22023';
  END IF;

  UPDATE public.vacation_checklist_responses
  SET assigned_to = _assigned_to, due_on = _due_on
  WHERE id = _item_id;

  RETURN jsonb_build_object('id', _item_id, 'assigned_to', _assigned_to, 'due_on', _due_on);
END;
$$;

-- Absenzen, für die die aufrufende Person Vertretung ist.
CREATE OR REPLACE FUNCTION public.leave_covered_absences()
RETURNS TABLE(
  leave_id uuid,
  user_id uuid,
  user_name text,
  start_date date,
  end_date date,
  status public.leave_status
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT lr.id, lr.user_id, p.display_name, lr.start_date, lr.end_date, lr.status
  FROM public.leave_requests lr
  LEFT JOIN public.profiles p ON p.user_id = lr.user_id
  WHERE lr.deputy_user_id = auth.uid()
    AND lr.status IN ('approved', 'cancel_requested')
    AND lr.end_date >= current_date - 30
  ORDER BY lr.start_date;
$$;

-- Rückkehr: offene Übergaben + Fristen, die während der Abwesenheit liefen.
CREATE OR REPLACE FUNCTION public.open_leave_return(_leave_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_leave public.leave_requests%ROWTYPE;
  v_tenant uuid;
  v_today date := (now() AT TIME ZONE 'Europe/Berlin')::date;
  v_open_items text;
  v_missed text;
  v_description text;
  v_task uuid;
  v_existing uuid;
  v_name text;
  v_open_count integer;
  v_missed_count integer;
BEGIN
  SELECT * INTO v_leave FROM public.leave_requests WHERE id = _leave_id;
  IF NOT FOUND OR auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Antrag nicht gefunden' USING ERRCODE = 'P0002';
  END IF;
  IF NOT (v_leave.user_id = auth.uid() OR public.is_admin_of(v_leave.user_id)) THEN
    RAISE EXCEPTION 'Nur die abwesende Person oder die Führungskraft startet den Rückkehr-Schritt' USING ERRCODE = '42501';
  END IF;
  IF v_leave.status NOT IN ('approved', 'cancel_requested') THEN
    RETURN jsonb_build_object('created', false, 'reason', 'status');
  END IF;

  SELECT task_id INTO v_existing FROM public.leave_return_tasks WHERE leave_request_id = v_leave.id;
  IF FOUND THEN
    RETURN jsonb_build_object('created', false, 'reason', 'exists', 'task_id', v_existing);
  END IF;

  IF v_leave.end_date >= v_today THEN
    RETURN jsonb_build_object('created', false, 'reason', 'not_ended');
  END IF;

  v_tenant := public.get_user_primary_tenant_id(v_leave.user_id);
  IF v_tenant IS NULL THEN
    RETURN jsonb_build_object('created', false, 'reason', 'no_tenant');
  END IF;

  SELECT count(*)::int INTO v_open_count
  FROM public.vacation_checklist_responses r
  WHERE r.leave_request_id = v_leave.id AND NOT r.completed;

  SELECT string_agg(
           '• ' || t.label
             || coalesce(' (fällig ' || to_char(r.due_on, 'DD.MM.YYYY') || ')', '')
             || coalesce(' – ' || p.display_name, ''),
           E'\n' ORDER BY t.sort_order, t.label)
  INTO v_open_items
  FROM public.vacation_checklist_responses r
  JOIN public.vacation_checklist_templates t ON t.id = r.checklist_item_id
  LEFT JOIN public.profiles p ON p.user_id = r.assigned_to
  WHERE r.leave_request_id = v_leave.id AND NOT r.completed;

  SELECT count(*)::int INTO v_missed_count
  FROM public.tasks tk
  WHERE tk.user_id = v_leave.user_id
    AND tk.tenant_id = v_tenant
    AND tk.status NOT IN ('done', 'cancelled')
    AND tk.due_date IS NOT NULL
    AND tk.due_date::date BETWEEN v_leave.start_date AND v_leave.end_date;

  SELECT string_agg(
           '• ' || tk.title || ' (fällig ' || to_char(tk.due_date, 'DD.MM.YYYY') || ')',
           E'\n' ORDER BY tk.due_date)
  INTO v_missed
  FROM public.tasks tk
  WHERE tk.user_id = v_leave.user_id
    AND tk.tenant_id = v_tenant
    AND tk.status NOT IN ('done', 'cancelled')
    AND tk.due_date IS NOT NULL
    AND tk.due_date::date BETWEEN v_leave.start_date AND v_leave.end_date;

  SELECT display_name INTO v_name FROM public.profiles WHERE user_id = v_leave.user_id LIMIT 1;

  v_description :=
    'Rückkehr nach Urlaub vom ' || to_char(v_leave.start_date, 'DD.MM.YYYY') ||
    ' bis ' || to_char(v_leave.end_date, 'DD.MM.YYYY') || '.' ||
    E'\n\nOffene Übergaben (' || v_open_count || '):\n' ||
    coalesce(v_open_items, '• keine') ||
    E'\n\nFristen während der Abwesenheit (' || v_missed_count || '):\n' ||
    coalesce(v_missed, '• keine');

  INSERT INTO public.tasks (
    user_id, tenant_id, title, description, priority, status, category,
    assigned_to, due_date, source_type, source_id, ball_owner, ball_assignee_id,
    next_action
  ) VALUES (
    v_leave.user_id, v_tenant, 'Rückkehr aus Urlaub prüfen', v_description,
    'high', 'todo', 'personal', coalesce(v_name, 'Mitarbeiter'),
    now(), 'leave_return', v_leave.id, 'office', v_leave.user_id,
    'Übergaben und Fristen prüfen'
  ) RETURNING id INTO v_task;

  INSERT INTO public.leave_return_tasks(leave_request_id, task_id, user_id, tenant_id)
  VALUES (v_leave.id, v_task, v_leave.user_id, v_tenant);

  RETURN jsonb_build_object(
    'created', true,
    'task_id', v_task,
    'open_items', v_open_count,
    'missed_deadlines', v_missed_count
  );
END;
$$;

-- Freigabe legt die Übergabe-Punkte an.
CREATE OR REPLACE FUNCTION public.decide_leave_request(
  _leave_id uuid,
  _decision text,
  _note text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_request public.leave_requests%ROWTYPE;
  v_status public.leave_status;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Anmeldung erforderlich' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_request FROM public.leave_requests WHERE id = _leave_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Antrag nicht gefunden' USING ERRCODE = 'P0002';
  END IF;

  IF NOT public.leave_request_decider_allowed(v_request) THEN
    RAISE EXCEPTION 'Keine Berechtigung für diesen Antrag' USING ERRCODE = '42501';
  END IF;

  IF v_request.status = 'pending' AND _decision IN ('approved', 'rejected') THEN
    v_status := _decision::public.leave_status;
  ELSIF v_request.status = 'cancel_requested' AND _decision IN ('cancelled', 'approved') THEN
    v_status := _decision::public.leave_status;
  ELSE
    RAISE EXCEPTION 'Entscheidung % ist bei Status % nicht zulässig', _decision, v_request.status
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.leave_requests
  SET status = v_status,
      decided_by = auth.uid(),
      decided_at = now(),
      decision_note = nullif(btrim(coalesce(_note, '')), '')
  WHERE id = _leave_id;

  IF v_status = 'approved' THEN
    PERFORM public.create_leave_handover_items(_leave_id);
  END IF;

  RETURN jsonb_build_object(
    'id', _leave_id,
    'status', v_status,
    'decided_by', auth.uid(),
    'decided_at', now(),
    'decision_note', nullif(btrim(coalesce(_note, '')), '')
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_leave_handover_items(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.leave_handover_items(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.complete_leave_handover_item(uuid, boolean, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.schedule_leave_handover_item(uuid, uuid, date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.leave_covered_absences() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.open_leave_return(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_leave_handover_items(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.leave_handover_items(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.complete_leave_handover_item(uuid, boolean, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.schedule_leave_handover_item(uuid, uuid, date) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.leave_covered_absences() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.open_leave_return(uuid) TO authenticated, service_role;
