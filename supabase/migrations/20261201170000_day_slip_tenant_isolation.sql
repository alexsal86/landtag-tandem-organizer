-- Der Tageszettel hing bisher allein am Benutzer: eindeutig war (user_id, day_key),
-- alle Abfragen filterten nur user_id, und die RLS-Prüfung kannte keinen Mandanten.
-- Wer in zwei Büros Mitglied ist, sah damit im zweiten Büro die Zettel des ersten, und
-- ein Schreibvorgang konnte die Zeile des anderen Mandanten treffen. Diese Migration
-- macht den Mandanten zum festen Teil des Schlüssels, der Prüfungen und der Schreibfunktion.

-- Die Erstzuordnung von NULL-Mandanten erfolgt unter derselben Tabellensperre
-- wie das Aus- und Einschalten des Schutztriggers.
DO $$
BEGIN
  ALTER TABLE public.day_slips DISABLE TRIGGER a00_guard_tenant_references;

  -- 1) Bestehende Zeilen ohne Mandant dem eindeutigen Mitglieds-Mandanten zuordnen.
  UPDATE public.day_slips d
     SET tenant_id = m.tenant_id
    FROM (
      SELECT user_id, min(tenant_id::text)::uuid AS tenant_id
        FROM public.user_tenant_memberships
       WHERE is_active
       GROUP BY user_id
      HAVING count(*) = 1
    ) m
   WHERE d.tenant_id IS NULL AND d.user_id = m.user_id;

  -- 2) Mehrdeutige Fälle (mehrere Mitgliedschaften) über den Heimat-Mandanten des Profils.
  UPDATE public.day_slips d
     SET tenant_id = p.tenant_id
    FROM (
      SELECT DISTINCT ON (user_id) user_id, tenant_id
        FROM public.profiles
       ORDER BY user_id, updated_at DESC
    ) p
   WHERE d.tenant_id IS NULL AND p.user_id = d.user_id;

  ALTER TABLE public.day_slips ENABLE TRIGGER a00_guard_tenant_references;
END $$;

-- 3) Der Mandant ist Pflicht, sobald er für alle Zeilen bekannt ist. Zeilen ohne Profil
--    und ohne Mitgliedschaft bleiben unangetastet; sie sind über die neue Policy für
--    niemanden mehr lesbar, statt still in einem fremden Büro aufzutauchen.
DO $$
DECLARE
  v_missing bigint;
BEGIN
  SELECT count(*) INTO v_missing FROM public.day_slips WHERE tenant_id IS NULL;
  IF v_missing = 0 THEN
    ALTER TABLE public.day_slips ALTER COLUMN tenant_id SET NOT NULL;
  ELSE
    RAISE WARNING 'day_slips: % Zeilen ohne Mandanten bleiben unlesbar (kein Profil, keine Mitgliedschaft)', v_missing;
  END IF;
END $$;

-- 4) Der Tag ist je Mandant eindeutig, nicht je Benutzer.
ALTER TABLE public.day_slips DROP CONSTRAINT IF EXISTS day_slips_user_id_day_key_key;
ALTER TABLE public.day_slips DROP CONSTRAINT IF EXISTS day_slips_tenant_user_day_key;
ALTER TABLE public.day_slips
  ADD CONSTRAINT day_slips_tenant_user_day_key UNIQUE (tenant_id, user_id, day_key);

-- 5) RLS: eigener Zettel und aktive Mitgliedschaft im Mandanten, in beide Richtungen.
DROP POLICY IF EXISTS "Users can read own day slips" ON public.day_slips;
DROP POLICY IF EXISTS "Users can insert own day slips" ON public.day_slips;
DROP POLICY IF EXISTS "Users can update own day slips" ON public.day_slips;
DROP POLICY IF EXISTS "Users can delete own day slips" ON public.day_slips;

CREATE POLICY "Users can read own day slips" ON public.day_slips
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    AND tenant_id IS NOT NULL
    AND public.is_tenant_member(tenant_id, auth.uid())
  );

CREATE POLICY "Users can insert own day slips" ON public.day_slips
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND tenant_id IS NOT NULL
    AND public.is_tenant_member(tenant_id, auth.uid())
  );

