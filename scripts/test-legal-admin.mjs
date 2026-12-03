// Datenbankverhalten der Rechtsdatenbestand-Verwaltung in einer isolierten
// PGlite-Datenbank. Die Migrationen werden unverändert eingespielt; simuliert
// werden nur auth.uid(), auth.role(), Superadmins, Profile und updated_at.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '../tests/database/node_modules/@electric-sql/pglite/dist/index.js';
import { pgcrypto } from '../tests/database/node_modules/@electric-sql/pglite/dist/contrib/pgcrypto.js';

const db = new PGlite({ extensions: { pgcrypto } });
const superadmin = '11111111-1111-4111-8111-111111111111';
const regular = '22222222-2222-4222-8222-222222222222';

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

    CREATE TABLE public.superadmins (user_id uuid PRIMARY KEY);
    INSERT INTO public.superadmins VALUES ('${superadmin}');

    CREATE FUNCTION public.is_superadmin(p_user uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
      AS $$ SELECT EXISTS (SELECT 1 FROM public.superadmins WHERE user_id = p_user) $$;

    CREATE FUNCTION public.update_updated_at_column() RETURNS trigger LANGUAGE plpgsql
      AS $$ BEGIN NEW.updated_at = now(); RETURN NEW; END $$;

    CREATE TABLE public.profiles (
      user_id uuid NOT NULL,
      tenant_id uuid,
      display_name text,
      updated_at timestamptz NOT NULL DEFAULT now()
    );
    INSERT INTO public.profiles (user_id, display_name) VALUES ('${superadmin}', 'Test-Admin');
  `);
  await db.exec('CREATE EXTENSION pgcrypto;');

  for (const file of [
    '20261202810000_legal_corpus.sql',
    '20261202830000_legal_import.sql',
    '20261202870000_legal_universal_import.sql',
    '20261202880000_legal_admin.sql',
    '20261202910000_legal_editing.sql',
  ]) {
    await db.exec(await readFile(new URL(`../supabase/migrations/${file}`, import.meta.url), 'utf8'));
  }

  const payload = (await read(
    'SELECT public.legal_import_test_payload($1,$2,$3) AS p',
    ['land/synthetisches-verwaltungsgesetz/2026', 'a'.repeat(64), 'Synthetischer Testtext für die Verwaltung.'],
  ))[0].p;
  assert.ok(payload, 'Das synthetische Testdokument fehlt');

  await actor(superadmin);
  const imported = (await read(
    'SELECT public.legal_corpus_import($1::jsonb,$2,false,$3) AS result',
    [payload, 'a'.repeat(64), 'legal-admin-import'],
  ))[0].result;
  assert.equal(imported.status, 'create');
  assert.equal(imported.applied, true);
  assert.ok(imported.act.id && imported.version.id, 'Import liefert Akt- und Fassungs-ID');

  const actId = imported.act.id;
  const versionId = imported.version.id;

  const versionCount = async () =>
    (await read('SELECT count(*)::int AS n FROM public.legal_act_versions'))[0].n;
  const actCount = async () =>
    (await read('SELECT count(*)::int AS n FROM public.legal_acts'))[0].n;

  // Dry Run schreibt nichts, auch nicht über die Verwaltung.
  const dryPayload = structuredClone(payload);
  dryPayload.act.canonical_key = 'land/synthetischer-dry-run/2026';
  const dryRun = (await read(
    'SELECT public.legal_corpus_import($1::jsonb,$2,true,$3) AS result',
    [dryPayload, 'd'.repeat(64), 'legal-admin-dry-run'],
  ))[0].result;
  assert.equal(dryRun.applied, false);
  assert.equal(await actCount(), 1, 'Dry Run legt keine Akte an');
  assert.equal(await versionCount(), 1, 'Dry Run legt keine Fassung an');

  // Identische Wiederholung erkennt der Idempotenzschlüssel.
  const repeated = (await read(
    'SELECT public.legal_corpus_import($1::jsonb,$2,false,$3) AS result',
    [payload, 'a'.repeat(64), 'legal-admin-import'],
  ))[0].result;
  assert.equal(repeated.idempotent, true);
  assert.equal(repeated.applied, false);
  assert.equal(await versionCount(), 1, 'Wiederholter Import legt keine zweite Fassung an');

  // Abweichender Inhalt derselben Fassung wird als Konflikt abgewiesen.
  const conflicting = structuredClone(payload);
  conflicting.version.content_hash = 'c'.repeat(64);
  conflicting.provisions[0].children[0].text = 'Abweichender synthetischer Text.';
  const conflict = (await read(
    'SELECT public.legal_corpus_import($1::jsonb,$2,false,$3) AS result',
    [conflicting, 'c'.repeat(64), 'legal-admin-conflict'],
  ))[0].result;
  assert.equal(conflict.status, 'conflict');
  assert.equal(conflict.applied, false);
  assert.equal(await versionCount(), 1, 'Konflikt überschreibt keine vorhandene Fassung');
  assert.equal(
    (await read('SELECT content_hash FROM public.legal_act_versions WHERE id=$1', [versionId]))[0].content_hash,
    'a'.repeat(64),
  );

  // Ungültige Dokumente hinterlassen keinen unvollständigen Datensatz.
  const invalid = structuredClone(payload);
  invalid.act.canonical_key = 'land/synthetisch-ungueltig/2026';
  invalid.act.title = '';
  await rejectsWith(
    read(
      'SELECT public.legal_corpus_import($1::jsonb,$2,false,$3) AS result',
      [invalid, 'e'.repeat(64), 'legal-admin-invalid'],
    ),
    '22023',
    'Ungültiges Dokument wird abgewiesen',
  );
  assert.equal(await actCount(), 1, 'Ungültiger Import legt keine Akte an');
  assert.equal(await versionCount(), 1, 'Ungültiger Import legt keine Fassung an');

  const overview = (await read('SELECT public.legal_corpus_admin_overview() AS result'))[0].result;
  assert.equal(overview.acts, 1);
  assert.equal(overview.published_versions, 0);
  assert.equal(overview.unpublished_versions, 1, 'Import veröffentlicht nichts');
  assert.equal(overview.failed_imports, 0);
  assert.equal(overview.unpublished.length, 1);
  assert.ok(overview.recent_imports.length >= 1, 'Die Übernahme wird in der Übersicht protokolliert');

  const sources = (await read('SELECT public.legal_corpus_admin_sources() AS result'))[0].result;
  assert.equal(sources.length, 8, 'Die Verwaltung sieht alle persistierten Quellen');
  assert.ok(Object.hasOwn(sources[0], 'last_reviewed_at'));

  const acts = (await read('SELECT public.legal_corpus_admin_acts($1,$2,$3) AS result', ['synthetisch', 25, 0]))[0].result;
  assert.equal(acts.total, 1);
  assert.equal(acts.items.length, 1);
  assert.equal(acts.items[0].version_count, 1);
  assert.equal(acts.items[0].latest_published, false);
  assert.equal(acts.items[0].has_unpublished, true);

  const escaped = (await read('SELECT public.legal_corpus_admin_acts($1,$2,$3) AS result', ['%', 25, 0]))[0].result;
  assert.equal(escaped.total, 0, 'Prozentzeichen wird als Literal gesucht, nicht als Platzhalter');

  const clamped = (await read('SELECT public.legal_corpus_admin_acts($1,$2,$3) AS result', ['', 500, -5]))[0].result;
  assert.equal(clamped.limit, 50, 'Seitengröße wird serverseitig begrenzt');
  assert.equal(clamped.offset, 0);

  const detail = (await read('SELECT public.legal_corpus_admin_act($1) AS result', [actId]))[0].result;
  assert.equal(detail.id, actId);
  assert.equal(detail.versions.length, 1);
  assert.equal(detail.versions[0].is_published, false);
  assert.ok(detail.versions[0].provision_count > 0);

  const preview = (await read('SELECT public.legal_corpus_admin_version($1) AS result', [versionId]))[0].result;
  assert.equal(preview.act.id, actId);
  assert.equal(preview.version.id, versionId);
  assert.equal(preview.is_published, false);
  assert.ok(preview.provisions.length > 0, 'Vorschau enthält den Gesetzeswortlaut');
  assert.equal(preview.provision_count, preview.provisions.length);

  const identity = (await read('SELECT public.legal_corpus_admin_identity($1) AS result', [
    payload.act.canonical_key,
  ]))[0].result;
  assert.equal(identity.canonicalKey, payload.act.canonical_key);
  assert.equal(identity.versions.length, 1);
  assert.equal(identity.versions[0].isPublished, false);
  assert.equal(
    (await read('SELECT public.legal_corpus_admin_identity($1) AS result', ['gibt/es/nicht']))[0].result,
    null,
  );

  const history = (await read(
    'SELECT public.legal_corpus_admin_imports($1,$2,$3,$4,$5,$6,$7) AS result',
    [null, null, 'synthetic/legal-corpus/v1', null, 'applied', 25, 0],
  ))[0].result;
  assert.equal(history.total, 1);
  assert.equal(history.items[0].id, imported.run_id);
  assert.equal(history.items[0].created_by_name, 'Test-Admin');

  const filteredOut = (await read(
    'SELECT public.legal_corpus_admin_imports($1,$2,$3,$4,$5,$6,$7) AS result',
    ['2099-01-01', null, null, null, null, 25, 0],
  ))[0].result;
  assert.equal(filteredOut.total, 0);
  await rejectsWith(
    read('SELECT public.legal_corpus_admin_imports(NULL,NULL,NULL,NULL,$1,25,0)', ['erfunden']),
    '22023',
    'Unbekannter Importstatus wird abgewiesen',
  );

  const run = (await read('SELECT public.legal_corpus_import_read($1) AS result', [imported.run_id]))[0].result;
  assert.equal(run.id, imported.run_id);
  assert.ok(Array.isArray(run.findings));

  const verified = (await read(
    'SELECT public.legal_corpus_admin_verify($1,$2,$3) AS result',
    [versionId, 'verified', 'Fundstelle und Zeitraum geprüft.'],
  ))[0].result;
  assert.equal(verified.verification_status, 'verified');
  assert.equal(verified.verified_by, superadmin);
  assert.ok(verified.verified_at);
  assert.equal(verified.is_published, false, 'Prüfung veröffentlicht nicht');
  assert.match(verified.notes, /Fundstelle und Zeitraum geprüft/);

  const afterVerify = (await read('SELECT public.legal_corpus_admin_version($1) AS result', [versionId]))[0].result;
  assert.equal(afterVerify.verified_by_name, 'Test-Admin');
  assert.equal(afterVerify.version.revision, verified.revision);

  await rejectsWith(
    read('SELECT public.legal_corpus_admin_verify($1,$2,NULL)', [versionId, 'erfunden']),
    '22023',
    'Unbekannter Prüfstatus wird abgewiesen',
  );
  await rejectsWith(
    read('SELECT public.legal_corpus_admin_verify($1,$2,$3)', [versionId, 'disputed', 'Zeile 1\u0007Zeile 2']),
    '22023',
    'Nicht darstellbare Steuerzeichen in der Prüfnotiz werden abgewiesen',
  );

  await read('SELECT public.legal_act_version_publish($1)', [versionId]);
  const published = (await read(
    'SELECT is_published, published_by, published_at FROM public.legal_act_versions WHERE id=$1',
    [versionId],
  ))[0];
  assert.equal(published.is_published, true);
  assert.equal(published.published_by, superadmin);
  assert.ok(published.published_at);

  const afterPublish = (await read('SELECT public.legal_corpus_admin_overview() AS result'))[0].result;
  assert.equal(afterPublish.published_versions, 1);
  assert.equal(afterPublish.unpublished_versions, 0);
  assert.equal(afterPublish.unpublished.length, 0);

  await rejectsWith(
    read('SELECT public.legal_corpus_admin_verify($1,$2,NULL)', [versionId, 'verified']),
    '22023',
    'Veröffentlichte Fassung darf nicht nachträglich geprüft/geändert werden',
  );
  await rejectsWith(
    read(
      'SELECT public.legal_corpus_admin_version_edit($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb)',
      [versionId, afterVerify.version.revision, 'Unzulässig', 'in_force', 'complete', '2026-01-01', null, null, null, null, null, '[]'],
    ),
    '22023',
    'Veröffentlichte Fassung darf nicht über die Bearbeitungs-RPC geändert werden',
  );

  const actBeforeEdit = (await read('SELECT revision FROM public.legal_acts WHERE id=$1', [actId]))[0];
  const correctedAct = (await read(
    'SELECT * FROM public.legal_corpus_admin_act_update($1,$2,$3,$4,$5,$6,$7,$8,$9)',
    [
      actId,
      actBeforeEdit.revision,
      'Synthetisches Verwaltungsgesetz (berichtigt)',
      payload.act.short_title,
      payload.act.official_abbreviation,
      payload.act.gliederungsnummer,
      payload.act.official_reference,
      payload.act.source_url,
      'Stammdaten nachträglich berichtigt.',
    ],
  ))[0];
  assert.equal(correctedAct.title, 'Synthetisches Verwaltungsgesetz (berichtigt)');
  assert.equal(correctedAct.revision, actBeforeEdit.revision + 1);
  assert.equal(correctedAct.canonical_key, payload.act.canonical_key);
  await rejectsWith(
    read(
      'SELECT public.legal_corpus_admin_act_update($1,$2,$3,$4,$5,$6,$7,$8,$9)',
      [actId, actBeforeEdit.revision, 'Veraltet', payload.act.short_title, null, null, null, null, ''],
    ),
    'PT409',
    'Veraltete Aktenrevision wird abgewiesen',
  );

  const correction = (await read(
    'SELECT public.legal_corpus_admin_correction_create($1,$2,$3) AS result',
    [versionId, 'Synthetische Gesamtausgabe – Korrektur', 'Tippfehler im synthetischen Text.'],
  ))[0].result;
  assert.equal(correction.is_published, false);
  assert.equal(correction.change_kind, 'technical_correction');
  assert.equal(correction.correction_reason, 'Tippfehler im synthetischen Text.');
  assert.equal(correction.version_kind, 'consolidated');
  const correctionDocument = (await read('SELECT public.legal_corpus_admin_version($1) AS result', [correction.id]))[0].result;
  assert.ok(correctionDocument.provisions.length > 0, 'Korrekturfassung kopiert die Normen');
  assert.equal(correctionDocument.provisions[0].change_type, 'corrected');
  assert.equal(correctionDocument.provisions[0].verification_status, 'unverified');

  const correctionProvision = correctionDocument.provisions[0];
  const editedCorrection = (await read(
    'SELECT public.legal_corpus_admin_version_edit($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb) AS result',
    [
      correction.id,
      correction.revision,
      correction.version_label,
      correction.status,
      correction.completeness,
      correction.valid_from,
      correction.valid_to,
      correction.promulgated_on,
      correction.official_reference,
      correction.source_url,
      'Korrektur geprüft.',
      JSON.stringify([
        {
          id: correctionProvision.id,
          label: correctionProvision.label,
          heading: correctionProvision.heading,
          text_content: 'Berichtigter synthetischer Wortlaut.',
        },
      ]),
    ],
  ))[0].result;
  assert.equal(editedCorrection.version_label, correction.version_label);
  const editedCorrectionDocument = (await read('SELECT public.legal_corpus_admin_version($1) AS result', [correction.id]))[0].result;
  assert.equal(editedCorrectionDocument.provisions[0].text_content, 'Berichtigter synthetischer Wortlaut.');
  assert.notEqual(editedCorrectionDocument.provisions[0].content_hash, correctionProvision.content_hash);
  assert.equal(editedCorrectionDocument.version.verification_status, 'unverified');
  assert.equal(
    (await read('SELECT content_hash FROM public.legal_act_versions WHERE id=$1', [versionId]))[0].content_hash,
    'a'.repeat(64),
    'Die veröffentlichte Ausgangsfassung bleibt unverändert',
  );

  const editSelftest = (await read('SELECT public.legal_corpus_edit_selftest() AS result'))[0].result;
  assert.equal(editSelftest.ok, true, `Bearbeitungs-Selbsttest: ${JSON.stringify(editSelftest.checks)}`);
  assert.equal(editSelftest.mode, 'rollback');
  assert.equal(editSelftest.checks.published_version_immutable, true);
  assert.equal(editSelftest.checks.correction_editable, true);

  await actor(regular);
  await rejectsWith(read('SELECT public.legal_corpus_admin_overview()'), '42501', 'Regulärer Nutzer sieht keine Kennzahlen');
  await rejectsWith(read('SELECT public.legal_corpus_admin_acts(NULL,NULL,NULL)'), '42501', 'Regulärer Nutzer sieht keine Aktenliste');
  await rejectsWith(read('SELECT public.legal_corpus_admin_act($1)', [actId]), '42501', 'Regulärer Nutzer sieht keine Aktdetails');
  await rejectsWith(read('SELECT public.legal_corpus_admin_version($1)', [versionId]), '42501', 'Regulärer Nutzer sieht keine Fassungsvorschau');
  await rejectsWith(read('SELECT public.legal_corpus_admin_identity($1)', [payload.act.canonical_key]), '42501', 'Regulärer Nutzer erhält keinen Identitätsabgleich');
  await rejectsWith(read('SELECT public.legal_corpus_admin_imports()'), '42501', 'Regulärer Nutzer sieht keine Importhistorie');
  await rejectsWith(read('SELECT public.legal_corpus_admin_sources()'), '42501', 'Regulärer Nutzer sieht keine Verwaltungs-Datenquellen');
  await rejectsWith(read("SELECT public.legal_corpus_admin_verify($1,'verified',NULL)", [versionId]), '42501', 'Regulärer Nutzer darf nicht prüfen');
  await rejectsWith(
    read('SELECT public.legal_corpus_admin_act_update($1,1,$2,$3,NULL,NULL,NULL,NULL,$4)', [actId, 'Titel', 'Kurz', '']),
    '42501',
    'Regulärer Nutzer darf Stammdaten nicht ändern',
  );
  await rejectsWith(
    read('SELECT public.legal_corpus_admin_version_edit($1,1,$2,$3,$4,$5)', [versionId, 'Fassung', 'in_force', 'complete', '2026-01-01']),
    '42501',
    'Regulärer Nutzer darf Fassungen nicht ändern',
  );
  await rejectsWith(
    read('SELECT public.legal_corpus_admin_correction_create($1,$2,$3)', [versionId, 'Korrektur', 'Test']),
    '42501',
    'Regulärer Nutzer darf keine Korrekturfassung anlegen',
  );
  const regularEditSelftest = (await read('SELECT public.legal_corpus_edit_selftest() AS result'))[0].result;
  assert.equal(regularEditSelftest.ok, false, 'Ein übersprungener Selbsttest ist kein bestandener Lauf');
  assert.match(regularEditSelftest.skipped, /Kein Superadmin/);
  assert.equal(regularEditSelftest.checks.edit_gate_enforced, true);

  await actor(null, 'anon');
  await rejectsWith(read('SELECT public.legal_corpus_admin_overview()'), '42501', 'Anon sieht keine Kennzahlen');

  await owner();
  assert.equal(
    (await read("SELECT count(*)::int AS n FROM public.legal_act_versions WHERE is_published"))[0].n,
    1,
    'Es bleibt genau eine veröffentlichte Fassung',
  );

  console.log(
    'Legal admin passed: Kennzahlen, Aktenliste/Suche/Paginierung, Akte, Fassungsvorschau, Identitätsabgleich, Importhistorie, Prüfung, getrennte Veröffentlichung, Stammdaten- und Normtextkorrektur, Korrekturfassung, Schutz veröffentlichter Fassungen und Zugriffsschutz.',
  );
} catch (error) {
  console.error(error.message, error.code ?? '', error.query ?? '', error.stack);
  process.exitCode = 1;
} finally {
  await db.close();
}
