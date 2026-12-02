-- Zuordnung parlamentarischer PARLIS-Vorgänge zu Gesetzen.
--
-- Die Junction-Tabelle speichert ausschließlich Verweise und fachliche
-- Einordnungen. Die PARLIS-Originaldaten bleiben unverändert in
-- parlis_proceedings; hier werden weder Titel, Drucksache noch Texte kopiert.
-- Zusammengesetzte Fremdschlüssel erzwingen, dass Gesetz und Mandant
-- zusammenpassen und der Vorgang in der angegebenen Wahlperiode existiert.
-- Geschrieben wird nur über die SECURITY-DEFINER-RPCs; direkte Schreibpfade
-- für authenticated sind gesperrt.
CREATE TABLE IF NOT EXISTS public.law_proceedings (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    law_id uuid NOT NULL,
    legislature smallint NOT NULL,
    vorgangs_id text NOT NULL,
    relation_type text NOT NULL,
    provision_reference text,
    note text,
    created_by uuid NOT NULL,
    updated_by uuid NOT NULL,
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    updated_at timestamp with time zone NOT NULL DEFAULT now(),
    revision integer NOT NULL DEFAULT 1,
    CONSTRAINT law_proceedings_legislature_check CHECK (legislature > 0),
    CONSTRAINT law_proceedings_vorgangs_id_check
      CHECK (
        vorgangs_id = btrim(vorgangs_id)
        AND length(vorgangs_id) BETWEEN 1 AND 100
        AND vorgangs_id !~ '[[:cntrl:]]'
      ),
    CONSTRAINT law_proceedings_relation_type_check
      CHECK (
        relation_type IN (
          'gesetzentwurf',
          'aenderungsantrag',
          'parlamentarische_anfrage',
          'antrag',
          'stellungnahme',
          'umsetzung_evaluation',
          'sonstiger_bezug'
        )
      ),
    CONSTRAINT law_proceedings_provision_check
      CHECK (
        provision_reference IS NULL
        OR (
          provision_reference = btrim(provision_reference)
          AND length(provision_reference) BETWEEN 1 AND 200
          AND provision_reference !~ '[[:cntrl:]]'
        )
      ),
    CONSTRAINT law_proceedings_note_check
      CHECK (
        note IS NULL
        OR (
          note = btrim(note)
          AND length(note) <= 2000
          AND note !~ '[[:cntrl:]]'
        )
      ),
    CONSTRAINT law_proceedings_revision_check CHECK (revision >= 1),
    -- Ein Vorgang wird je Gesetz und Beziehungstyp genau einmal eingeordnet.
    -- provision_reference und note sind beschreibende Angaben dieser Zuordnung.
    CONSTRAINT law_proceedings_identity_key
      UNIQUE (tenant_id, law_id, legislature, vorgangs_id, relation_type),
    CONSTRAINT law_proceedings_law_fkey
      FOREIGN KEY (tenant_id, law_id)
      REFERENCES public.laws(tenant_id, id) ON DELETE RESTRICT,
    CONSTRAINT law_proceedings_proceeding_fkey
      FOREIGN KEY (legislature, vorgangs_id)
      REFERENCES public.parlis_proceedings(legislature, vorgangs_id) ON DELETE CASCADE
);

ALTER TABLE public.law_proceedings OWNER TO postgres;

CREATE INDEX IF NOT EXISTS law_proceedings_law_idx
  ON public.law_proceedings (tenant_id, law_id, created_at DESC);

CREATE INDEX IF NOT EXISTS law_proceedings_proceeding_idx
  ON public.law_proceedings (tenant_id, legislature, vorgangs_id);

CREATE INDEX IF NOT EXISTS law_proceedings_relation_idx
  ON public.law_proceedings (tenant_id, relation_type, created_at DESC);

ALTER TABLE public.law_proceedings ENABLE ROW LEVEL SECURITY;

