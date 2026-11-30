-- lovable-cron-fallback-reviewed: unchanged repo migration; job only scheduled when revocation secret is configured, retries failed homeserver calls
ALTER TABLE public.user_sessions ADD COLUMN IF NOT EXISTS session_id text;
ALTER TABLE public.user_sessions ADD COLUMN IF NOT EXISTS device_id text;
COMMENT ON COLUMN public.user_sessions.session_id IS 'Supabase-Sitzungskennung aus dem Zugriffstoken; eine Zeile je Anmeldung. NULL bei Altbeständen.';
COMMENT ON COLUMN public.user_sessions.device_id IS 'Zufällige Kennung des Browserprofils zur Wiedererkennung; kein Geheimnis, bleibt nach der Abmeldung erhalten.';
COMMENT ON COLUMN public.user_sessions.is_current IS 'Gilt nur für die Zeile der gerade laufenden Sitzung dieses Browsers; andere Geräte bleiben unberührt.';
COMMENT ON COLUMN public.user_sessions.device_info IS 'Anzeige (User-Agent), keine Gerätekennung – nicht zum Zuordnen oder Löschen verwenden.';
CREATE UNIQUE INDEX IF NOT EXISTS user_sessions_user_session_id_key ON public.user_sessions (user_id, session_id) WHERE session_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_user_sessions_user_id_device_id ON public.user_sessions (user_id, device_id);

DROP POLICY IF EXISTS "Users can view their own Matrix credentials" ON public.matrix_credentials;
CREATE POLICY "Users can view their own Matrix credentials" ON public.matrix_credentials FOR SELECT
  USING (user_id = auth.uid() AND public.user_belongs_to_tenant(tenant_id));
DROP POLICY IF EXISTS "Users can insert their own Matrix credentials" ON public.matrix_credentials;
CREATE POLICY "Users can insert their own Matrix credentials" ON public.matrix_credentials FOR INSERT
  WITH CHECK (user_id = auth.uid() AND public.user_belongs_to_tenant(tenant_id));
DROP POLICY IF EXISTS "Users can update their own Matrix credentials" ON public.matrix_credentials;
CREATE POLICY "Users can update their own Matrix credentials" ON public.matrix_credentials FOR UPDATE
  USING (user_id = auth.uid() AND public.user_belongs_to_tenant(tenant_id))
  WITH CHECK (user_id = auth.uid() AND public.user_belongs_to_tenant(tenant_id));
DROP POLICY IF EXISTS "Users can delete their own Matrix credentials" ON public.matrix_credentials;
CREATE POLICY "Users can delete their own Matrix credentials" ON public.matrix_credentials FOR DELETE
  USING (user_id = auth.uid() AND public.user_belongs_to_tenant(tenant_id));
COMMENT ON TABLE public.matrix_credentials IS 'Matrix-Zugang je Benutzer und Arbeitsbereich; lesbar nur für die eigene user_id in einem Büro mit aktiver Mitgliedschaft (user_belongs_to_tenant).';

CREATE TABLE IF NOT EXISTS public.matrix_revocation_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  reason text NOT NULL DEFAULT 'membership-ended',
  attempts integer NOT NULL DEFAULT 0,
  last_error text,
  claimed_at timestamptz,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.matrix_revocation_outbox FROM anon, authenticated;
GRANT ALL ON public.matrix_revocation_outbox TO service_role;
ALTER TABLE public.matrix_revocation_outbox ENABLE ROW LEVEL SECURITY;
CREATE UNIQUE INDEX IF NOT EXISTS matrix_revocation_outbox_open_key ON public.matrix_revocation_outbox (user_id, tenant_id) WHERE resolved_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_matrix_revocation_outbox_open ON public.matrix_revocation_outbox (created_at) WHERE resolved_at IS NULL;
COMMENT ON TABLE public.matrix_revocation_outbox IS 'Offene Matrix-Sperranforderungen nach dem Ausscheiden; wird von revoke-matrix-access abgearbeitet, Fehlschläge bleiben offen.';

