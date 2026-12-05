-- Worttrennung im Rechtsbestand: Erkennung bereits importierter Trennfehler,
-- kontrollierte Korrektur ohne Verlust der Normidentität und append-only-
-- Protokoll.
--
-- Regeln:
--   - scannen und korrigieren dürfen nur Superadmins (legal_corpus_can_write),
--   - eine Korrektur ändert ausschließlich den Wortlaut einer Normfassung,
--     niemals provision_id, canonical_key, Fassungsbezug oder Verknüpfungen,
--   - unveröffentlichte Fassungen werden in place berichtigt, veröffentlichte
--     nur über eine neue unveröffentlichte Korrekturfassung,
--   - jede Änderung setzt die fachliche Prüfung zurück und wird im
--     append-only-Protokoll festgehalten,
--   - die Suche ist eine Prüfliste, keine automatische Korrektur.

CREATE TABLE IF NOT EXISTS public.legal_hyphenation_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  act_id uuid NOT NULL,
  version_id uuid NOT NULL,
  provision_id uuid NOT NULL,
  provision_version_id uuid NOT NULL,
  correction_version_id uuid,
  note text NOT NULL,
  old_hash text NOT NULL,
  new_hash text NOT NULL,
  actor uuid,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT legal_hyphenation_reports_note_check
    CHECK (note = btrim(note) AND length(note) BETWEEN 3 AND 1000
      AND note !~ '[[:cntrl:]]'),
  CONSTRAINT legal_hyphenation_reports_hash_check
    CHECK (old_hash ~ '^[0-9a-f]{64}$' AND new_hash ~ '^[0-9a-f]{64}$'),
  CONSTRAINT legal_hyphenation_reports_act_fkey
    FOREIGN KEY (act_id) REFERENCES public.legal_acts(id) ON DELETE CASCADE,
  CONSTRAINT legal_hyphenation_reports_version_fkey
    FOREIGN KEY (version_id) REFERENCES public.legal_act_versions(id) ON DELETE CASCADE,
  CONSTRAINT legal_hyphenation_reports_provision_fkey
    FOREIGN KEY (provision_id) REFERENCES public.legal_provisions(id) ON DELETE CASCADE,
  CONSTRAINT legal_hyphenation_reports_provision_version_fkey
    FOREIGN KEY (provision_version_id) REFERENCES public.legal_provision_versions(id) ON DELETE CASCADE
);

ALTER TABLE public.legal_hyphenation_reports OWNER TO postgres;

CREATE INDEX IF NOT EXISTS legal_hyphenation_reports_provision_idx
  ON public.legal_hyphenation_reports (provision_id, created_at DESC);

ALTER TABLE public.legal_hyphenation_reports ENABLE ROW LEVEL SECURITY;

-- Das Protokoll ist append-only und nur über die RPCs lesbar; Clients haben
-- weder Tabellenrechte noch Schreibpfade.
REVOKE ALL ON TABLE public.legal_hyphenation_reports FROM anon, authenticated;

