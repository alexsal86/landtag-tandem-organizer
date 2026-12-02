-- Mandantenbezogener Gesetzeskatalog.
--
-- Der Katalog speichert nur Metadaten einer Rechtsgrundlage. Fragen, Antworten,
-- Quellen und Prüfstände bleiben ausschließlich in den bestehenden
-- Wissens-Tabellen. Geschrieben wird nur über die SECURITY-DEFINER-RPCs; direkte
-- INSERT/UPDATE/DELETE-Pfade für authenticated sind gesperrt.
CREATE TABLE IF NOT EXISTS public.laws (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    title text NOT NULL,
    short_title text NOT NULL,
    jurisdiction text NOT NULL,
    official_url text,
    description text NOT NULL DEFAULT '',
    created_by uuid NOT NULL,
    updated_by uuid NOT NULL,
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    updated_at timestamp with time zone NOT NULL DEFAULT now(),
    archived_at timestamp with time zone,
    archived_by uuid,
    revision integer NOT NULL DEFAULT 1,
    CONSTRAINT laws_title_check
      CHECK (title = btrim(title) AND length(title) BETWEEN 1 AND 300 AND title !~ '[[:cntrl:]]'),
    CONSTRAINT laws_short_title_check
      CHECK (short_title = btrim(short_title) AND length(short_title) BETWEEN 1 AND 120 AND short_title !~ '[[:cntrl:]]'),
    CONSTRAINT laws_jurisdiction_check
      CHECK (jurisdiction IN ('bund', 'land', 'kommune', 'eu', 'sonstige')),
    CONSTRAINT laws_description_check
      CHECK (description = btrim(description) AND length(description) <= 2000),
    CONSTRAINT laws_official_url_check
      CHECK (
        official_url IS NULL
        OR (
          length(official_url) <= 2048
          AND official_url ~* '^https?://[^[:space:][:cntrl:]]+$'
        )
      ),
    CONSTRAINT laws_archive_pair_check
      CHECK ((archived_at IS NULL) = (archived_by IS NULL)),
    CONSTRAINT laws_revision_check CHECK (revision >= 1),
    CONSTRAINT laws_tenant_id_id_key UNIQUE (tenant_id, id)
);

ALTER TABLE public.laws OWNER TO postgres;

-- Eine Kurzbezeichnung darf je Büro nur einmal aktiv sein. Archivierte Einträge
-- kollidieren nicht, damit eine falsche Archivierung korrigierbar bleibt.
CREATE UNIQUE INDEX IF NOT EXISTS laws_active_short_title_key
  ON public.laws (tenant_id, lower(btrim(short_title)))
  WHERE archived_at IS NULL;

CREATE INDEX IF NOT EXISTS laws_tenant_archived_idx
  ON public.laws (tenant_id, archived_at);

CREATE INDEX IF NOT EXISTS laws_tenant_title_idx
  ON public.laws (tenant_id, lower(title));

CREATE INDEX IF NOT EXISTS laws_tenant_jurisdiction_idx
  ON public.laws (tenant_id, jurisdiction);

CREATE INDEX IF NOT EXISTS laws_tenant_updated_idx
  ON public.laws (tenant_id, updated_at DESC);

ALTER TABLE public.laws ENABLE ROW LEVEL SECURITY;

-- Lesen setzt eine aktive Büromitgliedschaft voraus. Schreiben ist bewusst
-- ausschließlich über die RPCs möglich; es gibt keine INSERT/UPDATE/DELETE-Policy.
CREATE POLICY laws_read ON public.laws
  FOR SELECT TO authenticated
  USING (public.knowledge_qa_can_access(tenant_id));

REVOKE ALL ON TABLE public.laws FROM anon, authenticated;
GRANT SELECT ON TABLE public.laws TO authenticated;
GRANT ALL ON TABLE public.laws TO service_role;