CREATE OR REPLACE FUNCTION public.enqueue_matrix_revocation_on_membership_end()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _user_id uuid; _tenant_id uuid; _reason text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    _user_id := OLD.user_id; _tenant_id := OLD.tenant_id; _reason := 'membership-deleted';
  ELSE
    _user_id := NEW.user_id; _tenant_id := NEW.tenant_id; _reason := 'membership-deactivated';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.matrix_credentials c WHERE c.user_id = _user_id AND c.tenant_id = _tenant_id) THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;
  INSERT INTO public.matrix_revocation_outbox (user_id, tenant_id, reason) VALUES (_user_id, _tenant_id, _reason) ON CONFLICT DO NOTHING;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS enqueue_matrix_revocation_on_membership_deactivation ON public.user_tenant_memberships;
CREATE TRIGGER enqueue_matrix_revocation_on_membership_deactivation
  AFTER UPDATE OF is_active ON public.user_tenant_memberships FOR EACH ROW
  WHEN (OLD.is_active IS TRUE AND NEW.is_active IS NOT TRUE)
  EXECUTE FUNCTION public.enqueue_matrix_revocation_on_membership_end();
DROP TRIGGER IF EXISTS enqueue_matrix_revocation_on_membership_delete ON public.user_tenant_memberships;
CREATE TRIGGER enqueue_matrix_revocation_on_membership_delete
  AFTER DELETE ON public.user_tenant_memberships FOR EACH ROW
  WHEN (OLD.is_active IS TRUE)
  EXECUTE FUNCTION public.enqueue_matrix_revocation_on_membership_end();

