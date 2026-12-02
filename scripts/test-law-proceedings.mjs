// Real PostgreSQL constraints, policies and functions in an isolated PGlite database.
// No live data is used. The laws catalog and the Vorgangszuordnung migrations are
// applied unchanged; only auth, membership and permission prerequisites are simulated.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '../tests/database/node_modules/@electric-sql/pglite/dist/index.js';

const db = new PGlite();
const officeA = '11111111-1111-4111-8111-111111111111';
const officeB = '22222222-2222-4222-8222-222222222222';
const alice = '33333333-3333-4333-8333-333333333333';
const bob = '44444444-4444-4444-8444-444444444444';
const clara = '55555555-5555-4555-8555-555555555555';

const read = async (sql, args = []) => (await db.query(sql, args)).rows;
const owner = () => db.exec('RESET ROLE');
const actor = async (user, role = 'authenticated') => {
  await owner();
  await db.query("SELECT set_config('test.actor',$1,false),set_config('test.role',$2,false)", [user ?? '', role]);
  await db.exec(`SET ROLE ${role}`);
};
const rejectsWith = (promise, code, label) =>
  assert.rejects(promise, error => error.code === code, `${label} (erwartet ${code})`);

const createLaw = async (tenant, title, shortTitle) =>
  (await read(
    'SELECT * FROM public.laws_create($1::uuid,$2::text,$3::text,$4::text,$5::text,$6::text)',
    [tenant, title, shortTitle, 'land', null, ''],
  ))[0];
const createLink = async (tenant, law, legislature, vorgangsId, relationType, provision = null, note = null) =>
  (await read(
    'SELECT * FROM public.law_proceeding_link_create($1::uuid,$2::uuid,$3::smallint,$4::text,$5::text,$6::text,$7::text)',
    [tenant, law.id, legislature, vorgangsId, relationType, provision, note],
  ))[0];
const updateLink = async (link, revision, relationType, provision = null, note = null) =>
  (await read(
    'SELECT * FROM public.law_proceeding_link_update($1::uuid,$2::int,$3::text,$4::text,$5::text)',
    [link.id, revision, relationType, provision, note],
  ))[0];
const removeLink = (link, revision) =>
  read('SELECT public.law_proceeding_link_remove($1::uuid,$2::int)', [link.id, revision]);
const listPage = async (tenant, law, legislature = null, relationType = null, limit = 20, offset = 0) =>
  (await read(
    'SELECT * FROM public.law_proceeding_list($1::uuid,$2::uuid,$3::smallint,$4::text,$5::int,$6::int)',
    [tenant, law.id, legislature, relationType, limit, offset],
  ))[0];
const targetsFor = async (tenant, targets) =>
  (await read('SELECT public.law_proceeding_targets($1::uuid,$2::jsonb) AS items', [tenant, JSON.stringify(targets)]))[0].items;
const chronology = async (
  tenant, law, kind = 'all', from = null, to = null, provision = null, limit = 20, offset = 0,
) => (await read(
  'SELECT * FROM public.law_chronology($1::uuid,$2::uuid,$3::text,$4::date,$5::date,$6::text,$7::int,$8::int)',
  [tenant, law.id, kind, from, to, provision, limit, offset],
))[0];
const linkCount = async (tenant, law) =>
  Number((await read(
    'SELECT count(*)::int AS n FROM public.law_proceedings WHERE tenant_id=$1 AND law_id=$2',
    [tenant, law.id],
  ))[0].n);
const eventRows = (linkId) =>
  read('SELECT * FROM public.law_proceeding_events WHERE link_id=$1 ORDER BY created_at, event_type', [linkId]);
