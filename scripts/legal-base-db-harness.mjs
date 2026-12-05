// Shared PGlite harness for the unified legal base.
// Applies the old local-law migrations, then the unifying migration
// 20261203920000_unified_legal_base.sql unchanged. Only auth, membership,
// permissions and the knowledge question tables are simulated; legal acts,
// versions, proceedings, pins and links use the real migrations.
export { readFile };
// Real PostgreSQL constraints, policies and functions in an isolated PGlite database.
// No live data is used. The six migrations are applied unchanged; only their auth,
// membership and permission prerequisites and two knowledge RPCs are simulated.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { PGlite } from '../tests/database/node_modules/@electric-sql/pglite/dist/index.js';
import { pg_trgm } from '../tests/database/node_modules/@electric-sql/pglite/dist/contrib/pg_trgm.js';

export const db = new PGlite({ extensions: { pg_trgm } });
export const officeA = '11111111-1111-4111-8111-111111111111';
export const officeB = '22222222-2222-4222-8222-222222222222';
export const alice = '33333333-3333-4333-8333-333333333333';
export const bob = '44444444-4444-4444-8444-444444444444';
export const clara = '55555555-5555-4555-8555-555555555555';
export const inactive = '66666666-6666-4666-8666-666666666666';

export const read = async (sql, args = []) => (await db.query(sql, args)).rows;
export const owner = () => db.exec('RESET ROLE');
export const actor = async (user, role = 'authenticated') => {
  await owner();
  await db.query("SELECT set_config('test.actor',$1,false),set_config('test.role',$2,false)", [user ?? '', role]);
  await db.exec(`SET ROLE ${role}`);
};
export const rejectsWith = async (promise, code, label) => {
  let error;
  try {
    await promise;
  } catch (cause) {
    error = cause;
  }
  assert.ok(error, `${label} (erwartet ${code}, kein Fehler erhalten)`);
  assert.equal(
    error.code,
    code,
    `${label} (erwartet ${code}, erhalten ${error.code}: ${error.message})`,
  );
};

  await db.exec(`
    CREATE ROLE authenticated;
    CREATE ROLE anon;
    CREATE ROLE service_role;
    CREATE SCHEMA auth;
    GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
    CREATE SCHEMA extensions;
    CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA extensions;
    CREATE TABLE auth.users (id uuid PRIMARY KEY);

    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE
      AS $$ SELECT nullif(current_setting('test.actor',true),'')::uuid $$;
    CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE
      AS $$ SELECT current_setting('test.role',true) $$;

    CREATE TYPE public.app_role AS ENUM ('abgeordneter','bueroleitung','mitarbeiter','praktikant');
    CREATE TABLE public.tenants (id uuid PRIMARY KEY);
    CREATE TABLE public.profiles (
      user_id uuid NOT NULL,
      tenant_id uuid NOT NULL,
      display_name text
    );
    GRANT SELECT ON public.profiles TO authenticated;
    CREATE TABLE public.user_tenant_memberships (
      tenant_id uuid NOT NULL,
      user_id uuid NOT NULL,
      role public.app_role NOT NULL,
      is_active boolean NOT NULL DEFAULT true
    );
    CREATE TABLE public.action_permissions (
      tenant_id uuid NOT NULL,
      action_key text NOT NULL,
      allowed_roles public.app_role[] NOT NULL
    );
    CREATE TABLE public.superadmins (user_id uuid PRIMARY KEY);
    INSERT INTO public.superadmins VALUES ('${alice}');

    CREATE FUNCTION public.is_superadmin(p_user uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
      AS $$ SELECT EXISTS (SELECT 1 FROM public.superadmins WHERE user_id = p_user) $$;

    CREATE FUNCTION public.is_tenant_action_allowed(p_user uuid, p_tenant uuid, p_action text)
    RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
    AS $$
      SELECT EXISTS (
        SELECT 1
        FROM public.user_tenant_memberships m
        JOIN public.action_permissions ap
          ON ap.tenant_id = m.tenant_id AND ap.action_key = p_action
        WHERE m.user_id = p_user
          AND m.tenant_id = p_tenant
          AND m.is_active
          AND m.role = ANY (ap.allowed_roles)
      );
    $$;

    CREATE FUNCTION public.knowledge_qa_can_access(p_tenant uuid, p_action text DEFAULT NULL)
    RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
    AS $$
      SELECT auth.uid() IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.user_tenant_memberships
        WHERE tenant_id = p_tenant AND user_id = auth.uid() AND is_active
      ) AND (p_action IS NULL OR public.is_tenant_action_allowed(auth.uid(), p_tenant, p_action));
    $$;

    CREATE FUNCTION public.update_updated_at_column() RETURNS trigger LANGUAGE plpgsql
    AS $$ BEGIN NEW.updated_at = now(); RETURN NEW; END $$;

    CREATE TABLE public.knowledge_questions (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL REFERENCES public.tenants(id),
      title text NOT NULL,
      description text NOT NULL DEFAULT '',
      created_by uuid NOT NULL,
      updated_by uuid NOT NULL,
      created_at timestamp with time zone NOT NULL DEFAULT now(),
      updated_at timestamp with time zone NOT NULL DEFAULT now(),
      answer_content jsonb,
      answer_text text NOT NULL DEFAULT '',
      answered_by uuid,
      answered_at timestamp with time zone,
      answer_updated_at timestamp with time zone,
      answer_short text,
      revision integer NOT NULL DEFAULT 1,
      answer_revision integer NOT NULL DEFAULT 0,
      review_status text NOT NULL DEFAULT 'unverified',
      verified_by uuid,
      verified_at timestamp with time zone,
      verified_answer_revision integer,
      review_due_at timestamp with time zone,
      archived_at timestamp with time zone,
      assigned_to uuid,
      merged_into uuid,
      tag_search_text text NOT NULL DEFAULT '',
      metadata_revision integer NOT NULL DEFAULT 0,
      metadata_event text,
      metadata_note text,
      archive_reason text,
      archived_by uuid,
      search_vector tsvector,
      title_search_vector tsvector,
      CONSTRAINT knowledge_questions_tenant_id_id_key UNIQUE (tenant_id, id)
    );

    -- Die Produktionsdatenbank pflegt diese Vektoren per Trigger. Der Test
    -- bildet die Normalisierung ohne unaccent nach, damit die Suche der
    -- Wissensliste dieselben Semantiken nutzt.
    CREATE FUNCTION public.knowledge_qa_normalize(value text) RETURNS text
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $$ SELECT replace(replace(replace(lower(coalesce(value, '')), 'ae', 'ä'), 'oe', 'ö'), 'ue', 'ü') $$;

    CREATE FUNCTION public.knowledge_qa_search_stub() RETURNS trigger LANGUAGE plpgsql
    AS $$
    BEGIN
      NEW.search_vector := setweight(to_tsvector('german',
        public.knowledge_qa_normalize(NEW.title) || ' ' || public.knowledge_qa_normalize(NEW.description)), 'A')
        || setweight(to_tsvector('german', public.knowledge_qa_normalize(NEW.answer_text)), 'B');
      NEW.title_search_vector := to_tsvector('german', public.knowledge_qa_normalize(NEW.title));
      RETURN NEW;
    END $$;

    CREATE TRIGGER knowledge_qa_search_stub
      BEFORE INSERT OR UPDATE OF title, description, answer_text
      ON public.knowledge_questions
      FOR EACH ROW EXECUTE FUNCTION public.knowledge_qa_search_stub();

    CREATE TABLE public.knowledge_question_events (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL,
      question_id uuid NOT NULL,
      revision integer NOT NULL,
      event_type text NOT NULL,
      actor_id uuid NOT NULL,
      created_at timestamp with time zone NOT NULL DEFAULT now(),
      snapshot jsonb NOT NULL,
      CONSTRAINT knowledge_question_events_question_id_revision_key UNIQUE (question_id, revision)
    );
    GRANT SELECT ON public.knowledge_question_events TO authenticated;

    CREATE TABLE public.knowledge_question_tags (tenant_id uuid, question_id uuid, tag_id uuid);
    CREATE TABLE public.knowledge_tags (id uuid, tenant_id uuid, name text);
    CREATE TABLE public.knowledge_question_attachments (
      id uuid, question_id uuid, file_name text, file_size bigint, state text
    );
    CREATE TABLE public.topics (
      id uuid PRIMARY KEY, tenant_id uuid, label text NOT NULL,
      is_active boolean NOT NULL DEFAULT true, merged_into uuid,
      CONSTRAINT topics_tenant_id_id_key UNIQUE (tenant_id, id)
    );
    CREATE TABLE public.knowledge_question_topics (
      tenant_id uuid, question_id uuid, topic_id uuid
    );

    -- Die echte Anwendung liest die Wissensübersicht über diese View. Der
    -- Test bildet die benötigten Spalten mit denselben Semantiken nach, ohne
    -- zusätzliche Produktionsdaten oder Trigger zu benötigen.
    CREATE VIEW public.knowledge_question_summaries AS
    SELECT
      q.*,
      CASE
        WHEN length(btrim(coalesce(q.answer_short, ''))) > 0 THEN q.answer_short
        ELSE left(q.answer_text, 200)
      END AS answer_excerpt,
      CASE
        WHEN q.review_status = 'needs_review'
          OR (q.review_due_at IS NOT NULL AND q.review_due_at <= now())
          THEN 'needs_review'
        WHEN q.review_status = 'verified' THEN 'verified'
        ELSE 'unverified'
      END AS effective_review_status,
      now() AS server_now,
      jsonb_build_object(
        'user_id', q.created_by,
        'display_name', NULL,
        'avatar_url', NULL
      ) AS created_by_person,
      NULL::jsonb AS assigned_to_person,
      NULL::jsonb AS verified_by_person,
      '[]'::jsonb AS tags
    FROM public.knowledge_questions q;
    GRANT SELECT ON public.knowledge_question_summaries TO authenticated;
    GRANT SELECT ON public.topics, public.knowledge_question_topics TO authenticated;

    CREATE FUNCTION public.knowledge_qa_create_question(
      p_tenant uuid, p_title text, p_description text DEFAULT '', p_assigned_to uuid DEFAULT NULL
    ) RETURNS public.knowledge_questions
    LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
    AS $$
    DECLARE q public.knowledge_questions;
    BEGIN
      IF NOT public.knowledge_qa_can_access(p_tenant, 'knowledge.write') THEN
        RAISE EXCEPTION 'Keine Schreibberechtigung' USING ERRCODE = '42501';
      END IF;
      INSERT INTO public.knowledge_questions(tenant_id,title,description,assigned_to,created_by,updated_by)
      VALUES(p_tenant,btrim(p_title),coalesce(p_description,''),p_assigned_to,auth.uid(),auth.uid())
      RETURNING * INTO q;
      RETURN q;
    END $$;

    CREATE FUNCTION public.knowledge_qa_save_answer(
      p_question uuid, p_expected_revision integer, p_content jsonb, p_short text DEFAULT NULL
    ) RETURNS public.knowledge_questions
    LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
    AS $$
    DECLARE q public.knowledge_questions;
    BEGIN
      SELECT * INTO q FROM public.knowledge_questions WHERE id=p_question FOR UPDATE;
      IF NOT FOUND OR NOT public.knowledge_qa_can_access(q.tenant_id, 'knowledge.write') THEN
        RAISE EXCEPTION 'Keine Schreibberechtigung' USING ERRCODE = '42501';
      END IF;
      IF q.revision IS DISTINCT FROM p_expected_revision THEN
        RAISE EXCEPTION 'Die Frage wurde inzwischen geändert.' USING ERRCODE = 'PT409';
      END IF;
      UPDATE public.knowledge_questions
      SET answer_content=p_content,
          answer_text='Antwort für den Zuordnungstest.',
          answer_short=p_short,
          answered_by=coalesce(answered_by,auth.uid()),
          answered_at=coalesce(answered_at,now()),
          answer_updated_at=now(),
          updated_at=now(),
          updated_by=auth.uid(),
          revision=revision+1,
          answer_revision=answer_revision+1
      WHERE id=q.id RETURNING * INTO q;
      RETURN q;
    END $$;

    -- Vorzustand des Pflege-RPCs vor der Lebenszyklus-Migration. Die Migration
    -- ersetzt ihn; der Test prüft damit den echten Upgrade-Pfad.
    CREATE FUNCTION public.knowledge_qa_refresh_tags(p_question uuid)
    RETURNS void LANGUAGE sql AS $$ SELECT NULL::void $$;

    CREATE FUNCTION public.knowledge_qa_manage(
      p_question uuid, p_expected_revision integer, p_action text,
      p_title text DEFAULT NULL, p_description text DEFAULT NULL,
      p_target uuid DEFAULT NULL, p_target_revision integer DEFAULT NULL,
      p_reason text DEFAULT NULL
    ) RETURNS public.knowledge_questions
    LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
    AS $$
    DECLARE q public.knowledge_questions; target public.knowledge_questions; office uuid; tag_count integer;
    BEGIN
      IF p_action IS NULL OR p_action NOT IN ('edit','archive','merge','restore') THEN RAISE EXCEPTION 'Ungültige Pflegeaktion' USING ERRCODE='22023'; END IF;
      SELECT tenant_id INTO office FROM public.knowledge_questions WHERE id=p_question;
      IF NOT FOUND OR NOT public.knowledge_qa_can_access(office,'knowledge.manage') THEN RAISE EXCEPTION 'Keine Pflegeberechtigung' USING ERRCODE='42501'; END IF;
      IF p_action='merge' THEN PERFORM pg_advisory_xact_lock(hashtextextended('knowledge-tags:'||office::text,0)); END IF;
      PERFORM 1 FROM public.knowledge_questions WHERE tenant_id=office AND (id=p_question OR (p_action='merge' AND id=p_target)) ORDER BY id FOR UPDATE;
      SELECT * INTO q FROM public.knowledge_questions WHERE id=p_question AND tenant_id=office;
      IF q.revision IS DISTINCT FROM p_expected_revision THEN RAISE EXCEPTION 'Die Frage wurde inzwischen geändert. Bitte neu laden.' USING ERRCODE='PT409'; END IF;
      IF p_action='restore' THEN
        IF q.archived_at IS NULL THEN RAISE EXCEPTION 'Die Frage ist nicht archiviert.' USING ERRCODE='22023'; END IF;
        UPDATE public.knowledge_questions SET archived_at=NULL,archive_reason=NULL,archived_by=NULL,merged_into=NULL,revision=revision+1,
         metadata_revision=metadata_revision+1,metadata_event='question_restored',metadata_note=NULL,updated_at=now(),updated_by=auth.uid() WHERE id=q.id RETURNING * INTO q;
        RETURN q;
      END IF;
      IF q.archived_at IS NOT NULL THEN RAISE EXCEPTION 'Bitte die Frage zunächst wiederherstellen.' USING ERRCODE='22023'; END IF;
      IF p_action='edit' THEN
        IF p_title IS NULL OR length(btrim(p_title)) NOT BETWEEN 1 AND 300 OR p_description IS NULL OR length(p_description)>10000 THEN RAISE EXCEPTION 'Ungültiger Titel oder Beschreibung' USING ERRCODE='22023'; END IF;
        IF q.title=btrim(p_title) AND q.description=p_description THEN RETURN q; END IF;
        UPDATE public.knowledge_questions SET title=btrim(p_title),description=p_description,revision=revision+1,updated_at=now(),updated_by=auth.uid() WHERE id=q.id RETURNING * INTO q;
      ELSE
        IF p_action='merge' THEN
          SELECT * INTO target FROM public.knowledge_questions WHERE id=p_target AND tenant_id=office;
          IF NOT FOUND OR target.id=q.id OR target.archived_at IS NOT NULL OR target.merged_into IS NOT NULL THEN RAISE EXCEPTION 'Ungültige Zielfrage' USING ERRCODE='22023'; END IF;
          IF target.revision IS DISTINCT FROM p_target_revision THEN RAISE EXCEPTION 'Die Zielfrage wurde inzwischen geändert. Bitte neu laden.' USING ERRCODE='PT409'; END IF;
          SELECT count(DISTINCT tag_id) INTO tag_count FROM public.knowledge_question_tags WHERE question_id IN (q.id,target.id);
          IF tag_count>5 THEN RAISE EXCEPTION 'Die Vereinigung enthält mehr als fünf Themen. Bitte Themen vorher reduzieren.' USING ERRCODE='22023'; END IF;
          INSERT INTO public.knowledge_question_tags(tenant_id,question_id,tag_id) SELECT office,target.id,tag_id FROM public.knowledge_question_tags WHERE question_id=q.id ON CONFLICT DO NOTHING;
          PERFORM public.knowledge_qa_refresh_tags(target.id);
        ELSIF coalesce(p_reason,'completed') NOT IN ('completed','obsolete','duplicate','other') THEN
          RAISE EXCEPTION 'Bitte einen gültigen Archivierungsgrund wählen.' USING ERRCODE='22023';
        END IF;
        UPDATE public.knowledge_questions SET archived_at=now(),archive_reason=CASE WHEN p_action='merge' THEN 'duplicate' ELSE coalesce(p_reason,'completed') END,
         archived_by=auth.uid(),merged_into=CASE WHEN p_action='merge' THEN target.id END,revision=revision+1,
         metadata_revision=metadata_revision+1,metadata_event=CASE WHEN p_action='merge' THEN 'question_merged' ELSE 'question_archived' END,
         metadata_note=NULL,updated_at=now(),updated_by=auth.uid() WHERE id=q.id RETURNING * INTO q;
      END IF;
      RETURN q;
    END $$;

    ALTER TABLE public.knowledge_questions ENABLE ROW LEVEL SECURITY;
    CREATE POLICY knowledge_questions_read ON public.knowledge_questions
      FOR SELECT TO authenticated USING (public.knowledge_qa_can_access(tenant_id));
    CREATE POLICY knowledge_questions_private ON public.knowledge_questions
      AS RESTRICTIVE FOR SELECT TO authenticated
      USING (title NOT LIKE '[PRIVATE]%' OR public.knowledge_qa_can_access(tenant_id, 'knowledge.manage'));
    GRANT SELECT ON public.knowledge_questions TO authenticated;

    INSERT INTO public.tenants VALUES ('${officeA}'), ('${officeB}');
    INSERT INTO auth.users (id) VALUES
      ('${alice}'), ('${clara}'), ('${inactive}'), ('${bob}');
    INSERT INTO public.user_tenant_memberships VALUES
      ('${officeA}', '${alice}', 'bueroleitung', true),
      ('${officeA}', '${clara}', 'mitarbeiter', true),
      ('${officeA}', '${inactive}', 'mitarbeiter', false),
      ('${officeB}', '${bob}', 'mitarbeiter', true);
    INSERT INTO public.action_permissions VALUES
      ('${officeA}', 'knowledge.write', ARRAY['abgeordneter','bueroleitung','mitarbeiter','praktikant']::public.app_role[]),
      ('${officeA}', 'knowledge.manage', ARRAY['abgeordneter','bueroleitung']::public.app_role[]),
      ('${officeB}', 'knowledge.write', ARRAY['mitarbeiter']::public.app_role[]),
      ('${officeB}', 'knowledge.manage', ARRAY['mitarbeiter']::public.app_role[]);

    CREATE FUNCTION public.is_tenant_member(p_tenant uuid, p_user uuid)
    RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp' AS $$
      SELECT EXISTS (
        SELECT 1 FROM public.user_tenant_memberships
        WHERE tenant_id = p_tenant AND user_id = p_user AND is_active
      );
    $$;

    CREATE TABLE public.tasks (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL,
      user_id uuid NOT NULL,
      assigned_to uuid,
      title text NOT NULL,
      status text NOT NULL DEFAULT 'todo',
      priority text NOT NULL DEFAULT 'medium',
      due_date timestamp with time zone,
      created_at timestamp with time zone NOT NULL DEFAULT now()
    );
    ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
    CREATE POLICY tasks_read ON public.tasks
      FOR SELECT TO authenticated USING (public.knowledge_qa_can_access(tenant_id));
    GRANT SELECT ON public.tasks TO authenticated;

    CREATE TABLE public.notification_types (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL,
      name text NOT NULL,
      label text NOT NULL,
      description text,
      category text,
      is_active boolean NOT NULL DEFAULT true,
      created_at timestamp with time zone NOT NULL DEFAULT now(),
      UNIQUE (tenant_id, name)
    );
    CREATE TABLE public.notifications (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL,
      user_id uuid NOT NULL,
      notification_type_id uuid NOT NULL,
      title text NOT NULL,
      message text,
      data jsonb,
      priority text NOT NULL DEFAULT 'medium',
      created_at timestamp with time zone NOT NULL DEFAULT now()
    );
    CREATE TABLE public.user_notification_settings (
      user_id uuid NOT NULL,
      notification_type_id uuid NOT NULL,
      is_enabled boolean NOT NULL DEFAULT true,
      UNIQUE (user_id, notification_type_id)
    );
    GRANT SELECT ON public.notifications, public.notification_types,
      public.user_notification_settings TO authenticated;

    CREATE FUNCTION public.create_notification(
      user_id_param uuid,
      type_name text,
      title_param text,
      message_param text,
      data_param jsonb DEFAULT NULL,
      priority_param text DEFAULT 'medium',
      tenant_id_param uuid DEFAULT NULL
    ) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp' AS $$
    DECLARE
      v_type uuid;
      v_id uuid;
    BEGIN
      IF NOT public.is_tenant_member(tenant_id_param, user_id_param) THEN
        RETURN NULL;
      END IF;
      SELECT id INTO v_type FROM public.notification_types
      WHERE tenant_id = tenant_id_param AND name = type_name AND is_active;
      IF v_type IS NULL THEN RETURN NULL; END IF;
      SELECT id INTO v_id FROM public.notifications
      WHERE tenant_id = tenant_id_param AND user_id = user_id_param
        AND notification_type_id = v_type AND data = data_param
        AND created_at > now() - interval '1 minute';
      IF FOUND THEN RETURN v_id; END IF;
      INSERT INTO public.notifications
        (tenant_id, user_id, notification_type_id, title, message, data, priority)
      VALUES
        (tenant_id_param, user_id_param, v_type, title_param, message_param, data_param, priority_param)
      RETURNING id INTO v_id;
      RETURN v_id;
    END $$;
  `);

  await db.exec(await readFile(new URL('../supabase/migrations/20261202360000_laws_catalog.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261202370000_knowledge_law_links.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261202380000_laws_read_api.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261202390000_law_detail.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261202400000_law_detail_actions.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261202410000_legislative_memory_selftest.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261202440000_knowledge_law_link_lifecycle.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261202450000_knowledge_qa_list_law_filter.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261202810000_legal_corpus.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261202830000_legal_import.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261202840000_laws_legal_act_link.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261202850000_knowledge_law_link_provisions.sql', import.meta.url), 'utf8'));
  // PARLIS ist in der echten Datenbank importiert; hier genügen die gelesenen
  // Spalten und der zusammengesetzte Schlüssel für die echten Fremdschlüssel.
  await db.exec(`
    CREATE TABLE IF NOT EXISTS public.parlis_proceedings (
      legislature smallint NOT NULL,
      vorgangs_id text NOT NULL,
      datum date,
      titel text,
      drucksache text,
      vorgangstyp text,
      urheber text,
      ressort text,
      deskriptoren text,
      pdf_url text,
      dokument_url text,
      PRIMARY KEY (legislature, vorgangs_id)
    );
    GRANT SELECT ON public.parlis_proceedings TO authenticated;
    CREATE TABLE IF NOT EXISTS public.parlis_deputy_profiles (
      legislature smallint NOT NULL,
      vorgangs_id text NOT NULL,
      profile_key text,
      deputy_name text
    );
    GRANT SELECT ON public.parlis_deputy_profiles TO authenticated;
  `);

  // Real proceedings schema so column mismatches cannot hide behind stubs.
  await db.exec(await readFile(new URL('../supabase/migrations/20261202460000_law_proceedings.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261202470000_law_proceeding_list.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261202480000_law_proceeding_targets.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261202490000_law_chronology.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261202890000_law_catalog_central.sql', import.meta.url), 'utf8'));

  // Voraussetzungen, die in der echten Datenbank aus späteren Migrationen
  // stammen und für diesen Ausschnitt ergänzt werden.
  await db.exec(`
    ALTER TABLE public.legal_acts ADD COLUMN IF NOT EXISTS archived_at timestamp with time zone;
    ALTER TABLE public.legal_acts ADD COLUMN IF NOT EXISTS archived_by uuid;
    ALTER TABLE public.legal_act_versions ADD COLUMN IF NOT EXISTS archived_at timestamp with time zone;
    ALTER TABLE public.topics ADD COLUMN IF NOT EXISTS name text;
    UPDATE public.topics SET name = label WHERE name IS NULL;
  `);

  await db.exec(await readFile(new URL('../supabase/migrations/20261203910000_central_law_knowledge.sql', import.meta.url), 'utf8'));

  // Optional befüllter Altbestand: prüft den Datenumzug der Vereinheitlichung
  // auf einer Datenbank, die die frühere Doppelpflege wirklich genutzt hat.
  if (process.env.LEGACY_FIXTURE === '1') {
    await db.exec(`
      INSERT INTO public.legal_acts (
        id, jurisdiction, canonical_key, title, short_title,
        official_abbreviation, official_reference, description, created_by, updated_by
      ) VALUES (
        'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'land', 'selftest.migration-act',
        'Migrationsgesetz', 'MigG', 'MigG', 'GBl. 2020, 1',
        'Zentraler Rechtsakt für den Migrationsnachweis', '${alice}', '${alice}'
      );

      INSERT INTO public.legal_act_versions (
        id, act_id, version_kind, version_label, status, completeness,
        valid_from, source_key, content_hash, imported_by
      ) VALUES (
        'a1111111-1111-4111-8111-111111111111',
        'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'consolidated', 'Fassung 2020',
        'in_force', 'complete', DATE '2020-01-01', 'selftest-migration',
        repeat('c', 64), '${alice}'
      );

      INSERT INTO public.legal_provisions (id, act_id, canonical_key, provision_type, created_by)
      VALUES ('a2222222-2222-4222-8222-222222222222',
        'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'migg.paragraph-1', 'paragraph', '${alice}');

      INSERT INTO public.legal_provision_versions (
        act_id, act_version_id, provision_id, label, text_content,
        completeness, valid_from, source_key, content_hash, imported_by
      ) VALUES (
        'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        'a1111111-1111-4111-8111-111111111111',
        'a2222222-2222-4222-8222-222222222222', '§ 1', 'Migrationsnorm.',
        'complete', DATE '2020-01-01', 'selftest-migration', repeat('d', 64), '${alice}'
      );

      UPDATE public.legal_act_versions
      SET is_published = true, published_at = now(), published_by = '${alice}'
      WHERE id = 'a1111111-1111-4111-8111-111111111111';

      INSERT INTO public.laws (
        id, tenant_id, title, short_title, jurisdiction, legal_act_id,
        description, created_by, updated_by
      ) VALUES (
        'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '${officeA}',
        'Lokale Akte mit zentralem Text', 'LokZ', 'land',
        'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '', '${alice}', '${alice}'
      ), (
        'cccccccc-cccc-4ccc-8ccc-cccccccccccc', '${officeA}',
        'Rein private Akte', 'Priv', 'land', NULL, '', '${alice}', '${alice}'
      );

      INSERT INTO public.knowledge_questions (id, tenant_id, title, description, created_by, updated_by)
      VALUES ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', '${officeA}',
        'Frage mit lokalem Gesetzesbezug', '', '${alice}', '${alice}');

      -- Ein lokaler Bezug und ein bereits vorhandener zentraler Bezug auf
      -- dieselbe Norm müssen zu einer Zeile zusammenfallen.
      INSERT INTO public.knowledge_law_links (
        tenant_id, law_id, legal_act_id, question_id, provision_reference, created_by
      ) VALUES
        ('${officeA}', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', NULL,
         'dddddddd-dddd-4ddd-8ddd-dddddddddddd', '§ 1', '${alice}'),
        ('${officeA}', NULL, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
         'dddddddd-dddd-4ddd-8ddd-dddddddddddd', '§ 1', '${alice}'),
        ('${officeA}', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', NULL,
         'dddddddd-dddd-4ddd-8ddd-dddddddddddd', '§ 2', '${alice}');

      -- Lokale und zentrale Markierung desselben Akts für dieselbe Person.
      INSERT INTO public.law_catalog_pins (tenant_id, user_id, law_id, legal_act_id)
      VALUES
        ('${officeA}', '${alice}', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', NULL),
        ('${officeA}', '${alice}', NULL, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');

      INSERT INTO public.parlis_proceedings (
        legislature, vorgangs_id, titel, drucksache, vorgangstyp, datum
      ) VALUES (17, 'V-MIGRATION-1', 'Migrationstest', '17/1', 'Gesetzentwurf', DATE '2020-02-01');

      INSERT INTO public.law_proceedings (
        tenant_id, law_id, legislature, vorgangs_id, relation_type,
        created_by, updated_by
      ) VALUES (
        '${officeA}', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 17,
        'V-MIGRATION-1', 'gesetzentwurf', '${alice}', '${alice}'
      );

    `);
  }

  await db.exec(await readFile(new URL('../supabase/migrations/20261202940000_legal_act_delete.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261202950000_legal_act_unpublish.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261202960000_legal_act_archive.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261202970000_legal_act_purge.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261202980000_legal_import_after_purge.sql', import.meta.url), 'utf8'));

  await db.exec(await readFile(new URL('../supabase/migrations/20261203920000_unified_legal_base.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261204000400_law_provision_notes.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261204000700_law_chronology_without_link_created_events.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261204000800_law_knowledge_newest_question_answer.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261204000900_law_knowledge_ordering_selftest.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261204001000_law_chronology_ambiguous_provision.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261204001300_stabilize_knowledge_law_filter_selftest.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261204001600_legal_published_read.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261204001700_legal_fulltext_search.sql', import.meta.url), 'utf8'));

  // Der Fraktionsvermerk gehört zum optionalen Fraktionsmodul. Der Harness
  // simuliert hier nur die Tabelle für Zähler und Purge-Kaskade; die echten
  // RPCs und Sichtbarkeitsregeln prüft test-fraktion-roles.mjs mit Migration
  // 20261204000600_law_fraktion_notes.sql.
  await db.exec(`
    -- Anmerkungen zu Wissensfragen werden nur für den Purge-Zähler simuliert.
    CREATE TABLE public.knowledge_question_comments (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL,
      question_id uuid NOT NULL,
      body text NOT NULL DEFAULT '',
      created_by uuid,
      created_at timestamp with time zone NOT NULL DEFAULT now()
    );

    CREATE TABLE public.law_fraktion_notes (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      fraktion_tenant_id uuid NOT NULL,
      act_id uuid NOT NULL REFERENCES public.legal_acts(id) ON DELETE CASCADE,
      provision_id uuid NOT NULL,
      body text NOT NULL,
      created_by uuid NOT NULL,
      created_at timestamp with time zone NOT NULL DEFAULT now(),
      updated_by uuid NOT NULL,
      updated_at timestamp with time zone NOT NULL DEFAULT now(),
      revision integer NOT NULL DEFAULT 1,
      CONSTRAINT law_fraktion_notes_one_per_norm
        UNIQUE (fraktion_tenant_id, act_id, provision_id)
    );
  `);

  await db.exec(await readFile(new URL('../supabase/migrations/20261204001800_legal_act_topics.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261204002100_legal_security_hardening.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261204002200_legal_fulltext_search_cursor.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261204002400_legal_search_assistance.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261204002500_legal_search_fuzzy.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261204002600_law_notes_highlights.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261204002700_legal_quality_workflow.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261204002800_legal_search_window_stats.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261204003000_legal_watchlist.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261204009500_legal_act_purge_usage_soft_delete.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261204009600_knowledge_law_link_remove_archived.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261204009700_legal_soft_delete_selftest.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261202910000_legal_editing.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261204009800_legal_hyphenation_review.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261204009900_legal_hyphenation_selftest.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261205181300_law_text_highlights_tenant_unique.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261204010100_legal_applicable_version.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261204010200_law_fraktion_note_polling.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261205181600_law_annotation_text_contract.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261205181700_law_norm_view_rate_limit.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261204006000_law_catalog_watched.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261205181800_law_lists_cursor_pagination.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261205181900_law_open_knowledge_consistency.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261205182000_law_text_highlight_inline_offsets.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261205182100_law_watch_notification_comparison.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261205182200_law_change_impacts.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261205190000_law_annotation_paragraph_anchor.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261205200000_legal_admin_cursor_lists.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261205210000_law_provision_note_paragraph_anchor.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261205220000_law_watch_format_only.sql', import.meta.url), 'utf8'));
