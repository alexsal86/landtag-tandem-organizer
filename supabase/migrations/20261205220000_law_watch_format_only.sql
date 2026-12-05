-- Reine Formatänderungen dürfen keine betroffene Norm melden.
--
-- Bisher verglich private.law_watch_affected_provisions den rohen
-- text_content. Eine zusätzliche Leerzeile, ein geschütztes Leerzeichen oder
-- ein unsichtbares Unicode-Zeichen galt deshalb als inhaltliche Änderung,
-- obwohl der Gesetzesreader dieselbe Stelle als „nur Formatierung“ ausweist.
--
-- Die Erkennung nutzt jetzt dieselbe Normalisierung wie
-- src/features/knowledge/laws/compare.ts:
--   * Unicode-NFC,
--   * einheitliche Zeilenenden,
--   * Entfernen von Soft-Hyphen, Zero-Width-Zeichen und BOM,
--   * geschützte Leerzeichen werden zu normalen Leerzeichen,
--   * Leerraum wird zusammengefasst und außen getrimmt.
--
-- Zusätzlich wird derselbe sichtbare Normtext wie in compare.ts gebildet:
-- Überschrift plus Wortlaut plus strukturierte Absätze. Damit zählen
-- Formatierungsunterschiede in beiden Textwegen nicht als Änderung, während
-- echte Wortlaut- oder Absatzänderungen weiterhin erkannt werden.

CREATE OR REPLACE FUNCTION private.normalize_law_watch_text(p_value text)
RETURNS text
LANGUAGE plpgsql IMMUTABLE
SET search_path TO 'pg_catalog'
AS $$
DECLARE
  v_text text := coalesce(p_value, '');
BEGIN
  v_text := normalize(v_text, NFC);
  v_text := replace(v_text, E'\r\n', E'\n');
  v_text := replace(v_text, E'\r', E'\n');
  v_text := replace(v_text, chr(173), '');
  v_text := regexp_replace(
    v_text,
    '[' || chr(8203) || '-' || chr(8205) || ']',
    '',
    'g'
  );
  v_text := replace(v_text, chr(65279), '');
  v_text := regexp_replace(
    v_text,
    '[' || chr(160) || chr(8199) || chr(8239) || ']',
    ' ',
    'g'
  );
  v_text := regexp_replace(v_text, E'[ \t\f\v]+', ' ', 'g');
  v_text := regexp_replace(v_text, E' *\n *', E'\n', 'g');
  v_text := regexp_replace(v_text, E'\n{3,}', E'\n\n', 'g');
  RETURN btrim(v_text);
END $$;

REVOKE ALL ON FUNCTION private.normalize_law_watch_text(text)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.normalize_law_watch_canonical_text(
  p_heading text,
  p_text_content text,
  p_paragraphs jsonb
) RETURNS text
LANGUAGE plpgsql IMMUTABLE
SET search_path TO 'pg_catalog'
AS $$
DECLARE
  v_blocks text[] := ARRAY[]::text[];
  v_content text := btrim(coalesce(p_text_content, ''));
  v_paragraph jsonb;
  v_label text;
  v_heading text;
  v_text text;
  v_parts text[];
  v_block text;