const parlisFingerprint = async () =>
  (await read(
    "SELECT coalesce(md5(string_agg(legislature||chr(31)||vorgangs_id||chr(31)||titel||chr(31)||drucksache, '|' ORDER BY legislature, vorgangs_id)),'') AS fingerprint, count(*)::int AS n FROM public.parlis_proceedings",
  ))[0];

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

    CREATE FUNCTION public.knowledge_qa_can_access(p_tenant uuid, p_action text DEFAULT NULL)
    RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
    AS $$
      SELECT EXISTS (
        SELECT 1
        FROM public.user_tenant_memberships m
        WHERE m.tenant_id = p_tenant
          AND m.user_id = auth.uid()
          AND m.is_active
          AND (
            p_action IS NULL
            OR EXISTS (
              SELECT 1 FROM public.action_permissions ap
              WHERE ap.tenant_id = m.tenant_id
                AND ap.action_key = p_action
                AND m.role = ANY (ap.allowed_roles)
            )
          )
      )
    $$;

    CREATE FUNCTION public.update_updated_at_column()
    RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public'
    AS $$ BEGIN NEW.updated_at = now(); RETURN NEW; END $$;

    -- Global importierte PARLIS-Daten; nur lesbar, niemals über diese Funktion
    -- geschrieben.
    CREATE TABLE public.parlis_proceedings (
      legislature smallint NOT NULL CHECK (legislature > 0),
      vorgangs_id text NOT NULL,
      titel text NOT NULL,
      drucksache text NOT NULL,
      vorgangstyp text NOT NULL,
      datum date,
      urheber text NOT NULL DEFAULT '',
      ressort text NOT NULL DEFAULT '',
      deskriptoren text NOT NULL DEFAULT '',
      pdf_url text NOT NULL DEFAULT '',
      dokument_url text NOT NULL DEFAULT '',
      id text NOT NULL,
      PRIMARY KEY (legislature, vorgangs_id)
    );
    ALTER TABLE public.parlis_proceedings ENABLE ROW LEVEL SECURITY;
    CREATE POLICY parlis_authenticated_read ON public.parlis_proceedings
      FOR SELECT TO authenticated USING (true);
    REVOKE ALL ON TABLE public.parlis_proceedings FROM PUBLIC, anon, authenticated;
    GRANT SELECT ON TABLE public.parlis_proceedings TO authenticated;
    GRANT ALL ON TABLE public.parlis_proceedings TO service_role;

    CREATE TABLE public.parlis_deputy_profiles (
      legislature smallint NOT NULL,
      vorgangs_id text NOT NULL,
      profile_key text,
      deputy_name text
    );
    REVOKE ALL ON TABLE public.parlis_deputy_profiles FROM PUBLIC, anon, authenticated;
    GRANT SELECT ON TABLE public.parlis_deputy_profiles TO authenticated;
    GRANT ALL ON TABLE public.parlis_deputy_profiles TO service_role;
  `);

  await db.exec(await readFile(
    new URL('../supabase/migrations/20261202360000_laws_catalog.sql', import.meta.url),
    'utf8',
  ));
  await db.exec(await readFile(
    new URL('../supabase/migrations/20261202460000_law_proceedings.sql', import.meta.url),
    'utf8',
  ));
  await db.exec(await readFile(
    new URL('../supabase/migrations/20261202470000_law_proceeding_list.sql', import.meta.url),
    'utf8',
  ));
  await db.exec(await readFile(
    new URL('../supabase/migrations/20261202480000_law_proceeding_targets.sql', import.meta.url),
    'utf8',
  ));
  await db.exec(await readFile(
    new URL('../supabase/migrations/20261202490000_law_chronology.sql', import.meta.url),
    'utf8',
  ));
  await db.exec(`
    CREATE TABLE public.knowledge_questions (
      id uuid PRIMARY KEY,
      tenant_id uuid NOT NULL,
      title text NOT NULL,
      answer_short text,
      answered_at timestamptz,
      answer_updated_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE public.knowledge_law_links (
      id uuid PRIMARY KEY,
      tenant_id uuid NOT NULL,
      question_id uuid NOT NULL,
      law_id uuid NOT NULL,
      provision_reference text,
      legal_as_of date,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE public.knowledge_question_events (
      id uuid PRIMARY KEY,
      tenant_id uuid NOT NULL,
      question_id uuid NOT NULL,
      event_type text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      snapshot jsonb NOT NULL DEFAULT '{}'::jsonb
    );
  `);

  await owner();
  await read('INSERT INTO public.tenants(id) VALUES ($1),($2)', [officeA, officeB]);
  await read(
    `INSERT INTO public.user_tenant_memberships(tenant_id,user_id,role,is_active) VALUES
      ($1,$2,'bueroleitung',true),
      ($1,$3,'mitarbeiter',false),
      ($4,$5,'bueroleitung',true)`,
    [officeA, alice, clara, officeB, bob],
  );
  await read(
    `INSERT INTO public.action_permissions(tenant_id,action_key,allowed_roles) VALUES
      ($1,'knowledge.write',ARRAY['abgeordneter','bueroleitung','mitarbeiter','praktikant']::public.app_role[]),
      ($1,'knowledge.manage',ARRAY['bueroleitung']::public.app_role[]),
      ($2,'knowledge.write',ARRAY['abgeordneter','bueroleitung','mitarbeiter','praktikant']::public.app_role[]),
      ($2,'knowledge.manage',ARRAY['bueroleitung']::public.app_role[])`,
    [officeA, officeB],
  );
  await read(
    `INSERT INTO public.parlis_proceedings(legislature,vorgangs_id,titel,drucksache,vorgangstyp,datum,urheber,ressort,deskriptoren,pdf_url,dokument_url,id) VALUES
      (18,'V-1','Gesetzentwurf Bauordnung','Drucksache 18/1','Gesetzentwurf','2026-05-02','Fraktion','Ministerium','Bau','https://www.landtag-bw.de/files/18_1.pdf','javascript:alert(1)','p-1'),
      (18,'V-2','Änderungsantrag Bauordnung','Drucksache 18/2','Änderungsantrag','2026-05-03','Fraktion','','Wohnen','https://evil.example/18_2.pdf','https://www.landtag-bw.de/files/18_2.pdf','p-2'),
      (17,'V-1','Anfrage alte Wahlperiode','Drucksache 17/1','Kleine Anfrage','2025-05-04','Abgeordnete','','','','', 'p-3')`,
  );
  await read(
    `INSERT INTO public.parlis_deputy_profiles(legislature,vorgangs_id,profile_key,deputy_name) VALUES
      (18,'V-1','deputy-1','Alice'),
      (18,'V-1','deputy-1','Alice'),
      (18,'V-1','deputy-2','Bob')`,
  );

  await actor(alice);
  const lawA1 = await createLaw(officeA, 'Bauordnung', 'BauO');
  const lawA2 = await createLaw(officeA, 'Landesplanungsgesetz', 'LPlG');
  await actor(bob);
  const lawB = await createLaw(officeB, 'Bauordnung anderer Mandant', 'BauO-B');

  // Grundfall: getrimmte Angaben, Identität aus der Sitzung, Revision 1.
  await actor(alice);
  const first = await createLink(officeA, lawA1, 18, 'V-1', 'gesetzentwurf', '  Art. 1  ', '  Erster Bezug  ');
  assert.equal(first.tenant_id, officeA);
  assert.equal(first.law_id, lawA1.id);
  assert.equal(first.legislature, 18);
  assert.equal(first.vorgangs_id, 'V-1');
  assert.equal(first.relation_type, 'gesetzentwurf');
  assert.equal(first.provision_reference, 'Art. 1', 'Normbezug wird getrimmt');
  assert.equal(first.note, 'Erster Bezug', 'Notiz wird getrimmt');
  assert.equal(first.created_by, alice, 'Identität kommt aus der Sitzung');
  assert.equal(first.updated_by, alice);
  assert.equal(first.revision, 1);

  // Keine doppelten Zuordnungen je Gesetz, Vorgang und Beziehungstyp.
  await rejectsWith(
    createLink(officeA, lawA1, 18, 'V-1', 'gesetzentwurf', 'Art. 9', 'Andere Norm'),
    '23505', 'Doppelte Zuordnung',
  );
  const second = await createLink(officeA, lawA1, 18, 'V-1', 'aenderungsantrag');
  const third = await createLink(officeA, lawA1, 18, 'V-1', 'antrag', '§ 7');
  assert.notEqual(second.id, first.id);
  assert.equal(second.provision_reference, null);
  assert.notEqual(third.id, first.id);
  assert.equal(await linkCount(officeA, lawA1), 3);

  // Unbekannter Beziehungstyp, unbekannter Vorgang, falsche Wahlperiode,
  // ungetrimmte PARLIS-ID und fremdes Gesetz werden abgewiesen.
  await rejectsWith(createLink(officeA, lawA1, 18, 'V-1', 'erfundener_typ'), '22023', 'Unbekannter Beziehungstyp');
  await rejectsWith(createLink(officeA, lawA1, 18, 'V-NICHT-VORHANDEN', 'antrag'), '23503', 'Unbekannter Vorgang');
  await rejectsWith(createLink(officeA, lawA1, 19, 'V-1', 'antrag'), '23503', 'Vorgang in anderer Wahlperiode');
  await rejectsWith(createLink(officeA, lawA1, 18, ' V-1 ', 'sonstiger_bezug'), '22023', 'Ungetrimmte Vorgangs-ID');
  await rejectsWith(createLink(officeA, lawB, 18, 'V-1', 'sonstiger_bezug'), '42501', 'Gesetz eines anderen Büros');
  await rejectsWith(createLink(officeA, lawA2, 18, 'V-1', 'sonstiger_bezug', 'x'.repeat(201)), '22023', 'Zu langer Normbezug');
  await rejectsWith(createLink(officeA, lawA2, 18, 'V-1', 'sonstiger_bezug', null, 'x'.repeat(2001)), '22023', 'Zu lange Notiz');

  // Revisionsprüfung und Änderung von Einordnung, Norm und Notiz.
  await rejectsWith(
    updateLink(first, 2, 'stellungnahme', 'Art. 2'),
    'PT409', 'Veraltete Revision',
  );
  await rejectsWith(
    updateLink(first, 1, 'antrag'),
    '23505', 'Änderung auf bereits belegten Beziehungstyp',
  );
  const updated = await updateLink(first, 1, 'stellungnahme', '  Art. 2  ', '  Überarbeitet  ');
  assert.equal(updated.revision, 2);
  assert.equal(updated.relation_type, 'stellungnahme');
  assert.equal(updated.provision_reference, 'Art. 2');
  assert.equal(updated.note, 'Überarbeitet');
  assert.equal(updated.updated_by, alice);

  const unchanged = await updateLink(updated, 2, 'stellungnahme', 'Art. 2', 'Überarbeitet');
  assert.equal(unchanged.revision, 2, 'Unveränderte Eingaben erzeugen keine Revision');

  // Entfernen mit Revisionsprüfung; der Verlauf bleibt erhalten.
  await rejectsWith(removeLink(second, 0), 'PT409', 'Veraltete Revision beim Entfernen');
  await removeLink(second, 1);
  assert.equal((await read('SELECT * FROM public.law_proceedings WHERE id=$1', [second.id])).length, 0);

  const firstEvents = await eventRows(first.id);
  assert.deepEqual(firstEvents.map(row => row.event_type).sort(), ['created', 'updated']);
  const firstUpdated = firstEvents.find(row => row.event_type === 'updated');
  assert.equal(firstEvents.find(row => row.event_type === 'created').actor_id, alice);
  assert.equal(firstUpdated.actor_id, alice);
  assert.equal(firstUpdated.snapshot.provision_reference, 'Art. 2');
  assert.equal(firstUpdated.snapshot.revision, 2);
  const secondEvents = await eventRows(second.id);
  assert.deepEqual(secondEvents.map(row => row.event_type).sort(), ['created', 'removed']);
  const secondRemoved = secondEvents.find(row => row.event_type === 'removed');
  assert.equal(secondRemoved.snapshot.vorgangs_id, 'V-1');
  assert.equal(secondRemoved.snapshot.relation_type, 'aenderungsantrag');
  assert.equal(secondRemoved.tenant_id, officeA);
  assert.equal(secondRemoved.actor_id, alice);

  // Begrenzte Vorgangsliste: Filter, Kennzahlen, Pagination, PARLIS-Kopfdaten
  // und sichere Dokument-URLs.
  const v2Link = await createLink(officeA, lawA2, 18, 'V-2', 'aenderungsantrag', '  § 2  ', '  Zweiter Bezug  ');
  await createLink(officeA, lawA2, 17, 'V-1', 'antrag');
  const pageAll = await listPage(officeA, lawA1);
  assert.equal(Number(pageAll.total_count), 2);
  assert.equal(Number(pageAll.visible_count), 2);
  assert.deepEqual(
    pageAll.items.map(item => item.relation_type).sort(),
    ['antrag', 'stellungnahme'],
    'Liste enthält alle sichtbaren Zuordnungen des Gesetzes',
  );
  const relationItem = pageAll.items.find(item => item.relation_type === 'stellungnahme');
  assert.equal(relationItem.provision_reference, 'Art. 2');
  assert.equal(relationItem.note, 'Überarbeitet');
  assert.equal(relationItem.legislature, 18);
  assert.equal(relationItem.proceeding.vorgangs_id, 'V-1');
  assert.equal(relationItem.proceeding.titel, 'Gesetzentwurf Bauordnung');
  assert.equal(relationItem.proceeding.drucksache, 'Drucksache 18/1');
  assert.equal(relationItem.proceeding.vorgangstyp, 'Gesetzentwurf');
  assert.equal(String(relationItem.proceeding.datum).slice(0, 10), '2026-05-02');
  assert.equal(relationItem.proceeding.urheber, 'Fraktion');
  assert.equal(relationItem.proceeding.ressort, 'Ministerium');
  assert.equal(relationItem.proceeding.deskriptoren, 'Bau');
  assert.equal(
    relationItem.proceeding.url,
    'https://www.landtag-bw.de/files/18_1.pdf',
    'Nur Landtag-URLs werden übernommen',
  );
  assert.deepEqual(
    relationItem.proceeding.deputies.map(pair => pair.join(':')).sort(),
    ['deputy-1:Alice', 'deputy-2:Bob'],
    'Unterzeichner werden ohne Duplikate geliefert',
  );

  const pageLawA2 = await listPage(officeA, lawA2);
  assert.equal(Number(pageLawA2.total_count), 2);
  assert.equal(Number(pageLawA2.visible_count), 2);
  assert.deepEqual(
    pageLawA2.legislature_counts.map(entry => [entry.legislature, Number(entry.count)]).sort(),
    [[17, 1], [18, 1]],
    'Wahlperioden-Kennzahlen zählen alle sichtbaren Zuordnungen',
  );
  assert.deepEqual(
    pageLawA2.relation_counts.map(entry => [entry.relation_type, Number(entry.count)]).sort(),
    [['aenderungsantrag', 1], ['antrag', 1]],
  );

  const filteredPeriod = await listPage(officeA, lawA2, 17);
  assert.equal(Number(filteredPeriod.total_count), 1);
  assert.equal(Number(filteredPeriod.visible_count), 2);
  assert.equal(filteredPeriod.items.length, 1);
  assert.equal(filteredPeriod.items[0].legislature, 17);
  assert.equal(filteredPeriod.items[0].proceeding.drucksache, 'Drucksache 17/1');
  assert.equal(filteredPeriod.items[0].proceeding.url, null, 'Fehlende Dokumente liefern keine URL');

  const filteredRelation = await listPage(officeA, lawA2, null, 'aenderungsantrag');
  assert.equal(Number(filteredRelation.total_count), 1);
  assert.equal(filteredRelation.items[0].vorgangs_id, 'V-2');
  assert.equal(filteredRelation.items[0].provision_reference, '§ 2');
  assert.equal(filteredRelation.items[0].note, 'Zweiter Bezug');
  assert.equal(
    filteredRelation.items[0].proceeding.url,
    'https://www.landtag-bw.de/files/18_2.pdf',
    'Ungültige PDF-URL fällt auf die gültige Dokument-URL zurück',
  );

  const firstPage = await listPage(officeA, lawA2, null, null, 1, 0);
  const secondPage = await listPage(officeA, lawA2, null, null, 1, 1);
  assert.equal(Number(firstPage.total_count), 2);
  assert.equal(firstPage.items.length, 1);
  assert.equal(secondPage.items.length, 1);
  assert.notEqual(firstPage.items[0].id, secondPage.items[0].id);
  const clamped = await listPage(officeA, lawA2, null, null, 999, 0);
  assert.equal(clamped.items.length, 2, 'Limit wird auf 50 begrenzt');
  const minimum = await listPage(officeA, lawA2, null, null, 0, 0);
  assert.equal(minimum.items.length, 1, 'Limit wird auf mindestens 1 begrenzt');
  const beyond = await listPage(officeA, lawA2, null, null, 20, 50);
  assert.equal(beyond.items.length, 0);
  assert.equal(Number(beyond.total_count), 2, 'Leere Seite behält die Gesamtzahl');

  await rejectsWith(listPage(officeA, lawA2, 0), '22023', 'Ungültige Wahlperiode');
  await rejectsWith(listPage(officeA, lawA2, null, 'erfunden'), '22023', 'Unbekannter Beziehungstyp');
  await rejectsWith(listPage(officeA, lawB), '42501', 'Fremdes Gesetz in der Vorgangsliste');
  await rejectsWith(
    listPage(officeA, { id: '99999999-9999-4999-8999-999999999999' }),
    '42501',
    'Unbekanntes Gesetz in der Vorgangsliste',
  );

  // Gebündelte Gesetzesbezüge für sichtbare Vorgänge: ein Aufruf, nur eigenes
  // Büro, keine Vervielfachung durch doppelte Ziele.
  const targetLinks = await targetsFor(officeA, [
    { legislature: 18, vorgangs_id: 'V-1' },
    { legislature: 17, vorgangs_id: 'V-1' },
    { legislature: 18, vorgangs_id: 'V-1' },
  ]);
  assert.equal(targetLinks.length, 3, 'Ein Aufruf liefert Bezüge mehrerer Vorgänge ohne Duplikate');
  assert.deepEqual(
    targetLinks.map(item => item.law.short_title).sort(),
    ['BauO', 'BauO', 'LPlG'],
    'Bezüge enthalten die Gesetzeskopfdaten des eigenen Büros',
  );
  const targetStellungnahme = targetLinks.find(item => item.relation_type === 'stellungnahme');
  assert.equal(targetStellungnahme.provision_reference, 'Art. 2');
  assert.equal(targetStellungnahme.note, 'Überarbeitet');
  assert.equal(targetStellungnahme.law.title, 'Bauordnung');
  assert.equal(targetStellungnahme.law.archived_at, null);
  assert.equal((await targetsFor(officeA, [{ legislature: 18, vorgangs_id: 'V-FEHLT' }])).length, 0);
  assert.equal((await targetsFor(officeA, [])).length, 0);

  await rejectsWith(targetsFor(officeA, {}), '22023', 'Ziele müssen ein Array sein');
  await rejectsWith(
    targetsFor(officeA, [{ legislature: 18 }]),
    '22023', 'Ziel ohne Vorgangs-ID',
  );
  await rejectsWith(
    targetsFor(officeA, [{ legislature: 18, vorgangs_id: ' V-1' }]),
    '22023', 'Ungetrimmte Vorgangs-ID im Ziel',
  );
  await rejectsWith(
    targetsFor(officeA, [{ legislature: 0, vorgangs_id: 'V-1' }]),
    '22023', 'Ungültige Wahlperiode im Ziel',
  );
  await rejectsWith(
    targetsFor(officeA, Array.from({ length: 201 }, () => ({ legislature: 18, vorgangs_id: 'V-1' }))),
    '22023', 'Zu viele Ziele',
  );
  const targetIndex = await read(
    "SELECT indexname FROM pg_indexes WHERE schemaname='public' AND indexname='law_proceedings_target_lookup_idx'",
  );
  assert.equal(targetIndex.length, 1, 'Lookup-Index für gebündelte Bezüge fehlt');

  // RLS: eigenes Büro lesbar, fremdes Büro leer, inaktive Mitgliedschaft leer,
  // anon ohne Tabellenrecht.
  const ownRows = await read('SELECT tenant_id FROM public.law_proceedings ORDER BY id');
  assert.ok(ownRows.length > 0);
  assert.ok(ownRows.every(row => row.tenant_id === officeA));
  const ownEvents = await read('SELECT tenant_id FROM public.law_proceeding_events');
  assert.ok(ownEvents.every(row => row.tenant_id === officeA));

  await actor(bob);
  const bobLink = await createLink(officeB, lawB, 18, 'V-1', 'gesetzentwurf');
  const bobList = await listPage(officeB, lawB, 18, 'gesetzentwurf');
  assert.equal(Number(bobList.total_count), 1);
  assert.equal(bobList.items[0].id, bobLink.id);
  await rejectsWith(listPage(officeB, lawA1), '42501', 'Fremde Vorgangsliste bleibt gesperrt');
  const bobTargets = await targetsFor(officeB, [{ legislature: 18, vorgangs_id: 'V-1' }]);
  assert.equal(bobTargets.length, 1);
  assert.equal(bobTargets[0].law.id, lawB.id, 'Bezüge zeigen nur Gesetze des eigenen Büros');
  assert.equal(bobTargets[0].note, null);
  await rejectsWith(
    targetsFor(officeA, [{ legislature: 18, vorgangs_id: 'V-1' }]),
    '42501', 'Fremde Gesetzesbezüge bleiben gesperrt',
  );
  const bobRows = await read('SELECT tenant_id FROM public.law_proceedings');
  assert.deepEqual(bobRows.map(row => row.tenant_id), [officeB]);
  const foreignLink = await read('SELECT * FROM public.law_proceedings WHERE id=$1', [first.id]);
  assert.equal(foreignLink.length, 0, 'Fremde Zuordnungen bleiben unsichtbar');
  const foreignEvents = await read('SELECT * FROM public.law_proceeding_events WHERE link_id=$1', [first.id]);
  assert.equal(foreignEvents.length, 0, 'Fremder Verlauf bleibt unsichtbar');

  await actor(clara);
  assert.equal((await read('SELECT * FROM public.law_proceedings')).length, 0, 'Inaktive Mitgliedschaft liest nichts');
  assert.equal((await read('SELECT * FROM public.law_proceeding_events')).length, 0);
  await rejectsWith(listPage(officeA, lawA1), '42501', 'Inaktive Mitgliedschaft ohne Vorgangsliste');
  await rejectsWith(chronology(officeA, lawA1), '42501', 'Inaktive Mitgliedschaft ohne Chronik');
  await rejectsWith(
    targetsFor(officeA, [{ legislature: 18, vorgangs_id: 'V-1' }]),
    '42501', 'Inaktive Mitgliedschaft ohne Gesetzesbezüge',
  );

  await actor(undefined, 'anon');
  await rejectsWith(read('SELECT * FROM public.law_proceedings'), '42501', 'Anon hat kein Tabellenrecht');
  await rejectsWith(read('SELECT * FROM public.law_proceeding_events'), '42501', 'Anon hat kein Verlaufsrecht');
  await rejectsWith(listPage(officeA, lawA1), '42501', 'Anon hat kein RPC-Recht auf die Vorgangsliste');
  await rejectsWith(
    targetsFor(officeA, [{ legislature: 18, vorgangs_id: 'V-1' }]),
    '42501', 'Anon hat kein RPC-Recht auf Gesetzesbezüge',
  );

  // Direkte Schreibpfade sind gesperrt, auch für den eigenen Mandanten.
  await actor(alice);
  await rejectsWith(
    read(
      "INSERT INTO public.law_proceedings(tenant_id,law_id,legislature,vorgangs_id,relation_type,created_by,updated_by) VALUES($1,$2,18,'V-1','sonstiger_bezug',$3,$3)",
      [officeA, lawA1.id, alice],
    ),
    '42501', 'Direkter Insert',
  );
  await rejectsWith(
    read("UPDATE public.law_proceedings SET note='Direkt' WHERE id=$1", [first.id]),
    '42501', 'Direktes Update',
  );
  await rejectsWith(
    read('DELETE FROM public.law_proceedings WHERE id=$1', [first.id]),
    '42501', 'Direktes Delete',
  );
  await rejectsWith(
    read("INSERT INTO public.law_proceeding_events(tenant_id,link_id,law_id,legislature,vorgangs_id,relation_type,event_type,revision) VALUES($1,$2,$3,18,'V-1','antrag','created',1)", [officeA, first.id, lawA1.id]),
    '42501', 'Direkter Verlaufseintrag',
  );

  // PARLIS-Originaldaten bleiben unverändert und für authenticated nicht schreibbar.
  const parlisBefore = await parlisFingerprint();
  await rejectsWith(
    read("UPDATE public.parlis_proceedings SET titel='Manipuliert' WHERE legislature=18 AND vorgangs_id='V-1'"),
    '42501', 'PARLIS-Update',
  );
  await rejectsWith(
    read("DELETE FROM public.parlis_proceedings WHERE legislature=18 AND vorgangs_id='V-1'"),
    '42501', 'PARLIS-Delete',
  );
  await rejectsWith(
    read("INSERT INTO public.parlis_proceedings(legislature,vorgangs_id,titel,drucksache,vorgangstyp,id) VALUES(18,'V-NEU','x','x','x','x')"),
    '42501', 'PARLIS-Insert',
  );
  assert.deepEqual(await parlisFingerprint(), parlisBefore);

  // Zusammengesetzte Fremdschlüssel: Mandant und Gesetz sowie Wahlperiode und
  // Vorgang müssen gemeinsam passen.
  await owner();
  await rejectsWith(
    read(
      "INSERT INTO public.law_proceedings(tenant_id,law_id,legislature,vorgangs_id,relation_type,created_by,updated_by) VALUES($1,$2,18,'V-1','sonstiger_bezug',$3,$3)",
      [officeA, lawB.id, alice],
    ),
    '23503', 'Mandant und Gesetz müssen zusammenpassen',
  );
  await rejectsWith(
    read(
      "INSERT INTO public.law_proceedings(tenant_id,law_id,legislature,vorgangs_id,relation_type,created_by,updated_by) VALUES($1,$2,18,'V-FEHLT','sonstiger_bezug',$3,$3)",
      [officeA, lawA1.id, alice],
    ),
    '23503', 'Vorgang muss in der Wahlperiode existieren',
  );
  await rejectsWith(
    read(
      "INSERT INTO public.law_proceedings(tenant_id,law_id,legislature,vorgangs_id,relation_type,created_by,updated_by) VALUES($1,$2,18,'V-1','erfunden',$3,$3)",
      [officeA, lawA1.id, alice],
    ),
    '23514', 'Datenbank prüft den Beziehungstyp',
  );

  // Archivierte Gesetze behalten ihre Zuordnungen; neue Zuordnungen sind gesperrt,
  // bestehende bleiben lesbar und bearbeitbar.
  await actor(alice);
  const archived = (await read(
    'SELECT * FROM public.laws_archive($1::uuid,$2::int)',
    [lawA1.id, 1],
  ))[0];
  assert.notEqual(archived.archived_at, null);
  assert.equal(await linkCount(officeA, lawA1), 2);
  assert.equal(
    (await read('SELECT * FROM public.law_proceedings WHERE id=$1', [first.id])).length,
    1,
    'Archivierung entfernt keine Zuordnung',
  );
  await rejectsWith(
    createLink(officeA, lawA1, 18, 'V-2', 'stellungnahme'),
    '22023', 'Archiviertes Gesetz erhält keine neuen Zuordnungen',
  );
  const afterArchive = await updateLink(first, updated.revision, 'stellungnahme', 'Art. 3', 'Nach Archivierung');
  assert.equal(afterArchive.revision, 3);
  assert.equal(afterArchive.provision_reference, 'Art. 3');
  const archivedList = await listPage(officeA, lawA1);
  assert.equal(Number(archivedList.total_count), 2, 'Archivierte Gesetze behalten ihre Vorgangsliste');
  const archivedTargets = await targetsFor(officeA, [{ legislature: 18, vorgangs_id: 'V-1' }]);
  assert.ok(
    archivedTargets.some(item => item.law.archived_at !== null),
    'Archivierte Gesetze bleiben in den gebündelten Bezügen sichtbar',
  );

  // Chronik: öffentliche Vorgänge und internes Wissen werden aus den
  // bestehenden Daten zusammengeführt; Ereignis-, Wissensstand-, Rechtsstand-
  // und Erfassungsdatum bleiben getrennt.
  await owner();
  await read(
    `INSERT INTO public.knowledge_questions(id,tenant_id,title,answer_short,answered_at,answer_updated_at,created_at) VALUES
      ($1,$2,'Welche Fristen gelten?','Die Frist beträgt drei Monate.','2026-04-15T09:00:00Z','2026-06-10T09:00:00Z','2026-07-01T09:00:00Z'),
      ($3,$2,'Wer ist zuständig?','Die untere Baurechtsbehörde.','2025-01-10T09:00:00Z','2025-02-01T09:00:00Z','2026-08-01T09:00:00Z'),
      ($4,$5,'Fremdes Wissen','Nicht sichtbar.','2025-03-01T09:00:00Z',null,'2025-03-02T09:00:00Z')`,
    [
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', officeA,
      'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      'cccccccc-cccc-4ccc-8ccc-cccccccccccc', officeB,
    ],
  );
  await read(
    `INSERT INTO public.knowledge_law_links(id,tenant_id,question_id,law_id,provision_reference,legal_as_of,created_at) VALUES
      ($1,$2,$3,$4,'Art. 1','2025-12-31','2026-07-01T09:00:00Z'),
      ($5,$2,$6,$4,'§ 7','2024-10-01','2025-01-20T09:00:00Z'),
      ($7,$8,$9,$10,'§ 1',null,'2025-03-02T09:00:00Z')`,
    [
      'dddddddd-dddd-4ddd-8ddd-dddddddddddd', officeA,
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', lawA1.id,
      'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
      'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      'ffffffff-ffff-4fff-8fff-ffffffffffff', officeB,
      'cccccccc-cccc-4ccc-8ccc-cccccccccccc', lawB.id,
    ],
  );
  await read(
    `INSERT INTO public.knowledge_question_events(id,tenant_id,question_id,event_type,created_at,snapshot) VALUES
      ($1,$2,$3,'verified','2026-06-11T09:00:00Z',$4::jsonb)`,
    [
      '99999999-9999-4999-8999-999999999999', officeA,
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      JSON.stringify({
        title: 'Welche Fristen gelten?',
        answer_short: 'Die Frist beträgt drei Monate.',
        answered_at: '2026-04-15T09:00:00Z',
        answer_updated_at: '2026-06-10T09:00:00Z',
        law_links: [
          {
            law_id: lawA1.id,
            provision_reference: 'Art. 1',
            legal_as_of: '2025-12-31',
          },
        ],
      }),
    ],
  );

  await actor(alice);
  const all = await chronology(officeA, lawA1);
  assert.equal(Number(all.total_count), 5, 'Zwei Vorgänge, zwei Wissenseinträge und ein Wissensereignis');
  assert.equal(all.items.length, 5);
  const dates = all.items.map(item => item.event_date).filter(Boolean);
  assert.deepEqual(
    [...dates].sort().reverse(),
    dates,
    'Chronik ist absteigend nach Ereignisdatum sortiert',
  );
  const knowledge = all.items.find(item => item.id === 'dddddddd-dddd-4ddd-8ddd-dddddddddddd');
  assert.equal(knowledge.kind, 'knowledge');
  assert.equal(knowledge.event_date, '2026-04-15', 'Ereignis-/Dokumentationsdatum statt Erfassungsdatum');
  assert.ok(String(knowledge.knowledge_as_of).startsWith('2026-06-10'));
  assert.ok(String(knowledge.recorded_at).startsWith('2026-07-01'));
  assert.equal(knowledge.legal_as_of, '2025-12-31');
  assert.equal(knowledge.legislature, null, 'Internes Wissen erhält keine erfundene Wahlperiode');
  assert.equal(knowledge.question_id, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
  const oldKnowledge = all.items.find(item => item.id === 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee');
  assert.equal(oldKnowledge.event_date, '2025-01-10', 'Spät erfasster historischer Sachverhalt bleibt im Ereignisjahr');
  assert.ok(String(oldKnowledge.recorded_at).startsWith('2026-08-01'));
  const proceeding = all.items.find(item => item.kind === 'proceeding');
  assert.equal(proceeding.event_date, '2026-05-02');
  assert.equal(proceeding.legislature, 18);
  assert.equal(proceeding.source_url, 'https://www.landtag-bw.de/files/18_1.pdf');
  const event = all.items.find(item => item.kind === 'event');
  assert.equal(event.event_type, 'verified');
  assert.equal(event.event_date, '2026-06-11');
  assert.equal(event.legal_as_of, '2025-12-31');
  assert.ok(!all.items.some(item => item.id === 'ffffffff-ffff-4fff-8fff-ffffffffffff'), 'Fremdes Wissen bleibt draußen');

  const onlyKnowledge = await chronology(officeA, lawA1, 'knowledge');
  assert.equal(Number(onlyKnowledge.total_count), 2);
  assert.ok(onlyKnowledge.items.every(item => item.kind === 'knowledge'));
  const onlyEvents = await chronology(officeA, lawA1, 'event');
  assert.equal(Number(onlyEvents.total_count), 1);
  assert.equal((await chronology(officeA, lawA1, 'proceeding')).items[0].kind, 'proceeding');
  const april = await chronology(officeA, lawA1, 'all', '2026-01-01', '2026-04-30');
  assert.equal(Number(april.total_count), 1);
  assert.equal(april.items[0].id, 'dddddddd-dddd-4ddd-8ddd-dddddddddddd');
  const byProvision = await chronology(officeA, lawA1, 'all', null, null, 'art. 1');
  assert.equal(Number(byProvision.total_count), 2, 'Wissenseintrag und Wissensereignis teilen den Normbezug');
  assert.ok(!all.items.some(item => item.id === 'ffffffff-ffff-4fff-8fff-ffffffffffff'));

  const pageOne = await chronology(officeA, lawA1, 'all', null, null, null, 2, 0);
  const pageTwo = await chronology(officeA, lawA1, 'all', null, null, null, 2, 2);
  const pageThree = await chronology(officeA, lawA1, 'all', null, null, null, 2, 4);
  assert.equal(Number(pageOne.total_count), 5);
  assert.equal(pageOne.items.length, 2);
  assert.equal(pageTwo.items.length, 2);
  assert.equal(pageThree.items.length, 1);
  assert.equal(new Set([...pageOne.items, ...pageTwo.items, ...pageThree.items].map(item => `${item.kind}:${item.id}`)).size, 5);
  assert.equal((await chronology(officeA, lawA1, 'all', null, null, null, 999)).items.length, 5, 'Limit wird auf 50 begrenzt');
  assert.equal((await chronology(officeA, lawA1, 'all', null, null, null, 0)).items.length, 1, 'Limit wird auf mindestens 1 begrenzt');
  assert.equal((await chronology(officeA, lawA1, 'all', null, null, null, 20, 50)).items.length, 0);

  await rejectsWith(chronology(officeA, lawA1, 'erfunden'), '22023', 'Unbekannte Informationsart');
  await rejectsWith(chronology(officeA, lawA1, 'all', '2026-05-01', '2026-04-01'), '22023', 'Umgekehrter Zeitraum');
  await rejectsWith(chronology(officeA, lawA1, 'all', null, null, 'x'.repeat(201)), '22023', 'Zu langer Normbezug');
  await rejectsWith(chronology(officeA, lawA1, 'all', null, null, 'Art.\u0001'), '22023', 'Steuerzeichen im Normbezug');
  const acrossPeriods = await chronology(officeA, lawA2);
  assert.equal(Number(acrossPeriods.total_count), 2, 'Chronik führt Vorgänge mehrerer Wahlperioden zusammen');
  assert.deepEqual(
    acrossPeriods.items.map(item => item.legislature).sort((a, b) => a - b),
    [17, 18],
    'Wahlperioden bleiben aus den expliziten PARLIS-Angaben erhalten',
  );
  assert.deepEqual(
    acrossPeriods.items.map(item => item.event_date),
    ['2026-05-03', '2025-05-04'],
    'Auch über Wahlperioden bleibt die absteigende Ereignisreihenfolge erhalten',
  );
  assert.ok(acrossPeriods.items.every(item => item.kind === 'proceeding'));
  await rejectsWith(chronology(officeA, lawB), '42501', 'Fremdes Gesetz in der Chronik');
  await actor(bob);
  const bobChronology = await chronology(officeB, lawB);
  assert.equal(Number(bobChronology.total_count), 2, 'Chronik enthält nur Vorgänge und Wissen des eigenen Büros');
  assert.ok(!bobChronology.items.some(item => item.id === 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'));
  await rejectsWith(chronology(officeB, lawA1), '42501', 'Fremdes Gesetz bleibt gesperrt');
  await actor(alice);

  // Genau eine Signatur je RPC; anon darf keine Schreib-RPC ausführen.
  const signatures = await read(
    `SELECT proname, count(*)::integer AS signatures
     FROM pg_proc
     WHERE pronamespace='public'::regnamespace
       AND proname IN ('law_proceeding_link_create','law_proceeding_link_update','law_proceeding_link_remove','law_proceeding_list','law_proceeding_targets','law_proceedings_selftest','law_chronology')
     GROUP BY proname ORDER BY proname`,
  );
  assert.deepEqual(
    signatures.map(row => [row.proname, Number(row.signatures)]),
    [
      ['law_chronology', 1],
      ['law_proceeding_link_create', 1],
      ['law_proceeding_link_remove', 1],
      ['law_proceeding_link_update', 1],
      ['law_proceeding_list', 1],
      ['law_proceeding_targets', 1],
      ['law_proceedings_selftest', 1],
    ],
    'Keine mehrdeutigen RPC-Überladungen',
  );
  assert.equal(
    (await read("SELECT has_function_privilege('anon','public.law_proceeding_targets(uuid,jsonb)','EXECUTE') AS allowed"))[0].allowed,
    false,
  );
  assert.equal(
    (await read("SELECT has_function_privilege('anon','public.law_proceeding_list(uuid,uuid,smallint,text,integer,integer)','EXECUTE') AS allowed"))[0].allowed,
    false,
  );
  assert.equal(
    (await read("SELECT has_function_privilege('anon','public.law_proceeding_link_create(uuid,uuid,smallint,text,text,text,text)','EXECUTE') AS allowed"))[0].allowed,
    false,
  );
  assert.equal(
    (await read("SELECT has_function_privilege('anon','public.law_chronology(uuid,uuid,text,date,date,text,integer,integer)','EXECUTE') AS allowed"))[0].allowed,
    false,
  );

  // Server-Selbsttest: echte RPCs, Rollback, unveränderte PARLIS-Daten.
  const countsBefore = (await read(
    `SELECT (SELECT count(*)::int FROM public.law_proceedings) AS links,
            (SELECT count(*)::int FROM public.law_proceeding_events) AS events,
            (SELECT count(*)::int FROM public.laws) AS laws`,
  ))[0];
  const selftest = (await read('SELECT public.law_proceedings_selftest($1::uuid) AS result', [officeA]))[0].result;
  assert.equal(selftest.ok, true, `Selbsttest: ${JSON.stringify(selftest)}`);
  assert.equal(selftest.mode, 'rollback');
  const countsAfter = (await read(
    `SELECT (SELECT count(*)::int FROM public.law_proceedings) AS links,
            (SELECT count(*)::int FROM public.law_proceeding_events) AS events,
            (SELECT count(*)::int FROM public.laws) AS laws`,
  ))[0];
  assert.deepEqual(countsAfter, countsBefore, 'Selbsttest rollt alle Prüfdaten zurück');
  assert.deepEqual(await parlisFingerprint(), parlisBefore, 'Selbsttest verändert PARLIS nicht');

  // Ein zweiter Mandant sieht den Selbsttest seines eigenen Büros.
  await actor(bob);
  const bobSelftest = (await read('SELECT public.law_proceedings_selftest($1::uuid) AS result', [officeB]))[0].result;
  assert.equal(bobSelftest.ok, true, `Selbsttest Büro B: ${JSON.stringify(bobSelftest)}`);

  await actor(clara);
  await rejectsWith(
    read('SELECT public.law_proceedings_selftest($1::uuid)', [officeA]),
    '42501', 'Inaktive Mitgliedschaft ohne Selbsttest',
  );

  assert.equal(bobLink.tenant_id, officeB);

  assert.equal(v2Link.relation_type, 'aenderungsantrag');
  console.log('Law proceedings passed: tenant RLS, composite FKs to laws and parlis_proceedings, permission-checked write RPCs, duplicate-safe relation types, revision checks, append-only history, archived laws keep links, unchanged PARLIS originals, single signatures and rollback selftests.');
} catch (error) {
  console.error(error.message, error.code ?? '', error.query ?? '', error.stack);
  process.exitCode = 1;
} finally {
  await db.close();
}
