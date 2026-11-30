-- Serverseitiger Widerruf der Matrix-Zugänge beim Ausscheiden.
--
-- `manage-tenant-user` meldet beim Entfernen aus einem Büro den Zugang am
-- Homeserver ab. Das greift aber nur, wenn genau dieser Weg benutzt wird, und
-- ein nicht erreichbarer Homeserver ließ den Token dauerhaft gültig: Der
-- Bericht wurde einmal protokolliert, es gab keinen zweiten Versuch.
--
-- Deshalb:
--   * Ein Trigger auf `user_tenant_memberships` legt beim Ausscheiden – egal
--     durch welchen Weg, ob `is_active` auf false gesetzt oder die Zeile
--     gelöscht wird – eine offene Sperranforderung in
--     `matrix_revocation_outbox` an, sofern für dieses Paar noch ein
--     Zugangstoken liegt.
--   * `revoke-matrix-access` (Service-Role oder gemeinsames Secret) beansprucht
--     offene Anforderungen, meldet die Tokens über den bestehenden
--     `revokeMatrixAccessForUser`-Ablauf am Homeserver ab und schließt die
--     Anforderung erst, wenn keine Zeile mehr liegen bleibt. Fehlschläge bleiben
--     offen und werden beim nächsten Lauf erneut versucht.
--   * Ein Cron-Lauf stößt den Prozess regelmäßig an, sobald
--     `app.settings.supabase_url` und `app.settings.matrix_revocation_secret`
--     gesetzt sind (gleiches Muster wie die übrigen Scheduler-Aufrufe).
--
-- Die Tabelle ist ausschließlich für die Service-Role bestimmt: keine Policies,
-- kein Zugriff für anon/authenticated.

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

ALTER TABLE public.matrix_revocation_outbox ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.matrix_revocation_outbox FROM anon, authenticated;
GRANT ALL ON public.matrix_revocation_outbox TO service_role;

-- Nur eine offene Anforderung je Konto und Arbeitsbereich; nach dem Schließen
-- entsteht bei einem erneuten Ausscheiden eine neue Zeile.
CREATE UNIQUE INDEX IF NOT EXISTS matrix_revocation_outbox_open_key
  ON public.matrix_revocation_outbox (user_id, tenant_id)
  WHERE resolved_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_matrix_revocation_outbox_open
  ON public.matrix_revocation_outbox (created_at)
  WHERE resolved_at IS NULL;

COMMENT ON TABLE public.matrix_revocation_outbox IS
  'Offene Matrix-Sperranforderungen nach dem Ausscheiden; wird von revoke-matrix-access abgearbeitet, Fehlschläge bleiben offen.';

-- ── Anforderung beim Ausscheiden anlegen ─────────────────────────────────────

CREATE OR REPLACE FUNCTION public.enqueue_matrix_revocation_on_membership_end()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _user_id uuid;
  _tenant_id uuid;
  _reason text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    _user_id := OLD.user_id;
    _tenant_id := OLD.tenant_id;
    _reason := 'membership-deleted';
  ELSE
    _user_id := NEW.user_id;
    _tenant_id := NEW.tenant_id;
    _reason := 'membership-deactivated';
  END IF;

  -- Nur etwas sperren, wenn es für dieses Paar überhaupt einen Token gibt.
  IF NOT EXISTS (
    SELECT 1 FROM public.matrix_credentials c
    WHERE c.user_id = _user_id AND c.tenant_id = _tenant_id
  ) THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;

  INSERT INTO public.matrix_revocation_outbox (user_id, tenant_id, reason)
  VALUES (_user_id, _tenant_id, _reason)
  ON CONFLICT DO NOTHING;

  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS enqueue_matrix_revocation_on_membership_deactivation ON public.user_tenant_memberships;
CREATE TRIGGER enqueue_matrix_revocation_on_membership_deactivation
  AFTER UPDATE OF is_active ON public.user_tenant_memberships
  FOR EACH ROW
  WHEN (OLD.is_active IS TRUE AND NEW.is_active IS NOT TRUE)
  EXECUTE FUNCTION public.enqueue_matrix_revocation_on_membership_end();

DROP TRIGGER IF EXISTS enqueue_matrix_revocation_on_membership_delete ON public.user_tenant_memberships;
CREATE TRIGGER enqueue_matrix_revocation_on_membership_delete
  AFTER DELETE ON public.user_tenant_memberships
  FOR EACH ROW
  WHEN (OLD.is_active IS TRUE)
  EXECUTE FUNCTION public.enqueue_matrix_revocation_on_membership_end();

-- ── Beanspruchen und Schließen (nur Service-Role) ────────────────────────────

CREATE OR REPLACE FUNCTION public.claim_matrix_revocation_outbox(_limit integer DEFAULT 50)
RETURNS TABLE (outbox_id uuid, target_user uuid, target_tenant uuid, attempt integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  WITH candidates AS (
    SELECT o.id
    FROM public.matrix_revocation_outbox o
    WHERE o.resolved_at IS NULL
      AND (o.claimed_at IS NULL OR o.claimed_at < now() - interval '10 minutes')
    ORDER BY o.created_at
    LIMIT GREATEST(1, LEAST(COALESCE(_limit, 50), 200))
    FOR UPDATE SKIP LOCKED
  ), claimed AS (
    UPDATE public.matrix_revocation_outbox o
    SET claimed_at = now(),
        attempts = o.attempts + 1,
        updated_at = now()
    FROM candidates c
    WHERE o.id = c.id
    RETURNING o.id, o.user_id, o.tenant_id, o.attempts
  )
  SELECT claimed.id, claimed.user_id, claimed.tenant_id, claimed.attempts FROM claimed;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_matrix_revocation_outbox(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_matrix_revocation_outbox(integer) TO service_role;

CREATE OR REPLACE FUNCTION public.resolve_matrix_revocation_outbox(
  _id uuid,
  _resolved boolean,
  _error text DEFAULT NULL
)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.matrix_revocation_outbox
  SET resolved_at = CASE WHEN _resolved THEN now() ELSE NULL END,
      last_error = CASE WHEN _resolved THEN NULL ELSE NULLIF(_error, '') END,
      claimed_at = NULL,
      updated_at = now()
  WHERE id = _id AND (_resolved OR resolved_at IS NULL);
$$;

REVOKE ALL ON FUNCTION public.resolve_matrix_revocation_outbox(uuid, boolean, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_matrix_revocation_outbox(uuid, boolean, text) TO service_role;

-- ── Regelmäßiger Lauf ────────────────────────────────────────────────────────
-- Nur einstoßen, wenn Ziel und Secret konfiguriert sind; sonst bleibt die
-- Anforderung offen und wird beim nächsten konfigurierten Lauf abgearbeitet.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron')
     AND current_setting('app.settings.supabase_url', true) IS NOT NULL
     AND current_setting('app.settings.matrix_revocation_secret', true) IS NOT NULL THEN
    PERFORM cron.unschedule('drain-matrix-revocation-outbox')
    WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'drain-matrix-revocation-outbox');
    PERFORM cron.schedule(
      'drain-matrix-revocation-outbox',
      '*/10 * * * *',
      $job$
      SELECT net.http_post(
        url := current_setting('app.settings.supabase_url', true) || '/functions/v1/revoke-matrix-access',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-revocation-secret', current_setting('app.settings.matrix_revocation_secret', true)
        ),
        body := '{}'::jsonb
      );
      $job$
    );
  END IF;
END $$;