-- Lesen setzt eine aktive Büromitgliedschaft voraus. Die Zuordnung vergibt
-- keine zusätzlichen Rechte an Gesetzen oder PARLIS-Vorgängen.
CREATE POLICY law_proceedings_read ON public.law_proceedings
  FOR SELECT TO authenticated
  USING (public.knowledge_qa_can_access(tenant_id));

REVOKE ALL ON TABLE public.law_proceedings FROM anon, authenticated;
GRANT SELECT ON TABLE public.law_proceedings TO authenticated;
GRANT ALL ON TABLE public.law_proceedings TO service_role;

-- Änderungshistorie: append-only, vom Trigger geschrieben, für Clients lesbar.
-- Die Verweise auf Gesetz und Vorgang sind bewusst keine Fremdschlüssel, damit
-- die Historie auch nach dem Entfernen einer Zuordnung erhalten bleibt.
CREATE TABLE IF NOT EXISTS public.law_proceeding_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    link_id uuid NOT NULL,
    law_id uuid NOT NULL,
    legislature smallint NOT NULL,
    vorgangs_id text NOT NULL,
    relation_type text NOT NULL,
    event_type text NOT NULL,
    revision integer NOT NULL,
    actor_id uuid,
    snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    CONSTRAINT law_proceeding_events_event_type_check
      CHECK (event_type IN ('created', 'updated', 'removed')),
    CONSTRAINT law_proceeding_events_revision_check CHECK (revision >= 1)
);

ALTER TABLE public.law_proceeding_events OWNER TO postgres;

CREATE INDEX IF NOT EXISTS law_proceeding_events_link_idx
  ON public.law_proceeding_events (tenant_id, link_id, created_at DESC);

CREATE INDEX IF NOT EXISTS law_proceeding_events_law_idx
  ON public.law_proceeding_events (tenant_id, law_id, created_at DESC);

ALTER TABLE public.law_proceeding_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY law_proceeding_events_read ON public.law_proceeding_events
  FOR SELECT TO authenticated
  USING (public.knowledge_qa_can_access(tenant_id));

REVOKE ALL ON TABLE public.law_proceeding_events FROM anon, authenticated;
GRANT SELECT ON TABLE public.law_proceeding_events TO authenticated;
GRANT ALL ON TABLE public.law_proceeding_events TO service_role;

DROP TRIGGER IF EXISTS trg_law_proceedings_updated_at ON public.law_proceedings;
CREATE TRIGGER trg_law_proceedings_updated_at
  BEFORE UPDATE ON public.law_proceedings
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Der Verlauf hält den vollständigen Zustand je Änderung fest. Die Identität
-- kommt aus der Sitzung, nicht aus dem Snapshot.
CREATE OR REPLACE FUNCTION public.law_proceedings_record_event() RETURNS "trigger"
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_row public.law_proceedings;
  v_event text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_row := NEW;
    v_event := 'created';
  ELSIF TG_OP = 'UPDATE' THEN
    v_row := NEW;
    v_event := 'updated';
  ELSE
    v_row := OLD;
    v_event := 'removed';
  END IF;

  INSERT INTO public.law_proceeding_events (
    tenant_id, link_id, law_id, legislature, vorgangs_id, relation_type,
    event_type, revision, actor_id, snapshot
  ) VALUES (
    v_row.tenant_id, v_row.id, v_row.law_id, v_row.legislature, v_row.vorgangs_id,
    v_row.relation_type, v_event, v_row.revision,
    coalesce(auth.uid(), v_row.updated_by, v_row.created_by),
    to_jsonb(v_row)
  );

  RETURN v_row;
END $$;

ALTER FUNCTION public.law_proceedings_record_event() OWNER TO postgres;

DROP TRIGGER IF EXISTS trg_law_proceedings_history ON public.law_proceedings;
CREATE TRIGGER trg_law_proceedings_history
  AFTER INSERT OR UPDATE OR DELETE ON public.law_proceedings
  FOR EACH ROW EXECUTE FUNCTION public.law_proceedings_record_event();