DROP TRIGGER IF EXISTS trg_laws_updated_at ON public.laws;
CREATE TRIGGER trg_laws_updated_at
  BEFORE UPDATE ON public.laws
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE OR REPLACE FUNCTION public.laws_create(
  p_tenant uuid,
  p_title text,
  p_short_title text,
  p_jurisdiction text,
  p_official_url text DEFAULT NULL,
  p_description text DEFAULT ''
) RETURNS public.laws
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_title text := btrim(coalesce(p_title, ''));
  v_short_title text := btrim(coalesce(p_short_title, ''));
  v_jurisdiction text := btrim(coalesce(p_jurisdiction, ''));
  v_url text := nullif(btrim(coalesce(p_official_url, '')), '');
  v_description text := btrim(coalesce(p_description, ''));
  v_result public.laws;
BEGIN
  IF NOT public.knowledge_qa_can_access(p_tenant, 'knowledge.manage') THEN
    RAISE EXCEPTION 'Keine Pflegeberechtigung für den Gesetzeskatalog.' USING ERRCODE = '42501';
  END IF;

  IF v_title = '' OR length(v_title) > 300 OR v_title ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'Der Titel muss 1–300 Zeichen lang sein und darf keine Steuerzeichen enthalten.' USING ERRCODE = '22023';
  END IF;
  IF v_short_title = '' OR length(v_short_title) > 120 OR v_short_title ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'Die Kurzbezeichnung muss 1–120 Zeichen lang sein und darf keine Steuerzeichen enthalten.' USING ERRCODE = '22023';
  END IF;
  IF v_jurisdiction NOT IN ('bund', 'land', 'kommune', 'eu', 'sonstige') THEN
    RAISE EXCEPTION 'Ungültige Zuständigkeitsebene.' USING ERRCODE = '22023';
  END IF;
  IF length(v_description) > 2000 THEN
    RAISE EXCEPTION 'Die Beschreibung darf höchstens 2000 Zeichen lang sein.' USING ERRCODE = '22023';
  END IF;
  IF v_url IS NOT NULL AND (
    length(v_url) > 2048 OR v_url !~* '^https?://[^[:space:][:cntrl:]]+$'
  ) THEN
    RAISE EXCEPTION 'Die amtliche URL muss mit http:// oder https:// beginnen, höchstens 2048 Zeichen lang sein und darf keine Leer- oder Steuerzeichen enthalten.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.laws (
    tenant_id, title, short_title, jurisdiction, official_url, description, created_by, updated_by
  ) VALUES (
    p_tenant, v_title, v_short_title, v_jurisdiction, v_url, v_description, auth.uid(), auth.uid()
  )
  RETURNING * INTO v_result;

  RETURN v_result;
EXCEPTION
  WHEN unique_violation THEN
    RAISE EXCEPTION 'Für diese Kurzbezeichnung existiert im Büro bereits ein aktiver Gesetzeskatalog-Eintrag.' USING ERRCODE = '23505';
END $$;

ALTER FUNCTION public.laws_create(uuid, text, text, text, text, text) OWNER TO postgres;

CREATE OR REPLACE FUNCTION public.laws_update(
  p_law uuid,
  p_expected_revision integer,
  p_title text,
  p_short_title text,
  p_jurisdiction text,
  p_official_url text DEFAULT NULL,
  p_description text DEFAULT ''
) RETURNS public.laws
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_title text := btrim(coalesce(p_title, ''));
  v_short_title text := btrim(coalesce(p_short_title, ''));
  v_jurisdiction text := btrim(coalesce(p_jurisdiction, ''));
  v_url text := nullif(btrim(coalesce(p_official_url, '')), '');
  v_description text := btrim(coalesce(p_description, ''));
  v_result public.laws;
