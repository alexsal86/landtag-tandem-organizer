-- „Beim Abgeordneten“ umfasst neben wartenden Entscheidungen und Stafetten-Aufgaben
-- auch die Freigaben, die im Büro tatsächlich beim Abgeordneten liegen: Briefe,
-- Pressemitteilungen, Social-Media-Beiträge, Sitzungsprotokolle und vorgelegte
-- Terminbriefings, dazu entscheidungsreife Terminanfragen, die eigenen Urlaubs-,
-- Abwesenheits- und Stornierungsanträge sowie übergebene Handlungsschritte aus
-- Vorgängen und Mitarbeitergespräch-Anfragen der anfragenden Person.
-- Grundlage sind dieselben Zustände wie in der Unterschriftenmappe
-- (src/components/my-work/signatureFolderData.ts).
-- Ist zu einer Aufgabe oder einem Brief bereits eine offene Entscheidung beim
-- Abgeordneten sichtbar, erscheint nur diese Entscheidung – sonst stünde derselbe
-- Vorgang doppelt in der Kachel.
-- Erinnerungen an diese Handlungen liegen je Vorgang (nicht je Person) in einer
-- eigenen Tabelle: So sperrt dieselbe Zeile alle Mitarbeiter für 24 Stunden, und
-- die Kachel kann die letzte Erinnerung samt Absender anzeigen.
CREATE TABLE IF NOT EXISTS public.deputy_dashboard_item_nudges (
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  item_kind text NOT NULL,
  item_id uuid NOT NULL,
  nudged_at timestamptz NOT NULL DEFAULT now(),
  nudged_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  note text,
  nudge_count integer NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, item_kind, item_id),
  CONSTRAINT deputy_dashboard_item_nudges_note_check CHECK (char_length(note) <= 500)
);

ALTER TABLE public.deputy_dashboard_item_nudges ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Active tenant members view deputy dashboard item nudges"
  ON public.deputy_dashboard_item_nudges FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.user_tenant_memberships m
    WHERE m.tenant_id = deputy_dashboard_item_nudges.tenant_id
      AND m.user_id = auth.uid() AND m.is_active
  ));

GRANT SELECT ON TABLE public.deputy_dashboard_item_nudges TO authenticated;
GRANT ALL ON TABLE public.deputy_dashboard_item_nudges TO service_role;

ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.deputy_dashboard_item_nudges;

-- Benachrichtigungstyp für die Erinnerung; create_notification liefert nur aus,
-- wenn der Typ im Büro existiert.
INSERT INTO public.notification_types (tenant_id, name, label, description, category)
SELECT t.id, 'deputy_dashboard_nudge', 'Erinnerung an eine Handlung beim Abgeordneten',
  'Das Büro erinnert an eine Freigabe, ein Briefing, eine Terminanfrage oder einen Antrag, die beim Abgeordneten liegen.',
  'tasks'
FROM public.tenants t
WHERE NOT EXISTS (
  SELECT 1 FROM public.notification_types nt
  WHERE nt.tenant_id = t.id AND nt.name = 'deputy_dashboard_nudge'
);

-- Der bestehende Abgeordneten-Pfad bleibt unverändert: get_deputy_dashboard_decisions
-- liefert weiterhin ausschließlich Entscheidungen und behält `_decision_ids`.
-- Die Kachel „Beim Abgeordneten“ bekommt eine eigene Queue-Funktion, die
-- Entscheidungen und Aufgaben zusammenführt und die weiteren Handlungen ergänzt.