-- Legt eine Zuordnung an. Die Beziehung beschreibt die fachliche Einordnung;
-- der amtliche Verfahrensstatus bleibt ausschließlich in den PARLIS-Daten.
CREATE OR REPLACE FUNCTION public.law_proceeding_link_create(
  p_tenant uuid,
  p_law uuid,
  p_legislature smallint,
  p_vorgangs_id text,
  p_relation_type text,
  p_provision_reference text DEFAULT NULL,
  p_note text DEFAULT NULL
) RETURNS public.law_proceedings
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_vorgangs_id text := coalesce(p_vorgangs_id, '');
  v_relation_type text := btrim(coalesce(p_relation_type, ''));
  v_provision text := nullif(btrim(coalesce(p_provision_reference, '')), '');
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_law public.laws;
  v_result public.law_proceedings;
BEGIN
  IF NOT public.knowledge_qa_can_access(p_tenant, 'knowledge.write') THEN
    RAISE EXCEPTION 'Keine Schreibberechtigung für Gesetzeszuordnungen.' USING ERRCODE = '42501';
  END IF;

  IF p_legislature IS NULL OR p_legislature <= 0 THEN
    RAISE EXCEPTION 'Ungültige Wahlperiode.' USING ERRCODE = '22023';
  END IF;
  -- PARLIS-IDs werden nicht normalisiert: die Zuordnung muss exakt auf den
  -- importierten Vorgang zeigen.
  IF v_vorgangs_id = ''
     OR v_vorgangs_id <> btrim(v_vorgangs_id)
     OR length(v_vorgangs_id) > 100
     OR v_vorgangs_id ~ '[[:cntrl:]]'
  THEN
    RAISE EXCEPTION 'Die Vorgangs-ID muss 1–100 Zeichen lang, getrimmt und ohne Steuerzeichen sein.' USING ERRCODE = '22023';
  END IF;
  IF v_relation_type NOT IN (
    'gesetzentwurf',
    'aenderungsantrag',
    'parlamentarische_anfrage',
    'antrag',
    'stellungnahme',
    'umsetzung_evaluation',
    'sonstiger_bezug'
  ) THEN
    RAISE EXCEPTION 'Unbekannter Beziehungstyp.' USING ERRCODE = '22023';
  END IF;
  IF v_provision IS NOT NULL AND (
    length(v_provision) > 200 OR v_provision ~ '[[:cntrl:]]'
  ) THEN
    RAISE EXCEPTION 'Der Normbezug darf höchstens 200 Zeichen lang sein und keine Steuerzeichen enthalten.' USING ERRCODE = '22023';
  END IF;
  IF v_note IS NOT NULL AND (
    length(v_note) > 2000 OR v_note ~ '[[:cntrl:]]'
  ) THEN
    RAISE EXCEPTION 'Die Notiz darf höchstens 2000 Zeichen lang sein und keine Steuerzeichen enthalten.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_law
  FROM public.laws
  WHERE id = p_law AND tenant_id = p_tenant
  FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Gesetz nicht verfügbar.' USING ERRCODE = '42501';
  END IF;
  IF v_law.archived_at IS NOT NULL THEN
    RAISE EXCEPTION 'Archivierte Gesetze erhalten keine neuen Vorgangszuordnungen.' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.parlis_proceedings p
    WHERE p.legislature = p_legislature
      AND p.vorgangs_id = v_vorgangs_id
  ) THEN
    RAISE EXCEPTION 'Der PARLIS-Vorgang existiert in dieser Wahlperiode nicht.' USING ERRCODE = '23503';
  END IF;

  INSERT INTO public.law_proceedings (
    tenant_id, law_id, legislature, vorgangs_id, relation_type,
    provision_reference, note, created_by, updated_by
  ) VALUES (
    p_tenant, v_law.id, p_legislature, v_vorgangs_id, v_relation_type,
    v_provision, v_note, auth.uid(), auth.uid()
  )
  RETURNING * INTO v_result;

  RETURN v_result;