-- Sucht im gespeicherten Bestand nach sichtbaren Trennartefakten. Die Suche
-- liefert ausschließlich Prüffälle; sie ändert und veröffentlicht nichts.
CREATE OR REPLACE FUNCTION public.legal_corpus_hyphenation_scan(
  p_limit integer DEFAULT 50,
  p_offset integer DEFAULT 0,
  p_include_unpublished boolean DEFAULT true,
  p_reason text DEFAULT NULL
)
RETURNS TABLE (
  version_id uuid,
  act_id uuid,
  act_title text,
  act_short_title text,
  version_label text,
  is_published boolean,
  provision_version_id uuid,
  provision_id uuid,
  canonical_key text,
  label text,
  heading text,
  issue text,
  matched text,
  snippet text
)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 200);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
BEGIN
  IF NOT public.legal_corpus_can_write() THEN
    RAISE EXCEPTION 'Nur Plattform-Superadmins dürfen den Rechtsbestand auf Trennfehler prüfen.'
      USING ERRCODE = '42501';
  END IF;
  IF v_reason IS NOT NULL AND v_reason NOT IN (
    'hyphenation_space',
    'hyphenation_missing',
    'hyphenation_split_word',
    'hyphenation_dangling'
  ) THEN
    RAISE EXCEPTION 'Unbekannte Trennfehlerart.' USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  WITH candidates AS (
    SELECT
      av.id AS version_id,
      av.act_id,
      a.title AS act_title,
      a.short_title AS act_short_title,
      av.version_label,
      av.is_published,
      pv.id AS provision_version_id,
      pv.provision_id,
      p.canonical_key,
      pv.label,
      pv.heading,
      pv.text_content,
      pv.text_content ~ '[a-zA-ZäöüÄÖÜß]+-[[:space:]]+[a-zA-ZäöüÄÖÜ]' AS is_space,
      pv.text_content ~ '[a-zA-ZäöüÄÖÜß]{5,}[[:space:]]+(derung|keit|heit|ung|schaft|lich|isch|tion|sion|ierung|weise|barkeit|fähigkeit|mäßig|lichen|licher|isches|ischen|jahre|jährig)' AS is_split,
      pv.text_content ~ '[a-zäöüß][A-ZÄÖÜ][a-zäöüß]{2,}' AS is_missing,
      pv.text_content ~ '[a-zA-ZäöüÄÖÜß]-[[:space:]]*$' AS is_dangling
    FROM public.legal_provision_versions pv
    JOIN public.legal_act_versions av ON av.id = pv.act_version_id
    JOIN public.legal_acts a ON a.id = av.act_id
    JOIN public.legal_provisions p ON p.id = pv.provision_id
    WHERE (av.is_published OR coalesce(p_include_unpublished, true))
  ),
  located AS (
    SELECT
      candidates.*,
      hits.issue,
      CASE hits.issue
        WHEN 'hyphenation_space'
          THEN substring(text_content from '[a-zA-ZäöüÄÖÜß]+-[[:space:]]+[a-zA-ZäöüÄÖÜ]')
        WHEN 'hyphenation_split_word'
          THEN substring(text_content from '[a-zA-ZäöüÄÖÜß]{5,}[[:space:]]+(derung|keit|heit|ung|schaft|lich|isch|tion|sion|ierung|weise|barkeit|fähigkeit|mäßig|lichen|licher|isches|ischen|jahre|jährig)')
        WHEN 'hyphenation_missing'
          THEN substring(text_content from '[a-zäöüß][A-ZÄÖÜ][a-zäöüß]{2,}')
        WHEN 'hyphenation_dangling'
          THEN substring(text_content from '[a-zA-ZäöüÄÖÜß]-[[:space:]]*$')
      END AS hit
    FROM candidates
    CROSS JOIN LATERAL (
      SELECT cases.issue
      FROM (VALUES
        ('hyphenation_space'),
        ('hyphenation_split_word'),
        ('hyphenation_missing'),
        ('hyphenation_dangling')
      ) AS cases(issue)
      WHERE CASE cases.issue
        WHEN 'hyphenation_space' THEN candidates.is_space
        WHEN 'hyphenation_split_word' THEN candidates.is_split
        WHEN 'hyphenation_missing' THEN candidates.is_missing
        WHEN 'hyphenation_dangling' THEN candidates.is_dangling
        ELSE false
      END
        AND (v_reason IS NULL OR cases.issue = v_reason)
    ) AS hits
  )
  SELECT
    located.version_id,
    located.act_id,
    located.act_title,
    located.act_short_title,
    located.version_label,
    located.is_published,
    located.provision_version_id,
    located.provision_id,
    located.canonical_key,
    located.label,
    located.heading,
    located.issue,
    coalesce(located.hit, '') AS matched,
    substring(
      located.text_content,
      greatest(coalesce(strpos(located.text_content, located.hit), 1) - 60, 1),
      160
    ) AS snippet
  FROM located
  ORDER BY located.act_title, located.version_label, located.label,
    located.provision_version_id, located.issue
  LIMIT v_limit
  OFFSET v_offset;
