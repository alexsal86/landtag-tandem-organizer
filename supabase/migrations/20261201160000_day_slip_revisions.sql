-- Zwei Tabs oder Laptop und Telefon bearbeiten denselben Tageszettel. Bisher schrieb der
-- Client den ganzen Tag als Blob per Upsert: Der letzte Schreibvorgang ersetzte still den
-- Stand des anderen Geräts. Jede Zeile trägt bereits eine stabile `data-line-id`; deshalb
-- bekommt jeder Tag eine Server-Revision, und ein Schreibvorgang gilt nur noch für genau
-- den Stand, den der Client gelesen hat. Bei einer Abweichung antwortet der Server mit
-- seinem aktuellen Stand; der Client führt beide Stände zeilenweise zusammen und schreibt
-- erneut. Ein Konflikt kostet damit einen zusätzlichen Schreibvorgang, aber keine Zeile.
ALTER TABLE public.day_slips ADD COLUMN IF NOT EXISTS revision bigint NOT NULL DEFAULT 0;

CREATE OR REPLACE FUNCTION public.save_day_slip(
  p_day_key text,
  p_data jsonb,
  p_base_revision bigint,
  p_tenant_id uuid DEFAULT NULL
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
     AND d.day_key = p_day_key
     AND d.revision = coalesce(p_base_revision, 0)
  RETURNING * INTO v_row;

  IF FOUND THEN
    RETURN jsonb_build_object('status', 'saved', 'revision', v_row.revision);
  END IF;

  SELECT * INTO v_row FROM public.day_slips d
   WHERE d.user_id = v_user AND d.day_key = p_day_key;

  IF FOUND THEN
    RETURN jsonb_build_object('status', 'conflict', 'revision', v_row.revision, 'data', v_row.data);
  END IF;

  -- Der Client kannte einen Stand, den es nicht mehr gibt (gelöschter Zettel).
  IF coalesce(p_base_revision, 0) <> 0 THEN
    RETURN jsonb_build_object('status', 'conflict', 'revision', 0, 'data', NULL);
  END IF;

  INSERT INTO public.day_slips (user_id, tenant_id, day_key, data, revision)
  VALUES (v_user, p_tenant_id, p_day_key, p_data, 1)
  ON CONFLICT (user_id, day_key) DO NOTHING
  RETURNING * INTO v_row;

  IF FOUND THEN
    RETURN jsonb_build_object('status', 'saved', 'revision', v_row.revision);
  END IF;

  -- Ein gleichzeitiger Erstschreibvorgang war schneller: dessen Stand ist die Grundlage.
  SELECT * INTO v_row FROM public.day_slips d
   WHERE d.user_id = v_user AND d.day_key = p_day_key;
  RETURN jsonb_build_object('status', 'conflict', 'revision', v_row.revision, 'data', v_row.data);
END;
$$;

REVOKE ALL ON FUNCTION public.save_day_slip(text, jsonb, bigint, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.save_day_slip(text, jsonb, bigint, uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.save_day_slip(text, jsonb, bigint, uuid) TO authenticated;

COMMENT ON FUNCTION public.save_day_slip(text, jsonb, bigint, uuid) IS
  'Revisionstreues Speichern eines Tageszettels: schreibt nur auf der gelesenen Revision und gibt sonst den Serverstand zur zeilenweisen Zusammenführung zurück.';
