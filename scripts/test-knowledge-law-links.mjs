// Real PostgreSQL constraints, policies and functions in an isolated PGlite database.
// No live data is used. The six migrations are applied unchanged; only their auth,
// membership and permission prerequisites and two knowledge RPCs are simulated.
import assert from 'node:assert/strict';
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
const rejectsWith = (promise, code, label) =>
  assert.rejects(promise, error => error.code === code, `${label} (erwartet ${code})`);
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
const assignMany = async (law, ids, provision = null, date = null) => {
  const placeholders = ids.map((_, index) => `$${index + 2}`).join(',');
  return (await read(
    `SELECT public.knowledge_law_link_assign_many($1, ARRAY[${placeholders}]::uuid[], $${ids.length + 2}, $${ids.length + 3}::date) AS result`,
    [law.id, ...ids, provision, date],
  ))[0].result;
};
const count = value => Number(value);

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
      CONSTRAINT knowledge_questions_tenant_id_id_key UNIQUE (tenant_id, id)
    );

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
  const skippedOpen = await assignMany(lawA, [openQuestion.id], '§ 13', null);
  assert.equal(skippedOpen.assigned.length, 0, 'Offene Fragen werden bei bestehendem Wissen nicht verknüpft');
  assert.equal(skippedOpen.skipped.length, 1);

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

  console.log('Knowledge-law links passed: tenant-safe FKs, missing-write denial, atomic question/law creation, duplicate-safe bulk assignment, RLS-safe read lists and aggregates, revisions, audit snapshots and rollback selftest.');
} catch (error) {
  console.error(error.message, error.code ?? '', error.query ?? '', error.stack);
  process.exitCode = 1;
} finally {
  await db.close();
}