END $$;

ALTER FUNCTION public.legal_corpus_hyphenation_scan(integer, integer, boolean, text) OWNER TO postgres;

-- Vollständiger Wortlaut einer Normfassung für die Korrekturmaske; nur
-- Superadmins, nur lesend.
CREATE OR REPLACE FUNCTION public.legal_corpus_hyphenation_provision(p_provision_version uuid)
RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_result jsonb;
BEGIN
  IF NOT public.legal_corpus_can_write() THEN
    RAISE EXCEPTION 'Nur Plattform-Superadmins dürfen Normfassungen für die Korrektur lesen.'
      USING ERRCODE = '42501';
  END IF;

  SELECT jsonb_build_object(
    'provision_version_id', pv.id,
    'version_id', av.id,
    'version_label', av.version_label,
    'is_published', av.is_published,
    'provision_id', pv.provision_id,
    'canonical_key', p.canonical_key,
    'label', pv.label,
    'heading', pv.heading,
    'text_content', pv.text_content,
    'content_hash', pv.content_hash,
    'revision', pv.revision
  )
  INTO v_result
  FROM public.legal_provision_versions pv
  JOIN public.legal_act_versions av ON av.id = pv.act_version_id
  JOIN public.legal_provisions p ON p.id = pv.provision_id
  WHERE pv.id = p_provision_version;

  RETURN v_result;
END $$;

ALTER FUNCTION public.legal_corpus_hyphenation_provision(uuid) OWNER TO postgres;

-- Berichtigt den Wortlaut genau einer Normfassung. Die Normidentität
-- (provision_id, canonical_key) und der Fassungsbezug bleiben unverändert;
-- veröffentlichte Fassungen werden als neue Korrekturfassung kopiert.
CREATE OR REPLACE FUNCTION public.legal_corpus_hyphenation_correct(
  p_provision_version uuid,
  p_revision integer,
  p_text text,
  p_reason text
)
RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_version public.legal_act_versions;
  v_pv public.legal_provision_versions;
  v_new public.legal_provision_versions;
  v_correction jsonb;
  v_draft_id uuid;
  v_canonical_key text;
  v_note text := btrim(coalesce(p_reason, ''));
  v_hash text;
  v_correction_label text;