BEGIN
  IF v_content <> '' THEN
    v_blocks := array_append(v_blocks, v_content);
  END IF;

  IF jsonb_typeof(coalesce(p_paragraphs, '[]'::jsonb)) = 'array' THEN
    FOR v_paragraph IN
      SELECT value FROM jsonb_array_elements(coalesce(p_paragraphs, '[]'::jsonb))
    LOOP
      CONTINUE WHEN jsonb_typeof(v_paragraph) <> 'object';
      v_label := btrim(coalesce(v_paragraph ->> 'label', ''));
      v_text := btrim(coalesce(v_paragraph ->> 'text', ''));
      v_heading := btrim(coalesce(v_paragraph ->> 'heading', ''));
      CONTINUE WHEN v_label = '' AND v_text = '';

      v_content := CASE
        WHEN v_heading <> '' THEN v_heading || ': ' || v_text
        ELSE v_text
      END;
      v_parts := ARRAY[]::text[];
      IF v_label <> '' THEN
        v_parts := array_append(v_parts, v_label);
      END IF;
      IF v_content <> '' THEN
        v_parts := array_append(v_parts, v_content);
      END IF;
      v_block := btrim(array_to_string(v_parts, ' '));
      IF v_block <> '' THEN
        v_blocks := array_append(v_blocks, v_block);
      END IF;
    END LOOP;
  END IF;

  RETURN private.normalize_law_watch_text(coalesce(p_heading, ''))
    || E'\n'
    || private.normalize_law_watch_text(array_to_string(v_blocks, E'\n\n'));
END $$;

REVOKE ALL ON FUNCTION private.normalize_law_watch_canonical_text(text, text, jsonb)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.law_watch_affected_provisions(
  p_previous uuid,
  p_next uuid,
  p_withdrawn boolean DEFAULT false
) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
WITH previous AS (
  SELECT
    pv.provision_id,
    p.canonical_key,
    pv.label,
    pv.heading,
    pv.status,
    pv.change_type,
    pv.text_content,
    pv.paragraphs
  FROM public.legal_provision_versions pv
  JOIN public.legal_provisions p ON p.id = pv.provision_id
  WHERE p_previous IS NOT NULL
    AND pv.act_version_id = p_previous
), next AS (
  SELECT
    pv.provision_id,
    p.canonical_key,
    pv.label,
    pv.heading,
    pv.status,
    pv.change_type,
    pv.text_content,
    pv.paragraphs
  FROM public.legal_provision_versions pv
  JOIN public.legal_provisions p ON p.id = pv.provision_id
  WHERE pv.act_version_id = p_next
), changed AS (
  SELECT
    coalesce(n.provision_id, p.provision_id) AS provision_id,
    coalesce(n.canonical_key, p.canonical_key) AS canonical_key,
    coalesce(n.label, p.label) AS label,
    CASE
      WHEN p_withdrawn OR n.provision_id IS NULL THEN 'removed'
      WHEN p.provision_id IS NULL THEN 'inserted'
      WHEN n.status IS DISTINCT FROM p.status THEN 'status'
      ELSE 'changed'
    END AS change
  FROM next n
  FULL JOIN previous p ON p.provision_id = n.provision_id
  WHERE p_withdrawn
    OR p.provision_id IS NULL
    OR n.provision_id IS NULL
    OR n.label IS DISTINCT FROM p.label
    OR n.heading IS DISTINCT FROM p.heading
    OR n.status IS DISTINCT FROM p.status
    OR n.change_type IS DISTINCT FROM p.change_type
    OR private.normalize_law_watch_canonical_text(n.heading, n.text_content, n.paragraphs)
       IS DISTINCT FROM
       private.normalize_law_watch_canonical_text(p.heading, p.text_content, p.paragraphs)
)
SELECT coalesce(
  jsonb_agg(
    jsonb_build_object(
      'provision_id', provision_id,
      'canonical_key', canonical_key,
      'label', label,
      'change', change
    )
    ORDER BY label, provision_id
  ),
  '[]'::jsonb
)
FROM changed;
$$;

ALTER FUNCTION private.law_watch_affected_provisions(uuid, uuid, boolean) OWNER TO postgres;
REVOKE ALL ON FUNCTION private.law_watch_affected_provisions(uuid, uuid, boolean)
  FROM PUBLIC, anon, authenticated;

COMMENT ON FUNCTION private.law_watch_affected_provisions(uuid, uuid, boolean) IS
  'Vergleicht die Normen zweier Fassungen über denselben normalisierten sichtbaren Text wie compare.ts und liefert neue, entfernte sowie inhaltlich geänderte Normen; reine Whitespace- oder Unicode-Formatänderungen zählen nicht.';