CREATE OR REPLACE FUNCTION public.claim_matrix_revocation_outbox(_limit integer DEFAULT 50)
RETURNS TABLE (outbox_id uuid, target_user uuid, target_tenant uuid, attempt integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  RETURN QUERY
  WITH candidates AS (
    SELECT o.id FROM public.matrix_revocation_outbox o
    WHERE o.resolved_at IS NULL
      AND (o.claimed_at IS NULL OR o.claimed_at < now() - interval '10 minutes')
    ORDER BY o.created_at
    LIMIT GREATEST(1, LEAST(COALESCE(_limit, 50), 200))
    FOR UPDATE SKIP LOCKED
  ), claimed AS (
    UPDATE public.matrix_revocation_outbox o
    SET claimed_at = now(), attempts = o.attempts + 1, updated_at = now()
    FROM candidates c WHERE o.id = c.id
    RETURNING o.id, o.user_id, o.tenant_id, o.attempts
  )
  SELECT claimed.id, claimed.user_id, claimed.tenant_id, claimed.attempts FROM claimed;
END;
$$;
REVOKE ALL ON FUNCTION public.claim_matrix_revocation_outbox(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_matrix_revocation_outbox(integer) TO service_role;

CREATE OR REPLACE FUNCTION public.resolve_matrix_revocation_outbox(_id uuid, _resolved boolean, _error text DEFAULT NULL)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE public.matrix_revocation_outbox
  SET resolved_at = CASE WHEN _resolved THEN now() ELSE NULL END,
      last_error = CASE WHEN _resolved THEN NULL ELSE NULLIF(_error, '') END,
      claimed_at = NULL, updated_at = now()
  WHERE id = _id AND (_resolved OR resolved_at IS NULL);
$$;
REVOKE ALL ON FUNCTION public.resolve_matrix_revocation_outbox(uuid, boolean, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_matrix_revocation_outbox(uuid, boolean, text) TO service_role;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron')
     AND current_setting('app.settings.supabase_url', true) IS NOT NULL
     AND current_setting('app.settings.matrix_revocation_secret', true) IS NOT NULL THEN
    PERFORM cron.unschedule('drain-matrix-revocation-outbox')
    WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'drain-matrix-revocation-outbox');
    PERFORM cron.schedule('drain-matrix-revocation-outbox', '*/10 * * * *',
      $job$
      SELECT net.http_post(
        url := current_setting('app.settings.supabase_url', true) || '/functions/v1/revoke-matrix-access',
        headers := jsonb_build_object('Content-Type', 'application/json',
          'x-revocation-secret', current_setting('app.settings.matrix_revocation_secret', true)),
        body := '{}'::jsonb);
      $job$);
  END IF;
END $$;

ALTER TABLE public.push_subscriptions ADD COLUMN IF NOT EXISTS device_id text;
CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user_device ON public.push_subscriptions (user_id, device_id);

CREATE OR REPLACE FUNCTION public.deactivate_push_targets(p_user_id uuid, p_device_id text, p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_web integer := 0; v_mobile integer := 0; v_skipped integer := 0;
BEGIN
  IF p_user_id IS NULL OR p_device_id IS NULL OR btrim(p_device_id) = '' THEN
    RAISE EXCEPTION 'Konto und Gerätekennung sind erforderlich' USING ERRCODE = '22023';
  END IF;
  UPDATE public.push_subscriptions ps SET is_active = false
  WHERE ps.user_id = p_user_id AND ps.device_id = p_device_id AND ps.is_active;
  GET DIAGNOSTICS v_web = ROW_COUNT;
  UPDATE public.mobile_push_tokens mt SET is_active = false
  WHERE mt.user_id = p_user_id AND mt.device_id = p_device_id AND mt.is_active;
  GET DIAGNOSTICS v_mobile = ROW_COUNT;
  UPDATE public.notification_deliveries d
  SET status = 'skipped', last_error = coalesce(nullif(btrim(p_reason), ''), 'device signed out'), updated_at = now()
  WHERE d.status = 'pending' AND d.user_id = p_user_id
    AND (
      (d.channel = 'web_push' AND EXISTS (SELECT 1 FROM public.push_subscriptions ps
        WHERE ps.id = d.target_id AND ps.user_id = p_user_id AND ps.device_id = p_device_id))
      OR (d.channel = 'mobile_push' AND EXISTS (SELECT 1 FROM public.mobile_push_tokens mt
        WHERE mt.id = d.target_id AND mt.user_id = p_user_id AND mt.device_id = p_device_id))
    );
  GET DIAGNOSTICS v_skipped = ROW_COUNT;
  RETURN jsonb_build_object('subscriptions', v_web, 'tokens', v_mobile, 'deliveriesSkipped', v_skipped);
END;
$$;
REVOKE ALL ON FUNCTION public.deactivate_push_targets(uuid, text, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.deactivate_my_push_targets(p_device_id text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_user uuid := auth.uid();
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'Keine Anmeldung' USING ERRCODE = '42501'; END IF;
  RETURN public.deactivate_push_targets(v_user, p_device_id, 'signed out');
END;
$$;
REVOKE ALL ON FUNCTION public.deactivate_my_push_targets(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.deactivate_my_push_targets(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.release_push_targets_on_session_end()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF OLD.device_id IS NULL OR btrim(OLD.device_id) = '' THEN RETURN OLD; END IF;
  IF EXISTS (SELECT 1 FROM public.user_sessions s WHERE s.user_id = OLD.user_id AND s.device_id = OLD.device_id) THEN
    RETURN OLD;
  END IF;
  PERFORM public.deactivate_push_targets(OLD.user_id, OLD.device_id, 'session ended');
  RETURN OLD;
END;
$$;
REVOKE ALL ON FUNCTION public.release_push_targets_on_session_end() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS user_sessions_release_push_targets ON public.user_sessions;
CREATE TRIGGER user_sessions_release_push_targets
  AFTER DELETE ON public.user_sessions FOR EACH ROW
  EXECUTE FUNCTION public.release_push_targets_on_session_end();