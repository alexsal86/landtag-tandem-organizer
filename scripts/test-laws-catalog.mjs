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

  await db.exec(await readFile(new URL('../supabase/migrations/20261202100000_laws_catalog.sql', import.meta.url), 'utf8'));

  const columns = (await read(`
    SELECT column_name FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'laws'
  `)).map(row => row.column_name);
  for (const required of [
    'id', 'tenant_id', 'title', 'short_title', 'jurisdiction', 'official_url',
    'description', 'created_by', 'created_at', 'updated_at', 'archived_at',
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
  assert.equal(law.revision, 1);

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
  await rejectsWith(
    read('SELECT * FROM public.laws_update($1,$2,$3,$4,$5)', [law.id, law.revision, 'Fremd', 'LWG', 'land']),
    '42501', 'Mitglied ohne knowledge.manage',
  );
  await rejectsWith(
    read('SELECT * FROM public.laws_create($1,$2,$3,$4)', [officeA, 'Fremd', 'FREMD', 'land']),
    '42501', 'Anlage ohne knowledge.manage',
  );

  await actor(bob);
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
  law = (await read(
    'SELECT * FROM public.laws_update($1,$2,$3,$4,$5,$6,$7)',
    [law.id, law.revision, 'Landesgesetz neu', 'LWG', 'land', null, 'Neu'],
  ))[0];
  assert.equal(law.revision, 2);
  assert.equal(law.title, 'Landesgesetz neu');
  assert.equal(law.official_url, null);
  assert.equal(law.updated_by, alice);
  assert.equal(law.created_by, alice);

  await rejectsWith(
    read('SELECT * FROM public.laws_archive($1,$2)', [law.id, 1]),
    'PT409', 'Veraltete Revision beim Archivieren',
  );
  law = (await read('SELECT * FROM public.laws_archive($1,$2)', [law.id, law.revision]))[0];
  assert.ok(law.archived_at);
  assert.equal(law.archived_by, alice);
  assert.equal(law.revision, 3);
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
  law = (await read('SELECT * FROM public.laws_restore($1,$2)', [law.id, law.revision]))[0];
  assert.equal(law.archived_at, null);
  assert.equal(law.archived_by, null);
  assert.equal(law.revision, 4);
  await rejectsWith(
    read('SELECT * FROM public.laws_restore($1,$2)', [law.id, law.revision]),
    '22023', 'Aktiver Eintrag ist nicht wiederherstellbar',
  );

  law = (await read(
    'SELECT * FROM public.laws_update($1,$2,$3,$4,$5,$6,$7)',
    [law.id, law.revision, 'Nach Wiederherstellung', 'LWG', 'land', 'https://example.test/neu', ''],
  ))[0];
  assert.equal(law.revision, 5);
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

  console.log('Laws catalog passed: two-tenant RLS, grants, RPC identity, URL and field validation, duplicate protection, revisions, archive/restore and rollback selftest.');
} catch (error) {
  console.error(error.message, error.code ?? '', error.query ?? '', error.stack);
  process.exitCode = 1;
} finally {
  await db.close();
}