EXCEPTION
  WHEN unique_violation THEN
    RAISE EXCEPTION 'Dieser Vorgang ist dem Gesetz bereits mit diesem Beziehungstyp zugeordnet.' USING ERRCODE = '23505';
END $$;

ALTER FUNCTION public.law_proceeding_link_create(uuid, uuid, smallint, text, text, text, text) OWNER TO postgres;

-- Ändert Beziehungstyp, Normbezug und Notiz. Gesetz und Vorgang bleiben die
-- Identität der Zuordnung; eine andere Zuordnung wird entfernt und neu angelegt.
CREATE OR REPLACE FUNCTION public.law_proceeding_link_update(
  p_link uuid,
  p_expected_revision integer,
  p_relation_type text,
  p_provision_reference text DEFAULT NULL,
  p_note text DEFAULT NULL
) RETURNS public.law_proceedings
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_link public.law_proceedings;
  v_relation_type text := btrim(coalesce(p_relation_type, ''));
  v_provision text := nullif(btrim(coalesce(p_provision_reference, '')), '');
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_result public.law_proceedings;
BEGIN
  SELECT * INTO v_link
  FROM public.law_proceedings
  WHERE id = p_link
  FOR UPDATE;
  IF NOT FOUND OR NOT public.knowledge_qa_can_access(v_link.tenant_id, 'knowledge.write') THEN
    RAISE EXCEPTION 'Keine Schreibberechtigung für Gesetzeszuordnungen.' USING ERRCODE = '42501';
  END IF;
  IF v_link.revision IS DISTINCT FROM p_expected_revision THEN
    RAISE EXCEPTION 'Die Vorgangszuordnung wurde inzwischen geändert.' USING ERRCODE = 'PT409';
  END IF;

  IF v_relation_type NOT IN (
    'gesetzentwurf',
    'aenderungsantrag',
    'parlamentarische_anfrage',
    'antrag',
    'stellungnahme',
    'umsetzung_evaluation',
    'sonstiger_bezug'
  ) THEN
    RAISE EXCEPTION 'Unbekannter Beziehungstyp.' USING ERRCODE = '22023';
  END IF;
  IF v_provision IS NOT NULL AND (
    length(v_provision) > 200 OR v_provision ~ '[[:cntrl:]]'
  ) THEN
    RAISE EXCEPTION 'Der Normbezug darf höchstens 200 Zeichen lang sein und keine Steuerzeichen enthalten.' USING ERRCODE = '22023';
  END IF;
  IF v_note IS NOT NULL AND (
    length(v_note) > 2000 OR v_note ~ '[[:cntrl:]]'
  ) THEN
    RAISE EXCEPTION 'Die Notiz darf höchstens 2000 Zeichen lang sein und keine Steuerzeichen enthalten.' USING ERRCODE = '22023';
  END IF;

  IF v_link.relation_type = v_relation_type
     AND v_link.provision_reference IS NOT DISTINCT FROM v_provision
     AND v_link.note IS NOT DISTINCT FROM v_note THEN
    RETURN v_link;
  END IF;

  UPDATE public.law_proceedings
  SET relation_type = v_relation_type,
      provision_reference = v_provision,
      note = v_note,
      updated_by = auth.uid(),
      updated_at = now(),
      revision = revision + 1
  WHERE id = v_link.id
  RETURNING * INTO v_result;

  RETURN v_result;
EXCEPTION
  WHEN unique_violation THEN
    RAISE EXCEPTION 'Dieser Vorgang ist dem Gesetz bereits mit diesem Beziehungstyp zugeordnet.' USING ERRCODE = '23505';
END $$;

ALTER FUNCTION public.law_proceeding_link_update(uuid, integer, text, text, text) OWNER TO postgres;

