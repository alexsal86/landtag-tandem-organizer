-- Urlaubsentscheidung serverseitig: decided_by/decided_at, ein Trigger mit
-- Mandantenfilter, Benachrichtigungen an Mitarbeiter und Vertretung.
--
-- Bisher setzte der Browser `leave_requests.status` direkt, es gab keinen
-- Entscheidungsnachweis, und zwei Trigger auf INSERT adressierten einmal den
-- `admin_id` und einmal alle Rollen `abgeordneter`/`bueroleitung` der ganzen
-- Installation (`user_roles` trägt keine Tenant-ID). Anträge ohne `admin_id`
-- wurden still verworfen.
--
-- Jetzt gilt:
--   * Entscheidungen laufen ausschließlich über `decide_leave_request`; eigene
--     Stornierungen über `request_leave_cancellation`. Der direkte Schreibzugriff
--     auf `status`, `decided_by`, `decided_at` und `decision_note` ist entzogen.
--   * Ein Trigger benachrichtigt INSERT und Statuswechsel, immer innerhalb des
--     Mandanten der anfragenden Person. Ohne `admin_id` gehen Antrag und
--     Stornierungsanfrage an die Abgeordneten und die Büroleitung des Mandanten,
--     die den Antrag auch entscheiden dürfen.

ALTER TABLE public.leave_requests
  ADD COLUMN IF NOT EXISTS decided_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS decided_at timestamptz,
  ADD COLUMN IF NOT EXISTS decision_note text;

CREATE OR REPLACE FUNCTION public.leave_request_decider_allowed(_request public.leave_requests)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT auth.uid() IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.user_tenant_memberships m
      WHERE m.user_id = auth.uid()
        AND m.is_active = true
        AND m.tenant_id = public.get_user_primary_tenant_id(_request.user_id)
    )
    AND (
      public.is_admin_of(_request.user_id)
      OR (
        -- Ohne aktive Führungskraft im Mandanten übernimmt die Mandantenleitung.
        NOT EXISTS (
          SELECT 1
          FROM public.employee_settings es
          JOIN public.user_tenant_memberships admin_membership
            ON admin_membership.user_id = es.admin_id
           AND admin_membership.tenant_id = public.get_user_primary_tenant_id(_request.user_id)
           AND admin_membership.is_active = true
          WHERE es.user_id = _request.user_id
            AND es.admin_id IS NOT NULL
        )
        AND EXISTS (
          SELECT 1 FROM public.user_roles ur
          WHERE ur.user_id = auth.uid() AND ur.role IN ('abgeordneter', 'bueroleitung')
        )
      )
    );