CREATE OR REPLACE FUNCTION public.get_deputy_dashboard_decisions(_tenant_id uuid, _decision_ids uuid[] DEFAULT NULL)
RETURNS TABLE(decision_id uuid, title text, nudged_at timestamptz, nudge_note text, nudged_by_name text, nudge_count integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT d.id,d.title,n.nudged_at,n.note,
    (SELECT p.display_name FROM public.profiles p WHERE p.user_id = n.nudged_by LIMIT 1),
    COALESCE(n.nudge_count, 0)
  FROM public.task_decisions d
  LEFT JOIN public.dashboard_decision_nudges n ON n.decision_id = d.id AND n.tenant_id = d.tenant_id
  WHERE auth.uid() IS NOT NULL AND d.tenant_id = _tenant_id AND d.status IN ('active','open')
    AND EXISTS (SELECT 1 FROM public.user_tenant_memberships m
      WHERE m.tenant_id = d.tenant_id AND m.user_id = auth.uid() AND m.is_active)
    AND public.user_can_access_task_decision(d.id, auth.uid())
    AND (_decision_ids IS NULL OR d.id = ANY(_decision_ids))
    AND EXISTS (
      SELECT 1 FROM public.task_decision_participants p
      JOIN public.user_tenant_memberships deputy ON deputy.user_id = p.user_id
        AND deputy.tenant_id = d.tenant_id AND deputy.is_active AND deputy.role = 'abgeordneter'
      WHERE p.decision_id = d.id AND p.user_id <> d.created_by
        AND NOT EXISTS (SELECT 1 FROM public.task_decision_responses r
          WHERE r.participant_id = p.id AND r.decision_id = d.id AND r.parent_response_id IS NULL)
    )
  ORDER BY d.response_deadline NULLS LAST,d.created_at,d.id;
$$;

REVOKE ALL ON FUNCTION public.get_deputy_dashboard_decisions(uuid, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_deputy_dashboard_decisions(uuid, uuid[]) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_deputy_dashboard_queue(_tenant_id uuid)
RETURNS TABLE(
  item_kind text,
  item_id uuid,
  decision_id uuid,
  task_id uuid,
  title text,
  detail text,
  due_at timestamptz,
  nudged_at timestamptz,
  nudge_note text,
  nudged_by_name text,
  nudge_count integer
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  WITH visible_member AS (
    SELECT 1
    FROM public.user_tenant_memberships m
    WHERE m.tenant_id = _tenant_id AND m.user_id = auth.uid() AND m.is_active
  ),
  -- Ein anderes aktives Abgeordnetenkonto: erst dann liegt etwas „beim Abgeordneten“
  -- und nicht nur bei der eigenen Person.
  other_deputy AS (
    SELECT 1
    FROM public.user_tenant_memberships m
    WHERE m.tenant_id = _tenant_id AND m.is_active AND m.role = 'abgeordneter'
      AND m.user_id <> auth.uid()
  ),
  -- Offene Entscheidungen, bei denen ein Abgeordneter ohne Antwort Teilnehmer ist.
  pending_deputy_decision AS (
    SELECT d.id, d.task_id, d.description
    FROM public.task_decisions d
    WHERE d.tenant_id = _tenant_id AND d.status IN ('active','open')
      AND EXISTS (
        SELECT 1
        FROM public.task_decision_participants p
        JOIN public.user_tenant_memberships deputy ON deputy.user_id = p.user_id
          AND deputy.tenant_id = d.tenant_id AND deputy.is_active AND deputy.role = 'abgeordneter'
        WHERE p.decision_id = d.id AND p.user_id <> d.created_by
          AND NOT EXISTS (
            SELECT 1 FROM public.task_decision_responses r
            WHERE r.participant_id = p.id AND r.decision_id = d.id AND r.parent_response_id IS NULL
          )
      )
  )
  SELECT 'decision'::text, d.id, d.id, NULL::uuid, d.title, NULL::text,
    d.response_deadline::timestamptz, n.nudged_at, n.note,
    (SELECT p.display_name FROM public.profiles p WHERE p.user_id = n.nudged_by LIMIT 1),
    COALESCE(n.nudge_count, 0)
  FROM public.task_decisions d
  JOIN pending_deputy_decision pending ON pending.id = d.id
  LEFT JOIN public.dashboard_decision_nudges n ON n.decision_id = d.id AND n.tenant_id = d.tenant_id
  WHERE auth.uid() IS NOT NULL
    AND EXISTS (SELECT 1 FROM visible_member)
    AND public.user_can_access_task_decision(d.id, auth.uid())
  UNION ALL
  -- Aufgaben, deren Ball beim Abgeordneten liegt. Eine verknüpfte offene
  -- Entscheidung übernimmt den Eintrag (siehe NOT EXISTS am Ende).
  SELECT 'task'::text, t.id, NULL::uuid, t.id, t.title, NULLIF(btrim(t.next_action), ''),
    COALESCE(t.next_action_due::timestamptz, t.due_date::timestamptz),
    t.nudged_at, t.nudge_note,
    (SELECT p.display_name FROM public.profiles p WHERE p.user_id = t.nudged_by LIMIT 1),
    COALESCE(t.nudge_count, 0)
  FROM public.tasks t
  WHERE auth.uid() IS NOT NULL
    AND t.tenant_id = _tenant_id
    AND EXISTS (SELECT 1 FROM visible_member)
    AND public.hr_task_visible(t.id)
    AND t.ball_owner = 'deputy'
    AND coalesce(t.status, '') NOT IN ('completed','cancelled','archived')
    -- Der eigene Ball ist nichts, worauf man den Abgeordneten anstupsen müsste.
    AND (t.ball_assignee_id IS NULL OR t.ball_assignee_id <> auth.uid())
    -- Wiedervorlagen sind noch nicht am Zug.
    AND (t.stafette_resume_on IS NULL OR t.stafette_resume_on <= (now() AT TIME ZONE 'Europe/Berlin')::date)
    -- Nur eine für das Konto sichtbare Entscheidung ersetzt die Aufgabe;
    -- sonst bliebe der Vorgang ganz unsichtbar.
    AND NOT EXISTS (
      SELECT 1 FROM pending_deputy_decision linked
      WHERE linked.task_id = t.id
        AND public.user_can_access_task_decision(linked.id, auth.uid())
    )
    -- Ein bevorstehendes Briefing zur Freigabe erscheint mit seinem Termin
    -- (siehe unten) statt als bloße Aufgabe „Briefing freigeben“.
    AND NOT EXISTS (
      SELECT 1 FROM public.appointments a
      WHERE a.briefing_task_id = t.id
        AND a.tenant_id = t.tenant_id
        AND a.briefing_status = 'in_review'
        AND a.start_time > now()
        AND coalesce(a.status, '') NOT IN ('cancelled','canceled')
        AND EXISTS (SELECT 1 FROM other_deputy)
    )
  UNION ALL
  -- Briefe, die einem anderen aktiven Abgeordneten zur Freigabe vorliegen.
  -- Ein Brief mit offener Freigabe-Entscheidung erscheint über die Entscheidung.
  SELECT 'letter'::text, l.id, NULL::uuid, NULL::uuid,
    coalesce(nullif(btrim(l.subject), ''), l.title),
    'Brief · wartet auf Freigabe'::text,
    NULL::timestamptz, nudge.nudged_at, nudge.note,
    (SELECT p.display_name FROM public.profiles p WHERE p.user_id = nudge.nudged_by LIMIT 1),
    COALESCE(nudge.nudge_count, 0)
  FROM public.letters l
  LEFT JOIN public.deputy_dashboard_item_nudges nudge
    ON nudge.tenant_id = l.tenant_id AND nudge.item_kind = 'letter' AND nudge.item_id = l.id
  WHERE auth.uid() IS NOT NULL
    AND l.tenant_id = _tenant_id
    AND EXISTS (SELECT 1 FROM visible_member)
    AND EXISTS (SELECT 1 FROM other_deputy)
    AND l.status = 'pending_approval'
    AND (
      -- Direkt einem anderen Abgeordneten zur Freigabe zugewiesen …
      (
        l.submitted_to_user IS NOT NULL
        AND l.submitted_to_user <> auth.uid()
        AND EXISTS (
          SELECT 1 FROM public.user_tenant_memberships d
          WHERE d.tenant_id = l.tenant_id AND d.user_id = l.submitted_to_user
            AND d.is_active AND d.role = 'abgeordneter'
        )
      )
      -- … oder über eine offene Brief-Freigabe an einen Abgeordneten geknüpft,
      -- wie sie die Unterschriftenmappe ebenfalls zeigt.
      OR EXISTS (
        SELECT 1
        FROM public.task_decisions d
        JOIN public.task_decision_participants p ON p.decision_id = d.id
        JOIN public.user_tenant_memberships dp ON dp.user_id = p.user_id
          AND dp.tenant_id = d.tenant_id AND dp.is_active AND dp.role = 'abgeordneter'
        WHERE d.tenant_id = l.tenant_id AND d.status IN ('active','open')
          AND p.user_id <> auth.uid()
          AND d.description LIKE '%letter_approval_letter_id:' || l.id::text || '%'
      )
    )
    AND NOT EXISTS (
      SELECT 1 FROM pending_deputy_decision linked
      WHERE linked.task_id IS NULL
        AND public.user_can_access_task_decision(linked.id, auth.uid())
        AND linked.description LIKE '%letter_approval_letter_id:' || l.id::text || '%'
    )
  UNION ALL
  -- Pressemitteilungen warten ohne feste Person auf die Freigabe im Büro.
  SELECT 'press'::text, pr.id, NULL::uuid, NULL::uuid, pr.title,
    'Pressemitteilung · wartet auf Freigabe'::text,
    NULL::timestamptz, nudge.nudged_at, nudge.note,
    (SELECT p.display_name FROM public.profiles p WHERE p.user_id = nudge.nudged_by LIMIT 1),
    COALESCE(nudge.nudge_count, 0)
  FROM public.press_releases pr
  LEFT JOIN public.deputy_dashboard_item_nudges nudge
    ON nudge.tenant_id = pr.tenant_id AND nudge.item_kind = 'press' AND nudge.item_id = pr.id
  WHERE auth.uid() IS NOT NULL
    AND pr.tenant_id = _tenant_id
    AND EXISTS (SELECT 1 FROM visible_member)
    AND EXISTS (SELECT 1 FROM other_deputy)
    AND pr.status = 'pending_approval'
  UNION ALL
  -- Social-Media-Beiträge; der geplante Veröffentlichungstermin bleibt als Bezug sichtbar.
  SELECT 'social'::text, sc.id, NULL::uuid, NULL::uuid,
    coalesce(nullif(btrim(topic.topic), ''), nullif(btrim(sc.core_message), ''), 'Social-Media-Beitrag'),
    'Social-Media-Beitrag · wartet auf Freigabe'::text,
    sc.scheduled_for::timestamptz, nudge.nudged_at, nudge.note,
    (SELECT p.display_name FROM public.profiles p WHERE p.user_id = nudge.nudged_by LIMIT 1),
    COALESCE(nudge.nudge_count, 0)
  FROM public.social_content_items sc
  LEFT JOIN public.topic_backlog topic ON topic.id = sc.topic_backlog_id
  LEFT JOIN public.deputy_dashboard_item_nudges nudge
    ON nudge.tenant_id = sc.tenant_id AND nudge.item_kind = 'social' AND nudge.item_id = sc.id
  WHERE auth.uid() IS NOT NULL
    AND sc.tenant_id = _tenant_id
    AND EXISTS (SELECT 1 FROM visible_member)
    AND EXISTS (SELECT 1 FROM other_deputy)
    AND sc.approval_state = 'pending_approval'
    AND coalesce(sc.workflow_status, '') <> 'published'
  UNION ALL
  -- Sitzungsprotokolle abgeschlossener Sitzungen ohne Freigabe.
  SELECT 'protocol'::text, mt.id, NULL::uuid, NULL::uuid, mt.title,
    'Sitzungsprotokoll · wartet auf Freigabe'::text,
    NULL::timestamptz, nudge.nudged_at, nudge.note,
    (SELECT p.display_name FROM public.profiles p WHERE p.user_id = nudge.nudged_by LIMIT 1),
    COALESCE(nudge.nudge_count, 0)
  FROM public.meeting_protocol_details mp
  JOIN public.meetings mt ON mt.id = mp.meeting_id
  LEFT JOIN public.deputy_dashboard_item_nudges nudge
    ON nudge.tenant_id = mt.tenant_id AND nudge.item_kind = 'protocol' AND nudge.item_id = mt.id
  WHERE auth.uid() IS NOT NULL
    AND mt.tenant_id = _tenant_id
    AND EXISTS (SELECT 1 FROM visible_member)
    AND EXISTS (SELECT 1 FROM other_deputy)
    AND mt.status = 'archived'
    AND mp.approved_at IS NULL
  UNION ALL
  -- Zur Freigabe vorgelegte Terminbriefings. Maßgeblich ist der bevorstehende
  -- Termin: vergangene Termine verlangen keine Handlung mehr (needsBriefingApproval).
  SELECT 'briefing'::text, a.id, NULL::uuid, NULL::uuid, a.title,
    'Briefing zur Freigabe · wartet auf Abgeordnete/n'::text,
    a.start_time, nudge.nudged_at, nudge.note,
    (SELECT p.display_name FROM public.profiles p WHERE p.user_id = nudge.nudged_by LIMIT 1),
    COALESCE(nudge.nudge_count, 0)
  FROM public.appointments a
  LEFT JOIN public.deputy_dashboard_item_nudges nudge
    ON nudge.tenant_id = a.tenant_id AND nudge.item_kind = 'briefing' AND nudge.item_id = a.id
  WHERE auth.uid() IS NOT NULL
    AND a.tenant_id = _tenant_id
    AND EXISTS (SELECT 1 FROM visible_member)
    AND EXISTS (SELECT 1 FROM other_deputy)
    AND a.briefing_status = 'in_review'
    AND a.start_time > now()
    AND coalesce(a.status, '') NOT IN ('cancelled','canceled')
  UNION ALL
  -- Entscheidungsreife Terminanfragen: Das Büro hat eine Empfehlung vorbereitet
  -- (Zusage, Absage, Vertretung) und die Anfrage ist offen, also beim Abgeordneten
  -- zur Entscheidung. Ohne Empfehlung muss das Büro erst vorbereiten; „Rückfrage
  -- nötig“ ist noch nicht entscheidungsreif – beides erscheint nicht.
  SELECT 'appointment_request'::text, req.id, NULL::uuid, NULL::uuid, req.title,
    concat_ws(' · ',
      CASE req.recommendation
        WHEN 'accept' THEN 'Zusage empfohlen'
        WHEN 'decline' THEN 'Absage empfohlen'
        WHEN 'delegate' THEN 'Vertretung schicken'
      END,
      CASE WHEN nullif(btrim(req.requester), '') IS NOT NULL
        THEN 'Anfrage von ' || btrim(req.requester) END),
    (req.requested_date + COALESCE(req.requested_time, time '09:00')) AT TIME ZONE 'Europe/Berlin',
    nudge.nudged_at, nudge.note,
    (SELECT p.display_name FROM public.profiles p WHERE p.user_id = nudge.nudged_by LIMIT 1),
    COALESCE(nudge.nudge_count, 0)
  FROM public.appointment_requests req
  LEFT JOIN public.deputy_dashboard_item_nudges nudge
    ON nudge.tenant_id = req.tenant_id AND nudge.item_kind = 'appointment_request' AND nudge.item_id = req.id
  WHERE auth.uid() IS NOT NULL
    AND req.tenant_id = _tenant_id
    AND EXISTS (SELECT 1 FROM visible_member)
    AND EXISTS (SELECT 1 FROM other_deputy)
    AND req.status = 'open'
    AND req.recommendation IN ('accept','decline','delegate')
  UNION ALL
  -- Eigene Urlaubs-, Abwesenheits- und Stornierungsanträge, die noch beim
  -- Abgeordneten zur Entscheidung liegen (Freigabe-Oberfläche: Rolle Abgeordneter).
  -- Fremde Anträge bleiben bewusst außen vor: Sie sind vertraulich und erscheinen
  -- nur dort, wo `is_admin_of` sie ohnehin zeigt (Mitarbeiterverwaltung, „Heute zuerst“).
  SELECT 'leave'::text, lr.id, NULL::uuid, NULL::uuid,
    concat(
      CASE lr.type
        WHEN 'vacation' THEN 'Urlaubsantrag'
        WHEN 'sick' THEN 'Krankmeldung'
        WHEN 'medical' THEN 'Arzttermin'
        WHEN 'overtime_reduction' THEN 'Überstundenabbau'
        ELSE 'Abwesenheitsantrag'
      END,
      ' ', to_char(lr.start_date, 'DD.MM.'),
      CASE
        WHEN lr.end_date = lr.start_date THEN ''
        WHEN date_trunc('year', lr.start_date) <> date_trunc('year', lr.end_date)
          THEN to_char(lr.start_date, 'YYYY') || '–' || to_char(lr.end_date, 'DD.MM.YYYY')
        ELSE '–' || to_char(lr.end_date, 'DD.MM.')
      END
    ),
    CASE lr.status
      WHEN 'cancel_requested' THEN 'Stornierung beantragt'::text
      ELSE 'Wartet auf Freigabe'::text
    END,
    (lr.start_date::timestamp AT TIME ZONE 'Europe/Berlin'),
    nudge.nudged_at, nudge.note,
    (SELECT p.display_name FROM public.profiles p WHERE p.user_id = nudge.nudged_by LIMIT 1),
    COALESCE(nudge.nudge_count, 0)
  FROM public.leave_requests lr
  LEFT JOIN public.deputy_dashboard_item_nudges nudge
    ON nudge.tenant_id = _tenant_id AND nudge.item_kind = 'leave' AND nudge.item_id = lr.id
  WHERE auth.uid() IS NOT NULL
    AND lr.user_id = auth.uid()
    AND lr.status IN ('pending','cancel_requested')
    AND EXISTS (SELECT 1 FROM visible_member)
    AND EXISTS (SELECT 1 FROM other_deputy)
    -- leave_requests tragen keine Tenant-ID; die Zugehörigkeit kommt über das Konto.
    AND EXISTS (
      SELECT 1 FROM public.user_tenant_memberships lm
      WHERE lm.user_id = lr.user_id AND lm.tenant_id = _tenant_id AND lm.is_active
    )
  UNION ALL
  -- Eigene Vorgänge, deren nächster Schritt einem anderen Abgeordneten übergeben
  -- wurde. Der Ball bleibt beim Büro, die Handlung liegt bei der zugewiesenen
  -- Person. Wiedervorlagen erscheinen erst zu ihrer Frist, und eine bereits
  -- sichtbare Aufgabe desselben Vorgangs übernimmt den Eintrag.
  SELECT 'case_item'::text, ci.id, NULL::uuid, NULL::uuid,
    coalesce(nullif(btrim(ci.subject), ''), 'Vorgang'),
    COALESCE(NULLIF(btrim(ci.next_action_label), ''), 'Nächster Schritt beim Abgeordneten'),
    COALESCE(ci.next_action_due_at, ci.due_at),
    nudge.nudged_at, nudge.note,
    (SELECT p.display_name FROM public.profiles p WHERE p.user_id = nudge.nudged_by LIMIT 1),
    COALESCE(nudge.nudge_count, 0)
  FROM public.case_items ci
  LEFT JOIN public.deputy_dashboard_item_nudges nudge
    ON nudge.tenant_id = ci.tenant_id AND nudge.item_kind = 'case_item' AND nudge.item_id = ci.id
  WHERE auth.uid() IS NOT NULL
    AND ci.tenant_id = _tenant_id
    AND EXISTS (SELECT 1 FROM visible_member)
    AND EXISTS (SELECT 1 FROM other_deputy)
    -- Dieselbe Grenze wie die Datenbankpolitik: keine fremden vertraulichen Vorgänge.
    AND public.user_can_access_case_item(auth.uid(), ci.id)
    AND ci.status NOT IN ('erledigt','archiviert')
    AND ci.next_action_assignee_id IS NOT NULL
    AND ci.next_action_assignee_id <> auth.uid()
    AND nullif(btrim(ci.next_action_label), '') IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM public.user_tenant_memberships d
      WHERE d.tenant_id = ci.tenant_id AND d.user_id = ci.next_action_assignee_id
        AND d.is_active AND d.role = 'abgeordneter'
    )
    -- Wiedervorlage: Frist nach heute.
    AND (ci.next_action_due_at IS NULL
      OR (ci.next_action_due_at AT TIME ZONE 'Europe/Berlin')::date <= (now() AT TIME ZONE 'Europe/Berlin')::date)
    AND NOT EXISTS (
      SELECT 1 FROM public.tasks t
      WHERE t.tenant_id = ci.tenant_id AND t.source_type = 'case_item' AND t.source_id = ci.id
        AND t.ball_owner = 'deputy'
        AND coalesce(t.status, '') NOT IN ('completed','cancelled','archived')
        AND public.hr_task_visible(t.id)
    )
  UNION ALL
  -- Eigene Gesprächsanfragen, die noch keine Antwort oder Terminabstimmung haben.
  -- Die Mitarbeiterverwaltung beantwortet sie in der Rolle Abgeordneter.
  SELECT 'employee_meeting_request'::text, req.id, NULL::uuid, NULL::uuid,
    'Gesprächsanfrage'::text,
    CASE req.urgency
      WHEN 'high' THEN 'Dringend · wartet auf Terminabstimmung'::text
      ELSE 'Wartet auf Terminabstimmung'::text
    END,
    req.requested_at,
    nudge.nudged_at, nudge.note,
    (SELECT p.display_name FROM public.profiles p WHERE p.user_id = nudge.nudged_by LIMIT 1),
    COALESCE(nudge.nudge_count, 0)
  FROM public.employee_meeting_requests req
  LEFT JOIN public.deputy_dashboard_item_nudges nudge
    ON nudge.tenant_id = req.tenant_id AND nudge.item_kind = 'employee_meeting_request' AND nudge.item_id = req.id
  WHERE auth.uid() IS NOT NULL
    AND req.tenant_id = _tenant_id
    AND req.employee_id = auth.uid()
    AND req.status = 'pending'
    AND req.scheduled_meeting_id IS NULL
    AND EXISTS (SELECT 1 FROM visible_member)
    AND EXISTS (SELECT 1 FROM other_deputy)
  ORDER BY 7 NULLS LAST, 5, 1;
$$;

REVOKE ALL ON FUNCTION public.get_deputy_dashboard_queue(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_deputy_dashboard_queue(uuid) TO authenticated, service_role;

-- Erinnerung an eine Handlung, die in der Kachel „Beim Abgeordneten“ steht.
-- Die 24-Stunden-Sperre gilt je Vorgang: Ein zweiter Mitarbeiter kann innerhalb
-- des Zeitraums nicht erneut erinnern. Der Eintrag muss gerade tatsächlich in der
-- Kachel stehen (dieselben Regeln wie oben), damit nichts veraltet angestupst wird.
CREATE OR REPLACE FUNCTION public.nudge_deputy_dashboard_item(
  _tenant_id uuid,
  _item_kind text,
  _item_id uuid,
  _note text DEFAULT NULL
) RETURNS timestamptz
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  sent_at timestamptz := now();
  item_title text;
  sender_name text;
  stored_at timestamptz;
  recipient record;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Bitte anmelden.' USING ERRCODE = '42501'; END IF;
  IF char_length(COALESCE(_note, '')) > 500 THEN RAISE EXCEPTION 'Der Hinweis darf höchstens 500 Zeichen enthalten.'; END IF;
  IF _item_kind NOT IN ('letter','press','social','protocol','briefing','appointment_request','leave','case_item','employee_meeting_request') THEN
    RAISE EXCEPTION 'Diese Handlung lässt sich nicht über die Kachel anstupsen.' USING ERRCODE = '22023';
  END IF;
  IF NOT public.has_active_tenant_role(auth.uid(), _tenant_id, ARRAY['mitarbeiter','bueroleitung','praktikant']) THEN
    RAISE EXCEPTION 'Keine Berechtigung zum Anstupsen.' USING ERRCODE = '42501';
  END IF;

  SELECT q.title INTO item_title
  FROM public.get_deputy_dashboard_queue(_tenant_id) q
  WHERE q.item_kind = _item_kind AND q.item_id = _item_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Diese Handlung liegt nicht mehr beim Abgeordneten.'; END IF;

  INSERT INTO public.deputy_dashboard_item_nudges(tenant_id, item_kind, item_id, nudged_at, nudged_by, note, nudge_count)
  VALUES (_tenant_id, _item_kind, _item_id, sent_at, auth.uid(), NULLIF(btrim(_note), ''), 1)
  ON CONFLICT (tenant_id, item_kind, item_id) DO UPDATE
    SET nudged_at = EXCLUDED.nudged_at, nudged_by = EXCLUDED.nudged_by,
      note = EXCLUDED.note, nudge_count = public.deputy_dashboard_item_nudges.nudge_count + 1
    WHERE public.deputy_dashboard_item_nudges.nudged_at <= sent_at - interval '24 hours'
  RETURNING nudged_at INTO stored_at;
  IF stored_at IS NULL THEN
    RAISE EXCEPTION 'Diese Handlung wurde bereits innerhalb der letzten 24 Stunden angestupst.';
  END IF;

  -- Büros, die nach dieser Migration entstehen, erhalten den Typ beim ersten Anstupsen.
  IF NOT EXISTS (
    SELECT 1 FROM public.notification_types
    WHERE tenant_id = _tenant_id AND name = 'deputy_dashboard_nudge'
  ) THEN
    INSERT INTO public.notification_types (tenant_id, name, label, description, category)
    VALUES (_tenant_id, 'deputy_dashboard_nudge', 'Erinnerung an eine Handlung beim Abgeordneten',
      'Das Büro erinnert an eine Freigabe, ein Briefing, eine Terminanfrage oder einen Antrag, die beim Abgeordneten liegen.',
      'tasks');
  END IF;

  SELECT display_name INTO sender_name FROM public.profiles WHERE user_id = auth.uid() LIMIT 1;
  FOR recipient IN
    SELECT DISTINCT m.user_id
    FROM public.user_tenant_memberships m
    WHERE m.tenant_id = _tenant_id AND m.is_active AND m.role = 'abgeordneter'
      AND m.user_id <> auth.uid()
  LOOP
    PERFORM public.create_notification(
      recipient.user_id,
      'deputy_dashboard_nudge',
      'Angestupst: ' || COALESCE(item_title, 'Handlung beim Abgeordneten'),
      COALESCE(sender_name, 'Das Büro') || ' erinnert an deine Handlung.'
        || COALESCE(' ' || NULLIF(btrim(_note), ''), ''),
      jsonb_build_object('item_kind', _item_kind, 'item_id', _item_id, 'nudge', true, 'nudged_at', sent_at),
      'high',
      _tenant_id
    );
  END LOOP;
  RETURN sent_at;
END $$;

REVOKE ALL ON FUNCTION public.nudge_deputy_dashboard_item(uuid, text, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.nudge_deputy_dashboard_item(uuid, text, uuid, text) TO authenticated, service_role;