BEGIN
  SELECT * INTO v_result FROM public.laws WHERE id = p_law FOR UPDATE;
  IF NOT FOUND OR NOT public.knowledge_qa_can_access(v_result.tenant_id, 'knowledge.manage') THEN
    RAISE EXCEPTION 'Keine Pflegeberechtigung für den Gesetzeskatalog.' USING ERRCODE = '42501';
  END IF;
  IF v_result.revision IS DISTINCT FROM p_expected_revision THEN
    RAISE EXCEPTION 'Der Gesetzeskatalog-Eintrag wurde inzwischen geändert.' USING ERRCODE = 'PT409';
  END IF;
  IF v_result.archived_at IS NOT NULL THEN
    RAISE EXCEPTION 'Archivierte Einträge müssen zuerst wiederhergestellt werden.' USING ERRCODE = '22023';
  END IF;

  IF v_title = '' OR length(v_title) > 300 OR v_title ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'Der Titel muss 1–300 Zeichen lang sein und darf keine Steuerzeichen enthalten.' USING ERRCODE = '22023';
  END IF;
  IF v_short_title = '' OR length(v_short_title) > 120 OR v_short_title ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'Die Kurzbezeichnung muss 1–120 Zeichen lang sein und darf keine Steuerzeichen enthalten.' USING ERRCODE = '22023';
  END IF;
  IF v_jurisdiction NOT IN ('bund', 'land', 'kommune', 'eu', 'sonstige') THEN
    RAISE EXCEPTION 'Ungültige Zuständigkeitsebene.' USING ERRCODE = '22023';
  END IF;
  IF length(v_description) > 2000 THEN
    RAISE EXCEPTION 'Die Beschreibung darf höchstens 2000 Zeichen lang sein.' USING ERRCODE = '22023';
  END IF;
  IF v_url IS NOT NULL AND (
    length(v_url) > 2048 OR v_url !~* '^https?://[^[:space:][:cntrl:]]+$'
  ) THEN
    RAISE EXCEPTION 'Die amtliche URL muss mit http:// oder https:// beginnen, höchstens 2048 Zeichen lang sein und darf keine Leer- oder Steuerzeichen enthalten.' USING ERRCODE = '22023';
  END IF;

  UPDATE public.laws
  SET title = v_title,
      short_title = v_short_title,
      jurisdiction = v_jurisdiction,
      official_url = v_url,
      description = v_description,
      updated_by = auth.uid(),
      updated_at = now(),
      revision = revision + 1
  WHERE id = v_result.id
  RETURNING * INTO v_result;

  RETURN v_result;
EXCEPTION
  WHEN unique_violation THEN
    RAISE EXCEPTION 'Für diese Kurzbezeichnung existiert im Büro bereits ein aktiver Gesetzeskatalog-Eintrag.' USING ERRCODE = '23505';
END $$;

ALTER FUNCTION public.laws_update(uuid, integer, text, text, text, text, text) OWNER TO postgres;

CREATE OR REPLACE FUNCTION public.laws_archive(
  p_law uuid,
  p_expected_revision integer
) RETURNS public.laws
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_result public.laws;
BEGIN
  SELECT * INTO v_result FROM public.laws WHERE id = p_law FOR UPDATE;
  IF NOT FOUND OR NOT public.knowledge_qa_can_access(v_result.tenant_id, 'knowledge.manage') THEN
    RAISE EXCEPTION 'Keine Pflegeberechtigung für den Gesetzeskatalog.' USING ERRCODE = '42501';
  END IF;
  IF v_result.revision IS DISTINCT FROM p_expected_revision THEN
    RAISE EXCEPTION 'Der Gesetzeskatalog-Eintrag wurde inzwischen geändert.' USING ERRCODE = 'PT409';
  END IF;
  IF v_result.archived_at IS NOT NULL THEN
    RAISE EXCEPTION 'Der Gesetzeskatalog-Eintrag ist bereits archiviert.' USING ERRCODE = '22023';
  END IF;

  UPDATE public.laws
  SET archived_at = now(),
      archived_by = auth.uid(),
      updated_by = auth.uid(),
      updated_at = now(),
      revision = revision + 1
  WHERE id = v_result.id
  RETURNING * INTO v_result;

  RETURN v_result;
