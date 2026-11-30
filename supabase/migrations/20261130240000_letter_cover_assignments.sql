-- Vertretung bei Abwesenheit für Brief-Freigabe und -Versand.
--
-- Abwesenheiten sind per RLS nur für die eigene Person oder administrierte Personen
-- lesbar. „Heute zuerst“ braucht aber die minimale Auskunft: Ist die verantwortliche
-- Person heute nachweislich abwesend, und wer übernimmt? Dieses RPC liefert genau
-- diese Zuordnung, ohne Grund, Art oder Zeitraum offenzulegen:
--   * Versand: hinterlegte Vertretung, sonst aktive Büroleitung (die nicht selbst
--     abwesend ist), sonst keine Zuordnung.
--   * Freigabe: hinterlegte Vertretung nur mit Freigaberecht (Abgeordneter oder
--     Büroleitung), sonst aktive Büroleitung.
-- Ein Eintrag ohne Vertretung bleibt leer; der abwesende Verantwortliche erhält
-- keinen Schritt, statt dass die Arbeit unbemerkt liegen bleibt.

CREATE OR REPLACE FUNCTION public.letter_cover_assignments(
  _tenant_id uuid,
  _dispatch_user_ids uuid[] DEFAULT '{}'::uuid[],
  _approval_user_ids uuid[] DEFAULT '{}'::uuid[]
) RETURNS TABLE (
  responsible_user_id uuid,
  responsibility text,
  stand_in_user_ids uuid[]
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_tenant_member(_tenant_id, auth.uid()) THEN
    RAISE EXCEPTION 'Kein Zugriff auf diesen Mandanten' USING ERRCODE = '42501';
  END IF;

  IF coalesce(cardinality(_dispatch_user_ids), 0) + coalesce(cardinality(_approval_user_ids), 0) > 400 THEN
    RAISE EXCEPTION 'Zu viele Personen für die Vertretungsauskunft' USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  WITH today AS (
    SELECT (now() AT TIME ZONE 'Europe/Berlin')::date AS day
  ),
  requested AS (
    SELECT DISTINCT unnest(coalesce(_dispatch_user_ids, '{}'::uuid[])) AS user_id, 'dispatch'::text AS kind
    UNION
    SELECT DISTINCT unnest(coalesce(_approval_user_ids, '{}'::uuid[])) AS user_id, 'approval'::text AS kind
  ),
  absent AS (
    SELECT r.user_id, r.kind
    FROM requested r
    JOIN public.user_tenant_memberships m
      ON m.user_id = r.user_id AND m.tenant_id = _tenant_id AND m.is_active
    WHERE EXISTS (
      SELECT 1
      FROM public.leave_requests lr
      WHERE lr.user_id = r.user_id
        AND lr.status = 'approved'
        AND lr.start_date <= (SELECT day FROM today)
        AND lr.end_date >= (SELECT day FROM today)
    )
  ),
  deputy AS (
    SELECT a.user_id, a.kind, lr.deputy_user_id, m.role
    FROM absent a
    JOIN LATERAL (
      SELECT x.deputy_user_id
      FROM public.leave_requests x
      WHERE x.user_id = a.user_id
        AND x.status = 'approved'
        AND x.start_date <= (SELECT day FROM today)
        AND x.end_date >= (SELECT day FROM today)
        AND x.deputy_user_id IS NOT NULL
      ORDER BY x.start_date DESC, x.end_date DESC, x.id
      LIMIT 1
    ) lr ON true
    JOIN public.user_tenant_memberships m
      ON m.user_id = lr.deputy_user_id
     AND m.tenant_id = _tenant_id
     AND m.is_active
    WHERE lr.deputy_user_id <> a.user_id
      AND NOT EXISTS (
        SELECT 1
        FROM public.leave_requests own
        WHERE own.user_id = lr.deputy_user_id
          AND own.status = 'approved'
          AND own.start_date <= (SELECT day FROM today)
          AND own.end_date >= (SELECT day FROM today)
      )
  ),
  leads AS (
    SELECT m.user_id
    FROM public.user_tenant_memberships m
    WHERE m.tenant_id = _tenant_id
      AND m.is_active
      AND m.role = 'bueroleitung'
      AND NOT EXISTS (
        SELECT 1
        FROM public.leave_requests lr
        WHERE lr.user_id = m.user_id
          AND lr.status = 'approved'
          AND lr.start_date <= (SELECT day FROM today)
          AND lr.end_date >= (SELECT day FROM today)
      )
  )
  SELECT
    a.user_id AS responsible_user_id,
    a.kind AS responsibility,
    CASE
      WHEN d.deputy_user_id IS NOT NULL
       AND (a.kind = 'dispatch' OR d.role IN ('abgeordneter', 'bueroleitung'))
        THEN ARRAY[d.deputy_user_id]
      ELSE ARRAY(SELECT l.user_id FROM leads l ORDER BY l.user_id LIMIT 1)
    END AS stand_in_user_ids
  FROM absent a
  LEFT JOIN deputy d ON d.user_id = a.user_id AND d.kind = a.kind
  ORDER BY a.user_id, a.kind;
END;
$$;

ALTER FUNCTION public.letter_cover_assignments(uuid, uuid[], uuid[]) OWNER TO postgres;

COMMENT ON FUNCTION public.letter_cover_assignments(uuid, uuid[], uuid[]) IS
  'Liefert je abwesender verantwortlicher Person die Vertretung (sonst aktive, nicht selbst abwesende Büroleitung) für Versand oder Freigabe. Gibt keine Abwesenheitsgründe oder Zeiträume preis und prüft die Mandantzugehörigkeit der anfragenden Person.';

REVOKE ALL ON FUNCTION public.letter_cover_assignments(uuid, uuid[], uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.letter_cover_assignments(uuid, uuid[], uuid[]) TO authenticated;
