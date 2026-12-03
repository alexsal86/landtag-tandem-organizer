// Real PostgreSQL policies, constraints and functions in an isolated PGlite database.
// No live data is used. The migration is applied unchanged; only its auth and
// permission prerequisites are simulated.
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
const actA = '77777777-7777-4777-8777-777777777777';
const actB = '88888888-8888-4888-8888-888888888888';

const read = async (sql, args = []) => (await db.query(sql, args)).rows;
const owner = () => db.exec('RESET ROLE');
const actor = async (user, role = 'authenticated') => {
  await owner();
  await db.query("SELECT set_config('test.actor',$1,false),set_config('test.role',$2,false)", [user ?? '', role]);
  await db.exec(`SET ROLE ${role}`);
};
const rejectsWith = (promise, code, label) =>
  assert.rejects(promise, error => error.code === code, `${label} (erwartet ${code})`);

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

    INSERT INTO public.tenants VALUES ('${officeA}'), ('${officeB}');
    INSERT INTO public.user_tenant_memberships VALUES
      ('${officeA}', '${alice}', 'bueroleitung', true),
      ('${officeB}', '${bob}', 'mitarbeiter', true),
      ('${officeA}', '${clara}', 'mitarbeiter', true),
      ('${officeA}', '${inactive}', 'mitarbeiter', false);
    INSERT INTO public.action_permissions VALUES
      ('${officeA}', 'knowledge.manage', ARRAY['abgeordneter','bueroleitung']::public.app_role[]),
      ('${officeB}', 'knowledge.manage', ARRAY['mitarbeiter']::public.app_role[]);
  `);

  await db.exec(await readFile(new URL('../supabase/migrations/20261202360000_laws_catalog.sql', import.meta.url), 'utf8'));

  // Der zentrale Bestand wird für die Verknüpfungsprüfung minimal nachgebildet.
  // Die echte Migration 20261202500000 besitzt zusätzliche Tabellen und
  // Trigger, die für diese Katalogprüfung nicht benötigt werden.
  await db.exec(`
    CREATE TABLE public.legal_acts (
      id uuid PRIMARY KEY,
      jurisdiction text NOT NULL,
      canonical_key text NOT NULL UNIQUE,
      title text NOT NULL,
      short_title text NOT NULL,
      official_abbreviation text,
      official_reference text,
      source_url text,
      description text NOT NULL DEFAULT '',
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      revision integer NOT NULL DEFAULT 1
    );
    CREATE TABLE public.legal_act_versions (
      id uuid PRIMARY KEY,
      act_id uuid NOT NULL REFERENCES public.legal_acts(id),
      is_published boolean NOT NULL DEFAULT false
    );
    CREATE TABLE public.knowledge_questions (
      id uuid PRIMARY KEY,
      tenant_id uuid NOT NULL,
      answered_at timestamptz,
      archived_at timestamptz
    );
    CREATE TABLE public.knowledge_law_links (
      tenant_id uuid NOT NULL,
      law_id uuid NOT NULL,
      question_id uuid NOT NULL
    );
    INSERT INTO public.legal_acts(id,jurisdiction,canonical_key,title,short_title,official_abbreviation,official_reference,source_url) VALUES
      ('${actA}','land','de-bw/landesbauordnung','Landesbauordnung','LBO','LBauO','GBl. 2026, S. 1','https://example.test/lbauo'),
      ('${actB}','bund','de/bauGB','Baugesetzbuch','BauGB','BauGB','BGBl. 2026 I Nr. 1','https://example.test/baugb');
    INSERT INTO public.legal_act_versions(id,act_id,is_published) VALUES
      ('99999999-9999-4999-8999-999999999991','${actA}',true),
      ('99999999-9999-4999-8999-999999999992','${actB}',true);
    GRANT SELECT ON public.legal_acts, public.legal_act_versions TO authenticated;
    GRANT SELECT ON public.knowledge_questions, public.knowledge_law_links TO authenticated;
  `);
  await db.exec(await readFile(new URL('../supabase/migrations/20261202840000_laws_legal_act_link.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261202890000_law_catalog_central.sql', import.meta.url), 'utf8'));

  const columns = (await read(`
    SELECT column_name FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'laws'
  `)).map(row => row.column_name);
  for (const required of [
    'id', 'tenant_id', 'title', 'short_title', 'jurisdiction', 'official_url',
    'description', 'created_by', 'created_at', 'updated_at', 'archived_at',
    'legal_act_id',
  ]) {
    assert.ok(columns.includes(required), `Pflichtspalte fehlt: ${required}`);
  }

  await actor(alice);
  let law = (await read(
    'SELECT * FROM public.laws_create($1,$2,$3,$4,$5,$6)',
    [officeA, '  Landesgesetz  ', '  LWG  ', 'land', '  https://example.test/lwg  ', '  Beschreibung  '],
  ))[0];
  assert.equal(law.title, 'Landesgesetz');
  assert.equal(law.short_title, 'LWG');
  assert.equal(law.jurisdiction, 'land');
  assert.equal(law.official_url, 'https://example.test/lwg');
  assert.equal(law.description, 'Beschreibung');
  assert.equal(law.created_by, alice, 'Identität kommt aus der Sitzung');
  assert.equal(law.updated_by, alice);
  assert.equal(law.archived_at, null);
  assert.equal(law.legal_act_id, null, 'Bestehende Gesetze bleiben ohne zentrale Zuordnung zulässig');
  assert.equal(law.revision, 1);

  law = (await read(
    'SELECT * FROM public.laws_update_linked($1,$2,$3,$4,$5,$6,$7,$8)',
    [law.id, law.revision, 'Landesgesetz', 'LWG', 'land', 'https://example.test/lwg', 'Beschreibung', actA],
  ))[0];
  assert.equal(law.legal_act_id, actA, 'Öffentliche Rechtsvorschrift wird gespeichert');
  assert.equal(law.revision, 3, 'Feldänderung und Zuordnung erhöhen die Revision');
  const linkedEvent = (await read(
    'SELECT action,previous_legal_act_id,legal_act_id FROM public.law_legal_act_link_events WHERE law_id=$1 ORDER BY changed_at,id',
    [law.id],
  ))[0];
  assert.equal(linkedEvent.action, 'linked');
  assert.equal(linkedEvent.previous_legal_act_id, null);
  assert.equal(linkedEvent.legal_act_id, actA);

  await rejectsWith(
    read('SELECT * FROM public.laws_create_linked($1,$2,$3,$4,$5,$6,$7)', [officeA, 'Doppelte Zuordnung', 'DOPPEL', 'land', null, '', actA]),
    '23505', 'Dieselbe öffentliche Vorschrift ist je Mandant nur einmal zuordenbar',
  );
  assert.equal(
    (await read("SELECT count(*)::int AS n FROM public.laws WHERE tenant_id=$1 AND short_title='DOPPEL'", [officeA]))[0].n,
    0,
    'Fehlgeschlagene Zuordnung rollt die Gesetzesanlage zurück',
  );

  const beforePlainUpdateEvents = (await read(
    'SELECT count(*)::int AS n FROM public.law_legal_act_link_events WHERE law_id=$1',
    [law.id],
  ))[0].n;
  law = (await read(
    'SELECT * FROM public.laws_update($1,$2,$3,$4,$5,$6,$7)',
    [law.id, law.revision, 'Landesgesetz Feldupdate', 'LWG', 'land', 'https://example.test/lwg', 'Beschreibung'],
  ))[0];
  assert.equal(law.legal_act_id, actA, 'Bestehende laws_update-Aufrufe erhalten die Zuordnung');
  assert.equal(
    (await read('SELECT count(*)::int AS n FROM public.law_legal_act_link_events WHERE law_id=$1', [law.id]))[0].n,
    beforePlainUpdateEvents,
    'Reine Feldänderungen erzeugen kein Zuordnungsereignis',
  );

  const search = (await read(
    "SELECT * FROM public.laws_legal_act_search($1,'Bau',10)",
    [officeA],
  ))[0];
  const searchItems = Array.isArray(search.items) ? search.items : [];
  const foundAct = searchItems.find(item => item.id === actA);
  assert.ok(foundAct, 'Suche findet die öffentliche Vorschrift über den Titel');
  assert.equal(foundAct.linked_law_id, law.id);
  assert.equal(foundAct.linked_law_title, 'Landesgesetz Feldupdate');

  for (const query of ['LBauO', 'Baden-Württemberg']) {
    const result = (await read(
      'SELECT * FROM public.laws_legal_act_search($1,$2,10)',
      [officeA, query],
    ))[0];
    assert.ok(
      (Array.isArray(result.items) ? result.items : []).some(item => item.id === actA),
      `Suche findet die Vorschrift über ${query}`,
    );
  }

  law = (await read(
    'SELECT * FROM public.laws_update_linked($1,$2,$3,$4,$5,$6,$7,$8)',
    [law.id, law.revision, 'Landesgesetz Feldupdate', 'LWG', 'land', 'https://example.test/lwg', 'Beschreibung', actB],
  ))[0];
  assert.equal(law.legal_act_id, actB);
  law = (await read(
    'SELECT * FROM public.laws_update_linked($1,$2,$3,$4,$5,$6,$7,$8)',
    [law.id, law.revision, 'Landesgesetz Feldupdate', 'LWG', 'land', 'https://example.test/lwg', 'Beschreibung', null],
  ))[0];
  assert.equal(law.legal_act_id, null, 'Zuordnung kann ausdrücklich entfernt werden');
  const linkActions = (await read(
    'SELECT action FROM public.law_legal_act_link_events WHERE law_id=$1 ORDER BY changed_at,id',
    [law.id],
  )).map(row => row.action);
  assert.deepEqual(linkActions, ['linked', 'changed', 'unlinked']);

  await rejectsWith(
    read("INSERT INTO public.law_legal_act_link_events(tenant_id,law_id,action) VALUES($1,$2,'linked')", [officeA, law.id]),
    '42501', 'Direkte Zuordnungsprotokolle sind für authenticated gesperrt',
  );

  await rejectsWith(
    read('SELECT * FROM public.laws_create($1,$2,$3,$4)', [officeA, 'Doppelt', '  lwg  ', 'land']),
    '23505', 'Duplikat mit Leerzeichen und anderer Schreibweise',
  );
  await rejectsWith(
    read('SELECT * FROM public.laws_create($1,$2,$3,$4)', [officeA, 'Doppelt', 'LWG', 'land']),
    '23505', 'Duplikat derselben Kurzbezeichnung',
  );
  for (const [label, url] of [
    ['javascript', 'javascript:alert(1)'],
    ['data', 'data:text/html,test'],
    ['ftp', 'ftp://example.test/gesetz'],
    ['Leerzeichen', 'https://exa mple.test/gesetz'],
    ['zu lang', `https://example.test/${'a'.repeat(2048)}`],
  ]) {
    await rejectsWith(
      read('SELECT * FROM public.laws_create($1,$2,$3,$4,$5)', [officeA, `URL ${label}`, `URL-${label}`, 'land', url]),
      '22023', `URL-Prüfung: ${label}`,
    );
  }
  await rejectsWith(
    read('SELECT * FROM public.laws_create($1,$2,$3,$4)', [officeA, '   ', 'LEER', 'land']),
    '22023', 'Leerer Titel',
  );
  await rejectsWith(
    read('SELECT * FROM public.laws_create($1,$2,$3,$4)', [officeA, 'Titel', 'XYZ', 'welt']),
    '22023', 'Ungültige Zuständigkeit',
  );
  await rejectsWith(
    read('SELECT * FROM public.laws_create($1,$2,$3,$4,$5,$6)', [officeA, 'Titel', 'LANG', 'land', null, 'x'.repeat(2001)]),
    '22023', 'Zu lange Beschreibung',
  );
  await rejectsWith(
    read('SELECT * FROM public.laws_create($1,$2,$3,$4)', [officeA, 'Titel', 'x'.repeat(121), 'land']),
    '22023', 'Zu lange Kurzbezeichnung',
  );

  await rejectsWith(
    read('SELECT * FROM public.laws_update($1,$2,$3,$4,$5,$6,$7)',
      [law.id, 99, 'Veraltet', 'LWG', 'land', null, '']),
    'PT409', 'Veraltete Katalogrevision',
  );

  await actor(clara);
  assert.equal(
    (await read('SELECT * FROM public.law_legal_act_link_events')).length,
    0,
    'Mitglieder ohne Pflegerecht lesen das Zuordnungsprotokoll nicht',
  );
  const claraSearch = (await read('SELECT * FROM public.laws_legal_act_search($1,$2,10)', [officeA, 'Landesbauordnung']))[0];
  assert.ok(
    (Array.isArray(claraSearch.items) ? claraSearch.items : []).some(item => item.id === actA),
    'Mitglieder ohne Pflegerecht dürfen die öffentliche Auswahl durchsuchen',
  );
  await rejectsWith(
    read('SELECT * FROM public.laws_update_linked($1,$2,$3,$4,$5,$6,$7,$8)', [law.id, law.revision, 'Fremd', 'LWG', 'land', null, '', actA]),
    '42501', 'Mitglied ohne knowledge.manage darf nicht verknüpfen',
  );
  await rejectsWith(
    read('SELECT * FROM public.laws_update($1,$2,$3,$4,$5)', [law.id, law.revision, 'Fremd', 'LWG', 'land']),
    '42501', 'Mitglied ohne knowledge.manage',
  );
  await rejectsWith(
    read('SELECT * FROM public.laws_create($1,$2,$3,$4)', [officeA, 'Fremd', 'FREMD', 'land']),
    '42501', 'Anlage ohne knowledge.manage',
  );

  await actor(bob);
  const bobSearch = (await read('SELECT * FROM public.laws_legal_act_search($1,$2,10)', [officeB, 'Landesbauordnung']))[0];
  const bobAct = (Array.isArray(bobSearch.items) ? bobSearch.items : []).find(item => item.id === actA);
  assert.ok(bobAct, 'Der öffentliche Bestand ist auch für andere Mandanten sichtbar');
  assert.equal(bobAct.linked_law_id, null, 'Die Zuordnung eines fremden Mandanten wird nicht offengelegt');
  await rejectsWith(
    read('SELECT * FROM public.laws_legal_act_search($1,$2,10)', [officeA, 'Bau']),
    '42501', 'Fremder Mandant darf die Auswahl nicht im Namen von A abfragen',
  );
  assert.equal((await read('SELECT * FROM public.laws WHERE id=$1', [law.id])).length, 0, 'Fremder Mandant liest nicht');
  await rejectsWith(
    read('SELECT * FROM public.laws_update($1,$2,$3,$4,$5)', [law.id, law.revision, 'Fremd', 'LWG', 'land']),
    '42501', 'Fremder Mandant ändert nicht',
  );
  await rejectsWith(
    read('SELECT * FROM public.laws_archive($1,$2)', [law.id, law.revision]),
    '42501', 'Fremder Mandant archiviert nicht',
  );

  await actor(alice);
  const revisionBeforeFinalUpdate = law.revision;
  law = (await read(
    'SELECT * FROM public.laws_update($1,$2,$3,$4,$5,$6,$7)',
    [law.id, law.revision, 'Landesgesetz neu', 'LWG', 'land', null, 'Neu'],
  ))[0];
  assert.equal(law.revision, revisionBeforeFinalUpdate + 1);
  assert.equal(law.title, 'Landesgesetz neu');
  assert.equal(law.official_url, null);
  assert.equal(law.updated_by, alice);
  assert.equal(law.created_by, alice);

  await rejectsWith(
    read('SELECT * FROM public.laws_archive($1,$2)', [law.id, 1]),
    'PT409', 'Veraltete Revision beim Archivieren',
  );
  const revisionBeforeArchive = law.revision;
  law = (await read('SELECT * FROM public.laws_archive($1,$2)', [law.id, law.revision]))[0];
  assert.ok(law.archived_at);
  assert.equal(law.archived_by, alice);
  assert.equal(law.revision, revisionBeforeArchive + 1);
  assert.equal((await read('SELECT * FROM public.laws WHERE id=$1', [law.id])).length, 1, 'Archivierte Einträge bleiben lesbar');

  await rejectsWith(
    read('SELECT * FROM public.laws_archive($1,$2)', [law.id, law.revision]),
    '22023', 'Doppeltes Archivieren',
  );
  await rejectsWith(
    read('SELECT * FROM public.laws_update($1,$2,$3,$4,$5)', [law.id, law.revision, 'Archiviert', 'LWG', 'land']),
    '22023', 'Archivierter Eintrag ist nicht änderbar',
  );

  const second = (await read(
    'SELECT * FROM public.laws_create($1,$2,$3,$4)',
    [officeA, 'Zweiter Eintrag', 'LWG', 'bund'],
  ))[0];
  assert.notEqual(second.id, law.id, 'Archivierter Eintrag blockiert die Kurzbezeichnung nicht');

  await rejectsWith(
    read('SELECT * FROM public.laws_restore($1,$2)', [law.id, law.revision]),
    '23505', 'Wiederherstellung bei belegter Kurzbezeichnung',
  );
  const stillArchived = (await read('SELECT archived_at FROM public.laws WHERE id=$1', [law.id]))[0];
  assert.ok(stillArchived.archived_at, 'Kollision lässt den Eintrag archiviert');

  await read('SELECT * FROM public.laws_archive($1,$2)', [second.id, second.revision]);
  const revisionBeforeRestore = law.revision;
  law = (await read('SELECT * FROM public.laws_restore($1,$2)', [law.id, law.revision]))[0];
  assert.equal(law.archived_at, null);
  assert.equal(law.archived_by, null);
  assert.equal(law.revision, revisionBeforeRestore + 1);
  await rejectsWith(
    read('SELECT * FROM public.laws_restore($1,$2)', [law.id, law.revision]),
    '22023', 'Aktiver Eintrag ist nicht wiederherstellbar',
  );

  const revisionBeforeRestoredUpdate = law.revision;
  law = (await read(
    'SELECT * FROM public.laws_update($1,$2,$3,$4,$5,$6,$7)',
    [law.id, law.revision, 'Nach Wiederherstellung', 'LWG', 'land', 'https://example.test/neu', ''],
  ))[0];
  assert.equal(law.revision, revisionBeforeRestoredUpdate + 1);
  assert.equal(law.official_url, 'https://example.test/neu');

  await actor(alice);
  await rejectsWith(
    read("INSERT INTO public.laws(tenant_id,title,short_title,jurisdiction,created_by,updated_by) VALUES($1,'Direkt','DIREKT','land',$2,$2)", [officeA, alice]),
    '42501', 'Direkter Insert für authenticated',
  );
  await rejectsWith(
    read("UPDATE public.laws SET title='Direkt' WHERE id=$1", [law.id]),
    '42501', 'Direktes Update für authenticated',
  );
  await rejectsWith(
    read('DELETE FROM public.laws WHERE id=$1', [law.id]),
    '42501', 'Direktes Delete für authenticated',
  );

  await actor(bob);
  const bobLaw = (await read(
    'SELECT * FROM public.laws_create($1,$2,$3,$4,$5)',
    [officeB, 'Bauordnung', 'BAU', 'kommune', 'https://example.test/bau'],
  ))[0];
  assert.equal(bobLaw.created_by, bob);
  const bobRows = await read('SELECT id,tenant_id FROM public.laws ORDER BY id');
  assert.ok(bobRows.length >= 1);
  assert.ok(bobRows.every(row => row.tenant_id === officeB), 'Bob sieht nur sein Büro');
  await rejectsWith(
    read('SELECT * FROM public.laws_update($1,$2,$3,$4,$5)', [law.id, law.revision, 'Fremd', 'LWG', 'land']),
    '42501', 'Bob ändert keinen Eintrag aus A',
  );

  await actor(alice);
  const aliceRows = await read('SELECT id,tenant_id FROM public.laws ORDER BY id');
  assert.ok(aliceRows.length >= 1);
  assert.ok(aliceRows.every(row => row.tenant_id === officeA), 'Alice sieht nur ihr Büro');
  assert.ok(!aliceRows.some(row => row.id === bobLaw.id), 'B-Eintrag bleibt in A unsichtbar');
  await rejectsWith(
    read('SELECT * FROM public.laws_update($1,$2,$3,$4,$5)', [bobLaw.id, bobLaw.revision, 'Fremd', 'BAU', 'kommune']),
    '42501', 'Alice ändert keinen Eintrag aus B',
  );

  await actor(inactive);
  assert.equal((await read('SELECT * FROM public.laws')).length, 0, 'Inaktive Mitgliedschaft liest nicht');
  await rejectsWith(
    read('SELECT * FROM public.laws_legal_act_search($1,$2,10)', [officeA, 'Bau']),
    '42501', 'Inaktive Mitgliedschaft darf die öffentliche Auswahl nicht abfragen',
  );
  await rejectsWith(
    read('SELECT * FROM public.laws_create($1,$2,$3,$4)', [officeA, 'Inaktiv', 'INAKTIV', 'land']),
    '42501', 'Inaktive Mitgliedschaft schreibt nicht',
  );

  await actor(null, 'anon');
  await rejectsWith(read('SELECT * FROM public.laws'), '42501', 'Anon hat keinen Tabellenzugriff');

  await owner();
  await rejectsWith(
    read("INSERT INTO public.laws(tenant_id,title,short_title,jurisdiction,official_url,created_by,updated_by) VALUES($1,'Unsafe','UNSAFE','land','javascript:alert(1)',$2,$2)", [officeA, alice]),
    '23514', 'URL-Constraint greift auch für service_role',
  );
  await rejectsWith(
    read("INSERT INTO public.laws(tenant_id,title,short_title,jurisdiction,created_by,updated_by) VALUES($1,'Doppelt','lwg','land',$2,$2)", [officeA, alice]),
    '23505', 'Unique-Index greift auch für service_role',
  );
  await rejectsWith(
    read("INSERT INTO public.laws(tenant_id,title,short_title,jurisdiction,created_by,updated_by) VALUES($1,' Unbereinigt ','UNTRIMMED','land',$2,$2)", [officeA, alice]),
    '23514', 'Titel-Constraint verlangt getrimmte Werte',
  );
  await rejectsWith(
    read("UPDATE public.laws SET official_url='ftp://example.test' WHERE id=$1", [law.id]),
    '23514', 'URL-Constraint greift bei direkter Änderung',
  );

  await actor(alice);
  const before = (await read('SELECT count(*)::int AS n FROM public.laws WHERE tenant_id=$1', [officeA]))[0].n;
  const selftest = (await read('SELECT public.laws_selftest($1) AS result', [officeA]))[0].result;
  assert.equal(selftest.ok, true, JSON.stringify(selftest));
  assert.equal(selftest.mode, 'rollback');
  assert.equal(selftest.checks.direct_writes_revoked, true);
  assert.equal(selftest.checks.duplicate_blocked, true);
  assert.equal(selftest.checks.restore_collision_blocked, true);
  const after = (await read('SELECT count(*)::int AS n FROM public.laws WHERE tenant_id=$1', [officeA]))[0].n;
  assert.equal(after, before, 'Server-Selbsttest rollt alle Katalogzeilen zurück');

  await actor(clara);
  const skipped = (await read('SELECT public.laws_selftest($1) AS result', [officeA]))[0].result;
  assert.equal(skipped.ok, true);
  assert.ok(skipped.skipped, 'Ohne knowledge.manage wird der Schreibtest klar übersprungen');

  await actor(bob);
  const bobSelftest = (await read('SELECT public.laws_selftest($1) AS result', [officeB]))[0].result;
  assert.equal(bobSelftest.ok, true, JSON.stringify(bobSelftest));

  await actor(alice);
  const centralA = (await read("SELECT * FROM public.laws_list($1,'','all',50,0,'central')", [officeA]))[0];
  const centralAItems = Array.isArray(centralA.items) ? centralA.items : [];
  assert.ok(centralAItems.some(item => item.id === actA && item.catalog_kind === 'central'), 'Zentrale Vorschrift A erscheint ohne lokale Kopie');
  assert.ok(centralAItems.some(item => item.id === actB && item.catalog_kind === 'central'), 'Zentrale Vorschrift B erscheint ohne lokale Kopie');
  assert.equal((await read('SELECT count(*)::int AS n FROM public.laws WHERE tenant_id=$1 AND legal_act_id=$2', [officeA, actA]))[0].n, 0, 'Die zentrale Anzeige legt keine laws-Kopie an');

  const tenantOnly = (await read("SELECT * FROM public.laws_list($1,'','all',50,0,'tenant')", [officeA]))[0];
  assert.equal((Array.isArray(tenantOnly.items) ? tenantOnly.items : []).filter(item => item.catalog_kind === 'central').length, 0, 'Der lokale Bereich enthält keine zentralen Treffer');

  const abbreviation = (await read("SELECT * FROM public.laws_list($1,'LBauO','all',50,0,'central')", [officeA]))[0];
  assert.ok((Array.isArray(abbreviation.items) ? abbreviation.items : []).some(item => item.id === actA), 'Die zentrale Suche findet die amtliche Abkürzung');

  assert.equal((await read("SELECT total_count FROM public.laws_list($1,'','archived',50,0,'central')", [officeA]))[0].total_count, 0, 'Archivfilter liefert keine zentralen Treffer');

  await rejectsWith(
    read("SELECT * FROM public.laws_list($1,'','all',50,0,'unbekannt')", [officeA]),
    '22023',
    'Ungültiger Katalogbereich wird abgewiesen',
  );

  await read('SELECT public.law_catalog_pin_set($1,NULL,$2,true)', [officeA, actA]);
  const pinned = (await read("SELECT * FROM public.laws_list($1,'','all',50,0,'pinned')", [officeA]))[0];
  const pinnedItems = Array.isArray(pinned.items) ? pinned.items : [];
  assert.equal(pinnedItems.length, 1);
  assert.equal(pinnedItems[0].id, actA);
  assert.equal(pinnedItems[0].pinned, true);
  const allPinned = (await read("SELECT * FROM public.laws_list($1,'','all',50,0,'all')", [officeA]))[0];
  assert.equal((Array.isArray(allPinned.items) ? allPinned.items : [])[0].id, actA, 'Angepinntes steht oben');

  await actor(clara);
  const claraPinned = (await read("SELECT * FROM public.laws_list($1,'','all',50,0,'pinned')", [officeA]))[0];
  assert.equal((Array.isArray(claraPinned.items) ? claraPinned.items : []).length, 0, 'Anpinnen ist persönlich und nicht mandantenweit');

  await actor(alice);
  await read('SELECT public.law_catalog_pin_set($1,NULL,$2,false)', [officeA, actA]);
  const unpinned = (await read("SELECT * FROM public.laws_list($1,'','all',50,0,'pinned')", [officeA]))[0];
  assert.equal((Array.isArray(unpinned.items) ? unpinned.items : []).length, 0, 'Lösen entfernt die Markierung');

  const centralSelftest = (await read('SELECT public.law_catalog_central_selftest($1) AS result', [officeA]))[0].result;
  assert.equal(centralSelftest.ok, true, JSON.stringify(centralSelftest));

  await actor(bob);
  const bobCentral = (await read("SELECT * FROM public.laws_list($1,'','all',50,0,'central')", [officeB]))[0];
  assert.ok((Array.isArray(bobCentral.items) ? bobCentral.items : []).some(item => item.id === actA), 'Zentrale Vorschriften erscheinen in jedem Mandanten');

  console.log('Laws catalog passed: two-tenant RLS, grants, RPC identity, URL and field validation, duplicate protection, revisions, archive/restore, optional central legal-act link, automatic central catalog visibility without copies, personal pins, search, audit trail and rollback selftest.');
} catch (error) {
  console.error(error.message, error.code ?? '', error.query ?? '', error.stack);
  process.exitCode = 1;
} finally {
  await db.close();
}