END $$;

ALTER FUNCTION public.laws_archive(uuid, integer) OWNER TO postgres;

CREATE OR REPLACE FUNCTION public.laws_restore(
  p_law uuid,
  p_expected_revision integer
) RETURNS public.laws
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_result public.laws;
BEGIN
  SELECT * INTO v_result FROM public.laws WHERE id = p_law FOR UPDATE;
  IF NOT FOUND OR NOT public.knowledge_qa_can_access(v_result.tenant_id, 'knowledge.manage') THEN
    RAISE EXCEPTION 'Keine Pflegeberechtigung für den Gesetzeskatalog.' USING ERRCODE = '42501';
  END IF;
  IF v_result.revision IS DISTINCT FROM p_expected_revision THEN
    RAISE EXCEPTION 'Der Gesetzeskatalog-Eintrag wurde inzwischen geändert.' USING ERRCODE = 'PT409';
  END IF;
  IF v_result.archived_at IS NULL THEN
    RAISE EXCEPTION 'Der Gesetzeskatalog-Eintrag ist nicht archiviert.' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.laws l
    WHERE l.tenant_id = v_result.tenant_id
      AND l.archived_at IS NULL
      AND l.id <> v_result.id
      AND lower(btrim(l.short_title)) = lower(btrim(v_result.short_title))
  ) THEN
    RAISE EXCEPTION 'Die Kurzbezeichnung ist bereits durch einen aktiven Eintrag belegt; der Eintrag bleibt archiviert.' USING ERRCODE = '23505';
  END IF;

  UPDATE public.laws
  SET archived_at = NULL,
      archived_by = NULL,
      updated_by = auth.uid(),
      updated_at = now(),
      revision = revision + 1
  WHERE id = v_result.id
  RETURNING * INTO v_result;

  RETURN v_result;
EXCEPTION
  WHEN unique_violation THEN
    RAISE EXCEPTION 'Die Kurzbezeichnung ist bereits durch einen aktiven Eintrag belegt; der Eintrag bleibt archiviert.' USING ERRCODE = '23505';
END $$;

ALTER FUNCTION public.laws_restore(uuid, integer) OWNER TO postgres;

-- Prüft die echten RPCs in einer Untertransaktion und rollt am Ende alles zurück.
-- Der mandantenübergreifende Zugriff wird hier nicht simuliert; er wird im
-- separaten Datenbanktest mit zwei Konten geprüft.
CREATE OR REPLACE FUNCTION public.laws_selftest(p_tenant uuid)
RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_key text := 'LWG-ST-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
  v_created public.laws;
  v_second public.laws;
  v_checks jsonb := '{}'::jsonb;
  v_duplicate_blocked boolean := false;
  v_url_blocked boolean := false;
  v_title_blocked boolean := false;
  v_stale_update_blocked boolean := false;
  v_stale_archive_blocked boolean := false;
  v_restore_collision_blocked boolean := false;
  v_archive_blocked boolean := false;
  v_restore_active_blocked boolean := false;
  v_update_archived_blocked boolean := false;
  v_ok boolean := false;