CREATE POLICY "Users can update own day slips" ON public.day_slips
  FOR UPDATE TO authenticated
  USING (
    user_id = auth.uid()
    AND tenant_id IS NOT NULL
    AND public.is_tenant_member(tenant_id, auth.uid())
  )
  WITH CHECK (
    user_id = auth.uid()
    AND tenant_id IS NOT NULL
    AND public.is_tenant_member(tenant_id, auth.uid())
  );

CREATE POLICY "Users can delete own day slips" ON public.day_slips
  FOR DELETE TO authenticated
  USING (
    user_id = auth.uid()
    AND tenant_id IS NOT NULL
    AND public.is_tenant_member(tenant_id, auth.uid())
  );

-- 6) Die Schreibfunktion schreibt und liest nur noch innerhalb des angegebenen Mandanten
--    und verweigert fremde Mandanten, bevor sie eine Zeile anfasst.
DROP FUNCTION IF EXISTS public.save_day_slip(text, jsonb, bigint, uuid);

CREATE FUNCTION public.save_day_slip(
  p_day_key text,
  p_data jsonb,
  p_base_revision bigint,
  p_tenant_id uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_row public.day_slips;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Nicht angemeldet' USING ERRCODE = '42501';
  END IF;
  IF p_tenant_id IS NULL OR NOT public.is_tenant_member(p_tenant_id, v_user) THEN
    RAISE EXCEPTION 'Kein Zugriff auf diesen Mandanten' USING ERRCODE = '42501';
  END IF;
  IF p_day_key IS NULL OR p_day_key !~ '^\d{4}-\d{2}-\d{2}$' THEN
    RAISE EXCEPTION 'Ungültiger Tageszettel-Tag: %', p_day_key USING ERRCODE = '22023';
  END IF;
  IF p_data IS NULL OR jsonb_typeof(p_data) <> 'object' THEN
    RAISE EXCEPTION 'Ungültiger Tageszettel-Inhalt' USING ERRCODE = '22023';
  END IF;

  UPDATE public.day_slips d
     SET data = p_data,
         revision = d.revision + 1,
         updated_at = now()
   WHERE d.user_id = v_user
     AND d.tenant_id = p_tenant_id
     AND d.day_key = p_day_key
     AND d.revision = coalesce(p_base_revision, 0)
  RETURNING * INTO v_row;

  IF FOUND THEN
    RETURN jsonb_build_object('status', 'saved', 'revision', v_row.revision);
  END IF;

  SELECT * INTO v_row FROM public.day_slips d
   WHERE d.user_id = v_user AND d.tenant_id = p_tenant_id AND d.day_key = p_day_key;

  IF FOUND THEN
    RETURN jsonb_build_object('status', 'conflict', 'revision', v_row.revision, 'data', v_row.data);
  END IF;

  -- Der Client kannte einen Stand, den es in diesem Mandanten nicht mehr gibt.
  IF coalesce(p_base_revision, 0) <> 0 THEN
    RETURN jsonb_build_object('status', 'conflict', 'revision', 0, 'data', NULL);
  END IF;

  INSERT INTO public.day_slips (user_id, tenant_id, day_key, data, revision)
  VALUES (v_user, p_tenant_id, p_day_key, p_data, 1)
  ON CONFLICT ON CONSTRAINT day_slips_tenant_user_day_key DO NOTHING
  RETURNING * INTO v_row;

  IF FOUND THEN
    RETURN jsonb_build_object('status', 'saved', 'revision', v_row.revision);
  END IF;

  -- Ein gleichzeitiger Erstschreibvorgang war schneller: dessen Stand ist die Grundlage.
  SELECT * INTO v_row FROM public.day_slips d
   WHERE d.user_id = v_user AND d.tenant_id = p_tenant_id AND d.day_key = p_day_key;
  RETURN jsonb_build_object('status', 'conflict', 'revision', v_row.revision, 'data', v_row.data);
END;
$$;

REVOKE ALL ON FUNCTION public.save_day_slip(text, jsonb, bigint, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.save_day_slip(text, jsonb, bigint, uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.save_day_slip(text, jsonb, bigint, uuid) TO authenticated;

COMMENT ON FUNCTION public.save_day_slip(text, jsonb, bigint, uuid) IS
  'Revisionstreues Speichern eines Tageszettels innerhalb genau eines Mandanten; fremde Mandanten werden vor jedem Zugriff verweigert.';