CREATE OR REPLACE FUNCTION public.law_proceeding_link_remove(
  p_link uuid,
  p_expected_revision integer
) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_link public.law_proceedings;
BEGIN
  SELECT * INTO v_link
  FROM public.law_proceedings
  WHERE id = p_link
  FOR UPDATE;
  IF NOT FOUND OR NOT public.knowledge_qa_can_access(v_link.tenant_id, 'knowledge.write') THEN
    RAISE EXCEPTION 'Keine Schreibberechtigung für Gesetzeszuordnungen.' USING ERRCODE = '42501';
  END IF;
  IF v_link.revision IS DISTINCT FROM p_expected_revision THEN
    RAISE EXCEPTION 'Die Vorgangszuordnung wurde inzwischen geändert.' USING ERRCODE = 'PT409';
  END IF;

  DELETE FROM public.law_proceedings WHERE id = v_link.id;
END $$;

ALTER FUNCTION public.law_proceeding_link_remove(uuid, integer) OWNER TO postgres;

-- Prüft die echten RPCs in einer Untertransaktion und rollt am Ende alles
-- zurück. PARLIS-Vorgänge werden ausschließlich gelesen und nie verändert.
CREATE OR REPLACE FUNCTION public.law_proceedings_selftest(p_tenant uuid)
RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_key text := 'LP-ST-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
  v_law public.laws;
  v_created_law boolean := false;
  v_manage boolean := false;
  v_legislature smallint;
  v_vorgangs_id text;
  v_other_vorgangs_id text;
  v_first public.law_proceedings;
  v_second public.law_proceedings;
  v_archived public.laws;
  v_checks jsonb := '{}'::jsonb;
  v_duplicate_blocked boolean := false;
  v_invalid_relation_blocked boolean := false;
  v_unknown_proceeding_blocked boolean := false;
  v_stale_update_blocked boolean := false;
  v_stale_remove_blocked boolean := false;
  v_archive_create_blocked boolean := false;
  v_remaining integer := 0;
  v_links_after_archive integer := 0;
  v_parlis_before integer := 0;
  v_parlis_after integer := 0;
  v_ok boolean := false;
