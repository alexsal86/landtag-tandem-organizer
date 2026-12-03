-- Nachträgliche Korrekturen am zentralen Rechtsdatenbestand.
--
-- Stammdaten einer Akte (Titel, Kurzbezeichnung, Fundstelle, Quelle …) dürfen
-- jederzeit berichtigt werden; kanonischer Schlüssel und Zuständigkeit bleiben
-- unveränderlich. Unveröffentlichte Fassungen samt Normtexten sind bearbeitbar.
-- Veröffentlichte Fassungen bleiben unveränderlich; für sie wird eine neue,
-- unveröffentlichte Korrekturfassung geklont, die geprüft und veröffentlicht
-- werden muss. So bleibt der veröffentlichte Wortlaut nachvollziehbar.

-- Inhaltsprüfsumme einer manuell bearbeiteten Normfassung. Importierte
-- Fassungen behalten ihre vom Import gelieferte Prüfsumme; erst eine Änderung
-- über die Verwaltung ersetzt sie durch diese deterministische Berechnung.
CREATE OR REPLACE FUNCTION public.legal_admin_provision_hash(
  p_label text,
  p_heading text,
  p_text_content text
) RETURNS text
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public', 'extensions', 'pg_temp'
    AS $$
  SELECT encode(
    sha256(convert_to(
      coalesce(p_label, '') || E'\n'
      || coalesce(p_heading, '') || E'\n'
      || coalesce(p_text_content, ''),
      'UTF8'
    )),
    'hex'
  );
$$;

