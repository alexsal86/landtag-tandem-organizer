-- Einheitlicher Textvertrag für persönliche Gesetzesmarkierungen.
--
-- Markierungen dürfen höchstens 1000 Zeichen enthalten. Der Kontext vor und
-- nach der Markierung ist auf je 400 Zeichen begrenzt. Absatzlabels bleiben
-- auf 40 Zeichen begrenzt. Tab, Zeilenumbruch und Wagenrücklauf sind erlaubt;
-- alle übrigen C0-, DEL- und C1-Kontrollzeichen werden abgelehnt.
--
-- Die Prüfung liegt in einer gemeinsamen Funktion, die sowohl die RPC als auch
-- die Tabellen-Constraints verwenden. Überschreitungen werden abgelehnt und
-- niemals mit left() abgeschnitten. Der Client prüft dieselben Grenzen vor dem
-- Absenden; die Datenbank bleibt die verbindliche Grenze.

CREATE OR REPLACE FUNCTION private.law_annotation_has_forbidden_control(
  p_value text
) RETURNS boolean
LANGUAGE sql IMMUTABLE
SET search_path TO 'pg_catalog', 'pg_temp'
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM generate_series(1, char_length(coalesce(p_value, ''))) AS position
    WHERE ascii(substr(coalesce(p_value, ''), position, 1)) BETWEEN 0 AND 8
       OR ascii(substr(coalesce(p_value, ''), position, 1)) IN (11, 12)
       OR ascii(substr(coalesce(p_value, ''), position, 1)) BETWEEN 14 AND 31
       OR ascii(substr(coalesce(p_value, ''), position, 1)) BETWEEN 127 AND 159
  );
$$;

ALTER FUNCTION private.law_annotation_has_forbidden_control(text) OWNER TO postgres;
REVOKE ALL ON FUNCTION private.law_annotation_has_forbidden_control(text)
  FROM PUBLIC, anon, authenticated;
-- Die Tabellen-Constraints rufen die Prüffunktion auch bei direkten
-- service_role-Schreibpfaden auf. Nur dieser vertrauenswürdige Backend-Rolle
-- erhält dafür Schema- und Funktionszugriff; authenticated schreibt weiterhin
-- ausschließlich über die SECURITY-DEFINER-RPC.
GRANT USAGE ON SCHEMA private TO service_role;
GRANT EXECUTE ON FUNCTION private.law_annotation_has_forbidden_control(text)
  TO service_role;

COMMENT ON FUNCTION private.law_annotation_has_forbidden_control(text) IS
  'Erkennt C0-, DEL- und C1-Kontrollzeichen außer Tab, Zeilenumbruch und Wagenrücklauf; dieselbe Grenze gilt im Client.';

CREATE OR REPLACE FUNCTION private.law_annotation_validate_text(
  p_quote text,
  p_paragraph text,
  p_context_before text,
  p_context_after text
) RETURNS void
LANGUAGE plpgsql IMMUTABLE
SET search_path TO 'pg_catalog', 'pg_temp'
AS $$
BEGIN
  IF char_length(coalesce(p_quote, '')) < 1
     OR char_length(coalesce(p_quote, '')) > 1000 THEN
    RAISE EXCEPTION 'Eine Markierung muss zwischen 1 und 1000 Zeichen lang sein.'
      USING ERRCODE = '22023';
  END IF;
  IF private.law_annotation_has_forbidden_control(p_quote) THEN
    RAISE EXCEPTION 'Eine Markierung darf keine Steuerzeichen außer Tab, Zeilenumbruch und Wagenrücklauf enthalten.'
      USING ERRCODE = '22023';
  END IF;

  IF p_paragraph IS NOT NULL THEN
    IF char_length(p_paragraph) < 1 OR char_length(p_paragraph) > 40 THEN
      RAISE EXCEPTION 'Der Absatzbezug muss zwischen 1 und 40 Zeichen lang sein.'
        USING ERRCODE = '22023';
    END IF;
    IF p_paragraph <> btrim(p_paragraph) THEN
      RAISE EXCEPTION 'Der Absatzbezug darf nicht mit Leerzeichen beginnen oder enden.'
        USING ERRCODE = '22023';
    END IF;
    IF private.law_annotation_has_forbidden_control(p_paragraph) THEN
      RAISE EXCEPTION 'Der Absatzbezug darf keine Steuerzeichen enthalten.'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  IF char_length(coalesce(p_context_before, '')) > 400
     OR char_length(coalesce(p_context_after, '')) > 400 THEN
    RAISE EXCEPTION 'Der Kontext vor und nach einer Markierung darf je höchstens 400 Zeichen enthalten.'
      USING ERRCODE = '22023';
  END IF;
  IF private.law_annotation_has_forbidden_control(p_context_before)
     OR private.law_annotation_has_forbidden_control(p_context_after) THEN
    RAISE EXCEPTION 'Der Kontext einer Markierung darf keine Steuerzeichen außer Tab, Zeilenumbruch und Wagenrücklauf enthalten.'
      USING ERRCODE = '22023';
  END IF;