BEGIN
  IF v_actor IS NULL OR NOT public.knowledge_qa_can_access(p_tenant) THEN
    RAISE EXCEPTION 'Keine Büromitgliedschaft' USING ERRCODE = '42501';
  END IF;
  IF NOT public.knowledge_qa_can_access(p_tenant, 'knowledge.manage') THEN
    RETURN jsonb_build_object(
      'ok', true,
      'skipped', 'Keine Pflegeberechtigung für den Gesetzeskatalog – Schreibprüfungen nicht ausführbar.'
    );
  END IF;

  BEGIN
    v_created := public.laws_create(
      p_tenant,
      '  [SELFTEST] Landesgesetz  ',
      '  ' || v_key || '  ',
      'land',
      '  https://example.test/gesetz  ',
      '  Katalogbeschreibung für den Selbsttest.  '
    );
    v_checks := v_checks || jsonb_build_object(
      'created_trimmed', v_created.title = '[SELFTEST] Landesgesetz'
        AND v_created.short_title = v_key
        AND v_created.official_url = 'https://example.test/gesetz'
        AND v_created.description = 'Katalogbeschreibung für den Selbsttest.',
      'identity_from_session', v_created.created_by = v_actor AND v_created.updated_by = v_actor,
      'starts_active', v_created.archived_at IS NULL AND v_created.revision = 1
    );

    BEGIN
      PERFORM public.laws_create(p_tenant, '[SELFTEST] Doppelt', ' ' || upper(v_key) || ' ', 'land');
    EXCEPTION WHEN unique_violation THEN
      v_duplicate_blocked := true;
    END;

    BEGIN
      PERFORM public.laws_create(p_tenant, '[SELFTEST] Unsichere URL', v_key || '-URL', 'land', 'javascript:alert(1)');
    EXCEPTION WHEN SQLSTATE '22023' THEN
      v_url_blocked := true;
    END;

    BEGIN
      PERFORM public.laws_create(p_tenant, '   ', v_key || '-LEER', 'land');
    EXCEPTION WHEN SQLSTATE '22023' THEN
      v_title_blocked := true;
    END;

    BEGIN
      PERFORM public.laws_update(v_created.id, v_created.revision + 1, '[SELFTEST] Veraltet', v_key, 'land');
    EXCEPTION WHEN SQLSTATE 'PT409' THEN
      v_stale_update_blocked := true;
    END;

    v_created := public.laws_update(
      v_created.id,
      v_created.revision,
      '[SELFTEST] Landesgesetz geändert',
      v_key,
      'land',
      NULL,
      'Aktualisierte Beschreibung.'
    );
    v_checks := v_checks || jsonb_build_object(
      'updated', v_created.revision = 2
        AND v_created.official_url IS NULL
        AND v_created.updated_by = v_actor
        AND v_created.title = '[SELFTEST] Landesgesetz geändert'
    );

    BEGIN
      PERFORM public.laws_archive(v_created.id, 1);
    EXCEPTION WHEN SQLSTATE 'PT409' THEN
      v_stale_archive_blocked := true;
    END;

    v_created := public.laws_archive(v_created.id, v_created.revision);
    v_checks := v_checks || jsonb_build_object(
      'archived', v_created.archived_at IS NOT NULL
        AND v_created.archived_by = v_actor
        AND v_created.revision = 3
    );

    BEGIN
      PERFORM public.laws_archive(v_created.id, v_created.revision);
    EXCEPTION WHEN SQLSTATE '22023' THEN
      v_archive_blocked := true;
    END;

    BEGIN
      PERFORM public.laws_update(v_created.id, v_created.revision, '[SELFTEST] Archiviert', v_key, 'land');
    EXCEPTION WHEN SQLSTATE '22023' THEN
      v_update_archived_blocked := true;
    END;

    -- Archivierte Einträge blockieren dieselbe Kurzbezeichnung nicht.
    v_second := public.laws_create(p_tenant, '[SELFTEST] Zweiter Eintrag', v_key, 'bund');
    v_checks := v_checks || jsonb_build_object('archived_allows_reuse', v_second.id <> v_created.id);

    BEGIN
      PERFORM public.laws_restore(v_created.id, v_created.revision);
    EXCEPTION WHEN unique_violation THEN
      v_restore_collision_blocked := true;
    END;

    v_second := public.laws_archive(v_second.id, v_second.revision);
    v_created := public.laws_restore(v_created.id, v_created.revision);
    v_checks := v_checks || jsonb_build_object(
      'restored', v_created.archived_at IS NULL
        AND v_created.archived_by IS NULL
        AND v_created.revision = 4
    );

    BEGIN
      PERFORM public.laws_restore(v_created.id, v_created.revision);
    EXCEPTION WHEN SQLSTATE '22023' THEN
      v_restore_active_blocked := true;
    END;

    v_checks := v_checks || jsonb_build_object(
      'duplicate_blocked', v_duplicate_blocked,
      'unsafe_url_blocked', v_url_blocked,
      'empty_title_blocked', v_title_blocked,
      'stale_update_blocked', v_stale_update_blocked,
      'stale_archive_blocked', v_stale_archive_blocked,
      'restore_collision_blocked', v_restore_collision_blocked,
      'double_archive_blocked', v_archive_blocked,
      'update_archived_blocked', v_update_archived_blocked,
      'restore_active_blocked', v_restore_active_blocked,
      'direct_writes_revoked',
        NOT has_table_privilege('authenticated', 'public.laws', 'INSERT')
        AND NOT has_table_privilege('authenticated', 'public.laws', 'UPDATE')
        AND NOT has_table_privilege('authenticated', 'public.laws', 'DELETE')
    );

    RAISE EXCEPTION 'rollback selftest' USING ERRCODE = 'ZX024';
  EXCEPTION
    WHEN SQLSTATE 'ZX024' THEN NULL;
    WHEN OTHERS THEN
      RETURN jsonb_build_object('ok', false, 'message', SQLERRM, 'checks', v_checks);
  END;

  SELECT coalesce(bool_and(value::boolean), false) INTO v_ok FROM jsonb_each_text(v_checks);

  RETURN jsonb_build_object(
    'ok', v_ok,
    'mode', 'rollback',
    'checks', v_checks,
    'unverified', jsonb_build_array(
      'mandantenübergreifender Zugriff im Server-Selbsttest',
      'gleichzeitige Schreibvorgänge'
    )
  );