BEGIN
  IF NOT public.legal_corpus_can_write() THEN
    RAISE EXCEPTION 'Nur Plattform-Superadmins dürfen Trennfehler berichtigen.'
      USING ERRCODE = '42501';
  END IF;
  IF v_note = '' OR length(v_note) > 1000 THEN
    RAISE EXCEPTION 'Eine Korrektur benötigt eine Begründung bis 1000 Zeichen.'
      USING ERRCODE = '22023';
  END IF;
  IF translate(v_note, E'\n\r\t', '') ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'Die Begründung enthält unzulässige Steuerzeichen.'
      USING ERRCODE = '22023';
  END IF;
  IF p_text IS NULL OR length(p_text) > 2000000 THEN
    RAISE EXCEPTION 'Der Normtext fehlt oder ist zu lang.' USING ERRCODE = '22023';
  END IF;
  IF translate(p_text, E'\n\r\t', '') ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'Der Normtext enthält unzulässige Steuerzeichen.'
      USING ERRCODE = '22023';
  END IF;

  -- Sperrreihenfolge wie in legal_corpus_admin_version_edit: erst die
  -- Fassung, dann die Normfassung.
  SELECT pv2.act_version_id INTO v_draft_id
  FROM public.legal_provision_versions pv2
  WHERE pv2.id = p_provision_version;
  IF v_draft_id IS NULL THEN
    RAISE EXCEPTION 'Die Normfassung existiert nicht.' USING ERRCODE = '23503';
  END IF;

  SELECT * INTO v_version
  FROM public.legal_act_versions
  WHERE id = v_draft_id
  FOR UPDATE;

  SELECT * INTO v_pv
  FROM public.legal_provision_versions
  WHERE id = p_provision_version
  FOR UPDATE;
  IF v_pv.act_version_id IS DISTINCT FROM v_version.id THEN
    RAISE EXCEPTION 'Die Normfassung wurde inzwischen verschoben. Bitte neu laden.'
      USING ERRCODE = '40001';
  END IF;
  IF v_pv.revision IS DISTINCT FROM p_revision THEN
    RAISE EXCEPTION 'Die Normfassung wurde inzwischen geändert. Bitte neu laden.'
      USING ERRCODE = 'PT409';
  END IF;

  SELECT p.canonical_key INTO v_canonical_key
  FROM public.legal_provisions p
  WHERE p.id = v_pv.provision_id;

  IF v_pv.text_content = p_text THEN
    RETURN jsonb_build_object(
      'applied', false,
      'unchanged', true,
      'published_source', v_version.is_published,
      'version_id', v_version.id,
      'correction_version_id', NULL,
      'provision_version_id', v_pv.id,
      'provision_id', v_pv.provision_id,
      'canonical_key', v_canonical_key,
      'revision', v_pv.revision,
      'requires_review', false
    );
  END IF;

  IF v_version.is_published THEN
    -- Veröffentlichte Fassungen bleiben unverändert; die Korrektur entsteht
    -- als neue, unveröffentlichte Fassung mit derselben Normidentität.
    v_correction_label := left('Worttrennungskorrektur zu ' || v_version.version_label, 200);
    v_correction := public.legal_corpus_admin_correction_create(
      v_version.id, v_correction_label, left(v_note, 1000)
    );
    v_draft_id := (v_correction ->> 'id')::uuid;

    UPDATE public.legal_act_versions
    SET revision = revision + 1
    WHERE id = v_draft_id;

    UPDATE public.legal_provision_versions
    SET text_content = p_text,
        content_hash = public.legal_admin_provision_hash(label, heading, p_text),
        verification_status = 'unverified',
        verified_at = NULL,
        verified_by = NULL,
        revision = revision + 1
    WHERE act_version_id = v_draft_id
      AND provision_id = v_pv.provision_id
    RETURNING * INTO v_new;

    IF v_new.id IS NULL THEN
      RAISE EXCEPTION 'Die Korrekturfassung enthält die Norm nicht.' USING ERRCODE = '23503';
    END IF;

    SELECT encode(
      sha256(convert_to(
        coalesce(string_agg(content_hash, '' ORDER BY sort_order, label, id), ''),
        'UTF8'
      )),
      'hex'
    )
    INTO v_hash
    FROM public.legal_provision_versions
    WHERE act_version_id = v_draft_id;

    UPDATE public.legal_act_versions
    SET content_hash = v_hash
    WHERE id = v_draft_id;

    INSERT INTO public.legal_hyphenation_reports (
      act_id, version_id, provision_id, provision_version_id,
      correction_version_id, note, old_hash, new_hash, actor
    ) VALUES (
      v_version.act_id, v_version.id, v_pv.provision_id, v_pv.id,
      v_draft_id, v_note, v_pv.content_hash, v_new.content_hash, auth.uid()
    );

    RETURN jsonb_build_object(
      'applied', false,
      'unchanged', false,
      'published_source', true,
      'version_id', v_version.id,
      'correction_version_id', v_draft_id,
      'provision_version_id', v_new.id,
      'provision_id', v_new.provision_id,
      'canonical_key', v_canonical_key,
      'revision', v_new.revision,
      'requires_review', true
    );
  END IF;

  UPDATE public.legal_provision_versions
  SET text_content = p_text,
      content_hash = public.legal_admin_provision_hash(label, heading, p_text),
      verification_status = 'unverified',
      verified_at = NULL,
      verified_by = NULL,
      revision = revision + 1
  WHERE id = v_pv.id
  RETURNING * INTO v_new;

  SELECT encode(
    sha256(convert_to(
      coalesce(string_agg(content_hash, '' ORDER BY sort_order, label, id), ''),
      'UTF8'
    )),
    'hex'
  )
  INTO v_hash
  FROM public.legal_provision_versions
  WHERE act_version_id = v_version.id;

  UPDATE public.legal_act_versions
  SET content_hash = v_hash,
      verification_status = 'unverified',
      verified_at = NULL,
      verified_by = NULL,
      revision = revision + 1
  WHERE id = v_version.id;

  INSERT INTO public.legal_hyphenation_reports (
    act_id, version_id, provision_id, provision_version_id,
    correction_version_id, note, old_hash, new_hash, actor
  ) VALUES (
    v_version.act_id, v_version.id, v_pv.provision_id, v_pv.id,
    NULL, v_note, v_pv.content_hash, v_new.content_hash, auth.uid()
  );

  RETURN jsonb_build_object(
    'applied', true,
    'unchanged', false,
    'published_source', false,
    'version_id', v_version.id,
    'correction_version_id', NULL,
    'provision_version_id', v_new.id,
    'provision_id', v_new.provision_id,
    'canonical_key', v_canonical_key,
    'revision', v_new.revision,
    'requires_review', false
  );