END $$;

ALTER FUNCTION private.law_annotation_validate_text(text, text, text, text)
  OWNER TO postgres;
REVOKE ALL ON FUNCTION private.law_annotation_validate_text(text, text, text, text)
  FROM PUBLIC, anon, authenticated;

COMMENT ON FUNCTION private.law_annotation_validate_text(text, text, text, text) IS
  'Verbindliche Längen- und Kontrollzeichenprüfung für Markierungen, Absatzlabels und Kontext; der Client spiegelt dieselben Regeln.';

-- Bestehende Verletzungen werden nicht bereinigt oder gekürzt. Die Migration
-- schlägt dann sichtbar fehl, damit der Datenbestand ausdrücklich geprüft wird.
ALTER TABLE public.law_text_highlights
  DROP CONSTRAINT IF EXISTS law_text_highlights_quote_check;
ALTER TABLE public.law_text_highlights
  DROP CONSTRAINT IF EXISTS law_text_highlights_context_check;
ALTER TABLE public.law_text_highlights
  DROP CONSTRAINT IF EXISTS law_text_highlights_paragraph_check;

ALTER TABLE public.law_text_highlights
  ADD CONSTRAINT law_text_highlights_quote_check
  CHECK (
    quote = btrim(quote)
    AND char_length(quote) BETWEEN 1 AND 1000
    AND NOT private.law_annotation_has_forbidden_control(quote)
  ) NOT VALID;

ALTER TABLE public.law_text_highlights
  ADD CONSTRAINT law_text_highlights_context_check
  CHECK (
    char_length(context_before) <= 400
    AND char_length(context_after) <= 400
    AND NOT private.law_annotation_has_forbidden_control(context_before)
    AND NOT private.law_annotation_has_forbidden_control(context_after)
  ) NOT VALID;

ALTER TABLE public.law_text_highlights
  ADD CONSTRAINT law_text_highlights_paragraph_check
  CHECK (
    paragraph_label IS NULL
    OR (
      paragraph_label = btrim(paragraph_label)
      AND char_length(paragraph_label) BETWEEN 1 AND 40
      AND NOT private.law_annotation_has_forbidden_control(paragraph_label)
    )
  ) NOT VALID;

ALTER TABLE public.law_text_highlights
  VALIDATE CONSTRAINT law_text_highlights_quote_check;
ALTER TABLE public.law_text_highlights
  VALIDATE CONSTRAINT law_text_highlights_context_check;
ALTER TABLE public.law_text_highlights
  VALIDATE CONSTRAINT law_text_highlights_paragraph_check;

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
  v_before text := coalesce(p_before, '');
  v_after text := coalesce(p_after, '');
  v_row public.law_text_highlights;
BEGIN
  PERFORM private.law_annotation_guard(p_tenant, p_act, p_provision, p_version);
  PERFORM private.law_annotation_validate_text(
    v_quote, v_paragraph, v_before, v_after
  );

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

ALTER FUNCTION public.law_text_highlight_save(uuid, uuid, uuid, uuid, text, text, text, text)
  OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_text_highlight_save(uuid, uuid, uuid, uuid, text, text, text, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_text_highlight_save(uuid, uuid, uuid, uuid, text, text, text, text)
  TO authenticated, service_role;

COMMENT ON FUNCTION public.law_text_highlight_save(uuid, uuid, uuid, uuid, text, text, text, text) IS
  'Speichert eine persönliche Markierung im angegebenen Büro. Überschreitungen von Zitat-, Absatz- oder Kontextgrenzen werden abgelehnt, nie gekürzt; dieselben Grenzen prüft der Client.';