$$;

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
    -- `cancelled` genehmigt die Stornierung, `approved` lehnt sie ab.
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

  RETURN jsonb_build_object(
    'id', _leave_id,
    'status', v_status,
    'decided_by', auth.uid(),
    'decided_at', now(),
    'decision_note', nullif(btrim(coalesce(_note, '')), '')
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.request_leave_cancellation(_leave_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_request public.leave_requests%ROWTYPE;
  v_status public.leave_status;
  v_note text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Anmeldung erforderlich' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_request FROM public.leave_requests WHERE id = _leave_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Antrag nicht gefunden' USING ERRCODE = 'P0002';
  END IF;

  IF v_request.user_id <> auth.uid() THEN
    RAISE EXCEPTION 'Nur die anfragende Person kann stornieren' USING ERRCODE = '42501';
  END IF;

  IF v_request.status = 'pending' THEN
    -- Ein noch nicht entschiedener Antrag wird unmittelbar zurückgezogen.
    v_status := 'cancelled';
    v_note := 'Selbst zurückgezogen';
  ELSIF v_request.status = 'approved' THEN
    -- Genehmigter Urlaub bleibt bis zur Entscheidung eine Abwesenheit.
    v_status := 'cancel_requested';
    v_note := NULL;
  ELSE
    RAISE EXCEPTION 'Antrag im Status % ist nicht mehr stornierbar', v_request.status
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.leave_requests
  SET status = v_status,
      decided_by = CASE WHEN v_status = 'cancelled' THEN auth.uid() ELSE NULL END,
      decided_at = CASE WHEN v_status = 'cancelled' THEN now() ELSE NULL END,
      decision_note = v_note
  WHERE id = _leave_id;

  RETURN jsonb_build_object('id', _leave_id, 'status', v_status);
END;
$$;

REVOKE ALL ON FUNCTION public.leave_request_decider_allowed(public.leave_requests) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.decide_leave_request(uuid, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.request_leave_cancellation(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.leave_request_decider_allowed(public.leave_requests) TO service_role;
GRANT EXECUTE ON FUNCTION public.decide_leave_request(uuid, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.request_leave_cancellation(uuid) TO authenticated, service_role;

-- Statuswechsel nur noch über die RPCs: Spaltenrechte statt Tabellenrecht.
REVOKE UPDATE ON public.leave_requests FROM authenticated, anon;
GRANT UPDATE (
  type, start_date, end_date, reason, medical_reason,
  start_time, end_time, minutes_counted, deputy_user_id
) ON public.leave_requests TO authenticated;

-- Ein Trigger statt zweier global adressierter.
DROP TRIGGER IF EXISTS leave_request_notification_trigger ON public.leave_requests;
DROP TRIGGER IF EXISTS trigger_leave_request_notifications ON public.leave_requests;
DROP FUNCTION IF EXISTS public.notify_on_leave_request();
DROP FUNCTION IF EXISTS public.handle_leave_request_notifications();

CREATE OR REPLACE FUNCTION public.notify_leave_request_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_tenant uuid;
  v_requester text;
  v_admin uuid;
  v_type text;
  v_recipients uuid[];
  v_recipient uuid;
  v_deputy uuid := NEW.deputy_user_id;
  v_range text;
  v_note text;
BEGIN
  v_tenant := public.get_user_primary_tenant_id(NEW.user_id);
  IF v_tenant IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT display_name INTO v_requester FROM public.profiles WHERE user_id = NEW.user_id LIMIT 1;
  v_requester := coalesce(v_requester, 'Ein Mitarbeiter');
  SELECT es.admin_id INTO v_admin FROM public.employee_settings es WHERE es.user_id = NEW.user_id;
  -- Eine Führungskraft, die nicht (mehr) aktives Mitglied des Mandanten ist, zählt
  -- wie keine Zuordnung: sonst hinge der Antrag ohne Empfänger fest.
  IF v_admin IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.user_tenant_memberships m
    WHERE m.user_id = v_admin AND m.tenant_id = v_tenant AND m.is_active = true
  ) THEN
    v_admin := NULL;
  END IF;
  v_range := to_char(NEW.start_date, 'DD.MM.YYYY') || ' bis ' || to_char(NEW.end_date, 'DD.MM.YYYY');
  v_note := nullif(btrim(coalesce(NEW.decision_note, '')), '');

  -- Meldungstypen je Mandant sicherstellen (create_notification liefert sonst NULL).
  INSERT INTO public.notification_types (tenant_id, name, label, category)
  SELECT v_tenant, t.name, t.label, 'team'
  FROM (VALUES
    ('vacation_request', 'Urlaubsantrag'),
    ('leave_request_approved', 'Abwesenheit genehmigt'),
    ('leave_request_rejected', 'Abwesenheit abgelehnt'),
    ('leave_request_cancelled', 'Abwesenheit storniert'),
    ('leave_request_cancellation_requested', 'Stornierung beantragt')
  ) AS t(name, label)
  WHERE NOT EXISTS (
    SELECT 1 FROM public.notification_types nt
    WHERE nt.tenant_id = v_tenant AND nt.name = t.name
  );

  -- Zuständige im Mandanten: hinterlegte Führungskraft, sonst Abgeordnete und
  -- Büroleitung. Nie die anfragende Person selbst.
  IF v_admin IS NOT NULL THEN
    v_recipients := ARRAY[v_admin];
  ELSE
    SELECT array_agg(DISTINCT m.user_id) INTO v_recipients
    FROM public.user_tenant_memberships m
    JOIN public.user_roles ur ON ur.user_id = m.user_id
    WHERE m.tenant_id = v_tenant
      AND m.is_active = true
      AND ur.role IN ('abgeordneter', 'bueroleitung')
      AND m.user_id <> NEW.user_id;
  END IF;
  v_recipients := coalesce(v_recipients, '{}'::uuid[]);

  IF TG_OP = 'INSERT' THEN
    IF NEW.status = 'pending' THEN
      FOREACH v_recipient IN ARRAY v_recipients LOOP
        PERFORM public.create_notification(
          v_recipient, 'vacation_request',
          'Urlaubsantrag von ' || v_requester,
          v_requester || ' hat einen Antrag (' || NEW.type::text || ') vom ' || v_range || ' eingereicht.',
          jsonb_build_object('leave_request_id', NEW.id, 'requester_id', NEW.user_id,
            'leave_type', NEW.type, 'unassigned', v_admin IS NULL),
          'high', v_tenant
        );
      END LOOP;
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NEW;
  END IF;

  IF NEW.status = 'cancel_requested' THEN
    FOREACH v_recipient IN ARRAY v_recipients LOOP
      PERFORM public.create_notification(
        v_recipient, 'leave_request_cancellation_requested',
        'Stornierung beantragt: ' || v_requester,
        v_requester || ' möchte den Urlaub vom ' || v_range || ' stornieren.',
        jsonb_build_object('leave_request_id', NEW.id, 'requester_id', NEW.user_id,
          'leave_type', NEW.type, 'unassigned', v_admin IS NULL),
        'high', v_tenant
      );
    END LOOP;
    RETURN NEW;
  END IF;

  IF NEW.status IN ('approved', 'cancelled', 'rejected') THEN
    v_type := CASE NEW.status
      WHEN 'approved' THEN 'leave_request_approved'
      WHEN 'cancelled' THEN 'leave_request_cancelled'
      ELSE 'leave_request_rejected'
    END;
    -- Beim Selbst-Zurückziehen (pending -> cancelled durch die anfragende Person)
    -- wird nur die Vertretung informiert, nicht die Person über ihre eigene Aktion.
    IF NEW.status = 'cancelled' AND NEW.decided_by = NEW.user_id THEN
      v_recipients := '{}'::uuid[];
    ELSE
      v_recipients := ARRAY[NEW.user_id];
    END IF;
    IF v_deputy IS NOT NULL AND v_deputy <> NEW.user_id THEN
      v_recipients := v_recipients || v_deputy;
    END IF;

    FOREACH v_recipient IN ARRAY v_recipients LOOP
      PERFORM public.create_notification(
        v_recipient, v_type,
        CASE NEW.status
          WHEN 'approved' THEN 'Abwesenheit genehmigt'
          WHEN 'cancelled' THEN 'Abwesenheit storniert'
          ELSE 'Abwesenheit abgelehnt'
        END,
        CASE NEW.status
          WHEN 'approved' THEN
            CASE WHEN OLD.status = 'cancel_requested'
              THEN 'Die Stornierung wurde abgelehnt; der Urlaub vom ' || v_range || ' bleibt bestehen.'
              ELSE 'Der Antrag vom ' || v_range || ' wurde genehmigt.'
            END
          WHEN 'cancelled' THEN
            CASE WHEN OLD.status = 'cancel_requested'
              THEN 'Die Stornierung des Urlaubs vom ' || v_range || ' wurde genehmigt.'
              ELSE 'Der Antrag vom ' || v_range || ' wurde zurückgezogen.'
            END
          ELSE 'Der Antrag vom ' || v_range || ' wurde abgelehnt.'
        END || coalesce(' Begründung: ' || v_note, ''),
        jsonb_build_object('leave_request_id', NEW.id, 'requester_id', NEW.user_id,
          'leave_type', NEW.type, 'decided_by', NEW.decided_by),
        'high', v_tenant
      );
    END LOOP;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER leave_request_notify
AFTER INSERT OR UPDATE OF status ON public.leave_requests
FOR EACH ROW EXECUTE FUNCTION public.notify_leave_request_changes();