ALTER FUNCTION public.legal_admin_provision_hash(text, text, text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.legal_admin_provision_hash(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.legal_admin_provision_hash(text, text, text) TO authenticated, service_role;

-- Stammdaten einer Rechtsvorschrift berichtigen. Die dauerhafte Identität
-- (canonical_key, jurisdiction) wird nicht angetastet.
CREATE OR REPLACE FUNCTION public.legal_corpus_admin_act_update(
  p_act uuid,
  p_revision integer,
  p_title text,
  p_short_title text,
  p_official_abbreviation text DEFAULT NULL,
  p_gliederungsnummer text DEFAULT NULL,
  p_official_reference text DEFAULT NULL,
  p_source_url text DEFAULT NULL,
  p_description text DEFAULT ''
) RETURNS public.legal_acts
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_act public.legal_acts;
  v_title text := btrim(coalesce(p_title, ''));
  v_short_title text := btrim(coalesce(p_short_title, ''));
  v_abbreviation text := nullif(btrim(coalesce(p_official_abbreviation, '')), '');
  v_gliederungsnummer text := nullif(btrim(coalesce(p_gliederungsnummer, '')), '');
  v_official_reference text := nullif(btrim(coalesce(p_official_reference, '')), '');
  v_source_url text := nullif(btrim(coalesce(p_source_url, '')), '');
  v_description text := btrim(coalesce(p_description, ''));
BEGIN
  IF NOT public.legal_corpus_can_write() THEN
    RAISE EXCEPTION 'Nur Plattform-Superadmins dürfen den öffentlichen Rechtsbestand pflegen.'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_act
  FROM public.legal_acts
  WHERE id = p_act
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Die Rechtsvorschrift existiert nicht.' USING ERRCODE = '23503';
  END IF;
  IF v_act.revision IS DISTINCT FROM p_revision THEN
    RAISE EXCEPTION 'Die Rechtsvorschrift wurde inzwischen geändert. Bitte neu laden.'
      USING ERRCODE = 'PT409';
  END IF;

  IF v_title = '' OR length(v_title) > 500 OR v_title ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'Der Titel muss 1–500 Zeichen lang sein und darf keine Steuerzeichen enthalten.'
      USING ERRCODE = '22023';
  END IF;
  IF v_short_title = '' OR length(v_short_title) > 160 OR v_short_title ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'Die Kurzbezeichnung muss 1–160 Zeichen lang sein und darf keine Steuerzeichen enthalten.'
      USING ERRCODE = '22023';
  END IF;
  IF v_abbreviation IS NOT NULL AND (length(v_abbreviation) > 120 OR v_abbreviation ~ '[[:cntrl:]]') THEN
    RAISE EXCEPTION 'Die amtliche Abkürzung ist ungültig.' USING ERRCODE = '22023';
  END IF;
  IF v_gliederungsnummer IS NOT NULL AND (length(v_gliederungsnummer) > 80 OR v_gliederungsnummer ~ '[[:cntrl:]]') THEN
    RAISE EXCEPTION 'Die Gliederungsnummer ist ungültig.' USING ERRCODE = '22023';
  END IF;
  IF v_official_reference IS NOT NULL AND (length(v_official_reference) > 300 OR v_official_reference ~ '[[:cntrl:]]') THEN
    RAISE EXCEPTION 'Die amtliche Fundstelle ist ungültig.' USING ERRCODE = '22023';
  END IF;
  IF v_source_url IS NOT NULL AND (
    length(v_source_url) > 2048 OR v_source_url !~* '^https?://[^[:space:][:cntrl:]]+$'
  ) THEN
    RAISE EXCEPTION 'Die Quellen-URL muss mit http:// oder https:// beginnen und darf keine Leer- oder Steuerzeichen enthalten.'
      USING ERRCODE = '22023';
  END IF;
  IF length(v_description) > 4000 THEN
    RAISE EXCEPTION 'Die Beschreibung darf höchstens 4000 Zeichen lang sein.' USING ERRCODE = '22023';
  END IF;

  UPDATE public.legal_acts
  SET title = v_title,
      short_title = v_short_title,
      official_abbreviation = v_abbreviation,
      gliederungsnummer = v_gliederungsnummer,
      official_reference = v_official_reference,
      source_url = v_source_url,
      description = v_description,
      updated_by = auth.uid(),
      revision = revision + 1
  WHERE id = v_act.id
  RETURNING * INTO v_act;

  RETURN v_act;
END $$;

ALTER FUNCTION public.legal_corpus_admin_act_update(uuid, integer, text, text, text, text, text, text, text) OWNER TO postgres;

-- Metadaten und Normtexte einer unveröffentlichten Fassung atomar berichtigen.
-- Eine Änderung setzt die fachliche Prüfung zurück, weil sich der Inhalt
-- geändert hat. Veröffentlichte Fassungen werden vor jeder Änderung abgewiesen.
CREATE OR REPLACE FUNCTION public.legal_corpus_admin_version_edit(
  p_version uuid,
  p_revision integer,
  p_version_label text,
  p_status text,
  p_completeness text,
  p_valid_from date,
  p_valid_to date DEFAULT NULL,
  p_promulgated_on date DEFAULT NULL,
  p_official_reference text DEFAULT NULL,
  p_source_url text DEFAULT NULL,
  p_notes text DEFAULT NULL,
  p_items jsonb DEFAULT '[]'::jsonb
) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_version public.legal_act_versions;
  v_item jsonb;
  v_pv public.legal_provision_versions;
  v_label text;
  v_heading text;
  v_text text;
  v_version_label text := btrim(coalesce(p_version_label, ''));
  v_notes text := nullif(btrim(coalesce(p_notes, '')), '');
  v_official_reference text := nullif(btrim(coalesce(p_official_reference, '')), '');
  v_source_url text := nullif(btrim(coalesce(p_source_url, '')), '');
  v_items jsonb := coalesce(p_items, '[]'::jsonb);
  v_meta_changed boolean := false;
  v_provisions_changed boolean := false;
  v_hash text;
BEGIN
  IF NOT public.legal_corpus_can_write() THEN
    RAISE EXCEPTION 'Nur Plattform-Superadmins dürfen den öffentlichen Rechtsbestand pflegen.'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_version
  FROM public.legal_act_versions
  WHERE id = p_version
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Die Fassung existiert nicht.' USING ERRCODE = '23503';
  END IF;
  IF v_version.is_published THEN
    RAISE EXCEPTION 'Veröffentlichte Fassungen sind unveränderlich. Bitte eine Korrekturfassung anlegen.'
      USING ERRCODE = '22023';
  END IF;
  IF v_version.revision IS DISTINCT FROM p_revision THEN
    RAISE EXCEPTION 'Die Fassung wurde inzwischen geändert. Bitte neu laden.'
      USING ERRCODE = 'PT409';
  END IF;

  IF v_version_label = '' OR length(v_version_label) > 200 OR v_version_label ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'Die Fassungsbezeichnung muss 1–200 Zeichen lang sein und darf keine Steuerzeichen enthalten.'
      USING ERRCODE = '22023';
  END IF;
  IF p_status NOT IN ('draft', 'future', 'in_force', 'repealed', 'unknown') THEN
    RAISE EXCEPTION 'Unbekannter Fassungsstatus.' USING ERRCODE = '22023';
  END IF;
  IF p_completeness NOT IN ('complete', 'partial', 'unknown') THEN
    RAISE EXCEPTION 'Unbekannter Vollständigkeitsstatus.' USING ERRCODE = '22023';
  END IF;
  IF p_valid_from IS NULL THEN
    RAISE EXCEPTION 'Ein Gültigkeitsbeginn ist erforderlich.' USING ERRCODE = '22023';
  END IF;
  IF p_valid_to IS NOT NULL AND p_valid_to <= p_valid_from THEN
    RAISE EXCEPTION 'Das Gültigkeitsende muss nach dem Gültigkeitsbeginn liegen.'
      USING ERRCODE = '22023';
  END IF;
  IF p_status = 'repealed' AND p_valid_to IS NULL THEN
    RAISE EXCEPTION 'Eine aufgehobene Fassung benötigt ein Außerkrafttretensdatum.'
      USING ERRCODE = '22023';
  END IF;
  IF v_version.version_kind = 'parliamentary_draft' AND p_status <> 'draft' THEN
    RAISE EXCEPTION 'Parlamentarische Entwürfe bleiben im Status draft.' USING ERRCODE = '22023';
  END IF;
  IF v_version.version_kind = 'official_promulgation'
     AND (v_official_reference IS NULL OR p_promulgated_on IS NULL) THEN
    RAISE EXCEPTION 'Eine amtliche Verkündung benötigt Fundstelle und Verkündungsdatum.'
      USING ERRCODE = '22023';
  END IF;
  IF v_official_reference IS NOT NULL
     AND (length(v_official_reference) > 300 OR v_official_reference ~ '[[:cntrl:]]') THEN
    RAISE EXCEPTION 'Die amtliche Fundstelle ist ungültig.' USING ERRCODE = '22023';
  END IF;
  IF v_source_url IS NOT NULL AND (
    length(v_source_url) > 2048 OR v_source_url !~* '^https?://[^[:space:][:cntrl:]]+$'
  ) THEN
    RAISE EXCEPTION 'Die Quellen-URL ist ungültig.' USING ERRCODE = '22023';
  END IF;
  IF v_notes IS NOT NULL AND (
    length(v_notes) > 4000
    OR translate(v_notes, E'\n\r\t', '') ~ '[[:cntrl:]]'
  ) THEN
    RAISE EXCEPTION 'Die Fassungsnotizen sind ungültig.' USING ERRCODE = '22023';
  END IF;

  v_meta_changed :=
    v_version.version_label IS DISTINCT FROM v_version_label
    OR v_version.status IS DISTINCT FROM p_status
    OR v_version.completeness IS DISTINCT FROM p_completeness
    OR v_version.valid_from IS DISTINCT FROM p_valid_from
    OR v_version.valid_to IS DISTINCT FROM p_valid_to
    OR v_version.promulgated_on IS DISTINCT FROM p_promulgated_on
    OR v_version.official_reference IS DISTINCT FROM v_official_reference
    OR v_version.source_url IS DISTINCT FROM v_source_url
    OR v_version.notes IS DISTINCT FROM v_notes;

  IF jsonb_typeof(v_items) <> 'array' THEN
    RAISE EXCEPTION 'Die Normänderungen müssen als Liste übergeben werden.' USING ERRCODE = '22023';
  END IF;
  IF jsonb_array_length(v_items) > 5000 THEN
    RAISE EXCEPTION 'Zu viele Normänderungen in einem Vorgang.' USING ERRCODE = '22023';
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(v_items) AS item(value) LOOP
    IF jsonb_typeof(v_item) <> 'object' THEN
      RAISE EXCEPTION 'Ungültiger Normänderungseintrag.' USING ERRCODE = '22023';
    END IF;
    IF coalesce(v_item->>'id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' THEN
      RAISE EXCEPTION 'Ungültige Normfassungs-ID.' USING ERRCODE = '22023';
    END IF;

    v_label := btrim(coalesce(v_item->>'label', ''));
    v_heading := nullif(btrim(coalesce(v_item->>'heading', '')), '');
    v_text := coalesce(v_item->>'text_content', '');

    IF v_label = '' OR length(v_label) > 200 OR v_label ~ '[[:cntrl:]]' THEN
      RAISE EXCEPTION 'Die Normbezeichnung muss 1–200 Zeichen lang sein und darf keine Steuerzeichen enthalten.'
        USING ERRCODE = '22023';
    END IF;
    IF v_heading IS NOT NULL AND (length(v_heading) > 500 OR v_heading ~ '[[:cntrl:]]') THEN
      RAISE EXCEPTION 'Die Normüberschrift ist ungültig.' USING ERRCODE = '22023';
    END IF;
    IF length(v_text) > 2000000 THEN
      RAISE EXCEPTION 'Der Normtext ist zu lang.' USING ERRCODE = '22023';
    END IF;

    SELECT * INTO v_pv
    FROM public.legal_provision_versions
    WHERE id = (v_item->>'id')::uuid
      AND act_version_id = p_version
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Die Norm gehört nicht zu dieser Fassung.' USING ERRCODE = '23503';
    END IF;

    IF v_pv.label IS DISTINCT FROM v_label
       OR v_pv.heading IS DISTINCT FROM v_heading
       OR v_pv.text_content IS DISTINCT FROM v_text THEN
      UPDATE public.legal_provision_versions
      SET label = v_label,
          heading = v_heading,
          text_content = v_text,
          content_hash = public.legal_admin_provision_hash(v_label, v_heading, v_text),
          verification_status = 'unverified',
          verified_at = NULL,
          verified_by = NULL,
          revision = revision + 1
      WHERE id = v_pv.id;

      v_provisions_changed := true;
    END IF;
  END LOOP;

  IF v_meta_changed OR v_provisions_changed THEN
    IF v_provisions_changed THEN
      SELECT encode(
        sha256(convert_to(
          coalesce(string_agg(content_hash, '' ORDER BY sort_order, label, id), ''),
          'UTF8'
        )),
        'hex'
      )
      INTO v_hash
      FROM public.legal_provision_versions
      WHERE act_version_id = p_version;
    ELSE
      v_hash := v_version.content_hash;
    END IF;

    UPDATE public.legal_act_versions
    SET version_label = v_version_label,
        status = p_status,
        completeness = p_completeness,
        valid_from = p_valid_from,
        valid_to = p_valid_to,
        promulgated_on = p_promulgated_on,
        official_reference = v_official_reference,
        source_url = v_source_url,
        notes = v_notes,
        content_hash = v_hash,
        verification_status = 'unverified',
        verified_at = NULL,
        verified_by = NULL,
        revision = revision + 1
    WHERE id = v_version.id;
  END IF;

  SELECT * INTO v_version FROM public.legal_act_versions WHERE id = p_version;
  RETURN to_jsonb(v_version);
END $$;

ALTER FUNCTION public.legal_corpus_admin_version_edit(uuid, integer, text, text, text, date, date, date, text, text, text, jsonb) OWNER TO postgres;

-- Eine veröffentlichte Fassung wird als neue, unveröffentlichte
-- Korrekturfassung geklont. Der veröffentlichte Wortlaut bleibt unverändert.
CREATE OR REPLACE FUNCTION public.legal_corpus_admin_correction_create(
  p_source_version uuid,
  p_version_label text,
  p_reason text
) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_source public.legal_act_versions;
  v_version public.legal_act_versions;
  v_label text := btrim(coalesce(p_version_label, ''));
  v_reason text := btrim(coalesce(p_reason, ''));
  v_kind text;
  v_status text;
  v_source_key text;
BEGIN
  IF NOT public.legal_corpus_can_write() THEN
    RAISE EXCEPTION 'Nur Plattform-Superadmins dürfen den öffentlichen Rechtsbestand pflegen.'
      USING ERRCODE = '42501';
  END IF;
  IF v_reason = '' OR length(v_reason) > 1000 THEN
    RAISE EXCEPTION 'Eine Korrektur benötigt eine Begründung bis 1000 Zeichen.'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_source
  FROM public.legal_act_versions
  WHERE id = p_source_version
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Die Ausgangsfassung existiert nicht.' USING ERRCODE = '23503';
  END IF;

  v_kind := CASE
    WHEN v_source.version_kind = 'parliamentary_draft' THEN 'parliamentary_draft'
    ELSE 'consolidated'
  END;
  v_status := CASE
    WHEN v_kind = 'parliamentary_draft' THEN 'draft'
    ELSE v_source.status
  END;
  IF v_label = '' THEN
    v_label := left(v_source.version_label || ' – Korrektur', 200);
  END IF;
  IF length(v_label) > 200 OR v_label ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'Die Fassungsbezeichnung ist ungültig.' USING ERRCODE = '22023';
  END IF;

  v_source_key := 'manual/correction.' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);

  INSERT INTO public.legal_act_versions (
    act_id, version_kind, version_label, status, completeness,
    valid_from, valid_to, promulgated_on, official_reference,
    source_key, source_url, source_document_id, source_retrieved_at,
    verification_status, verified_at, verified_by, content_hash,
    provenance, is_published, imported_at, imported_by, notes,
    change_kind, correction_reason
  ) VALUES (
    v_source.act_id, v_kind, v_label, v_status, v_source.completeness,
    v_source.valid_from, v_source.valid_to, v_source.promulgated_on, v_source.official_reference,
    v_source_key, v_source.source_url, v_source.source_document_id, v_source.source_retrieved_at,
    'unverified', NULL, NULL, v_source.content_hash,
    coalesce(v_source.provenance, '{}'::jsonb) || jsonb_build_object(
      'correction_of', v_source.id,
      'correction_of_label', v_source.version_label,
      'correction_reason', v_reason
    ),
    false, now(), auth.uid(),
    left('Korrekturfassung zu ' || v_source.version_label || E'\n' || v_reason, 4000),
    'technical_correction', v_reason
  )
  RETURNING * INTO v_version;

  INSERT INTO public.legal_provision_versions (
    act_id, act_version_id, provision_id, parent_provision_id,
    label, heading, text_content, text_format, sort_order,
    status, change_type, completeness, valid_from, valid_to,
    source_key, source_url, source_document_id, source_retrieved_at,
    verification_status, verified_at, verified_by, content_hash,
    provenance, imported_at, imported_by
  )
  SELECT
    pv.act_id, v_version.id, pv.provision_id, pv.parent_provision_id,
    pv.label, pv.heading, pv.text_content, pv.text_format, pv.sort_order,
    pv.status, 'corrected', pv.completeness, pv.valid_from, pv.valid_to,
    pv.source_key, pv.source_url, pv.source_document_id, pv.source_retrieved_at,
    'unverified', NULL, NULL, pv.content_hash,
    coalesce(pv.provenance, '{}'::jsonb) || jsonb_build_object(
      'correction_of', pv.id,
      'correction_of_version', v_source.id
    ),
    now(), auth.uid()
  FROM public.legal_provision_versions pv
  WHERE pv.act_version_id = v_source.id;

  RETURN to_jsonb(v_version);
END $$;

ALTER FUNCTION public.legal_corpus_admin_correction_create(uuid, text, text) OWNER TO postgres;

REVOKE ALL ON FUNCTION public.legal_corpus_admin_act_update(uuid, integer, text, text, text, text, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.legal_corpus_admin_version_edit(uuid, integer, text, text, text, date, date, date, text, text, text, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.legal_corpus_admin_correction_create(uuid, text, text) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.legal_corpus_admin_act_update(uuid, integer, text, text, text, text, text, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.legal_corpus_admin_version_edit(uuid, integer, text, text, text, date, date, date, text, text, text, jsonb) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.legal_corpus_admin_correction_create(uuid, text, text) TO authenticated, service_role;

COMMENT ON FUNCTION public.legal_corpus_admin_act_update(uuid, integer, text, text, text, text, text, text, text) IS
  'Berichtigt Stammdaten einer Rechtsvorschrift mit Revisionsschutz; nur Superadmin.';
COMMENT ON FUNCTION public.legal_corpus_admin_version_edit(uuid, integer, text, text, text, date, date, date, text, text, text, jsonb) IS
  'Berichtigt Metadaten und Normtexte einer unveröffentlichten Fassung atomar; setzt die Prüfung zurück; nur Superadmin.';
COMMENT ON FUNCTION public.legal_corpus_admin_correction_create(uuid, text, text) IS
  'Kopiert eine Fassung als neue unveröffentlichte Korrekturfassung; die Ausgangsfassung bleibt unverändert; nur Superadmin.';

-- Zurückgerollter Selbsttest für die Korrekturwege. Superadmins prüfen die
-- vollständigen Abläufe; normale Büromitglieder prüfen das Schreibgate.
CREATE OR REPLACE FUNCTION public.legal_corpus_edit_selftest()
RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_key text := 'selftest/legal-edit/' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
  v_act public.legal_acts;
  v_updated_act public.legal_acts;
  v_version public.legal_act_versions;
  v_published public.legal_act_versions;
  v_correction public.legal_act_versions;
  v_provision public.legal_provisions;
  v_pv public.legal_provision_versions;
  v_document jsonb;
  v_correction_document jsonb;
  v_checks jsonb := '{}'::jsonb;
  v_gate_enforced boolean := false;
  v_old_hash text;
  v_new_hash text;
  v_old_text text;
  v_new_text text;
  v_revision integer;
  v_published_guard boolean := false;
  v_revision_guard boolean := false;
  v_validation_guard boolean := false;
  v_ok boolean := false;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Keine Anmeldung' USING ERRCODE = '42501';
  END IF;

  IF NOT public.legal_corpus_can_write() THEN
    v_gate_enforced := true;
    BEGIN
      PERFORM public.legal_corpus_admin_act_update(
        gen_random_uuid(), 1, 'Titel', 'Kurz', NULL, NULL, NULL, NULL, ''
      );
      v_gate_enforced := false;
    EXCEPTION WHEN SQLSTATE '42501' THEN NULL;
    END;
    BEGIN
      PERFORM public.legal_corpus_admin_version_edit(
        gen_random_uuid(), 1, 'Fassung', 'in_force', 'unknown', DATE '2026-01-01'
      );
      v_gate_enforced := false;
    EXCEPTION WHEN SQLSTATE '42501' THEN NULL;
    END;
    BEGIN
      PERFORM public.legal_corpus_admin_correction_create(
        gen_random_uuid(), 'Korrektur', 'Test'
      );
      v_gate_enforced := false;
    EXCEPTION WHEN SQLSTATE '42501' THEN NULL;
    END;

    RETURN jsonb_build_object(
      'ok', false,
      'skipped', CASE WHEN v_gate_enforced
        THEN 'Kein Superadmin: nur das Schreibgate der Bearbeitungs-RPCs wurde geprüft.'
        ELSE 'Kein Superadmin und das Schreibgate der Bearbeitungs-RPCs ist nicht durchgesetzt.'
      END,
      'mode', 'rollback',
      'checks', jsonb_build_object('edit_gate_enforced', v_gate_enforced),
      'unverified', jsonb_build_array(
        'Stammdatenkorrektur', 'Normtextkorrektur', 'Korrekturfassung'
      )
    );
  END IF;

  BEGIN
    INSERT INTO public.legal_acts (
      jurisdiction, canonical_key, title, short_title, official_abbreviation,
      gliederungsnummer, official_reference, source_url, description,
      created_by, updated_by
    ) VALUES (
      'land', v_key, '[SELFTEST] Bearbeitbares Gesetz', 'LS-EDIT', 'LE',
      '9998', 'GBl. 2026, 2', 'https://example.test/edit',
      'Rollback-Selbsttest für nachträgliche Korrekturen.', v_actor, v_actor
    ) RETURNING * INTO v_act;

    INSERT INTO public.legal_act_versions (
      act_id, version_kind, version_label, status, completeness,
      valid_from, valid_to, promulgated_on, official_reference,
      source_key, source_url, source_document_id, source_retrieved_at,
      verification_status, verified_at, verified_by, content_hash,
      provenance, is_published, imported_by
    ) VALUES (
      v_act.id, 'consolidated', 'Gesamtausgabe 2026', 'in_force', 'complete',
      DATE '2026-01-01', NULL, DATE '2025-12-19', 'GBl. 2025 Nr. 149',
      'selftest', 'https://example.test/edit/2026', 'doc-edit-2026',
      now(), 'unverified', NULL, NULL, repeat('1', 64),
      jsonb_build_object('fixture', 'legal-edit'), false, v_actor
    ) RETURNING * INTO v_version;

    INSERT INTO public.legal_provisions (act_id, canonical_key, provision_type, created_by)
    VALUES (v_act.id, v_key || '/paragraph-1', 'paragraph', v_actor)
    RETURNING * INTO v_provision;

    INSERT INTO public.legal_provision_versions (
      act_id, act_version_id, provision_id, parent_provision_id,
      label, heading, text_content, text_format, sort_order,
      status, change_type, completeness, valid_from, valid_to,
      source_key, source_url, source_document_id, verification_status,
      verified_at, verified_by, content_hash, provenance, imported_by
    ) VALUES (
      v_act.id, v_version.id, v_provision.id, NULL,
      '§ 1', 'Anwendungsbereich', 'Alter synthetischer Normtext.', 'plain', 0,
      'in_force', 'original', 'complete', DATE '2026-01-01', NULL,
      'selftest', 'https://example.test/edit/2026', 'doc-edit-2026', 'unverified',
      NULL, NULL, repeat('2', 64), jsonb_build_object('fixture', 'legal-edit'), v_actor
    ) RETURNING * INTO v_pv;

    -- Stammdaten: Titel ändern, Revision fortschreiben, veraltete Revision abweisen.
    v_updated_act := public.legal_corpus_admin_act_update(
      v_act.id, v_act.revision, '[SELFTEST] Bearbeitbares Gesetz (korrigiert)',
      v_act.short_title, v_act.official_abbreviation, v_act.gliederungsnummer,
      v_act.official_reference, v_act.source_url, v_act.description
    );
    v_checks := v_checks || jsonb_build_object(
      'act_metadata_updated', v_updated_act.title = '[SELFTEST] Bearbeitbares Gesetz (korrigiert)'
        AND v_updated_act.revision = v_act.revision + 1,
      'act_identity_unchanged', v_updated_act.canonical_key = v_act.canonical_key
        AND v_updated_act.jurisdiction = v_act.jurisdiction
    );
    BEGIN
      PERFORM public.legal_corpus_admin_act_update(
        v_act.id, v_act.revision, 'Veraltet', v_act.short_title
      );
    EXCEPTION WHEN SQLSTATE 'PT409' THEN
      v_revision_guard := true;
    END;
    BEGIN
      PERFORM public.legal_corpus_admin_act_update(
        v_act.id, v_updated_act.revision, '   ', v_act.short_title
      );
    EXCEPTION WHEN SQLSTATE '22023' THEN
      v_validation_guard := true;
    END;
    v_checks := v_checks || jsonb_build_object(
      'act_revision_conflict', v_revision_guard,
      'act_validation', v_validation_guard
    );

    -- Fassung und Normtext bearbeiten; Prüfsumme und Prüfstatus werden neu gesetzt.
    v_old_hash := v_pv.content_hash;
    v_old_text := v_pv.text_content;
    v_revision := v_version.revision;
    v_document := public.legal_corpus_admin_version_edit(
      v_version.id, v_version.revision, 'Gesamtausgabe 2026 (berichtigt)',
      'in_force', 'complete', DATE '2026-01-01', NULL, DATE '2025-12-19',
      'GBl. 2025 Nr. 149', 'https://example.test/edit/2026',
      'Tippfehler im Normtext berichtigt.',
      jsonb_build_array(jsonb_build_object(
        'id', v_pv.id,
        'label', '§ 1',
        'heading', 'Anwendungsbereich',
        'text_content', 'Berichtigter synthetischer Normtext.'
      ))
    );

    SELECT * INTO v_pv FROM public.legal_provision_versions WHERE id = v_pv.id;
    SELECT * INTO v_version FROM public.legal_act_versions WHERE id = v_version.id;
    v_new_hash := v_pv.content_hash;
    v_new_text := v_pv.text_content;
    v_checks := v_checks || jsonb_build_object(
      'version_metadata_updated', (v_document ->> 'version_label') = 'Gesamtausgabe 2026 (berichtigt)',
      'provision_text_updated', v_new_text = 'Berichtigter synthetischer Normtext.'
        AND v_new_text IS DISTINCT FROM v_old_text,
      'provision_hash_recomputed', v_new_hash <> v_old_hash
        AND v_new_hash ~ '^[0-9a-f]{64}$',
      'verification_reset', v_pv.verification_status = 'unverified'
        AND v_pv.verified_at IS NULL,
      'version_revision_bumped', v_version.revision = v_revision + 1,
      'version_hash_recomputed', v_version.content_hash <> repeat('1', 64)
    );

    -- Veröffentlichen und danach jede Änderung abweisen.
    v_published := public.legal_act_version_publish(v_version.id);
    BEGIN
      PERFORM public.legal_corpus_admin_version_edit(
        v_published.id, v_published.revision, v_published.version_label,
        v_published.status, v_published.completeness, v_published.valid_from
      );
    EXCEPTION WHEN SQLSTATE '22023' THEN
      v_published_guard := true;
    END;
    v_checks := v_checks || jsonb_build_object(
      'published_version_immutable', v_published.is_published AND v_published_guard
    );

    -- Korrekturfassung klonen: Ausgangsfassung bleibt, Klon ist bearbeitbar.
    v_correction_document := public.legal_corpus_admin_correction_create(
      v_published.id, 'Gesamtausgabe 2026 – Korrektur', 'Tippfehler im amtlichen Text.'
    );
    SELECT * INTO v_correction
    FROM public.legal_act_versions
    WHERE id = (v_correction_document ->> 'id')::uuid;

    v_checks := v_checks || jsonb_build_object(
      'correction_is_draft', v_correction.id IS NOT NULL
        AND v_correction.is_published = false
        AND v_correction.change_kind = 'technical_correction'
        AND v_correction.correction_reason = 'Tippfehler im amtlichen Text.'
        AND v_correction.version_kind = 'consolidated',
      'correction_copies_provisions', (
        SELECT count(*) FROM public.legal_provision_versions
        WHERE act_version_id = v_correction.id
      ) = (
        SELECT count(*) FROM public.legal_provision_versions
        WHERE act_version_id = v_published.id
      ),
      'source_remains_published', (
        SELECT is_published FROM public.legal_act_versions WHERE id = v_published.id
      ) = true
    );

    -- Der Korrekturklon ist bearbeitbar.
    v_document := public.legal_corpus_admin_version_edit(
      v_correction.id, v_correction.revision, 'Gesamtausgabe 2026 – Korrektur',
      v_correction.status, v_correction.completeness, v_correction.valid_from,
      v_correction.valid_to, v_correction.promulgated_on, v_correction.official_reference,
      v_correction.source_url, 'Korrektur geprüft.',
      jsonb_build_array(jsonb_build_object(
        'id', (
          SELECT id FROM public.legal_provision_versions
          WHERE act_version_id = v_correction.id
          LIMIT 1
        ),
        'label', '§ 1',
        'heading', 'Anwendungsbereich',
        'text_content', 'Korrigierter amtlicher Wortlaut.'
      ))
    );
    SELECT * INTO v_pv FROM public.legal_provision_versions
    WHERE act_version_id = v_correction.id LIMIT 1;
    v_checks := v_checks || jsonb_build_object(
      'correction_editable', v_pv.text_content = 'Korrigierter amtlicher Wortlaut.'
        AND v_pv.change_type = 'corrected'
    );

    RAISE EXCEPTION 'rollback selftest' USING ERRCODE = 'ZX060';
  EXCEPTION
    WHEN SQLSTATE 'ZX060' THEN NULL;
    WHEN OTHERS THEN
      RETURN jsonb_build_object('ok', false, 'message', SQLERRM, 'checks', v_checks);
  END;

  SELECT coalesce(bool_and(value::boolean), false)
  INTO v_ok
  FROM jsonb_each_text(v_checks);

  RETURN jsonb_build_object(
    'ok', v_ok,
    'mode', 'rollback',
    'checks', v_checks,
    'unverified', jsonb_build_array(
      'gleichzeitige Bearbeitung durch zwei Superadmins',
      'Oberflächenklicktest und Barrierefreiheit im Browser'
    )
  );
END $$;

ALTER FUNCTION public.legal_corpus_edit_selftest() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.legal_corpus_edit_selftest() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.legal_corpus_edit_selftest() TO authenticated, service_role;

COMMENT ON FUNCTION public.legal_corpus_edit_selftest() IS
  'Prüft Stammdaten-, Fassungs- und Normtextkorrekturen sowie Korrekturfassungen in einer zurückgerollten Untertransaktion.';
