// Real PostgreSQL constraints, policies and functions in an isolated PGlite database.
// No live data is used. The six migrations are applied unchanged; only their auth,
// membership and permission prerequisites and two knowledge RPCs are simulated.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { PGlite } from '../tests/database/node_modules/@electric-sql/pglite/dist/index.js';

const db = new PGlite();
const officeA = '11111111-1111-4111-8111-111111111111';
const officeB = '22222222-2222-4222-8222-222222222222';
const alice = '33333333-3333-4333-8333-333333333333';
const bob = '44444444-4444-4444-8444-444444444444';
const clara = '55555555-5555-4555-8555-555555555555';
const inactive = '66666666-6666-4666-8666-666666666666';

const read = async (sql, args = []) => (await db.query(sql, args)).rows;
const owner = () => db.exec('RESET ROLE');
const actor = async (user, role = 'authenticated') => {
  await owner();
  await db.query("SELECT set_config('test.actor',$1,false),set_config('test.role',$2,false)", [user ?? '', role]);
  await db.exec(`SET ROLE ${role}`);
};
const rejectsWith = async (promise, code, label) => {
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
const question = async (tenant, title) =>
  (await read('SELECT * FROM public.knowledge_qa_create_question($1,$2)', [tenant, title]))[0];
const answer = async q =>
  (await read(
    'SELECT * FROM public.knowledge_qa_save_answer($1,$2,$3::jsonb,$4)',
    [q.id, q.revision, JSON.stringify({
      root: {
        type: 'root',
        children: [{
          type: 'paragraph',
          children: [{ type: 'text', text: 'Antwort für den Zuordnungstest.' }],
        }],
      },
    }), 'Antwort für den Zuordnungstest.'],
  ))[0];
const reloadQuestion = async id =>
  (await read('SELECT * FROM public.knowledge_questions WHERE id=$1', [id]))[0];
const createLink = async (q, law, provision = null, date = null) =>
  (await read(
    'SELECT * FROM public.knowledge_law_link_create($1,$2,$3,$4,$5)',
    [q.id, law.id, q.revision, provision, date],
  ))[0];
const updateLink = async (link, q, law, provision = null, date = null) =>
  (await read(
    'SELECT * FROM public.knowledge_law_link_update($1,$2,$3,$4,$5)',
    [link.id, q.revision, law.id, provision, date],
  ))[0];
const removeLink = (link, q) =>
  read('SELECT public.knowledge_law_link_remove($1,$2)', [link.id, q.revision]);
const lawsPage = async (tenant, query, archived, limit, offset) =>
  (await read('SELECT * FROM public.laws_list($1,$2,$3,$4,$5)', [tenant, query, archived, limit, offset]))[0];
const lawKnowledgePage = async (tenant, law, limit, offset) =>
  (await read('SELECT * FROM public.law_knowledge_list($1,$2,$3,$4)', [tenant, law, limit, offset]))[0];
const provisionKnowledgePage = async (tenant, law, provision, version = null, limit = 20) =>
  (await read(
    'SELECT * FROM public.law_provision_knowledge_list($1,$2,$3,$4,$5)',
    [tenant, law, provision, version, limit],
  ))[0];
const createStructuredLink = async (q, law, provision = null, version = null, reference = null, date = null) =>
  (await read(
    'SELECT * FROM public.knowledge_law_link_create($1,$2,$3,$4,$5,$6,$7)',
    [q.id, law.id, q.revision, reference, date, provision, version],
  ))[0];
const lawKnowledgeFilteredPage = async (tenant, law, mode, provision, status, limit = 20, offset = 0) =>
  (await read(
    'SELECT * FROM public.law_knowledge_list($1,$2,$3,$4,$5,$6,$7)',
    [tenant, law, limit, offset, mode, provision, status],
  ))[0];
const createQuestionWithLaw = async (tenant, law, title, provision = null, date = null) =>
  (await read(
    'SELECT * FROM public.knowledge_qa_create_question_with_law($1,$2,$3,$4,$5,$6,$7)',
    [tenant, title, '', null, law.id, provision, date],
  ))[0];
const createQuestionWithStructuredLaw = async (
  tenant, law, title, provision = null, version = null, reference = null, date = null,
) =>
  (await read(
    'SELECT * FROM public.knowledge_qa_create_question_with_law($1,$2,$3,$4,$5,$6,$7,$8,$9)',
    [tenant, title, '', null, law.id, reference, date, provision, version],
  ))[0];
const manage = async (questionId, revision, action, target = null, targetRevision = null) =>
  (await read(
    "SELECT * FROM public.knowledge_qa_manage($1::uuid,$2::int,$3::text,NULL::text,NULL::text,$4::uuid,$5::int,NULL::text)",
    [questionId, revision, action, target, targetRevision],
  ))[0];
const assignMany = async (law, ids, provision = null, date = null) => {
  const placeholders = ids.map((_, index) => `$${index + 2}`).join(',');
  return (await read(
    `SELECT public.knowledge_law_link_assign_many($1, ARRAY[${placeholders}]::uuid[], $${ids.length + 2}, $${ids.length + 3}::date) AS result`,
    [law.id, ...ids, provision, date],
  ))[0].result;
};
const count = value => Number(value);
const canonicalizeJson = value => {
  const normalize = current => {
    if (Array.isArray(current)) return current.map(normalize);
    if (current && typeof current === 'object') {
      return Object.keys(current)
        .sort()
        .reduce((result, key) => {
          if (current[key] !== undefined) result[key] = normalize(current[key]);
          return result;
        }, {});
    }
    return current;
  };
  return JSON.stringify(normalize(value));
};
const sha256 = value => createHash('sha256').update(value).digest('hex');

try {
  await db.exec(`
    CREATE ROLE authenticated;
    CREATE ROLE anon;
    CREATE ROLE service_role;
    CREATE SCHEMA auth;
    GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;

    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE
      AS $$ SELECT nullif(current_setting('test.actor',true),'')::uuid $$;
    CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE
      AS $$ SELECT current_setting('test.role',true) $$;

    CREATE TYPE public.app_role AS ENUM ('abgeordneter','bueroleitung','mitarbeiter','praktikant');
    CREATE TABLE public.tenants (id uuid PRIMARY KEY);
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
      id uuid PRIMARY KEY, tenant_id uuid, label text NOT NULL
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
  await db.exec(await readFile(new URL('../supabase/migrations/20261202860000_law_reader_knowledge_actions.sql', import.meta.url), 'utf8'));
  // Die Archivspalte stammt aus einer späteren Migration; für diesen isolierten
  // Ausschnitt wird nur die Voraussetzung der zentralen Wissensbezüge ergänzt.
  await db.exec('ALTER TABLE public.legal_acts ADD COLUMN IF NOT EXISTS archived_at timestamp with time zone');
  // Die Chronikprüfung braucht nur die gelesenen Spalten der Vorgangstabellen.
  await db.exec(`
    CREATE TABLE IF NOT EXISTS public.parlis_proceedings (
      legislature smallint NOT NULL,
      vorgangs_id text NOT NULL,
      datum date,
      titel text,
      drucksache text,
      vorgangstyp text,
      pdf_url text,
      dokument_url text
    );
    CREATE TABLE IF NOT EXISTS public.law_proceedings (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL,
      law_id uuid NOT NULL,
      legislature smallint NOT NULL,
      vorgangs_id text NOT NULL,
      relation_type text NOT NULL,
      provision_reference text,
      note text,
      created_at timestamptz NOT NULL DEFAULT now()
    );
  `);
  await db.exec(await readFile(new URL('../supabase/migrations/20261203910000_central_law_knowledge.sql', import.meta.url), 'utf8'));

  await actor(alice);
  const lawA = (await read(
    'SELECT * FROM public.laws_create($1,$2,$3,$4)',
    [officeA, 'Landesgesetz', 'LWG-A', 'land'],
  ))[0];
  let qA = await question(officeA, 'Frage mit Gesetzesbezug');
  qA = await answer(qA);
  assert.equal(qA.revision, 2);
  assert.equal(qA.answer_revision, 1);

  const first = await createLink(qA, lawA, '  § 23 Abs. 2  ', '2026-01-01');
  assert.equal(first.provision_reference, '§ 23 Abs. 2');
  assert.equal((first.legal_as_of instanceof Date ? first.legal_as_of.toISOString() : String(first.legal_as_of)).slice(0, 10), '2026-01-01');
  assert.equal(first.created_by, alice);
  assert.equal(first.tenant_id, officeA);
  assert.equal(first.law_id, lawA.id);
  assert.equal(first.question_id, qA.id);
  qA = await reloadQuestion(qA.id);
  assert.equal(qA.revision, 3);
  assert.equal(qA.answer_revision, 1, 'Zuordnung ändert die Antwortrevision nicht');
  assert.equal(qA.review_status, 'unverified', 'Zuordnung ändert den Prüfstatus nicht');

  await rejectsWith(
    read('SELECT * FROM public.knowledge_law_link_create($1,$2,$3,$4,$5)', [qA.id, lawA.id, qA.revision, '§ 23 Abs. 2', '2026-01-01']),
    '23505', 'Identische Zuordnung',
  );
  const second = await createLink(qA, lawA, '   ');
  assert.equal(second.provision_reference, null, 'Leere Normangabe wird als NULL gespeichert');
  qA = await reloadQuestion(qA.id);
  await rejectsWith(
    read('SELECT * FROM public.knowledge_law_link_create($1,$2,$3,$4)', [qA.id, lawA.id, qA.revision, 'x'.repeat(201)]),
    '22023', 'Zu lange Normangabe',
  );
  await rejectsWith(
    read('SELECT * FROM public.knowledge_law_link_create($1,$2,$3,$4)', [qA.id, lawA.id, qA.revision, '§ 1\nAbs. 2']),
    '22023', 'Steuerzeichen in der Normangabe',
  );
  await rejectsWith(
    read('SELECT * FROM public.knowledge_law_link_create($1,$2,$3,$4,$5)', [qA.id, lawA.id, qA.revision, null, null]),
    '23505', 'Identische Zuordnung mit NULL-Werten',
  );

  const third = await createLink(qA, lawA, '§ 24');
  qA = await reloadQuestion(qA.id);
  assert.notEqual(third.id, first.id, 'Dieselbe Frage kann mehrere Normen desselben Gesetzes tragen');

  await rejectsWith(
    read('SELECT * FROM public.knowledge_law_link_create($1,$2,$3,$4)', [qA.id, lawA.id, qA.revision - 1, '§ 25']),
    'PT409', 'Veraltete Frage-Revision beim Anlegen',
  );
  await rejectsWith(
    read('SELECT * FROM public.knowledge_law_link_update($1,$2,$3,$4,$5)', [first.id, qA.revision, lawA.id, '§ 24', null]),
    '23505', 'Änderung auf eine bestehende Zuordnung',
  );
  await rejectsWith(
    read('SELECT * FROM public.knowledge_law_link_update($1,$2,$3,$4,$5)', [first.id, qA.revision - 1, lawA.id, '§ 23 Abs. 3', null]),
    'PT409', 'Veraltete Frage-Revision beim Ändern',
  );

  const updated = await updateLink(first, qA, lawA, '  § 23 Abs. 3  ', null);
  qA = await reloadQuestion(qA.id);
  assert.equal(updated.provision_reference, '§ 23 Abs. 3');
  assert.equal(updated.legal_as_of, null);

  const lawA2 = (await read(
    'SELECT * FROM public.laws_create($1,$2,$3,$4)',
    [officeA, 'Zweites Landesgesetz', 'LWG-A2', 'land'],
  ))[0];
  const moved = await updateLink(third, qA, lawA2, '§ 24', null);
  qA = await reloadQuestion(qA.id);
  assert.equal(moved.law_id, lawA2.id, 'Eine Zuordnung kann auf ein anderes Gesetz desselben Büros wechseln');

  await rejectsWith(
    removeLink(second, { ...qA, revision: qA.revision - 1 }),
    'PT409', 'Veraltete Frage-Revision beim Entfernen',
  );
  await removeLink(second, qA);
  qA = await reloadQuestion(qA.id);
  assert.equal((await read('SELECT * FROM public.knowledge_law_links WHERE id=$1', [second.id])).length, 0);
  assert.equal((await read('SELECT count(*)::int AS n FROM public.knowledge_law_links WHERE question_id=$1', [qA.id]))[0].n, 2);
  assert.equal(qA.answer_revision, 1, 'Entfernen ändert die Antwortrevision nicht');
  assert.equal(qA.review_status, 'unverified', 'Entfernen ändert den Prüfstatus nicht');

  await owner();
  const events = await read(
    'SELECT event_type,revision,snapshot FROM public.knowledge_question_events WHERE question_id=$1 ORDER BY revision',
    [qA.id],
  );
  await actor(alice);
  assert.ok(events.some(event => event.event_type === 'law_link_created'));
  const updatedEvent = events.find(event => event.event_type === 'law_link_updated');
  assert.ok(updatedEvent);
  assert.ok(updatedEvent.snapshot.law_links.some(link => link.id === first.id && link.provision_reference === '§ 23 Abs. 3'));
  assert.ok(events.some(event => event.event_type === 'law_link_removed'));
  assert.ok(events.some(event => event.snapshot.law_links.some(link => link.id === second.id)), 'Entfernte Zuordnung bleibt im früheren Snapshot nachvollziehbar');

  await rejectsWith(
    read("INSERT INTO public.knowledge_law_links(tenant_id,law_id,question_id,created_by) VALUES($1,$2,$3,$4)", [officeA, lawA.id, qA.id, alice]),
    '42501', 'Direkter Insert für authenticated',
  );
  await rejectsWith(
    read("UPDATE public.knowledge_law_links SET provision_reference='§ 99' WHERE id=$1", [first.id]),
    '42501', 'Direktes Update für authenticated',
  );
  await rejectsWith(
    read('DELETE FROM public.knowledge_law_links WHERE id=$1', [first.id]),
    '42501', 'Direktes Delete für authenticated',
  );

  await actor(bob);
  const lawB = (await read(
    'SELECT * FROM public.laws_create($1,$2,$3,$4)',
    [officeB, 'Bauordnung', 'BAU-B', 'kommune'],
  ))[0];
  let qB = await question(officeB, 'Frage aus Büro B');
  qB = await answer(qB);
  const bobLink = await createLink(qB, lawB, '§ 1');
  assert.equal(bobLink.tenant_id, officeB);

  const bobLinks = await read('SELECT id,tenant_id FROM public.knowledge_law_links ORDER BY id');
  assert.ok(bobLinks.length >= 1);
  assert.ok(bobLinks.every(link => link.tenant_id === officeB), 'Bob liest nur Zuordnungen seines Büros');
  assert.equal((await read('SELECT * FROM public.knowledge_questions WHERE id=$1', [qA.id])).length, 0, 'Zuordnung vergibt keinen Zugriff auf fremde Fragen');
  await rejectsWith(
    read('SELECT * FROM public.knowledge_law_link_create($1,$2,$3,$4)', [qA.id, lawB.id, 3, '§ 2']),
    '42501', 'Fremde Frage',
  );
  await rejectsWith(
    read('SELECT * FROM public.knowledge_law_link_update($1,$2,$3,$4,$5)', [first.id, 3, lawB.id, '§ 2', null]),
    '42501', 'Fremde Zuordnung ändern',
  );
  await rejectsWith(
    read('SELECT public.knowledge_law_link_remove($1,$2)', [first.id, 3]),
    '42501', 'Fremde Zuordnung entfernen',
  );

  await actor(alice);
  const aliceLinks = await read('SELECT id,tenant_id FROM public.knowledge_law_links ORDER BY id');
  assert.ok(aliceLinks.length >= 1);
  assert.ok(aliceLinks.every(link => link.tenant_id === officeA), 'Alice liest nur Zuordnungen ihres Büros');
  assert.ok(!aliceLinks.some(link => link.id === bobLink.id));
  assert.equal((await read('SELECT * FROM public.knowledge_questions WHERE id=$1', [qB.id])).length, 0, 'Alice liest keine fremde Frage');
  await rejectsWith(
    read('SELECT * FROM public.knowledge_law_link_create($1,$2,$3,$4)', [qA.id, lawB.id, qA.revision, '§ 2']),
    '42501', 'Fremdes Gesetz',
  );
  await rejectsWith(
    read('SELECT * FROM public.knowledge_qa_create_question_with_law($1,$2,$3,$4,$5)', [officeB, 'Fremdes Gesetz', '', null, lawA.id]),
    '42501', 'Fremdes Gesetz bei atomarer Frage',
  );
  await rejectsWith(
    read('SELECT public.knowledge_law_link_assign_many($1, ARRAY[$2]::uuid[], NULL, NULL)', [lawB.id, qA.id]),
    '42501', 'Fremdes Gesetz bei Sammelzuordnung',
  );

  await actor(inactive);
  assert.equal((await read('SELECT * FROM public.knowledge_law_links')).length, 0, 'Inaktive Mitgliedschaft liest keine Zuordnungen');
  await rejectsWith(
    read('SELECT * FROM public.knowledge_law_link_create($1,$2,$3,$4)', [qA.id, lawA.id, qA.revision, '§ 2']),
    '42501', 'Inaktive Mitgliedschaft schreibt nicht',
  );

  await actor(null, 'anon');
  await rejectsWith(read('SELECT * FROM public.knowledge_law_links'), '42501', 'Anon hat keinen Tabellenzugriff');

  await owner();
  await rejectsWith(
    read("INSERT INTO public.knowledge_law_links(tenant_id,law_id,question_id,created_by) VALUES($1,$2,$3,$4)", [officeA, lawB.id, qA.id, alice]),
    '23503', 'Zusammengesetzter Fremdschlüssel Gesetz',
  );
  await rejectsWith(
    read("INSERT INTO public.knowledge_law_links(tenant_id,law_id,question_id,created_by) VALUES($1,$2,$3,$4)", [officeA, lawA.id, qB.id, alice]),
    '23503', 'Zusammengesetzter Fremdschlüssel Frage',
  );
  await rejectsWith(
    read("INSERT INTO public.knowledge_law_links(tenant_id,law_id,question_id,provision_reference,created_by) VALUES($1,$2,$3,'  § 9  ',$4)", [officeA, lawA.id, qA.id, alice]),
    '23514', 'Normangabe muss getrimmt sein',
  );
  await read(
    "INSERT INTO public.knowledge_law_links(tenant_id,law_id,question_id,created_by) VALUES($1,$2,$3,$4)",
    [officeA, lawA.id, qA.id, alice],
  );
  await rejectsWith(
    read("INSERT INTO public.knowledge_law_links(tenant_id,law_id,question_id,created_by) VALUES($1,$2,$3,$4)", [officeA, lawA.id, qA.id, alice]),
    '23505', 'Unique-Constraint mit NULL-Werten',
  );

  // Sichtbare Gesetzesliste, Suche und begrenzte Seiten.
  await actor(alice);
  const activeLaws = await lawsPage(officeA, '', 'active', 20, 0);
  assert.equal(count(activeLaws.total_count), 2);
  assert.equal(activeLaws.items.length, 2);
  assert.deepEqual(
    new Set(activeLaws.items.map(law => law.short_title)),
    new Set(['LWG-A', 'LWG-A2']),
  );
  const activeLawARow = activeLaws.items.find(law => law.id === lawA.id);
  const activeLawA2Row = activeLaws.items.find(law => law.id === lawA2.id);
  assert.ok(activeLawARow && activeLawA2Row);
  assert.equal(count(activeLawARow.knowledge_count), 1, 'Listenzähler zählt die verknüpfte Frage');
  assert.equal(count(activeLawARow.open_count), 0);
  assert.equal(count(activeLawA2Row.knowledge_count), 1, 'Mehrere Normen derselben Frage zählen einmal');
  const searchedLaw = await lawsPage(officeA, 'LWG-A2', 'active', 20, 0);
  assert.equal(count(searchedLaw.total_count), 1);
  assert.equal(searchedLaw.items[0].short_title, 'LWG-A2');
  const searchedTitle = await lawsPage(officeA, 'Landesgesetz', 'active', 20, 0);
  assert.equal(count(searchedTitle.total_count), 2);
  const boundedLaws = await lawsPage(officeA, '', 'active', 1, 0);
  assert.equal(boundedLaws.items.length, 1);
  assert.equal(count(boundedLaws.total_count), 2);
  await rejectsWith(
    lawsPage(officeA, '', 'deleted', 20, 0),
    '22023', 'Ungültiger Archivfilter',
  );

  // Sichtbare Wissenseinträge, distinct Zähler und Normverweise.
  const lawAKnowledge = await lawKnowledgePage(officeA, lawA.id, 20, 0);
  assert.equal(count(lawAKnowledge.total_count), 1);
  assert.equal(count(lawAKnowledge.open_count), 0);
  assert.equal(lawAKnowledge.items.length, 1);
  const qAItem = lawAKnowledge.items.find(item => item.id === qA.id);
  assert.ok(qAItem);
  assert.equal(qAItem.links.length, 2, 'Mehrere Normverweise derselben Frage zählen als ein Wissenseintrag');
  assert.ok(qAItem.links.some(link => link.provision_reference === '§ 23 Abs. 3'));
  assert.ok(qAItem.links.some(link => link.provision_reference === null));

  const openQuestion = await question(officeA, 'Offene Frage zum Gesetz');
  await owner();
  await read(
    "INSERT INTO public.knowledge_law_links(tenant_id,law_id,question_id,created_by) VALUES($1,$2,$3,$4)",
    [officeA, lawA.id, openQuestion.id, alice],
  );
  await actor(alice);
  const lawAWithOpen = await lawKnowledgePage(officeA, lawA.id, 20, 0);
  assert.equal(count(lawAWithOpen.total_count), 2);
  assert.equal(count(lawAWithOpen.open_count), 1);
  assert.equal(
    lawAWithOpen.items.find(item => item.id === openQuestion.id)?.answered_at,
    null,
  );
  assert.equal(count(lawAWithOpen.visible_count), 2);
  assert.equal(count(lawAWithOpen.verified_count), 0);
  assert.equal(count(lawAWithOpen.needs_review_count), 0);
  assert.deepEqual(lawAWithOpen.provisions, ['§ 23 Abs. 3']);

  const withoutProvision = await lawKnowledgeFilteredPage(officeA, lawA.id, 'none', null, '');
  assert.equal(count(withoutProvision.total_count), 2);
  assert.ok(withoutProvision.items.some(item => item.id === openQuestion.id));
  assert.ok(
    withoutProvision.items.every(item =>
      item.links.some(link => link.provision_reference === null),
    ),
  );
  const exactProvision = await lawKnowledgeFilteredPage(officeA, lawA.id, 'exact', '§ 23 Abs. 3', '');
  assert.equal(count(exactProvision.total_count), 1);
  assert.equal(exactProvision.items[0].id, qA.id);
  const openOnly = await lawKnowledgeFilteredPage(officeA, lawA.id, 'all', null, 'open');
  assert.equal(count(openOnly.total_count), 1);
  assert.equal(openOnly.items[0].id, openQuestion.id);
  await rejectsWith(
    lawKnowledgeFilteredPage(officeA, lawA.id, 'invalid', null, ''),
    '22023', 'Ungültiger Normfilter',
  );
  await rejectsWith(
    lawKnowledgeFilteredPage(officeA, lawA.id, 'all', null, 'deleted'),
    '22023', 'Ungültiger Wissensstatus',
  );

  await owner();
  await read(
    "UPDATE public.knowledge_questions SET review_status='verified', verified_at=now(), review_due_at=NULL, revision=revision+1 WHERE id=$1",
    [qA.id],
  );
  await actor(alice);
  const verifiedDetail = await lawKnowledgePage(officeA, lawA.id, 20, 0);
  assert.equal(count(verifiedDetail.verified_count), 1);
  assert.equal(count(verifiedDetail.needs_review_count), 0);
  const verifiedOnly = await lawKnowledgeFilteredPage(officeA, lawA.id, 'all', null, 'verified');
  assert.equal(count(verifiedOnly.total_count), 1);
  assert.equal(verifiedOnly.items[0].id, qA.id);

  await owner();
  await read(
    "UPDATE public.knowledge_questions SET review_due_at=now() - interval '1 day', revision=revision+1 WHERE id=$1",
    [qA.id],
  );
  await actor(alice);
  const dueDetail = await lawKnowledgePage(officeA, lawA.id, 20, 0);
  assert.equal(count(dueDetail.verified_count), 0);
  assert.equal(count(dueDetail.needs_review_count), 1);
  const dueOnly = await lawKnowledgeFilteredPage(officeA, lawA.id, 'all', null, 'needs_review');
  assert.equal(count(dueOnly.total_count), 1);
  assert.equal(dueOnly.items[0].id, qA.id);

  const activeWithOpen = await lawsPage(officeA, '', 'active', 20, 0);
  const lawAWithOpenRow = activeWithOpen.items.find(law => law.id === lawA.id);
  assert.ok(lawAWithOpenRow);
  assert.equal(count(lawAWithOpenRow.knowledge_count), 2);
  assert.equal(count(lawAWithOpenRow.open_count), 1);
  const limitedKnowledge = await lawKnowledgePage(officeA, lawA.id, 1, 0);
  assert.equal(limitedKnowledge.items.length, 1);
  assert.equal(count(limitedKnowledge.total_count), 2);

  const privateQuestion = await question(officeA, '[PRIVATE] Internes Wissen');
  const privateAnswered = await answer(privateQuestion);
  const privateLink = await createLink(privateAnswered, lawA2, '  § 7  ');
  assert.equal(privateLink.provision_reference, '§ 7');
  const lawA2Knowledge = await lawKnowledgePage(officeA, lawA2.id, 20, 0);
  assert.equal(count(lawA2Knowledge.total_count), 2);
  assert.equal(count(lawA2Knowledge.open_count), 0);

  await actor(clara);
  const claraPrivateAssignment = await assignMany(
    lawA,
    [privateQuestion.id],
    '§ 14',
    null,
  );
  assert.equal(claraPrivateAssignment.assigned.length, 0, 'Unsichtbare Privatfrage wird nicht verknüpft');
  assert.equal(claraPrivateAssignment.skipped.length, 1);
  const claraLawA2 = await lawKnowledgePage(officeA, lawA2.id, 20, 0);
  assert.equal(count(claraLawA2.total_count), 1, 'Aggregatzahlen enthalten keine unsichtbare Privatfrage');
  assert.equal(claraLawA2.items.some(item => item.id === privateQuestion.id), false);
  const claraLawA = await lawKnowledgePage(officeA, lawA.id, 20, 0);
  assert.equal(count(claraLawA.total_count), 2);
  assert.equal(count(claraLawA.open_count), 1);
  const claraLaws = await lawsPage(officeA, '', 'active', 20, 0);
  const claraLawA2Row = claraLaws.items.find(law => law.id === lawA2.id);
  assert.ok(claraLawA2Row);
  assert.equal(count(claraLawA2Row.knowledge_count), 1, 'Listenzähler enthält keine unsichtbare Privatfrage');
  assert.equal(count(claraLawA2Row.open_count), 0);

  await actor(bob);
  const bobLaws = await lawsPage(officeB, '', 'active', 20, 0);
  assert.equal(count(bobLaws.total_count), 1);
  const bobLawRow = bobLaws.items.find(law => law.id === lawB.id);
  assert.ok(bobLawRow);
  assert.equal(count(bobLawRow.knowledge_count), 1);
  assert.equal(count(bobLawRow.open_count), 0);
  await rejectsWith(
    lawsPage(officeA, '', 'active', 20, 0),
    '42501', 'Fremde Gesetzesliste',
  );
  await rejectsWith(
    lawKnowledgePage(officeB, lawA.id, 20, 0),
    '42501', 'Fremdes Gesetz in der Wissensliste',
  );

  await actor(alice);
  const archivedLaw = (await read(
    'SELECT * FROM public.laws_archive($1,$2)',
    [lawA2.id, lawA2.revision],
  ))[0];
  assert.ok(archivedLaw.archived_at);
  assert.equal(count((await lawsPage(officeA, '', 'active', 20, 0)).total_count), 1);
  const archivedPage = await lawsPage(officeA, '', 'archived', 20, 0);
  assert.equal(count(archivedPage.total_count), 1);
  assert.equal(archivedPage.items[0].id, lawA2.id);
  assert.equal(count(archivedPage.items[0].knowledge_count), 2, 'Archivierte Gesetze behalten ihre Zähler');
  assert.equal(count(archivedPage.items[0].open_count), 0);
  assert.equal(count((await lawsPage(officeA, '', 'all', 20, 0)).total_count), 2);
  assert.equal(
    count((await lawKnowledgePage(officeA, lawA2.id, 20, 0)).total_count),
    2,
    'Archivierte Gesetze behalten ihre lesbaren Wissensverknüpfungen',
  );

  await actor(alice);
  const atomicQuestion = await createQuestionWithLaw(
    officeA,
    lawA,
    'Frage aus der Gesetzesdetailansicht',
    '  § 11  ',
    '2026-04-01',
  );
  assert.equal(atomicQuestion.revision, 2, 'Frage und Gesetzesbezug werden in einem Schreibpfad angelegt');
  assert.equal(atomicQuestion.answered_at, null, 'Die neue Frage bleibt eine offene Frage');
  const atomicLinks = await read(
    'SELECT * FROM public.knowledge_law_links WHERE question_id=$1 AND law_id=$2',
    [atomicQuestion.id, lawA.id],
  );
  assert.equal(atomicLinks.length, 1);
  assert.equal(atomicLinks[0].provision_reference, '§ 11');
  assert.equal(
    (atomicLinks[0].legal_as_of instanceof Date
      ? atomicLinks[0].legal_as_of.toISOString()
      : String(atomicLinks[0].legal_as_of)
    ).slice(0, 10),
    '2026-04-01',
  );
  await owner();
  const atomicEvents = await read(
    'SELECT event_type FROM public.knowledge_question_events WHERE question_id=$1 ORDER BY revision',
    [atomicQuestion.id],
  );
  await actor(alice);
  assert.ok(atomicEvents.some(event => event.event_type === 'question_created'));
  assert.ok(atomicEvents.some(event => event.event_type === 'law_link_created'));

  const bulkFirst = await answer(await question(officeA, 'Bestehendes Wissen eins'));
  const bulkSecond = await answer(await question(officeA, 'Bestehendes Wissen zwei'));
  const assignedOpen = await assignMany(lawA, [openQuestion.id], '§ 13', null);
  assert.equal(assignedOpen.assigned.length, 1, 'Offene aktive Fragen werden auch gesammelt verknüpft');
  assert.equal(assignedOpen.skipped.length, 0);

  const archivedSkip = await answer(await question(officeA, 'Archiviertes Wissen für Sammelzuordnung'));
  let archivedSkipRow = await reloadQuestion(archivedSkip.id);
  archivedSkipRow = await manage(archivedSkipRow.id, archivedSkipRow.revision, 'archive');
  const skippedArchived = await assignMany(lawA, [archivedSkipRow.id], '§ 13', null);
  assert.equal(skippedArchived.assigned.length, 0, 'Archivierte Fragen werden nicht verknüpft');
  assert.equal(skippedArchived.skipped.length, 1);

  const assigned = await assignMany(
    lawA,
    [bulkFirst.id, bulkSecond.id, bulkFirst.id],
    '  § 12  ',
    '2026-05-01',
  );
  assert.equal(assigned.requested, 2, 'Doppelte IDs werden vor der Zuordnung entfernt');
  assert.equal(assigned.assigned.length, 2);
  assert.equal(assigned.skipped.length, 0);
  const repeated = await assignMany(
    lawA,
    [bulkFirst.id, bulkSecond.id],
    '§ 12',
    '2026-05-01',
  );
  assert.equal(repeated.assigned.length, 0, 'Identische Zuordnungen werden nicht wiederholt');
  assert.equal(repeated.skipped.length, 2);
  assert.equal(
    (await read(
      'SELECT count(*)::int AS n FROM public.knowledge_law_links WHERE law_id=$1 AND question_id IN ($2,$3) AND provision_reference=$4',
      [lawA.id, bulkFirst.id, bulkSecond.id, '§ 12'],
    ))[0].n,
    2,
    'Die Sammelzuordnung legt genau eine Zeile je Wissenseintrag an',
  );

  // Offene aktive Fragen tragen Gesetzesbezüge und dürfen sie pflegen.
  let openWithLink = await question(officeA, 'Offene Frage mit pflegbarem Gesetzesbezug');
  let openLink = await createLink(openWithLink, lawA, '  § 30  ', '2026-03-01');
  openWithLink = await reloadQuestion(openWithLink.id);
  assert.equal(openLink.provision_reference, '§ 30');
  assert.equal(openWithLink.answered_at, null);
  assert.equal(openWithLink.answer_revision, 0, 'Zuordnung an offener Frage ändert die Antwortrevision nicht');
  openLink = await updateLink(openLink, openWithLink, lawA, '§ 31', null);
  openWithLink = await reloadQuestion(openWithLink.id);
  assert.equal(openLink.provision_reference, '§ 31');
  assert.equal(openWithLink.answer_revision, 0);
  const openLawKnowledge = await lawKnowledgePage(officeA, lawA.id, 20, 0);
  assert.ok(
    openLawKnowledge.items.some(item => item.id === openWithLink.id),
    'Offene Zuordnung erscheint in der Gesetzesakte',
  );
  await removeLink(openLink, openWithLink);
  openWithLink = await reloadQuestion(openWithLink.id);
  assert.equal((await read('SELECT * FROM public.knowledge_law_links WHERE id=$1', [openLink.id])).length, 0);
  assert.equal(openWithLink.answer_revision, 0);

  // Archivierung sperrt neue Bezüge, erhält aber vorhandene.
  let archivable = await answer(await question(officeA, 'Frage für Archiv-Lebenszyklus'));
  archivable = await reloadQuestion(archivable.id);
  const archiveLink = await createLink(archivable, lawA, '§ 32');
  archivable = await reloadQuestion(archivable.id);
  const archivedQuestion = await manage(archivable.id, archivable.revision, 'archive');
  await rejectsWith(
    read('SELECT * FROM public.knowledge_law_link_create($1,$2,$3,$4)', [archivable.id, lawA.id, archivedQuestion.revision, '§ 33']),
    '22023', 'Archivierte Frage nimmt keine neuen Bezüge an',
  );
  const restoredArchived = await manage(archivable.id, archivedQuestion.revision, 'restore');
  assert.equal((await read('SELECT * FROM public.knowledge_law_links WHERE id=$1', [archiveLink.id])).length, 1, 'Archivierung und Wiederherstellung erhalten die Zuordnung');
  assert.equal(restoredArchived.answer_revision, archivable.answer_revision);

  // Zusammenführen: übernehmen, deduplizieren, Herkunft erhalten.
  const mergeSourceBase = await answer(await question(officeA, 'Merge-Quelle mit Bezügen'));
  const mergeTargetBase = await answer(await question(officeA, 'Merge-Ziel mit Bezügen'));
  await createLink(mergeTargetBase, lawA, '§ 40');
  let mergeSource = await reloadQuestion(mergeSourceBase.id);
  let mergeTarget = await reloadQuestion(mergeTargetBase.id);
  await createLink(mergeSource, lawA, '§ 40');
  mergeSource = await reloadQuestion(mergeSource.id);
  const uniqueSourceLink = await createLink(mergeSource, lawA, '§ 41');
  mergeSource = await reloadQuestion(mergeSource.id);
  const sourceAnswerRevision = mergeSource.answer_revision;
  const targetAnswerRevision = mergeTarget.answer_revision;
  const mergedQuestion = await manage(mergeSource.id, mergeSource.revision, 'merge', mergeTarget.id, mergeTarget.revision);
  mergeTarget = await reloadQuestion(mergeTarget.id);
  assert.equal(mergedQuestion.merged_into, mergeTarget.id);
  assert.ok(mergedQuestion.archived_at);
  const targetShared = await read("SELECT * FROM public.knowledge_law_links WHERE question_id=$1 AND provision_reference='§ 40'", [mergeTarget.id]);
  const targetUnique = await read("SELECT * FROM public.knowledge_law_links WHERE question_id=$1 AND provision_reference='§ 41'", [mergeTarget.id]);
  assert.equal(targetShared.length, 1, 'Identische Zuordnung wird dedupliziert');
  assert.equal(targetUnique.length, 1, 'Eigene Zuordnung der Quelle wird übernommen');
  const retainedSourceLinks = await read('SELECT * FROM public.knowledge_law_links WHERE question_id=$1 ORDER BY created_at,id', [mergeSource.id]);
  assert.equal(retainedSourceLinks.length, 2, 'Historische Zuordnungen der Quelle bleiben erhalten');
  assert.ok(retainedSourceLinks.every(link => link.superseded_at));
  assert.equal(
    retainedSourceLinks.find(link => link.provision_reference === '§ 41').superseded_by_link_id,
    targetUnique[0].id,
  );
  assert.equal(targetUnique[0].transferred_from_link_id, uniqueSourceLink.id);
  assert.ok(mergeTarget.revision > targetAnswerRevision);
  assert.equal(mergeTarget.answer_revision, targetAnswerRevision, 'Zusammenführen ändert die Antwortrevision der Zielfrage nicht');
  assert.equal(mergedQuestion.answer_revision, sourceAnswerRevision, 'Zusammenführen ändert die Antwortrevision der Quellfrage nicht');
  await rejectsWith(
    read('SELECT * FROM public.knowledge_law_link_update($1,$2,$3,$4,$5)', [uniqueSourceLink.id, mergedQuestion.revision, lawA.id, '§ 49', null]),
    '22023', 'Übernommene Quellzuordnung ist unveränderlich',
  );
  await owner();
  const mergeEvents = await read("SELECT event_type,snapshot FROM public.knowledge_question_events WHERE question_id=$1 AND event_type='question_merged'", [mergeSource.id]);
  assert.ok(mergeEvents.length >= 1);
  assert.ok(
    mergeEvents[0].snapshot.law_links.some(link => link.provision_reference === '§ 41' && link.superseded_at !== null),
    'Der Verlauf der Quelle dokumentiert die übernommenen Bezüge',
  );
  assert.equal(
    (await read("SELECT * FROM public.knowledge_question_events WHERE question_id=$1 AND event_type='law_links_transferred'", [mergeTarget.id])).length,
    1,
  );
  await actor(alice);
  const mergeDetail = await lawKnowledgePage(officeA, lawA.id, 20, 0);
  assert.ok(mergeDetail.items.every(item => item.id !== mergeSource.id), 'Zusammengeführte Quelle zählt nicht mehr als aktive Zuordnung');

  // Wiederherstellen entfernt nur unveränderte, selbst erzeugte Kopien.
  const restoredMerge = await manage(mergeSource.id, mergedQuestion.revision, 'restore');
  mergeTarget = await reloadQuestion(mergeTarget.id);
  assert.equal(restoredMerge.archived_at, null);
  assert.equal(restoredMerge.merged_into, null);
  assert.equal(
    (await read("SELECT count(*)::int AS n FROM public.knowledge_law_links WHERE question_id=$1 AND provision_reference='§ 41'", [mergeTarget.id]))[0].n,
    0,
    'Unveränderte Kopie wird beim Wiederherstellen entfernt',
  );
  assert.equal(
    (await read("SELECT count(*)::int AS n FROM public.knowledge_law_links WHERE question_id=$1 AND provision_reference='§ 40'", [mergeTarget.id]))[0].n,
    1,
    'Bestehende Zielzuordnung bleibt erhalten',
  );
  const restoredSourceLinks = await read('SELECT * FROM public.knowledge_law_links WHERE question_id=$1', [mergeSource.id]);
  assert.equal(restoredSourceLinks.length, 2);
  assert.ok(restoredSourceLinks.every(link => link.superseded_at === null));
  assert.equal(mergeTarget.answer_revision, targetAnswerRevision);

  // Eine nach dem Zusammenführen bearbeitete Kopie bleibt erhalten.
  const editedSourceBase = await answer(await question(officeA, 'Merge-Quelle mit bearbeiteter Kopie'));
  const editedTargetBase = await answer(await question(officeA, 'Merge-Ziel mit bearbeiteter Kopie'));
  let editedSource = await reloadQuestion(editedSourceBase.id);
  let editedTarget = await reloadQuestion(editedTargetBase.id);
  await createLink(editedSource, lawA, '§ 42');
  editedSource = await reloadQuestion(editedSource.id);
  const editedMerge = await manage(editedSource.id, editedSource.revision, 'merge', editedTarget.id, editedTarget.revision);
  editedTarget = await reloadQuestion(editedTarget.id);
  const editedCopy = (await read("SELECT * FROM public.knowledge_law_links WHERE question_id=$1 AND provision_reference='§ 42'", [editedTarget.id]))[0];
  await updateLink(editedCopy, editedTarget, lawA, '§ 43', null);
  editedTarget = await reloadQuestion(editedTarget.id);
  await manage(editedSource.id, editedMerge.revision, 'restore');
  assert.equal(
    (await read("SELECT count(*)::int AS n FROM public.knowledge_law_links WHERE question_id=$1 AND provision_reference='§ 43'", [editedTarget.id]))[0].n,
    1,
    'Bearbeitete Kopie bleibt auf der Zielfrage erhalten',
  );
  assert.equal(
    (await read("SELECT count(*)::int AS n FROM public.knowledge_law_links WHERE question_id=$1 AND provision_reference='§ 42' AND superseded_at IS NULL", [editedSource.id]))[0].n,
    1,
    'Quellzuordnung wird wieder aktiv',
  );

  // Das Zuordnungslimit wird atomar durchgesetzt.
  const limitTarget = await answer(await question(officeA, 'Limit-Ziel'));
  await owner();
  await read(
    "INSERT INTO public.knowledge_law_links(tenant_id,law_id,question_id,provision_reference,created_by) SELECT $1,$2,$3,'§ L'||g,$4 FROM generate_series(1,99) g",
    [officeA, lawA.id, limitTarget.id, alice],
  );
  await actor(alice);
  let limitTargetRow = await reloadQuestion(limitTarget.id);
  const hundredth = await createLink(limitTargetRow, lawA, '§ L100');
  assert.ok(hundredth.id);
  await owner();
  await rejectsWith(
    read("INSERT INTO public.knowledge_law_links(tenant_id,law_id,question_id,provision_reference,created_by) VALUES($1,$2,$3,'§ L101',$4)", [officeA, lawA.id, limitTarget.id, alice]),
    '22023', 'Einhunderterste Zuordnung wird abgewiesen',
  );
  await actor(alice);
  const limitSource = await answer(await question(officeA, 'Limit-Quelle'));
  let limitSourceRow = await reloadQuestion(limitSource.id);
  await createLink(limitSourceRow, lawA, '§ S1');
  limitSourceRow = await reloadQuestion(limitSourceRow.id);
  await createLink(limitSourceRow, lawA, '§ S2');
  limitSourceRow = await reloadQuestion(limitSourceRow.id);
  limitTargetRow = await reloadQuestion(limitTarget.id);
  await rejectsWith(
    manage(limitSourceRow.id, limitSourceRow.revision, 'merge', limitTargetRow.id, limitTargetRow.revision),
    '22023', 'Zusammenführen über dem Zuordnungslimit',
  );
  const limitSourceAfter = await reloadQuestion(limitSource.id);
  assert.equal(limitSourceAfter.archived_at, null, 'Abgebrochenes Zusammenführen lässt die Quelle aktiv');
  assert.equal(
    (await read('SELECT count(*)::int AS n FROM public.knowledge_law_links WHERE question_id=$1 AND superseded_at IS NOT NULL', [limitSource.id]))[0].n,
    0,
  );
  assert.equal(
    (await read('SELECT count(*)::int AS n FROM public.knowledge_law_links WHERE question_id=$1', [limitTarget.id]))[0].n,
    100,
  );

  // Strukturierte Norm- und Fassungsbezüge: Identität, Fassung, Mandant und
  // Veröffentlichungsstatus werden serverseitig gemeinsam geprüft.
  const structuredAct = (await read(
    'SELECT * FROM public.legal_act_create($1,$2,$3,$4,$5)',
    ['land', 'de-bw/structured-test/2026', 'Strukturiertes Testgesetz', 'STG-T', 'STG-T'],
  ))[0];
  const otherAct = (await read(
    'SELECT * FROM public.legal_act_create($1,$2,$3,$4,$5)',
    ['land', 'de-bw/structured-other/2026', 'Anderes Testgesetz', 'STG-O', 'STG-O'],
  ))[0];
  const structuredVersion = (await read(
    'SELECT * FROM public.legal_act_version_create($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)',
    [structuredAct.id, 'consolidated', 'Lesefassung 2026', '2026-01-01', '2027-01-01', null, null,
      'structured-test', null, null, null, 'unverified', 'partial', 'in_force', 'c'.repeat(64), {}, null],
  ))[0];
  const laterVersion = (await read(
    'SELECT * FROM public.legal_act_version_create($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)',
    [structuredAct.id, 'consolidated', 'Lesefassung 2027', '2027-01-01', null, null, null,
      'structured-test', null, null, null, 'unverified', 'partial', 'in_force', 'd'.repeat(64), {}, null],
  ))[0];
  const structuredProvision = (await read(
    'SELECT * FROM public.legal_provision_create($1,$2,$3)',
    [structuredAct.id, 'de-bw/structured-test/2026/paragraph-1', 'paragraph'],
  ))[0];
  const otherProvision = (await read(
    'SELECT * FROM public.legal_provision_create($1,$2,$3)',
    [otherAct.id, 'de-bw/structured-other/2026/paragraph-1', 'paragraph'],
  ))[0];
  const provisionArgs = (versionId, validFrom, validTo, hash) => [
    versionId, structuredProvision.id, '§ 1', validFrom, null, 'Anwendungsbereich',
    'Synthetischer Normtext.', 'plain', 0, validTo, 'in_force', 'original', 'complete',
    'structured-test', null, null, null, 'unverified', hash, { fixture: 'knowledge-law-links' },
  ];
  await read(
    'SELECT * FROM public.legal_provision_version_create($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)',
    provisionArgs(structuredVersion.id, '2026-01-01', '2027-01-01', 'e'.repeat(64)),
  );
  await read(
    'SELECT * FROM public.legal_provision_version_create($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)',
    provisionArgs(laterVersion.id, '2027-01-01', null, 'f'.repeat(64)),
  );
  await read('SELECT * FROM public.legal_act_version_publish($1)', [structuredVersion.id]);
  await read('SELECT * FROM public.legal_act_version_publish($1)', [laterVersion.id]);
  const structuredProvisionVersion = (await read(
    'SELECT * FROM public.legal_provision_versions WHERE act_version_id=$1 AND provision_id=$2',
    [structuredVersion.id, structuredProvision.id],
  ))[0];
  const laterProvisionVersion = (await read(
    'SELECT * FROM public.legal_provision_versions WHERE act_version_id=$1 AND provision_id=$2',
    [laterVersion.id, structuredProvision.id],
  ))[0];

  const structuredLaw = (await read(
    'SELECT * FROM public.laws_create($1,$2,$3,$4)',
    [officeA, 'Gesetz mit strukturierten Normbezügen', 'STRUK-A', 'land'],
  ))[0];
  await owner();
  await read('UPDATE public.laws SET legal_act_id=$2 WHERE id=$1', [structuredLaw.id, structuredAct.id]);
  await actor(alice);

  const selectedQuestion = await answer(await question(officeA, 'Wissen zur gewählten Fassung'));
  const selectedLink = await createStructuredLink(
    selectedQuestion, structuredLaw, structuredProvision.id, structuredProvisionVersion.id,
  );
  assert.equal(selectedLink.legal_provision_id, structuredProvision.id);
  assert.equal(selectedLink.legal_provision_version_id, structuredProvisionVersion.id);
  assert.equal(selectedLink.provision_reference, null, 'Strukturierte Auswahl erfindet keinen Freitext');

  const otherQuestion = await answer(await question(officeA, 'Wissen zu einer anderen Fassung'));
  await createStructuredLink(otherQuestion, structuredLaw, structuredProvision.id, laterProvisionVersion.id);
  const noVersionQuestion = await answer(await question(officeA, 'Wissen ohne Fassungsbezug'));
  await createStructuredLink(noVersionQuestion, structuredLaw, structuredProvision.id, null);

  const selectedKnowledge = await provisionKnowledgePage(
    officeA, structuredLaw.id, structuredProvision.id, structuredProvisionVersion.id,
  );
  assert.equal(count(selectedKnowledge.selected_count), 1);
  assert.equal(count(selectedKnowledge.other_count), 1);
  assert.equal(count(selectedKnowledge.no_version_count), 1);
  assert.equal(selectedKnowledge.items.length, 3, 'Alle drei Bezugsarten bleiben sichtbar');

  // Direkte zentrale Rechtsakte tragen Wissensbezüge ohne lokale Aktenkopie.
  const centralQuestion = (await read(
    'SELECT * FROM public.knowledge_qa_create_question_with_law($1,$2,$3,$4,$5,$6,$7,$8,$9)',
    [officeA, 'Frage zum zentralen Rechtsakt', '', null, structuredAct.id, '§ 1', null, structuredProvision.id, structuredProvisionVersion.id],
  ))[0];
  await answer(centralQuestion);
  const centralLink = (await read(
    'SELECT * FROM public.knowledge_law_links WHERE question_id=$1',
    [centralQuestion.id],
  ))[0];
  assert.equal(centralLink.law_id, null, 'Zentraler Bezug braucht keine lokale Akte');
  assert.equal(centralLink.legal_act_id, structuredAct.id);
  assert.equal(centralLink.legal_provision_id, structuredProvision.id);

  const centralPage = await lawKnowledgePage(officeA, structuredAct.id, 20, 0);
  assert.equal(count(centralPage.total_count), 1, 'Zentrale Wissensliste findet den direkten Bezug');
  assert.equal(centralPage.items[0].links[0].law_id, null);
  assert.equal(centralPage.items[0].links[0].legal_act_id, structuredAct.id);

  const centralProvision = await provisionKnowledgePage(
    officeA, structuredAct.id, structuredProvision.id, structuredProvisionVersion.id,
  );
  assert.equal(count(centralProvision.selected_count), 1, 'Zentrale Normliste gruppiert die gewählte Fassung');
  const centralCounts = await read(
    'SELECT * FROM public.law_provision_knowledge_counts($1,$2)',
    [officeA, structuredAct.id],
  );
  assert.equal(count(centralCounts[0].visible_count), 1, 'Zentrale Normzähler zählen den Bezug');

  const centralChronology = (await read(
    'SELECT * FROM public.law_chronology($1,$2,$3,$4,$5,$6,$7,$8)',
    [officeA, structuredAct.id, 'all', null, null, null, 20, 0],
  ))[0];
  assert.ok(
    centralChronology.items.some(
      item => item.kind === 'knowledge' && item.question_id === centralQuestion.id,
    ),
    'Zentrale Chronik enthält den Wissensbezug',
  );
  assert.equal(
    centralChronology.items.find(item => item.question_id === centralQuestion.id).law.id,
    structuredAct.id,
  );
  assert.deepEqual(
    new Set(selectedKnowledge.items.map(item => item.relation)),
    new Set(['selected_version', 'other_version', 'no_version']),
  );
  const selectedItem = selectedKnowledge.items.find(item => item.id === selectedQuestion.id);
  assert.ok(selectedItem);
  assert.equal(selectedItem.links[0].provision_label, '§ 1');
  assert.equal(selectedItem.links[0].version_label, 'Lesefassung 2026');

  const questionsBeforeAtomic = (await read(
    'SELECT count(*)::int AS n FROM public.knowledge_questions WHERE tenant_id=$1', [officeA],
  ))[0].n;
  const readerAtomicQuestion = await createQuestionWithStructuredLaw(
    officeA, structuredLaw, 'Atomare Frage aus dem Reader',
    structuredProvision.id, structuredProvisionVersion.id, '§ 1', '2026-01-01',
  );
  assert.equal(readerAtomicQuestion.title, 'Atomare Frage aus dem Reader');
  const readerAtomicLinks = await read(
    'SELECT * FROM public.knowledge_law_links WHERE question_id=$1', [readerAtomicQuestion.id],
  );
  assert.equal(readerAtomicLinks.length, 1, 'Frage und Normverknüpfung entstehen in einem Vorgang');
  assert.equal(readerAtomicLinks[0].legal_provision_id, structuredProvision.id);
  assert.equal(readerAtomicLinks[0].legal_provision_version_id, structuredProvisionVersion.id);
  await rejectsWith(
    createQuestionWithStructuredLaw(
      officeA, structuredLaw, 'Ungültige Kombination',
      otherProvision.id, structuredProvisionVersion.id,
    ),
    '22023', 'Ungültige Norm und Fassung rollt die Frage zurück',
  );
  assert.equal(
    (await read('SELECT count(*)::int AS n FROM public.knowledge_questions WHERE tenant_id=$1', [officeA]))[0].n,
    questionsBeforeAtomic + 1,
    'Nur die gültige atomare Frage bleibt bestehen',
  );

  const countsBefore = await read(
    'SELECT * FROM public.law_provision_knowledge_counts($1,$2)', [officeA, structuredLaw.id],
  );
  const countRow = countsBefore.find(row => row.provision_id === structuredProvision.id);
  assert.ok(countRow, 'Gebündelte Zähler liefern die dauerhafte Normidentität');
  assert.equal(Number(countRow.visible_count), 4, 'Zähler umfassen alle Fassungen der Norm');
  assert.equal(Number(countRow.open_count), 1, 'Die unbeantwortete Reader-Frage zählt als offen');

  await actor(bob);
  await rejectsWith(
    read('SELECT * FROM public.law_provision_knowledge_counts($1,$2)', [officeA, structuredLaw.id]),
    '42501', 'Fremder Mandant liest keine Wissenszähler',
  );
  await actor(alice);

  const bulkStructuredQuestion = await answer(await question(officeA, 'Sammelzuordnung mit strukturierter Norm'));
  const bulkStructured = (await read(
    'SELECT public.knowledge_law_link_assign_many($1, ARRAY[$2]::uuid[], NULL, NULL, $3, $4) AS result',
    [structuredLaw.id, bulkStructuredQuestion.id, structuredProvision.id, structuredProvisionVersion.id],
  ))[0].result;
  assert.equal(bulkStructured.assigned.length, 1, 'Sammelzuordnung übernimmt die bestätigte Norm und Fassung');
  assert.equal(
    (await read(
      'SELECT * FROM public.knowledge_law_links WHERE question_id=$1 AND legal_provision_id=$2 AND legal_provision_version_id=$3',
      [bulkStructuredQuestion.id, structuredProvision.id, structuredProvisionVersion.id],
    )).length,
    1,
  );

  const structuredMergeTargetBase = await answer(await question(officeA, 'Strukturiertes Merge-Ziel'));
  const structuredMergeSourceBase = await answer(await question(officeA, 'Strukturiertes Merge-Quelle'));
  let structuredMergeTarget = await reloadQuestion(structuredMergeTargetBase.id);
  let structuredMergeSource = await reloadQuestion(structuredMergeSourceBase.id);
  await createStructuredLink(structuredMergeTarget, structuredLaw, structuredProvision.id, null);
  structuredMergeTarget = await reloadQuestion(structuredMergeTarget.id);
  const structuredSourceLink = await createStructuredLink(
    structuredMergeSource, structuredLaw, structuredProvision.id, null,
  );
  structuredMergeSource = await reloadQuestion(structuredMergeSource.id);
  const structuredMerge = await manage(
    structuredMergeSource.id, structuredMergeSource.revision, 'merge',
    structuredMergeTarget.id, structuredMergeTarget.revision,
  );
  structuredMergeTarget = await reloadQuestion(structuredMergeTarget.id);
  const mergedStructured = await read(
    'SELECT * FROM public.knowledge_law_links WHERE question_id=$1 AND legal_provision_id=$2 AND superseded_at IS NULL',
    [structuredMergeTarget.id, structuredProvision.id],
  );
  assert.equal(mergedStructured.length, 1, 'Merge dedupliziert identische strukturierte Bezüge');
  const restoredStructured = await manage(
    structuredMergeSource.id, structuredMerge.revision, 'restore',
  );
  assert.equal(restoredStructured.merged_into, null);
  assert.equal(
    (await read(
      'SELECT * FROM public.knowledge_law_links WHERE question_id=$1 AND legal_provision_id=$2 AND superseded_at IS NULL',
      [structuredMergeSource.id, structuredProvision.id],
    )).length,
    1,
    'Restore reaktiviert den strukturierten Quellbezug',
  );
  assert.equal(
    (await read('SELECT * FROM public.knowledge_law_links WHERE id=$1 AND legal_provision_id=$2',
      [structuredSourceLink.id, structuredProvision.id])).length,
    1,
    'Die historische Normidentität bleibt am ursprünglichen Bezug erhalten',
  );

  const revision = await reloadQuestion(selectedQuestion.id);
  await rejectsWith(
    createStructuredLink(revision, structuredLaw, otherProvision.id, null),
    '22023', 'Norm eines fremden Rechtsakts',
  );
  await rejectsWith(
    createStructuredLink(revision, structuredLaw, otherProvision.id, structuredProvisionVersion.id),
    '22023', 'Normfassung einer fremden Norm',
  );
  await rejectsWith(
    provisionKnowledgePage(officeA, structuredLaw.id, otherProvision.id, structuredProvisionVersion.id),
    '22023', 'Wissensliste mit fremder Norm und Fassung',
  );
  await rejectsWith(
    createStructuredLink(revision, lawB, structuredProvision.id, null),
    '42501', 'Fremdes Gesetz nimmt keine globale Norm an',
  );

  await owner();
  await rejectsWith(
    read('UPDATE public.laws SET legal_act_id=$2 WHERE id=$1', [structuredLaw.id, otherAct.id]),
    '22023', 'Wechsel des Rechtsakts bei bestehenden strukturierten Bezügen',
  );
  await actor(alice);

  const before = (await read('SELECT count(*)::int AS n FROM public.knowledge_law_links WHERE tenant_id=$1', [officeA]))[0].n;
  const selftest = (await read('SELECT public.knowledge_law_links_selftest($1) AS result', [officeA]))[0].result;
  assert.equal(selftest.ok, true, JSON.stringify(selftest));
  assert.equal(selftest.mode, 'rollback');
  assert.equal(selftest.checks.duplicate_null_blocked, true);
  assert.equal(selftest.checks.answer_unchanged, true);
  assert.equal(selftest.checks.audit_removed, true);
  const detailSelftest = (await read('SELECT public.knowledge_law_detail_actions_selftest($1) AS result', [officeA]))[0].result;
  assert.equal(detailSelftest.ok, true, JSON.stringify(detailSelftest));
  assert.equal(detailSelftest.mode, 'rollback');
  assert.equal(detailSelftest.checks.atomic_question_created, true);
  assert.equal(detailSelftest.checks.bulk_duplicate_skipped, true);
  const lifecycleSelftest = (await read('SELECT public.knowledge_law_links_lifecycle_selftest($1) AS result', [officeA]))[0].result;
  assert.equal(lifecycleSelftest.ok, true, JSON.stringify(lifecycleSelftest));
  assert.equal(lifecycleSelftest.mode, 'rollback');
  assert.equal(lifecycleSelftest.checks.open_link_created, true);
  assert.equal(lifecycleSelftest.checks.merge_dedup, true);
  assert.equal(lifecycleSelftest.checks.restore_created_copy_removed, true);
  assert.equal(lifecycleSelftest.checks.archive_blocks_new_links, true);
  const integrationSelftest = (await read('SELECT public.legislative_memory_selftest($1) AS result', [officeA]))[0].result;
  assert.equal(integrationSelftest.ok, true, JSON.stringify(integrationSelftest));
  assert.equal(integrationSelftest.mode, 'rollback');
  assert.equal(integrationSelftest.checks.law_created, true);
  assert.equal(integrationSelftest.checks.law_search_finds_created, true);
  assert.equal(integrationSelftest.checks.existing_knowledge_assigned, true);
  assert.equal(integrationSelftest.checks.same_knowledge_multiple_laws, true);
  assert.equal(integrationSelftest.checks.law_detail_sees_updated_answer, true);
  assert.equal(integrationSelftest.checks.assignment_removed, true);
  assert.equal(integrationSelftest.checks.law_restored, true);
  const after = (await read('SELECT count(*)::int AS n FROM public.knowledge_law_links WHERE tenant_id=$1', [officeA]))[0].n;
  assert.equal(after, before, 'Server-Selbsttest rollt alle Zuordnungen zurück');

  await actor(clara);
  const claraIntegrationSelftest = (await read('SELECT public.legislative_memory_selftest($1) AS result', [officeA]))[0].result;
  assert.equal(claraIntegrationSelftest.ok, true);
  assert.ok(claraIntegrationSelftest.skipped, 'Ohne Pflegerecht wird der vollständige Ablauf klar übersprungen');
  const claraSelftest = (await read('SELECT public.knowledge_law_links_selftest($1) AS result', [officeA]))[0].result;
  assert.equal(claraSelftest.ok, true, JSON.stringify(claraSelftest));
  assert.ok(claraSelftest.skipped || claraSelftest.checks.duplicate_null_blocked === true, 'Schreibberechtigung ohne Pflegerecht nutzt ein vorhandenes Gesetz');
  const claralifecycleSelftest = (await read('SELECT public.knowledge_law_links_lifecycle_selftest($1) AS result', [officeA]))[0].result;
  assert.equal(claralifecycleSelftest.ok, true, JSON.stringify(claralifecycleSelftest));
  assert.ok(
    claralifecycleSelftest.skipped || claralifecycleSelftest.checks.open_link_created === true,
    'Lebenszyklus prüft ohne Pflegerecht mindestens offene Zuordnungen',
  );

  await actor(bob);
  const bobSelftest = (await read('SELECT public.knowledge_law_links_selftest($1) AS result', [officeB]))[0].result;
  assert.equal(bobSelftest.ok, true, JSON.stringify(bobSelftest));

  await actor(alice);
  await owner();
  await read(
    "DELETE FROM public.action_permissions WHERE tenant_id=$1 AND action_key='knowledge.write'",
    [officeA],
  );
  await actor(alice);
  await rejectsWith(
    read('SELECT public.knowledge_law_link_assign_many($1, ARRAY[$2]::uuid[], NULL, NULL)', [lawA.id, qA.id]),
    '42501', 'Fehlende Schreibberechtigung bei Sammelzuordnung',
  );
  await rejectsWith(
    read('SELECT * FROM public.knowledge_qa_create_question_with_law($1,$2,$3,$4,$5)', [officeA, 'Ohne Schreibrecht', '', null, lawA.id]),
    '42501', 'Fehlende Schreibberechtigung bei atomarer Frage',
  );
  await owner();
  await read(
    "INSERT INTO public.action_permissions VALUES($1,'knowledge.write',ARRAY['abgeordneter','bueroleitung','mitarbeiter','praktikant']::public.app_role[])",
    [officeA],
  );
  await actor(alice);

  // --- Wissensliste mit Gesetzesfilter --------------------------------------
  await actor(alice);
  const filterLaw = (await read(
    'SELECT * FROM public.laws_create($1,$2,$3,$4)',
    [officeA, 'Filtergesetz', 'FGT-FILTER', 'land'],
  ))[0];
  await owner();
  const filterContent = (await read(
    "INSERT INTO public.knowledge_questions(tenant_id,title,description,created_by,updated_by,answer_text,answer_short,answered_by,answered_at) VALUES($1,'Inhaltstreffer','',$2,$2,'Die Marke FGT-FILTER steht im eigentlichen Wissensinhalt.','Kurz',$2,now()) RETURNING id",
    [officeA, alice],
  ))[0].id;
  const filterLawOnly = (await read(
    "INSERT INTO public.knowledge_questions(tenant_id,title,description,created_by,updated_by,answer_text,answer_short,answered_by,answered_at) VALUES($1,'Normtreffer','',$2,$2,'Erstattung nach dem Filtergesetz.','Kurz',$2,now()) RETURNING id",
    [officeA, alice],
  ))[0].id;
  const filterOpen = (await read(
    "INSERT INTO public.knowledge_questions(tenant_id,title,description,created_by,updated_by) VALUES($1,'Offene Filterfrage','',$2,$2) RETURNING id",
    [officeA, alice],
  ))[0].id;
  await read(
    'INSERT INTO public.knowledge_law_links(tenant_id,law_id,question_id,provision_reference,created_by) VALUES($1,$2,$3,$4,$5)',
    [officeA, filterLaw.id, filterContent, null, alice],
  );
  // Zwei Normen derselben Frage dürfen keinen doppelten Listeneintrag erzeugen.
  await read(
    'INSERT INTO public.knowledge_law_links(tenant_id,law_id,question_id,provision_reference,created_by) VALUES($1,$2,$3,$4,$5)',
    [officeA, filterLaw.id, filterContent, '§ 5', alice],
  );
  await read(
    'INSERT INTO public.knowledge_law_links(tenant_id,law_id,question_id,provision_reference,created_by) VALUES($1,$2,$3,$4,$5)',
    [officeA, filterLaw.id, filterLawOnly, '§ 77 Abs. 4', alice],
  );
  await read(
    'INSERT INTO public.knowledge_law_links(tenant_id,law_id,question_id,provision_reference,created_by) VALUES($1,$2,$3,$4,$5)',
    [officeA, filterLaw.id, filterOpen, null, alice],
  );

  await actor(alice);
  let filterPage = (await read(
    "SELECT * FROM public.knowledge_qa_list($1,'','answers',20,NULL,'','','updated','','',$2)",
    [officeA, filterLaw.id],
  ))[0];
  assert.equal(Number(filterPage.total_count), 2, 'Gesetzesfilter zählt nur verknüpfte Antworten');
  assert.equal(filterPage.items.length, 2);
  assert.equal(
    filterPage.items.filter(item => item.id === filterContent).length,
    1,
    'Mehrere Normen erzeugen keinen doppelten Eintrag',
  );

  const filterCounts = (await read(
    'SELECT * FROM public.knowledge_qa_counts($1,$2)', [officeA, filterLaw.id],
  ))[0];
  assert.equal(Number(filterCounts.answers), 2, 'Kennzahlen folgen dem Gesetzesfilter');
  assert.equal(Number(filterCounts.open), 1, 'Offene Kennzahl folgt dem Gesetzesfilter');

  filterPage = (await read(
    "SELECT * FROM public.knowledge_qa_list($1,'FGT-FILTER','answers',20,NULL,'','','updated','','',$2)",
    [officeA, filterLaw.id],
  ))[0];
  assert.equal(Number(filterPage.total_count), 2, 'Abkürzung des Gesetzes wird durchsucht');
  assert.equal(filterPage.items[0].id, filterContent, 'Inhaltstreffer steht vor reinem Gesetzestreffer');

  filterPage = (await read(
    "SELECT * FROM public.knowledge_qa_list($1,'Filtergesetz','answers',20,NULL,'','','updated','','',$2)",
    [officeA, filterLaw.id],
  ))[0];
  assert.equal(Number(filterPage.total_count), 2, 'Gesetzestitel wird durchsucht');

  filterPage = (await read(
    "SELECT * FROM public.knowledge_qa_list($1,'§ 77','answers',20,NULL,'','','updated','','',$2)",
    [officeA, filterLaw.id],
  ))[0];
  assert.equal(Number(filterPage.total_count), 1, 'Paragraphenreferenz wird durchsucht');
  assert.equal(filterPage.items[0].id, filterLawOnly);

  filterPage = (await read(
    "SELECT * FROM public.knowledge_qa_list($1,'Wissensinhalt','answers',20,NULL,'','','updated','','',$2)",
    [officeA, filterLaw.id],
  ))[0];
  assert.equal(filterPage.items[0].id, filterContent, 'Antworttext wird durchsucht');

  filterPage = (await read(
    "SELECT * FROM public.knowledge_qa_list($1,'','answers',20,NULL,'unverified','','updated','','',$2)",
    [officeA, filterLaw.id],
  ))[0];
  assert.equal(Number(filterPage.total_count), 2, 'Statusfilter bleibt mit Gesetzesfilter kombinierbar');
  assert.deepEqual(
    new Set(filterPage.items.map(item => item.id)),
    new Set([filterContent, filterLawOnly]),
  );

  filterPage = (await read(
    "SELECT * FROM public.knowledge_qa_list($1,'','answers',20,NULL,'','unassigned','updated','','',$2)",
    [officeA, filterLaw.id],
  ))[0];
  assert.equal(Number(filterPage.total_count), 2, 'Zuständigkeitsfilter bleibt mit Gesetzesfilter kombinierbar');

  filterPage = (await read(
    "SELECT * FROM public.knowledge_qa_list($1,'','open',20,NULL,'','','updated','','',$2)",
    [officeA, filterLaw.id],
  ))[0];
  assert.equal(Number(filterPage.total_count), 1, 'Offene Ansicht bleibt mit Gesetzesfilter kombinierbar');
  assert.equal(filterPage.items[0].id, filterOpen);

  const firstFilterPage = (await read(
    "SELECT * FROM public.knowledge_qa_list($1,'','answers',1,NULL,'','','updated','','',$2)",
    [officeA, filterLaw.id],
  ))[0];
  assert.equal(Number(firstFilterPage.total_count), 2, 'Gesamtzahl bleibt seitenunabhängig');
  assert.equal(firstFilterPage.items.length, 1);
  assert.ok(firstFilterPage.next_cursor, 'Cursor wird mit Gesetzesfilter geliefert');
  const secondFilterPage = (await read(
    "SELECT * FROM public.knowledge_qa_list($1,'','answers',1,$3,'','','updated','','',$2)",
    [officeA, filterLaw.id, firstFilterPage.next_cursor],
  ))[0];
  assert.equal(secondFilterPage.items.length, 1);
  assert.notEqual(secondFilterPage.items[0].id, firstFilterPage.items[0].id, 'Cursor liefert die Folgeseite');

  await actor(bob);
  const foreignFilterLaw = (await read(
    'SELECT * FROM public.laws_create($1,$2,$3,$4)',
    [officeB, 'Fremdes Filtergesetz', 'FGT-B', 'land'],
  ))[0];
  await actor(alice);
  await rejectsWith(
    read("SELECT * FROM public.knowledge_qa_list($1,'','answers',1,NULL,'','','updated','','',$2)", [officeA, foreignFilterLaw.id]),
    '42501', 'Gesetz eines anderen Büros',
  );

  // Eine privat markierte Frage mit Gesetzesbezug darf weder in der Liste noch
  // in den Kennzahlen auftauchen; die RLS der Wissensfragen bleibt maßgeblich.
  await owner();
  const privateFilterQuestion = (await read(
    "INSERT INTO public.knowledge_questions(tenant_id,title,description,created_by,updated_by,answer_text,answered_by,answered_at) VALUES($1,'[PRIVATE] Geheime Filterfrage','',$2,$2,'Geheimer Inhalt.',$2,now()) RETURNING id",
    [officeA, alice],
  ))[0].id;
  await read(
    'INSERT INTO public.knowledge_law_links(tenant_id,law_id,question_id,provision_reference,created_by) VALUES($1,$2,$3,$4,$5)',
    [officeA, filterLaw.id, privateFilterQuestion, null, alice],
  );
  await actor(clara);
  filterPage = (await read(
    "SELECT * FROM public.knowledge_qa_list($1,'','answers',20,NULL,'','','updated','','',$2)",
    [officeA, filterLaw.id],
  ))[0];
  assert.equal(Number(filterPage.total_count), 2, 'Private Fragen bleiben außerhalb der Liste');
  assert.ok(filterPage.items.every(item => item.id !== privateFilterQuestion));
  const claraCounts = (await read(
    'SELECT * FROM public.knowledge_qa_counts($1,$2)', [officeA, filterLaw.id],
  ))[0];
  assert.equal(Number(claraCounts.answers), 2, 'Kennzahlen verraten keine privaten Fragen');
  await actor(alice);

  // Genau eine Signatur je Listen-RPC; der optionale Gesetzesfilter bleibt
  // für bestehende Aufrufe ohne p_law rückwärtskompatibel.
  const listDefinitions = await read(
    "SELECT proname, count(*)::integer AS signatures FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname IN ('knowledge_qa_list','knowledge_qa_counts','knowledge_qa_topic_counts') GROUP BY proname ORDER BY proname",
  );
  assert.deepEqual(
    listDefinitions.map(row => [row.proname, Number(row.signatures)]),
    [
      ['knowledge_qa_counts', 1],
      ['knowledge_qa_list', 1],
      ['knowledge_qa_topic_counts', 1],
    ],
    'Keine mehrdeutigen RPC-Überladungen',
  );
  assert.ok(
    (await read('SELECT * FROM public.knowledge_qa_list($1)', [officeA]))[0],
    'Bestehender Aufruf ohne p_law bleibt gültig',
  );
  assert.ok(
    (await read('SELECT * FROM public.knowledge_qa_counts($1)', [officeA]))[0],
    'Kennzahlen ohne p_law bleiben gültig',
  );

  const lawFilterSelftest = (await read(
    'SELECT public.knowledge_qa_law_filter_selftest($1) AS result', [officeA],
  ))[0].result;
  assert.equal(
    lawFilterSelftest.ok,
    true,
    `Gesetzesfilter-Selbsttest: ${JSON.stringify(lawFilterSelftest)}`,
  );
  assert.equal(lawFilterSelftest.mode, 'rollback');

  // Synthetischer SchG-Pilot: zwei vollständige Fassungen werden über den
  // realen Importpfad übernommen, veröffentlicht und mit einer Pilotakte sowie
  // Wissensfragen verbunden. Es werden keine amtlichen Texte verwendet.
  const pilotDirectory = new URL('../data/legal-import/schg-bw/', import.meta.url);
  const previousPilot = JSON.parse(await readFile(new URL('pilot-previous.json', pilotDirectory), 'utf8'));
  const currentPilot = JSON.parse(await readFile(new URL('pilot-current.json', pilotDirectory), 'utf8'));
  const previousPilotHash = sha256(canonicalizeJson(previousPilot));
  const currentPilotHash = sha256(canonicalizeJson(currentPilot));
  assert.equal(previousPilot.source.usage_basis, 'synthetic-test-data');
  assert.equal(currentPilot.source.usage_basis, 'synthetic-test-data');
  assert.equal(previousPilot.source.provenance.real_law, false);
  assert.equal(currentPilot.source.provenance.real_law, false);
  assert.equal(previousPilot.version.valid_to, currentPilot.version.valid_from);

  const pilotPreview = (await read(
    'SELECT public.legal_corpus_import($1::jsonb,$2,true,$3) AS result',
    [previousPilot, previousPilotHash, 'schg-pilot-previous-preview'],
  ))[0].result;
  assert.equal(pilotPreview.applied, false, 'SchG-Pilot-Dry-Run schreibt nichts');
  assert.equal((await read("SELECT count(*)::int AS n FROM public.legal_acts WHERE canonical_key=$1", [previousPilot.act.canonical_key]))[0].n, 0);

  const previousImport = (await read(
    'SELECT public.legal_corpus_import($1::jsonb,$2,false,$3) AS result',
    [previousPilot, previousPilotHash, 'schg-pilot-previous-apply'],
  ))[0].result;
  assert.equal(previousImport.applied, true);
  assert.equal(previousImport.act.canonical_key, previousPilot.act.canonical_key);

  const currentImport = (await read(
    'SELECT public.legal_corpus_import($1::jsonb,$2,false,$3) AS result',
    [currentPilot, currentPilotHash, 'schg-pilot-current-apply'],
  ))[0].result;
  assert.equal(currentImport.applied, true);
  assert.equal(currentImport.act.id, previousImport.act.id, 'Beide Pilotfassungen teilen die Act-Identität');

  const repeatedPilot = (await read(
    'SELECT public.legal_corpus_import($1::jsonb,$2,false,$3) AS result',
    [currentPilot, currentPilotHash, 'schg-pilot-current-repeat'],
  ))[0].result;
  assert.equal(repeatedPilot.idempotent, true, 'Wiederholter SchG-Pilotimport ist idempotent');

  await read('SELECT * FROM public.legal_act_version_publish($1)', [previousImport.version.id]);
  await read('SELECT * FROM public.legal_act_version_publish($1)', [currentImport.version.id]);
  const previousRead = (await read('SELECT public.legal_act_version_read($1) AS result', [previousImport.version.id]))[0].result;
  const currentRead = (await read('SELECT public.legal_act_version_read($1) AS result', [currentImport.version.id]))[0].result;
  assert.equal(previousRead.is_complete, true);
  assert.equal(currentRead.is_complete, true);
  assert.equal(previousRead.version.valid_to, currentRead.version.valid_from);
  assert.equal(previousRead.provisions.length, 9);
  assert.equal(currentRead.provisions.length, 10);
  const pilotParagraph = (document, label) => document.provisions.find(item => item.label === label);
  const previousSection4 = pilotParagraph(previousRead, '§ 4');
  const currentSection4 = pilotParagraph(currentRead, '§ 4');
  const currentSection6 = pilotParagraph(currentRead, '§ 6');
  assert.ok(previousSection4 && currentSection4 && currentSection6);
  assert.equal(previousSection4.provision_id, currentSection4.provision_id, '§ 4 behält die Normidentität');
  assert.notEqual(previousSection4.text_content, currentSection4.text_content, '§ 4 ist zwischen den Fassungen geändert');
  assert.equal(pilotParagraph(previousRead, '§ 6'), undefined, '§ 6 fehlt in der älteren Fassung');
  assert.equal(currentSection6.change_type, 'inserted');
  assert.equal(currentRead.provisions.find(item => item.label === '§ 1').provision_id, previousRead.provisions.find(item => item.label === '§ 1').provision_id);
  assert.ok(previousRead.provisions.find(item => item.label === '§ 1').parent_provision_id);

  const pilotActId = currentImport.act.id;
  const pilotLaw = (await read(
    'SELECT * FROM public.laws_create_linked($1,$2,$3,$4,$5,$6,$7)',
    [officeA, 'Pilotakte Schulrecht Baden-Württemberg', 'SchulR-Pilot', 'land', null, 'Synthetische Pilotakte, kein amtlicher Gesetzestext.', pilotActId],
  ))[0];
  assert.equal(pilotLaw.legal_act_id, pilotActId, 'Pilotakte ist mit dem importierten Rechtsakt verbunden');

  const pilotCurrentQuestion = await answer(await question(officeA, 'Synthetische Frage zur aktuellen Fassung'));
  await createStructuredLink(pilotCurrentQuestion, pilotLaw, currentSection4.provision_id, currentSection4.id);
  const pilotOpenQuestion = await question(officeA, 'Synthetische offene Frage zur aktuellen Fassung');
  await createStructuredLink(pilotOpenQuestion, pilotLaw, currentSection6.provision_id, currentSection6.id);
  const pilotNoVersionQuestion = await answer(await question(officeA, 'Synthetische Frage ohne Fassungsbezug'));
  await createStructuredLink(pilotNoVersionQuestion, pilotLaw, currentSection4.provision_id, null);

  const currentKnowledge = await provisionKnowledgePage(
    officeA, pilotLaw.id, currentSection4.provision_id, currentSection4.id,
  );
  assert.equal(count(currentKnowledge.selected_count), 1);
  assert.equal(count(currentKnowledge.other_count), 0);
  assert.equal(count(currentKnowledge.no_version_count), 1);
  assert.equal(currentKnowledge.items.length, 2);
  const previousKnowledge = await provisionKnowledgePage(
    officeA, pilotLaw.id, currentSection4.provision_id, previousSection4.id,
  );
  assert.equal(count(previousKnowledge.selected_count), 0);
  assert.equal(count(previousKnowledge.other_count), 1, 'Fassungswahl ordnet die Frage der anderen Fassung zu');
  assert.equal(count(previousKnowledge.no_version_count), 1);
  const pilotCounts = (await read(
    'SELECT * FROM public.law_provision_knowledge_counts($1,$2)', [officeA, pilotLaw.id],
  ));
  const section4Counts = pilotCounts.find(row => row.provision_id === currentSection4.provision_id);
  assert.ok(section4Counts);
  assert.equal(Number(section4Counts.visible_count), 2);
  assert.equal(Number(section4Counts.open_count), 0);
  const section6Counts = pilotCounts.find(row => row.provision_id === currentSection6.provision_id);
  assert.ok(section6Counts);
  assert.equal(Number(section6Counts.open_count), 1, 'Offene Frage wird der eingefügten Norm zugeordnet');

  console.log('Knowledge-law links passed: tenant-safe FKs, open-question links, atomic question/law creation, duplicate-safe bulk assignment, structured provision/version identity with published-version and act consistency checks, locked legal-act changes, merge/restore without rewriting historical versions, reader grouping into selected/other/no version, atomic 100-link limit, RLS-safe reads, revisions, audit snapshots, rollback selftests and the law-filtered knowledge list without duplicate entries, leaks or pagination drift. Synthetic SchG pilot passed: dry run, two complete versions, idempotent import, publication, hierarchy, version switch, changed § 4, inserted § 6, linked pilot law and knowledge counts.');
} catch (error) {
  console.error(error.message, error.code ?? '', error.query ?? '', error.stack);
  process.exitCode = 1;
} finally {
  await db.close();
}