END $$;

ALTER FUNCTION public.laws_selftest(uuid) OWNER TO postgres;

REVOKE ALL ON FUNCTION public.laws_create(uuid, text, text, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.laws_update(uuid, integer, text, text, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.laws_archive(uuid, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.laws_restore(uuid, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.laws_selftest(uuid) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.laws_create(uuid, text, text, text, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.laws_update(uuid, integer, text, text, text, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.laws_archive(uuid, integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.laws_restore(uuid, integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.laws_selftest(uuid) TO authenticated, service_role;

COMMENT ON TABLE public.laws IS
  'Mandantenbezogener Katalog von Gesetzen und Rechtsgrundlagen; Fragen und Antworten bleiben in knowledge_questions.';
COMMENT ON COLUMN public.laws.short_title IS
  'Kurzbezeichnung; je Mandant bei aktiven Einträgen eindeutig (normalisiert).';
COMMENT ON COLUMN public.laws.official_url IS
  'Amtliche Fundstelle im Web; nur http(s), höchstens 2048 Zeichen, serverseitig validiert.';
COMMENT ON FUNCTION public.laws_create(uuid, text, text, text, text, text) IS
  'Legt einen Katalog-Eintrag an; Identität und Mandantenberechtigung werden serverseitig geprüft.';
COMMENT ON FUNCTION public.laws_update(uuid, integer, text, text, text, text, text) IS
  'Ändert einen Katalog-Eintrag mit optimistischer Revisionsprüfung.';
COMMENT ON FUNCTION public.laws_archive(uuid, integer) IS
  'Archiviert einen Katalog-Eintrag; bestehende Verweise bleiben erhalten.';
COMMENT ON FUNCTION public.laws_restore(uuid, integer) IS
  'Stellt einen archivierten Eintrag wieder her, sofern die Kurzbezeichnung aktiv frei ist.';
COMMENT ON FUNCTION public.laws_selftest(uuid) IS
  'Prüft Anlage, Duplikat, URL, Revision, Archivierung und Wiederherstellung in einer zurückgerollten Untertransaktion.';