BEGIN
  IF v_actor IS NULL OR NOT public.knowledge_qa_can_access(p_tenant) THEN
    RAISE EXCEPTION 'Keine Büromitgliedschaft' USING ERRCODE = '42501';
  END IF;
  IF NOT public.knowledge_qa_can_access(p_tenant, 'knowledge.write') THEN
    RETURN jsonb_build_object(
      'ok', true,
      'skipped', 'Keine Schreibberechtigung für Gesetzeszuordnungen – Schreibprüfungen nicht ausführbar.'
    );
  END IF;

  BEGIN
    SELECT count(*) INTO v_parlis_before FROM public.parlis_proceedings;

    v_manage := public.knowledge_qa_can_access(p_tenant, 'knowledge.manage');
    IF v_manage THEN
      v_law := public.laws_create(
        p_tenant,
        '[SELFTEST] Gesetz für Vorgangszuordnungen',
        v_key,
        'land',
        'https://example.test/selftest-vorgang',
        'Katalog für den Vorgangszuordnungsselbsttest.'
      );
      v_created_law := true;
    ELSE
      SELECT * INTO v_law
      FROM public.laws
      WHERE tenant_id = p_tenant AND archived_at IS NULL
      ORDER BY created_at, id
      LIMIT 1;
    END IF;

    IF v_law.id IS NULL THEN
      RETURN jsonb_build_object(
        'ok', true,
        'skipped', 'Kein aktives Gesetz im Büro – Vorgangszuordnung nicht prüfbar.'
      );
    END IF;

    -- Nur noch nicht zugeordnete Vorgänge wählen, damit der Selbsttest auch
    -- bei bestehenden Zuordnungen deterministisch bleibt.
    SELECT p.legislature, p.vorgangs_id INTO v_legislature, v_vorgangs_id
    FROM public.parlis_proceedings p
    WHERE NOT EXISTS (
      SELECT 1 FROM public.law_proceedings lp
      WHERE lp.tenant_id = p_tenant
        AND lp.law_id = v_law.id
        AND lp.legislature = p.legislature
        AND lp.vorgangs_id = p.vorgangs_id
    )
    ORDER BY p.legislature DESC, p.vorgangs_id
    LIMIT 1;
    SELECT p.vorgangs_id INTO v_other_vorgangs_id
    FROM public.parlis_proceedings p
    WHERE p.legislature = v_legislature
      AND p.vorgangs_id <> v_vorgangs_id
      AND NOT EXISTS (
        SELECT 1 FROM public.law_proceedings lp
        WHERE lp.tenant_id = p_tenant
          AND lp.law_id = v_law.id
          AND lp.legislature = p.legislature
          AND lp.vorgangs_id = p.vorgangs_id
      )
    ORDER BY p.vorgangs_id
    LIMIT 1;

    IF v_legislature IS NULL OR v_other_vorgangs_id IS NULL THEN
      RETURN jsonb_build_object(
        'ok', true,
        'skipped', 'Zu wenige freie PARLIS-Vorgänge importiert – Zuordnung nicht prüfbar.'
      );
    END IF;

    v_first := public.law_proceeding_link_create(
      p_tenant, v_law.id, v_legislature, v_vorgangs_id, 'gesetzentwurf',
      '  Art. 1  ', '  Erster Bezug  '
    );
    v_checks := v_checks || jsonb_build_object(
      'created_trimmed', v_first.provision_reference = 'Art. 1'
        AND v_first.note = 'Erster Bezug',
      'identity_from_session', v_first.created_by = v_actor
        AND v_first.updated_by = v_actor,
      'tenant_consistent', v_first.tenant_id = p_tenant
        AND v_first.law_id = v_law.id
        AND v_first.legislature = v_legislature
        AND v_first.vorgangs_id = v_vorgangs_id,
      'starts_active', v_first.revision = 1
    );

    BEGIN
      PERFORM public.law_proceeding_link_create(
        p_tenant, v_law.id, v_legislature, v_vorgangs_id, 'gesetzentwurf'
      );
    EXCEPTION WHEN unique_violation THEN
      v_duplicate_blocked := true;
    END;

    v_second := public.law_proceeding_link_create(
      p_tenant, v_law.id, v_legislature, v_vorgangs_id, 'aenderungsantrag'
    );
    v_checks := v_checks || jsonb_build_object(
      'second_relation_allowed', v_second.id <> v_first.id,
      'optional_fields_null', v_second.provision_reference IS NULL AND v_second.note IS NULL
    );

    BEGIN
      PERFORM public.law_proceeding_link_create(
        p_tenant, v_law.id, v_legislature, v_vorgangs_id, 'erfundener_typ'
      );
    EXCEPTION WHEN SQLSTATE '22023' THEN
      v_invalid_relation_blocked := true;
    END;

    BEGIN
      PERFORM public.law_proceeding_link_create(
        p_tenant, v_law.id, v_legislature, 'V-NICHT-VORHANDEN', 'antrag'
      );
    EXCEPTION WHEN SQLSTATE '23503' THEN
      v_unknown_proceeding_blocked := true;
    END;

    BEGIN
      PERFORM public.law_proceeding_link_update(
        v_first.id, v_first.revision + 1, 'stellungnahme', NULL, NULL
      );
    EXCEPTION WHEN SQLSTATE 'PT409' THEN
      v_stale_update_blocked := true;
    END;

    v_first := public.law_proceeding_link_update(
      v_first.id, v_first.revision, 'stellungnahme', '  Art. 2  ', '  Überarbeitet  '
    );
    v_checks := v_checks || jsonb_build_object(
      'updated', v_first.revision = 2
        AND v_first.relation_type = 'stellungnahme'
        AND v_first.provision_reference = 'Art. 2'
        AND v_first.note = 'Überarbeitet'
        AND v_first.updated_by = v_actor
    );

    BEGIN
      PERFORM public.law_proceeding_link_remove(v_second.id, v_second.revision - 1);
    EXCEPTION WHEN SQLSTATE 'PT409' THEN
      v_stale_remove_blocked := true;
    END;

    PERFORM public.law_proceeding_link_remove(v_second.id, v_second.revision);
    SELECT count(*) INTO v_remaining
    FROM public.law_proceedings
    WHERE id IN (v_first.id, v_second.id);

    v_checks := v_checks || jsonb_build_object(
      'duplicate_blocked', v_duplicate_blocked,
      'invalid_relation_blocked', v_invalid_relation_blocked,
      'unknown_proceeding_blocked', v_unknown_proceeding_blocked,
      'stale_update_blocked', v_stale_update_blocked,
      'stale_remove_blocked', v_stale_remove_blocked,
      'removed', NOT EXISTS (SELECT 1 FROM public.law_proceedings WHERE id = v_second.id),
      'remaining_links', v_remaining = 1
        AND EXISTS (SELECT 1 FROM public.law_proceedings WHERE id = v_first.id),
      'audit_created', EXISTS (
        SELECT 1 FROM public.law_proceeding_events
        WHERE link_id = v_first.id AND tenant_id = p_tenant
          AND event_type = 'created' AND actor_id = v_actor
      ),
      'audit_updated', EXISTS (
        SELECT 1 FROM public.law_proceeding_events
        WHERE link_id = v_first.id AND tenant_id = p_tenant
          AND event_type = 'updated' AND actor_id = v_actor
          AND snapshot->>'note' = 'Überarbeitet'
          AND (snapshot->>'revision')::integer = 2
      ),
      'audit_removed', EXISTS (
        SELECT 1 FROM public.law_proceeding_events
        WHERE link_id = v_second.id AND tenant_id = p_tenant
          AND event_type = 'removed' AND actor_id = v_actor
      ),
      'parlis_unchanged', (SELECT count(*) FROM public.parlis_proceedings) = v_parlis_before,
      'direct_writes_revoked',
        NOT has_table_privilege('authenticated', 'public.law_proceedings', 'INSERT')
        AND NOT has_table_privilege('authenticated', 'public.law_proceedings', 'UPDATE')
        AND NOT has_table_privilege('authenticated', 'public.law_proceedings', 'DELETE')
        AND NOT has_table_privilege('authenticated', 'public.law_proceeding_events', 'INSERT')
        AND NOT has_table_privilege('authenticated', 'public.law_proceeding_events', 'UPDATE')
        AND NOT has_table_privilege('authenticated', 'public.law_proceeding_events', 'DELETE'),
      'parlis_write_revoked',
        NOT has_table_privilege('authenticated', 'public.parlis_proceedings', 'INSERT')
        AND NOT has_table_privilege('authenticated', 'public.parlis_proceedings', 'UPDATE')
        AND NOT has_table_privilege('authenticated', 'public.parlis_proceedings', 'DELETE')
    );

    -- Archivierte Gesetze behalten ihre Zuordnungen; neue Zuordnungen sind
    -- gesperrt, bestehende bleiben lesbar und bearbeitbar.
    IF v_manage AND v_created_law THEN
      v_archived := public.laws_archive(v_law.id, v_law.revision);

      SELECT count(*) INTO v_links_after_archive
      FROM public.law_proceedings
      WHERE id = v_first.id;

      BEGIN
        PERFORM public.law_proceeding_link_create(
          p_tenant, v_law.id, v_legislature, v_other_vorgangs_id, 'antrag'
        );
      EXCEPTION WHEN SQLSTATE '22023' THEN
        v_archive_create_blocked := true;
      END;

      v_first := public.law_proceeding_link_update(
        v_first.id, v_first.revision, 'stellungnahme', 'Art. 3', 'Nach Archivierung gepflegt'
      );

      v_checks := v_checks || jsonb_build_object(
        'archived_law_keeps_links', v_archived.archived_at IS NOT NULL
          AND v_links_after_archive = 1,
        'archived_law_blocks_new_links', v_archive_create_blocked,
        'archived_law_allows_edit', v_first.revision = 3
          AND v_first.provision_reference = 'Art. 3'
      );
    END IF;

    SELECT count(*) INTO v_parlis_after FROM public.parlis_proceedings;
    v_checks := v_checks || jsonb_build_object('parlis_count_stable', v_parlis_after = v_parlis_before);

    RAISE EXCEPTION 'rollback selftest' USING ERRCODE = 'ZX026';
  EXCEPTION
    WHEN SQLSTATE 'ZX026' THEN NULL;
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
      'gleichzeitige Schreibvorgänge',
      'Archivprüfung ohne knowledge.manage'
    )
  );