END $$;

ALTER FUNCTION public.legal_corpus_hyphenation_correct(uuid, integer, text, text) OWNER TO postgres;

-- Append-only-Verlauf der Korrekturen; nur Superadmins.
CREATE OR REPLACE FUNCTION public.legal_corpus_hyphenation_history(
  p_limit integer DEFAULT 50,
  p_offset integer DEFAULT 0
)
RETURNS TABLE (
  report_id uuid,
  act_title text,
  act_short_title text,
  provision_label text,
  note text,
  correction_version_id uuid,
  actor uuid,
  created_at timestamp with time zone
)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 200);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
BEGIN
  IF NOT public.legal_corpus_can_write() THEN
    RAISE EXCEPTION 'Nur Plattform-Superadmins dürfen den Korrekturverlauf lesen.'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    r.id,
    a.title,
    a.short_title,
    pv.label,
    r.note,
    r.correction_version_id,
    r.actor,
    r.created_at
  FROM public.legal_hyphenation_reports r
  JOIN public.legal_acts a ON a.id = r.act_id
  JOIN public.legal_provision_versions pv ON pv.id = r.provision_version_id
  ORDER BY r.created_at DESC
  LIMIT v_limit
  OFFSET v_offset;
END $$;

ALTER FUNCTION public.legal_corpus_hyphenation_history(integer, integer) OWNER TO postgres;

REVOKE ALL ON FUNCTION public.legal_corpus_hyphenation_scan(integer, integer, boolean, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.legal_corpus_hyphenation_provision(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.legal_corpus_hyphenation_correct(uuid, integer, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.legal_corpus_hyphenation_history(integer, integer) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.legal_corpus_hyphenation_scan(integer, integer, boolean, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.legal_corpus_hyphenation_provision(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.legal_corpus_hyphenation_correct(uuid, integer, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.legal_corpus_hyphenation_history(integer, integer) TO authenticated, service_role;

COMMENT ON FUNCTION public.legal_corpus_hyphenation_scan(integer, integer, boolean, text) IS
  'Sucht im Bestand nach sichtbaren Trennartefakten (Bindestrich mit Leerzeichen, fehlender Bindestrich, getrenntes Wortende, offener Bindestrich); nur Superadmin, nur Prüfliste.';
COMMENT ON FUNCTION public.legal_corpus_hyphenation_provision(uuid) IS
  'Vollständiger Wortlaut einer Normfassung für die Korrekturmaske; nur Superadmin.';
COMMENT ON FUNCTION public.legal_corpus_hyphenation_correct(uuid, integer, text, text) IS
  'Berichtigt den Wortlaut einer Normfassung ohne Verlust der Normidentität; unveröffentlichte Fassungen in place, veröffentlichte als neue Korrekturfassung; setzt die Prüfung zurück.';
COMMENT ON FUNCTION public.legal_corpus_hyphenation_history(integer, integer) IS
  'Append-only-Verlauf der Worttrennungskorrekturen; nur Superadmin.';
