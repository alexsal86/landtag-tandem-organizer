// Real PostgreSQL behaviour for the global legal corpus in an isolated PGlite database.
// The migrations are applied unchanged; only auth, superadmin lookup and the
// shared updated_at helper are simulated.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '../tests/database/node_modules/@electric-sql/pglite/dist/index.js';
import { pgcrypto } from '../tests/database/node_modules/@electric-sql/pglite/dist/contrib/pgcrypto.js';

const db = new PGlite({ extensions: { pgcrypto } });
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
const dateOnly = value => typeof value === 'string' ? value.slice(0, 10) : value.toISOString().slice(0, 10);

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

  await db.exec('CREATE EXTENSION pgcrypto;');
  await db.exec(await readFile(new URL('../supabase/migrations/20261202810000_legal_corpus.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261202830000_legal_import.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261202820000_legal_corpus_selftest.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261202910000_legal_editing.sql', import.meta.url), 'utf8'));

  const requiredColumns = {
    legal_acts: ['id', 'jurisdiction', 'canonical_key', 'title', 'short_title', 'created_at', 'updated_at'],
    legal_act_versions: [
      'id', 'act_id', 'version_kind', 'version_label', 'status', 'completeness',
      'valid_from', 'valid_to', 'validity', 'promulgated_on', 'source_key',
      'verification_status', 'content_hash', 'provenance', 'is_published',
      'published_at', 'imported_at',
    ],
    legal_provisions: ['id', 'act_id', 'canonical_key', 'provision_type'],
    legal_provision_versions: [
      'id', 'act_id', 'act_version_id', 'provision_id', 'parent_provision_id',
      'label', 'text_content', 'sort_order', 'status', 'change_type',
      'valid_from', 'valid_to', 'validity', 'source_key', 'verification_status',
      'content_hash', 'provenance',
    ],
  };
  for (const [table, required] of Object.entries(requiredColumns)) {
    const columns = (await read(`
      SELECT column_name FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = $1
    `, [table])).map(row => row.column_name);
    for (const column of required) {
      assert.ok(columns.includes(column), `Pflichtspalte fehlt: ${table}.${column}`);
    }
    assert.ok(!columns.includes('tenant_id'), `${table} darf keine tenant_id haben`);
  }

  await actor(reader);
  assert.equal((await read('SELECT * FROM public.legal_acts')).length, 0, 'Angemeldete Person liest den globalen Bestand');
  await rejectsWith(
    read("INSERT INTO public.legal_acts(jurisdiction,canonical_key,title,short_title) VALUES('land','x','Titel','Titel')"),
    '42501', 'Direkter Insert für authenticated',
  );
  await rejectsWith(
    read('SELECT * FROM public.legal_act_create($1,$2,$3,$4)', ['land', 'test/reader', 'Titel', 'Titel']),
    '42501', 'RPC-Schreibzugriff für normales Mitglied',
  );
  await rejectsWith(
    read('SELECT public.legal_corpus_import($1::jsonb,$2,true,$3)', [{}, 'a'.repeat(64), 'reader-import-key']),
    '42501', 'Import für normales Mitglied',
  );
  assert.equal((await read('SELECT public.legal_corpus_can_write() AS allowed'))[0].allowed, false);

  await actor(editor);
  assert.equal((await read('SELECT public.legal_corpus_can_write() AS allowed'))[0].allowed, true);

  const act = (await read(
    'SELECT * FROM public.legal_act_create($1,$2,$3,$4,$5,$6,$7,$8,$9)',
    ['land', 'de-bw/selftest-gesetz/2026', '  Selbsttestgesetz  ', '  STG  ', 'STG', '100', 'GBl. 2025, 148', 'https://example.test/stg', '  Testbeschreibung  '],
  ))[0];
  assert.equal(act.title, 'Selbsttestgesetz');
  assert.equal(act.canonical_key, 'de-bw/selftest-gesetz/2026');
  assert.equal(act.description, 'Testbeschreibung');
  assert.equal(act.created_by, editor);
  assert.equal(act.updated_by, editor);
  assert.equal(act.revision, 1);
  await rejectsWith(
    read('SELECT * FROM public.legal_act_create($1,$2,$3,$4)', ['land', 'de-bw/selftest-gesetz/2026', 'Doppelt', 'DOPPELT']),
    '23505', 'Doppelter kanonischer Schlüssel',
  );

  const version = (await read(
    'SELECT * FROM public.legal_act_version_create($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)',
    [
      act.id, 'consolidated', 'Gesamtausgabe 2026', '2026-01-01', '2026-12-31', '2025-12-19',
      'GBl. 2025, 148', 'selftest', 'https://example.test/stg/2026', 'doc-2026',
      '2026-01-02T00:00:00Z', 'verified', 'partial', 'in_force', 'a'.repeat(64),
      { fixture: 'legal-corpus' }, 'Testfassung',
    ],
  ))[0];
  assert.equal(version.status, 'in_force');
  assert.equal(version.completeness, 'partial');
  assert.equal(version.verification_status, 'verified');
  assert.equal(version.verified_by, editor);
  assert.equal(version.published_at, null);
  assert.equal(version.validity, '[2026-01-01,2026-12-31)');
  assert.equal(dateOnly(version.promulgated_on), '2025-12-19');
  assert.equal(version.imported_at instanceof Date, true);

  const future = (await read(
    'SELECT * FROM public.legal_act_version_create($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)',
    [
      act.id, 'consolidated', 'Gesamtausgabe 2027', '2027-01-01', null, null, null,
      'selftest', null, null, null, 'unverified', 'partial', 'future', 'b'.repeat(64),
      {}, null,
    ],
  ))[0];
  assert.equal(future.status, 'future');
  assert.equal(future.validity, '[2027-01-01,)');

  const official = (await read(
    'SELECT * FROM public.legal_act_version_create($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)',
    [
      act.id, 'official_promulgation', 'Verkündete Zukunftsfassung', '2027-06-01', null, '2025-12-19',
      'GBl. 2025, 148', 'selftest', null, null, null, 'unverified', 'partial', 'future',
      'c'.repeat(64), {}, null,
    ],
  ))[0];
  assert.equal(official.version_kind, 'official_promulgation');
  assert.equal(official.status, 'future');
  assert.equal(dateOnly(official.promulgated_on), '2025-12-19');
  assert.equal(dateOnly(official.valid_from), '2027-06-01', 'Verkündete Fassung kann erst später in Kraft treten');

  const draft = (await read(
    'SELECT * FROM public.legal_act_version_create($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)',
    [act.id, 'parliamentary_draft', 'Gesetzentwurf', '2027-01-01', null, null, null, 'selftest', null, null, null, 'unverified', 'partial', 'draft', '7'.repeat(64), {}, null],
  ))[0];
  assert.equal(draft.version_kind, 'parliamentary_draft');
  assert.equal(draft.status, 'draft');
  await rejectsWith(
    read('SELECT * FROM public.legal_act_version_publish($1)', [draft.id]),
    '22023', 'Parlamentarischer Entwurf darf nicht veröffentlicht werden',
  );
  await rejectsWith(
    read('SELECT * FROM public.legal_act_version_create($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)',
      [act.id, 'consolidated', 'Aufhebung ohne Ende', '2026-02-01', null, null, null, 'selftest', null, null, null, 'unverified', 'partial', 'repealed', '8'.repeat(64), {}, null]),
    '22023', 'Aufgehobene Fassung ohne Außerkrafttretensdatum',
  );

  await rejectsWith(
    read('SELECT * FROM public.legal_act_version_create($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)',
      [act.id, 'official_promulgation', 'Ohne Fundstelle', '2025-06-01', null, null, null, 'selftest', null, null, null, 'unverified', 'partial', 'in_force', 'd'.repeat(64), {}, null]),
    '22023', 'Verkündung ohne Fundstelle und Datum',
  );
  await rejectsWith(
    read('SELECT * FROM public.legal_act_version_create($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)',
      [act.id, 'consolidated', 'Leeres Intervall', '2026-06-01', '2026-06-01', null, null, 'selftest', null, null, null, 'unverified', 'partial', 'in_force', 'e'.repeat(64), {}, null]),
    '22023', 'Leeres Gültigkeitsintervall',
  );
  await rejectsWith(
    read('SELECT * FROM public.legal_act_version_create($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)',
      [act.id, 'parliamentary_draft', 'Entwurf', '2026-06-01', null, null, null, 'selftest', null, null, null, 'unverified', 'partial', 'in_force', 'f'.repeat(64), {}, null]),
    '22023', 'Entwurf mit falschem Status',
  );
  await rejectsWith(
    read('SELECT * FROM public.legal_act_version_create($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)',
      [act.id, 'consolidated', 'Ungültige Prüfsumme', '2026-07-01', null, null, null, 'selftest', null, null, null, 'unverified', 'partial', 'in_force', 'not-a-hash', {}, null]),
    '22023', 'Ungültige SHA-256-Prüfsumme',
  );

  const part = (await read('SELECT * FROM public.legal_provision_create($1,$2,$3)', [act.id, 'de-bw/selftest-gesetz/2026/teil-1', 'part']))[0];
  const para = (await read('SELECT * FROM public.legal_provision_create($1,$2,$3)', [act.id, 'de-bw/selftest-gesetz/2026/paragraph-1', 'paragraph']))[0];
  const annex = (await read('SELECT * FROM public.legal_provision_create($1,$2,$3)', [act.id, 'de-bw/selftest-gesetz/2026/anlage-1', 'annex']))[0];

  const provisionArgs = (versionId, provisionId, label, parentId, overrides = {}) => [
    versionId,
    provisionId,
    label,
    overrides.validFrom ?? '2026-01-01',
    parentId,
    overrides.heading ?? 'Überschrift',
    overrides.text ?? 'Normtext',
    'plain',
    overrides.sortOrder ?? 0,
    'validTo' in overrides ? overrides.validTo : '2026-12-31',
    overrides.status ?? 'in_force',
    overrides.changeType ?? 'original',
    overrides.completeness ?? 'partial',
    'selftest',
    'https://example.test/stg/2026',
    'doc-2026',
    null,
    'unverified',
    overrides.hash ?? '1'.repeat(64),
    { fixture: 'legal-corpus' },
  ];

  const partVersion = (await read(
    'SELECT * FROM public.legal_provision_version_create($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)',
    provisionArgs(version.id, part.id, 'Teil 1', null, { heading: 'Allgemeine Vorschriften', text: '', completeness: 'complete' }),
  ))[0];
  const paraVersion = (await read(
    'SELECT * FROM public.legal_provision_version_create($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)',
    provisionArgs(version.id, para.id, '§ 1', part.id, {
      validFrom: '2026-07-01', heading: 'Anwendungsbereich', text: 'Diese Vorschrift dient dem Selbsttest.', completeness: 'complete',
    }),
  ))[0];
  assert.equal(partVersion.provision_id, part.id);
  assert.equal(paraVersion.parent_provision_id, part.id);
  assert.equal(paraVersion.provision_id, para.id);
  assert.equal(dateOnly(paraVersion.valid_from), '2026-07-01', 'Einzelne Norm kann später in Kraft treten als die Fassung');

  await rejectsWith(
    read('SELECT * FROM public.legal_provision_version_create($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)',
      provisionArgs(version.id, annex.id, 'Anlage 1', annex.id)),
    '22023', 'Selbstreferenz der Normhierarchie',
  );

  const published = (await read('SELECT * FROM public.legal_act_version_publish($1)', [version.id]))[0];
  assert.equal(published.is_published, true);
  assert.ok(published.published_at);
  assert.equal(published.published_by, editor);
  assert.equal(published.revision, 2);

  const readVersion = (await read('SELECT public.legal_act_version_read($1) AS result', [version.id]))[0].result;
  assert.equal(readVersion.is_complete, false);
  assert.match(readVersion.completeness_notice, /Unvollständige Fassung/);
  assert.equal(readVersion.version.completeness, 'partial');
  assert.equal(readVersion.provisions.length, 2);
  assert.equal(readVersion.provisions.find(item => item.provision_id === para.id).parent_provision_id, part.id);
  assert.equal(readVersion.act.id, act.id);
  assert.equal(readVersion.act.canonical_key, 'de-bw/selftest-gesetz/2026');

  await rejectsWith(
    read('SELECT * FROM public.legal_provision_version_create($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)',
      provisionArgs(version.id, annex.id, 'Anlage 1', null)),
    '55000', 'Normzufügung nach Veröffentlichung',
  );

  await actor(reader);
  const readerView = (await read('SELECT public.legal_act_version_read($1) AS result', [version.id]))[0].result;
  assert.equal(readerView.act.id, act.id);
  assert.equal(readerView.is_complete, false);
  await rejectsWith(
    read('SELECT * FROM public.legal_provision_create($1,$2,$3)', [act.id, 'de-bw/selftest-gesetz/2026/paragraph-2', 'paragraph']),
    '42501', 'Normanlage für normales Mitglied',
  );

  await actor(editor);
  const renamedVersion = (await read(
    'SELECT * FROM public.legal_provision_version_create($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)',
    provisionArgs(future.id, para.id, '§ 2', part.id, {
      validFrom: '2027-01-01', validTo: null, status: 'future', changeType: 'renumbered',
      text: 'Umnummerierte Fassung.', hash: '2'.repeat(64),
    }),
  ))[0];
  assert.equal(renamedVersion.provision_id, para.id);
  assert.equal(renamedVersion.label, '§ 2');
  assert.equal(renamedVersion.change_type, 'renumbered');
  assert.equal((await read('SELECT count(*)::int AS n FROM public.legal_provision_versions WHERE provision_id=$1', [para.id]))[0].n, 2, 'Historie bleibt über die dauerhafte Normidentität verbunden');

  const repealVersion = (await read(
    'SELECT * FROM public.legal_act_version_create($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)',
    [act.id, 'consolidated', 'Aufhebungsfassung', '2028-01-01', '2028-12-31', null, null, 'selftest', null, null, null, 'unverified', 'partial', 'repealed', '3'.repeat(64), {}, null],
  ))[0];
  const repealed = (await read(
    'SELECT * FROM public.legal_provision_version_create($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)',
    provisionArgs(repealVersion.id, para.id, '§ 2', part.id, {
      validFrom: '2028-01-01', validTo: '2028-12-31', status: 'repealed', changeType: 'repealed',
      text: '', hash: '4'.repeat(64),
    }),
  ))[0];
  assert.equal(repealed.status, 'repealed');
  assert.equal(dateOnly(repealed.valid_to), '2028-12-31');
  assert.equal(repealed.change_type, 'repealed');
  await rejectsWith(
    read('SELECT * FROM public.legal_provision_version_create($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)',
      provisionArgs(repealVersion.id, annex.id, 'Anlage', null, { status: 'repealed', changeType: 'repealed', validTo: null })),
    '22023', 'Aufhebung ohne Außerkrafttretensdatum',
  );

  const completeShell = (await read(
    'SELECT * FROM public.legal_act_version_create($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)',
    [act.id, 'consolidated', 'Unvollständige Norm in vollständiger Fassung', '2029-01-01', null, null, null, 'selftest', null, null, null, 'unverified', 'complete', 'in_force', '5'.repeat(64), {}, null],
  ))[0];
  const partialNorm = (await read(
    'SELECT * FROM public.legal_provision_version_create($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)',
    provisionArgs(completeShell.id, annex.id, 'Anlage 1', null, {
      validFrom: '2029-01-01', validTo: null, completeness: 'partial', text: 'Noch nicht vollständig.', hash: '6'.repeat(64),
    }),
  ))[0];
  assert.equal(partialNorm.completeness, 'partial');
  const incompleteRead = (await read('SELECT public.legal_act_version_read($1) AS result', [completeShell.id]))[0].result;
  assert.equal(incompleteRead.version.completeness, 'complete');
  assert.equal(incompleteRead.is_complete, false, 'Vollständigkeitsmetadatum allein macht keine vollständige Fassung');
  assert.match(incompleteRead.completeness_notice, /Mindestens eine Normfassung ist unvollständig/);
  await rejectsWith(
    read('SELECT * FROM public.legal_act_version_publish($1)', [completeShell.id]),
    '22023', 'Vollständige Fassung mit unvollständiger Norm',
  );

  await actor(reader);
  assert.equal((await read('SELECT count(*)::int AS n FROM public.legal_acts'))[0].n, 1);
  assert.equal((await read('SELECT count(*)::int AS n FROM public.legal_act_versions'))[0].n, 6);
  assert.equal((await read('SELECT count(*)::int AS n FROM public.legal_provisions'))[0].n, 3);
  await rejectsWith(read('SELECT * FROM public.legal_act_version_publish($1)', [future.id]), '42501', 'Veröffentlichung für normales Mitglied');

  const beforeSelftest = (await read('SELECT count(*)::int AS n FROM public.legal_acts'))[0].n;
  const selftest = (await read('SELECT public.legal_corpus_selftest() AS result'))[0].result;
  assert.equal(selftest.ok, true, JSON.stringify(selftest));
  assert.equal(selftest.mode, 'rollback');
  for (const key of [
    'act_created', 'act_identity_from_session', 'version_created', 'interval_semantics',
    'dates_separate', 'hierarchy_stored', 'read_partial_is_not_complete',
    'read_contains_provisions', 'read_contains_parent_link',
    'published_version_immutable', 'published_version_not_deletable',
    'published_version_children_immutable',     'renumbering_keeps_identity',
    'renumbering_history_visible', 'partial_norm_blocks_complete_read',
    'repeal_status_and_interval',
    'empty_interval_rejected', 'write_gate_enforced', 'direct_writes_revoked',
    'import_skipped_no_write_access',
  ]) {
    assert.equal(selftest.checks[key], true, `Selbsttest-Baustein fehlt oder schlägt fehl: ${key}`);
  }
  const afterSelftest = (await read('SELECT count(*)::int AS n FROM public.legal_acts'))[0].n;
  assert.equal(afterSelftest, beforeSelftest, 'Server-Selbsttest rollt alle Zeilen zurück');

  await actor(editor);
  const editorSelftest = (await read('SELECT public.legal_corpus_selftest() AS result'))[0].result;
  assert.equal(editorSelftest.ok, true, JSON.stringify(editorSelftest));
  assert.equal(editorSelftest.checks.write_gate_enforced, true);
  for (const key of [
    'import_dry_run_no_write', 'import_apply_created', 'import_reapply_idempotent',
    'import_conflict_blocks_overwrite', 'import_correction_updates_unpublished',
    'import_published_correction_blocked', 'import_protocol_logged',
    'import_invalid_payload_rejected',
  ]) {
    assert.equal(editorSelftest.checks[key], true, `Import-Selbsttest-Baustein fehlt oder schlägt fehl: ${key}`);
  }

  await actor(null, 'anon');
  await rejectsWith(read('SELECT * FROM public.legal_acts'), '42501', 'Anon hat keinen Tabellenzugriff');
  await rejectsWith(read('SELECT public.legal_act_version_read($1)', [version.id]), '42501', 'Anon hat keine Read-RPC');

  await owner();
  assert.equal((await read('SELECT count(*)::int AS n FROM public.legal_acts'))[0].n, 1);
  assert.equal((await read('SELECT count(*)::int AS n FROM public.legal_act_versions'))[0].n, 6);
  assert.equal((await read('SELECT count(*)::int AS n FROM public.legal_provisions'))[0].n, 3);

  const importPayload = (await read(
    "SELECT public.legal_import_test_payload('de-bw/import-runtime/2026', repeat('7',64), 'Synthetischer Laufzeittext.') AS p",
  ))[0].p;
  const correctedPayload = (await read(
    "SELECT public.legal_import_test_payload('de-bw/import-runtime/2026', repeat('9',64), 'Technisch korrigierter Laufzeittext.') AS p",
  ))[0].p;
  const conflictingPayload = (await read(
    "SELECT public.legal_import_test_payload('de-bw/import-runtime/2026', repeat('8',64), 'Abweichender Laufzeittext.') AS p",
  ))[0].p;
  await actor(editor);
  const importPreview = (await read(
    'SELECT public.legal_corpus_import($1::jsonb,$2,true,$3) AS result',
    [importPayload, '6'.repeat(64), 'runtime-import-key'],
  ))[0].result;
  assert.equal(importPreview.status, 'create');
  assert.equal(importPreview.applied, false);
  assert.ok(importPreview.changes.some(change => change.kind === 'version_created'), 'Vorschau nennt die geplante Fassung');
  assert.ok(importPreview.changes.some(change => change.kind === 'provisions_created'), 'Vorschau nennt die geplanten Normen');
  assert.equal((await read("SELECT count(*)::int AS n FROM public.legal_acts WHERE canonical_key='de-bw/import-runtime/2026'"))[0].n, 0, 'Dry Run schreibt keinen Rechtsakt');

  const imported = (await read(
    'SELECT public.legal_corpus_import($1::jsonb,$2,false,$3) AS result',
    [importPayload, '6'.repeat(64), 'runtime-import-key'],
  ))[0].result;
  assert.equal(imported.status, 'create');
  assert.equal(imported.applied, true);
  assert.equal(imported.idempotent, false);
  assert.equal((await read('SELECT count(*)::int AS n FROM public.legal_act_versions WHERE act_id=$1', [imported.act.id]))[0].n, 1);

  const repeated = (await read(
    'SELECT public.legal_corpus_import($1::jsonb,$2,false,$3) AS result',
    [importPayload, '6'.repeat(64), 'runtime-import-key'],
  ))[0].result;
  assert.equal(repeated.status, 'unchanged');
  assert.equal(repeated.idempotent, true);
  assert.equal(repeated.run_id, imported.run_id);
  assert.equal((await read('SELECT count(*)::int AS n FROM public.legal_act_versions WHERE act_id=$1', [imported.act.id]))[0].n, 1, 'Wiederholter Import erzeugt keine zweite Fassung');

  const repeatedWithOtherKey = (await read(
    'SELECT public.legal_corpus_import($1::jsonb,$2,false,$3) AS result',
    [importPayload, '6'.repeat(64), 'runtime-import-key-other'],
  ))[0].result;
  assert.equal(repeatedWithOtherKey.status, 'unchanged');
  assert.equal(repeatedWithOtherKey.idempotent, true);
  assert.equal(repeatedWithOtherKey.run_id, imported.run_id);
  assert.equal((await read('SELECT count(*)::int AS n FROM public.legal_act_versions WHERE act_id=$1', [imported.act.id]))[0].n, 1, 'Gleicher Datenstand mit anderem Idempotenzschlüssel erzeugt keine Dublette');

  const conflict = (await read(
    'SELECT public.legal_corpus_import($1::jsonb,$2,true,$3) AS result',
    [conflictingPayload, '5'.repeat(64), 'runtime-import-conflict'],
  ))[0].result;
  assert.equal(conflict.status, 'conflict');
  assert.equal(conflict.conflicts[0].code, 'version_content_conflict');
  const conflictApplied = (await read(
    'SELECT public.legal_corpus_import($1::jsonb,$2,false,$3) AS result',
    [conflictingPayload, '5'.repeat(64), 'runtime-import-conflict-apply'],
  ))[0].result;
  assert.equal(conflictApplied.status, 'conflict');
  assert.equal(conflictApplied.applied, false);
  assert.equal(
    (await read("SELECT text_content FROM public.legal_provision_versions WHERE act_version_id=$1 AND label='§ 1'", [imported.version.id]))[0].text_content,
    'Synthetischer Laufzeittext.',
    'Konflikt überschreibt den vorhandenen Text nicht',
  );

  const corrected = (await read(
    'SELECT public.legal_corpus_import($1::jsonb,$2,false,$3,$4,$5) AS result',
    [correctedPayload, '4'.repeat(64), 'runtime-import-correction', 'technical_correction', 'Synthetischer Tippfehler.'],
  ))[0].result;
  assert.equal(corrected.status, 'correct');
  assert.equal(corrected.applied, true);
  assert.equal((await read('SELECT change_kind FROM public.legal_act_versions WHERE id=$1', [imported.version.id]))[0].change_kind, 'technical_correction');
  assert.equal(
    (await read("SELECT text_content FROM public.legal_provision_versions WHERE act_version_id=$1 AND label='§ 1'", [imported.version.id]))[0].text_content,
    'Technisch korrigierter Laufzeittext.',
  );

  await read('SELECT * FROM public.legal_act_version_publish($1)', [imported.version.id]);
  const publishedConflict = (await read(
    'SELECT public.legal_corpus_import($1::jsonb,$2,true,$3,$4,$5) AS result',
    [conflictingPayload, '3'.repeat(64), 'runtime-import-published', 'technical_correction', 'Nach Veröffentlichung unzulässig.'],
  ))[0].result;
  assert.equal(publishedConflict.status, 'conflict');
  assert.equal(publishedConflict.conflicts[0].code, 'published_version_conflict');

  const importRun = (await read('SELECT public.legal_corpus_import_read($1) AS result', [imported.run_id]))[0].result;
  assert.equal(importRun.status, 'applied');
  assert.ok(importRun.findings.length >= 1);
  assert.equal((await read("SELECT count(*)::int AS n FROM public.legal_import_runs WHERE status IN ('applied','unchanged')"))[0].n, 2, 'Nur Übernahme und technische Korrektur werden als erfolgreiche Läufe protokolliert');

  console.log('Legal corpus passed: global read, superadmin write gate, act/version/provision identity, half-open intervals, statuses, hierarchy, renumbering, repeal, publication lock, read completeness, idempotent import, conflict protection, technical correction, publication lock for imports and rollback selftest.');
} catch (error) {
  console.error(error.message, error.code ?? '', error.query ?? '', error.stack);
  process.exitCode = 1;
} finally {
  await db.close();
}