END $$;

ALTER FUNCTION public.law_proceedings_selftest(uuid) OWNER TO postgres;

REVOKE ALL ON FUNCTION public.law_proceeding_link_create(uuid, uuid, smallint, text, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.law_proceeding_link_update(uuid, integer, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.law_proceeding_link_remove(uuid, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.law_proceedings_selftest(uuid) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.law_proceeding_link_create(uuid, uuid, smallint, text, text, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.law_proceeding_link_update(uuid, integer, text, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.law_proceeding_link_remove(uuid, integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.law_proceedings_selftest(uuid) TO authenticated, service_role;

COMMENT ON TABLE public.law_proceedings IS
  'Mandantenbezogene Zuordnung parlamentarischer PARLIS-Vorgänge zu Gesetzen mit fachlichem Beziehungstyp; PARLIS-Originaldaten werden weder kopiert noch verändert.';
COMMENT ON COLUMN public.law_proceedings.relation_type IS
  'Fachliche Einordnung (Gesetzentwurf, Änderungsantrag, Parlamentarische Anfrage, Antrag, Stellungnahme, Umsetzung und Evaluation, Sonstiger Bezug), nicht der amtliche Verfahrensstatus.';
COMMENT ON COLUMN public.law_proceedings.provision_reference IS
  'Optionaler Normbezug, z. B. § 23 Abs. 2; getrimmt und höchstens 200 Zeichen.';
COMMENT ON COLUMN public.law_proceedings.note IS
  'Optionale fachliche Notiz; getrimmt und höchstens 2000 Zeichen.';
COMMENT ON COLUMN public.law_proceedings.revision IS
  'Optimistische Revisionsnummer je Zuordnung; jede inhaltliche Änderung erhöht sie.';
COMMENT ON TABLE public.law_proceeding_events IS
  'Append-only-Änderungshistorie der Vorgangszuordnungen mit Snapshot je Anlage, Änderung und Entfernung.';
COMMENT ON FUNCTION public.law_proceeding_link_create(uuid, uuid, smallint, text, text, text, text) IS
  'Legt eine Vorgangszuordnung an; prüft knowledge.write, Mandant, Gesetz, Wahlperiode und PARLIS-Vorgang.';
COMMENT ON FUNCTION public.law_proceeding_link_update(uuid, integer, text, text, text) IS
  'Ändert Beziehungstyp, Normbezug und Notiz mit Revisionsprüfung; Gesetz und Vorgang bleiben die Identität.';
COMMENT ON FUNCTION public.law_proceeding_link_remove(uuid, integer) IS
  'Entfernt eine Vorgangszuordnung mit Revisionsprüfung; die Historie bleibt erhalten.';
COMMENT ON FUNCTION public.law_proceedings_selftest(uuid) IS
  'Prüft Anlage, Duplikate, Beziehungstypen, Revision, Entfernen, Verlauf und Archivierung in einer zurückgerollten Untertransaktion.';
