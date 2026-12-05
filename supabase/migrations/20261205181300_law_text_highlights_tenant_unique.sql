-- Persönliche Textmarker sind je Büro eindeutig.
--
-- Bisher enthielt law_text_highlights_unique_idx die tenant_id nicht. Dieselbe
-- Person konnte denselben Wortlaut deshalb nur in einem Büro markieren: Das
-- Speichern im zweiten Büro traf die Zeile des ersten Büros, aktualisierte nur
-- Kontext und Zeitstempel und ließ tenant_id stehen. Die Markierung blieb im
-- zweiten Büro unsichtbar, war dort nicht löschbar, und die fremde Zeile wurde
-- über die Bürogrenze hinweg verändert.
--
-- Jetzt gehört tenant_id zum Unique-Index und zum Upsert-Ziel. Dieselbe Person
-- darf identische Markierungen in mehreren Büros halten; jede Zeile bleibt in
-- ihrem Büro sichtbar, löschbar und unverändert durch das andere Büro.

DROP INDEX IF EXISTS public.law_text_highlights_unique_idx;

CREATE UNIQUE INDEX IF NOT EXISTS law_text_highlights_unique_idx
  ON public.law_text_highlights (
    tenant_id, user_id, version_id, provision_id, quote,
    coalesce(paragraph_label, '')
  );

COMMENT ON INDEX public.law_text_highlights_unique_idx IS
  'Persönliche Markierung ist je Büro, Person, Fassung, Norm, Wortlaut und Absatz eindeutig; derselbe Wortlaut in einem anderen Büro bleibt eine eigene Markierung.';

CREATE OR REPLACE FUNCTION public.law_text_highlight_save(
  p_tenant uuid,
  p_act uuid,
  p_provision uuid,
  p_version uuid,
  p_quote text,
  p_paragraph text DEFAULT NULL,
  p_before text DEFAULT NULL,
  p_after text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_quote text := btrim(coalesce(p_quote, ''));
  v_paragraph text := nullif(btrim(coalesce(p_paragraph, '')), '');
  v_before text := left(coalesce(p_before, ''), 400);
  v_after text := left(coalesce(p_after, ''), 400);
  v_row public.law_text_highlights;
BEGIN
  PERFORM private.law_annotation_guard(p_tenant, p_act, p_provision, p_version);

  IF length(v_quote) < 1 OR length(v_quote) > 1000
     OR translate(v_quote, E'\n\r\t', '') ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'Eine Markierung muss zwischen 1 und 1000 Zeichen lang sein und darf keine Steuerzeichen enthalten.'
      USING ERRCODE = '22023';
  END IF;
  IF v_paragraph IS NOT NULL AND length(v_paragraph) > 40 THEN
    RAISE EXCEPTION 'Der Absatzbezug darf höchstens 40 Zeichen lang sein.'
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.law_text_highlights (
    tenant_id, user_id, act_id, provision_id, version_id,
    paragraph_label, quote, context_before, context_after
  ) VALUES (
    p_tenant, auth.uid(), p_act, p_provision, p_version,
    v_paragraph, v_quote, v_before, v_after
  )
  ON CONFLICT (
    tenant_id, user_id, version_id, provision_id, quote,
    coalesce(paragraph_label, '')
  )
  DO UPDATE SET
    context_before = excluded.context_before,
    context_after = excluded.context_after,
    updated_at = now()
  RETURNING * INTO v_row;

  RETURN jsonb_build_object(
    'id', v_row.id,
    'quote', v_row.quote,
    'paragraph_label', v_row.paragraph_label,
    'version_id', v_row.version_id,
    'created_at', v_row.created_at
  );
END $$;

ALTER FUNCTION public.law_text_highlight_save(uuid, uuid, uuid, uuid, text, text, text, text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_text_highlight_save(uuid, uuid, uuid, uuid, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_text_highlight_save(uuid, uuid, uuid, uuid, text, text, text, text) TO authenticated, service_role;

COMMENT ON FUNCTION public.law_text_highlight_save(uuid, uuid, uuid, uuid, text, text, text, text) IS
  'Speichert oder aktualisiert eine persönliche Markierung ausschließlich im angegebenen Büro; eine identische Markierung in einem anderen Büro bleibt eine eigene Zeile.';

-- Eine Markierung wird nur auf ausdrückliche Anforderung auf eine andere
-- Fassung übertragen und nur, wenn der markierte Text dort noch steht. Auch die
-- Übernahme bleibt innerhalb des Büros; sie darf nie die Markierung eines
-- anderen Büros treffen.
CREATE OR REPLACE FUNCTION public.law_text_highlight_carry(
  p_tenant uuid,
  p_highlight uuid,
  p_target_version uuid
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_source public.law_text_highlights;
  v_row public.law_text_highlights;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Bitte anmelden.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_source
  FROM public.law_text_highlights
  WHERE id = p_highlight AND tenant_id = p_tenant AND user_id = auth.uid();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Die Markierung existiert nicht für dieses Konto.'
      USING ERRCODE = '23503';
  END IF;
  PERFORM private.law_annotation_guard(
    p_tenant, v_source.act_id, v_source.provision_id, p_target_version
  );
  IF NOT public.law_provision_text_present(
    v_source.act_id, v_source.provision_id, p_target_version, v_source.quote
  ) THEN
    RAISE EXCEPTION 'Der markierte Text steht in der gewählten Fassung nicht mehr; die Markierung bleibt an ihrer Ursprungsfassung.'
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.law_text_highlights (
    tenant_id, user_id, act_id, provision_id, version_id,
    paragraph_label, quote, context_before, context_after
  ) VALUES (
    p_tenant, auth.uid(), v_source.act_id, v_source.provision_id, p_target_version,
    v_source.paragraph_label, v_source.quote, v_source.context_before, v_source.context_after
  )
  ON CONFLICT (
    tenant_id, user_id, version_id, provision_id, quote,
    coalesce(paragraph_label, '')
  )
  DO UPDATE SET updated_at = now()
  RETURNING * INTO v_row;

  RETURN jsonb_build_object('id', v_row.id, 'version_id', v_row.version_id);
END $$;

ALTER FUNCTION public.law_text_highlight_carry(uuid, uuid, uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_text_highlight_carry(uuid, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_text_highlight_carry(uuid, uuid, uuid) TO authenticated, service_role;

COMMENT ON FUNCTION public.law_text_highlight_carry(uuid, uuid, uuid) IS
  'Übernimmt eine persönliche Markierung innerhalb ihres Büros auf eine andere Fassung, sofern der Wortlaut dort noch steht; fremde Büros bleiben unberührt.';
