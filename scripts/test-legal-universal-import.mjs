// Datenbankverhalten der universellen Importarchitektur in einer isolierten
// PGlite-Datenbank. Die Migrationen werden unverändert eingespielt; simuliert
// werden nur auth.uid(), auth.role(), Superadmins und der updated_at-Helfer.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '../tests/database/node_modules/@electric-sql/pglite/dist/index.js';

const db = new PGlite();
const editor = '11111111-1111-4111-8111-111111111111';
const reader = '22222222-2222-4222-8222-222222222222';

const read = async (sql, args = []) => (await db.query(sql, args)).rows;
const owner = () => db.exec('RESET ROLE');
const actor = async (user, role = 'authenticated') => {
  await owner();
  await db.query("SELECT set_config('test.actor',$1,false),set_config('test.role',$2,false)", [user ?? '', role]);
  await db.exec(`SET ROLE ${role}`);
};
const rejectsWith = (promise, code, label) =>
  assert.rejects(promise, error => error.code === code, `${label} (erwartet ${code})`);

const payloadFor = async (key, hash, text) =>
  (await read('SELECT public.legal_import_test_payload($1,$2,$3) AS p', [key, hash, text]))[0].p;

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

    CREATE TABLE public.superadmins (user_id uuid PRIMARY KEY);
    INSERT INTO public.superadmins VALUES ('${editor}');

    CREATE FUNCTION public.is_superadmin(p_user uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
      AS $$ SELECT EXISTS (SELECT 1 FROM public.superadmins WHERE user_id = p_user) $$;

    CREATE FUNCTION public.update_updated_at_column() RETURNS trigger LANGUAGE plpgsql
      AS $$ BEGIN NEW.updated_at = now(); RETURN NEW; END $$;
  `);

  for (const file of [
    '20261202810000_legal_corpus.sql',
    '20261202830000_legal_import.sql',
    '20261202870000_legal_universal_import.sql',
  ]) {
    await db.exec(await readFile(new URL(`../supabase/migrations/${file}`, import.meta.url), 'utf8'));
  }

  const actColumns = (await read(`
    SELECT column_name FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'legal_acts'
  `)).map(row => row.column_name);
  assert.ok(actColumns.includes('act_type'), 'legal_acts.act_type fehlt');
  assert.ok(actColumns.includes('language'), 'legal_acts.language fehlt');

  const sources = await read('SELECT source_key, status, usage_class FROM public.legal_sources ORDER BY source_key');
  assert.equal(sources.length, 8, 'Das Quellenregister enthält alle acht vorbereiteten Quellen');
  const byKey = Object.fromEntries(sources.map(row => [row.source_key, row]));
  assert.equal(byKey.gii.status, 'active');
  assert.equal(byKey.gii.usage_class, 'allowed');
  assert.equal(byKey['bw-landesrecht'].status, 'blocked');
  assert.equal(byKey['bw-landesrecht'].usage_class, 'permission_required');
  assert.equal(byKey['bw-gesetzblatt'].status, 'manual_only');
  assert.equal(byKey['eur-lex'].status, 'prepared');

  // Ein Änderungsgesetz ist nie vollständig; die Zuständigkeit international ist zulässig.
  const amendment = await payloadFor('intl/synthetisches-abkommen/2026', 'a'.repeat(64), 'Synthetischer Änderungstext.');
  amendment.act.jurisdiction = 'international';
  amendment.version.version_kind = 'amendment';
  amendment.version.completeness = 'partial';
  amendment.version.version_label = 'Synthetisches Änderungsgesetz';

  await owner();
  await rejectsWith(
    read('SELECT public.legal_import_validate_document($1::jsonb)', [{ ...amendment, version: { ...amendment.version, completeness: 'complete' } }]),
    '22023',
    'Änderungsgesetz mit completeness=complete wird abgewiesen',
  );

  await actor(editor);
  const preview = (await read(
    'SELECT public.legal_corpus_import($1::jsonb,$2,true,$3) AS result',
    [amendment, 'b'.repeat(64), 'universal-preview'],
  ))[0].result;
  assert.equal(preview.status, 'create');
  assert.equal(preview.applied, false);
  assert.equal(
    (await read("SELECT count(*)::int AS n FROM public.legal_acts WHERE canonical_key='intl/synthetisches-abkommen/2026'"))[0].n,
    0,
    'Dry Run schreibt keinen Rechtsakt',
  );

  const imported = (await read(
    'SELECT public.legal_corpus_import($1::jsonb,$2,false,$3) AS result',
    [amendment, 'b'.repeat(64), 'universal-import'],
  ))[0].result;
  assert.equal(imported.status, 'create');
  assert.equal(imported.applied, true);

  const act = (await read(
    'SELECT jurisdiction, act_type, language FROM public.legal_acts WHERE canonical_key=$1',
    ['intl/synthetisches-abkommen/2026'],
  ))[0];
  assert.equal(act.jurisdiction, 'international');

  const version = (await read(
    'SELECT version_kind, completeness, is_published FROM public.legal_act_versions WHERE act_id=$1',
    [imported.act.id],
  ))[0];
  assert.equal(version.version_kind, 'amendment');
  assert.equal(version.completeness, 'partial');
  assert.equal(version.is_published, false, 'Der Import veröffentlicht nichts');

  const amendmentConstraint = (await read(
    "SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE conname='legal_act_versions_amendment_completeness_check'",
  ))[0];
  assert.ok(amendmentConstraint, 'Die Datenbankprüfung für Änderungsgesetze fehlt');
  assert.match(amendmentConstraint.definition, /version_kind <> 'amendment'/);
  assert.match(amendmentConstraint.definition, /completeness <> 'complete'/);

  const classified = (await read("SELECT public.legal_act_classify($1,'staatsvertrag','en') AS result", [
    'intl/synthetisches-abkommen/2026',
  ]))[0].result;
  assert.equal(classified.act_type, 'staatsvertrag');
  assert.equal(classified.language, 'en');
  await rejectsWith(
    read("SELECT public.legal_act_classify($1,'erfunden','de')", ['intl/synthetisches-abkommen/2026']),
    '22023',
    'Unbekannte Rechtsaktart wird abgewiesen',
  );
  await rejectsWith(
    read("SELECT public.legal_act_classify($1,'gesetz','DE')", ['intl/synthetisches-abkommen/2026']),
    '22023',
    'Ungültige Sprachangabe wird abgewiesen',
  );
  await rejectsWith(
    read("SELECT public.legal_act_classify('gibt/es/nicht','gesetz')"),
    'P0002',
    'Unbekannter Rechtsakt wird abgewiesen',
  );

  const record = (status, hash) =>
    read(
      'SELECT public.legal_source_document_record($1,$2,$3,$4,$5,$6,$7,$8) AS result',
      [
        'gii',
        'TestG',
        'https://www.gesetze-im-internet.de/testg/xml.zip',
        'https://www.gesetze-im-internet.de/testg/xml.zip',
        hash,
        'etag-1',
        'Wed, 02 Dec 2026 10:00:00 GMT',
        status,
      ],
    );

  const first = (await record('ok', 'd'.repeat(64)))[0].result;
  assert.equal(first.changed, true);
  assert.equal(first.fetch_status, 'ok');
  const unchanged = (await record('unchanged', 'd'.repeat(64)))[0].result;
  assert.equal(unchanged.changed, false, 'Gleiche Prüfsumme gilt als unverändert');
  const changed = (await record('changed', 'e'.repeat(64)))[0].result;
  assert.equal(changed.changed, true, 'Neue Prüfsumme gilt als Änderung');
  assert.equal(
    (await read("SELECT count(*)::int AS n FROM public.legal_source_documents WHERE source_key='gii'"))[0].n,
    1,
    'Der Abrufzustand wird je Quelldokument fortgeschrieben',
  );
  await rejectsWith(record('ok', 'kein-hash'), '22023', 'Ungültige Prüfsumme wird abgewiesen');
  await rejectsWith(record('erfunden', 'f'.repeat(64)), '22023', 'Unbekannter Abrufstatus wird abgewiesen');

  await actor(reader);
  await rejectsWith(
    read("SELECT public.legal_source_document_record('gii','TestG',null,null,null,null,null,'ok')"),
    '42501',
    'Nicht-Superadmin darf den Abrufzustand nicht schreiben',
  );
  assert.ok((await read('SELECT * FROM public.legal_sources')).length === 8, 'Angemeldete Personen lesen das Quellenregister');

  await actor(null, 'anon');
  await rejectsWith(read('SELECT * FROM public.legal_sources'), '42501', 'Anon liest das Quellenregister nicht');

  await owner();
  assert.equal(
    (await read("SELECT count(*)::int AS n FROM public.legal_act_versions WHERE version_kind='amendment'"))[0].n,
    1,
  );

  console.log(
    'Legal universal import passed: Schemaerweiterung, Quellenregister, international/amendment, Änderungsgesetz ohne Vollständigkeit, Dry Run, transaktionaler Import, Klassifikation und Abrufzustand.',
  );
} catch (error) {
  console.error(error.message, error.code ?? '', error.query ?? '', error.stack);
  process.exitCode = 1;
} finally {
  await db.close();
}
