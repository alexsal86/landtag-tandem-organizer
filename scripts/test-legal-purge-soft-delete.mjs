// PGlite-Prüfung für F-03: Der Purge einer Rechtsvorschrift zählt
// Textmarkierungen, private Notizen, Aufgabenbezüge und Beobachtungen und
// verlangt eine ausdrückliche Bestätigung. Alternativ blendet der Soft Delete
// die Akte nur aus und erhält alle Büro-Daten.
//
// Der gemeinsame Harness spielt den vollständigen Rechtsdatenausschnitt ein.
// Geprüft werden beide Fälle:
//   A. Purge ohne Bestätigung wird verweigert, mit Bestätigung gelöscht.
//   B. Soft Delete erhält Akte und Büro-Daten, sperrt die Archiv-
//      Wiederherstellung und lässt sich aufheben; der Purge bleibt endgültig.
import assert from 'node:assert/strict';
import {
  db,
  read,
  owner,
  actor,
  rejectsWith,
  alice,
  officeA,
} from './legal-base-db-harness.mjs';

const seedAct = async (key, title) => {
  const act = (await read(
    `INSERT INTO public.legal_acts (
       jurisdiction, canonical_key, title, short_title, description,
       created_by, updated_by
     ) VALUES ('land', $1, $2, 'F03', 'F-03-Prüfung', $3, $3)
     RETURNING id, revision`,
    [key, title, alice],
  ))[0];
  const version = (await read(
    `INSERT INTO public.legal_act_versions (
       act_id, version_kind, version_label, status, completeness,
       valid_from, source_key, content_hash, imported_by
     ) VALUES (
       $1, 'consolidated', 'Fassung 2026', 'in_force', 'unknown',
       DATE '2026-01-01', 'manual-f03', repeat('b',64), $2
     ) RETURNING id`,
    [act.id, alice],
  ))[0];
  const provision = (await read(
    `INSERT INTO public.legal_provisions (act_id, canonical_key, provision_type, created_by)
     VALUES ($1, $2, 'paragraph', $3) RETURNING id`,
    [act.id, `${key}-p1`, alice],
  ))[0];
  await db.query(
    `INSERT INTO public.legal_provision_versions (
       act_id, act_version_id, provision_id, label, text_content,
       completeness, valid_from, source_key, content_hash, imported_by
     ) VALUES (
       $1,$2,$3,'§ 1','F-03-Wortlaut.','unknown',
       DATE '2026-01-01','manual-f03',repeat('c',64),$4
     )`,
    [act.id, version.id, provision.id, alice],
  );
  return { act, version, provision };
};

const seedOfficeData = async (target, suffix) => {
  const task = (await read(
    `INSERT INTO public.tasks (tenant_id, user_id, title)
     VALUES ($1,$2,$3) RETURNING id`,
    [officeA, alice, `Aufgabe ${suffix}`],
  ))[0];
  await db.query(
    `INSERT INTO public.law_text_highlights (
       tenant_id, user_id, act_id, provision_id, version_id, paragraph_label, quote
     ) VALUES ($1,$2,$3,$4,$5,'§ 1','F-03-Wortlaut.')`,
    [officeA, alice, target.act.id, target.provision.id, target.version.id],
  );
  await db.query(
    `INSERT INTO public.law_private_notes (
       tenant_id, user_id, act_id, provision_id, version_id, paragraph_label, body
     ) VALUES ($1,$2,$3,$4,$5,'§ 1','Private Notiz zu F-03.')`,
    [officeA, alice, target.act.id, target.provision.id, target.version.id],
  );
  await db.query(
    `INSERT INTO public.law_task_links (
       tenant_id, task_id, act_id, provision_id, version_id, paragraph_label, created_by
     ) VALUES ($1,$2,$3,$4,$5,'§ 1',$6)`,
    [officeA, task.id, target.act.id, target.provision.id, target.version.id, alice],
  );
  await db.query(
    `INSERT INTO public.legal_watchlist (tenant_id, user_id, legal_act_id)
     VALUES ($1,$2,$3)`,
    [officeA, alice, target.act.id],
  );
};

const officeCounts = async (actId) => (await read(
  `SELECT
     (SELECT count(*)::integer FROM public.law_text_highlights WHERE act_id=$1) AS highlights,
     (SELECT count(*)::integer FROM public.law_private_notes WHERE act_id=$1) AS notes,
     (SELECT count(*)::integer FROM public.law_task_links WHERE act_id=$1) AS tasks,
     (SELECT count(*)::integer FROM public.legal_watchlist WHERE legal_act_id=$1) AS watches`,
  [actId],
))[0];

const assertOfficeCounts = async (actId, expected, label) => {
  const counts = await officeCounts(actId);
  assert.deepEqual(
    counts,
    { highlights: expected, notes: expected, tasks: expected, watches: expected },
    label,
  );
};

try {
  await owner();

  // Der registrierte Selbsttest des Selbsttest-Centers besteht vollständig und
  // rollt seine Daten zurück; er läuft als Superadmin.
  await actor(alice);
  const selftest = (await read(
    'SELECT public.legal_corpus_soft_delete_selftest() AS result',
  ))[0].result;
  assert.equal(
    selftest.ok,
    true,
    `Soft-Delete-Selbsttest besteht: ${JSON.stringify(selftest.checks)}`,
  );
  assert.equal(selftest.mode, 'rollback');

  await owner();

  // Fall A: Purge ohne Bestätigung wird verweigert, mit Bestätigung gelöscht.
  const purged = await seedAct('selftest.f03-purge', 'F-03 Purge-Akte');
  await seedOfficeData(purged, 'Purge');
  await read(
    `UPDATE public.legal_acts
     SET archived_at = now(), archived_by = $2, archive_reason = 'F-03-Prüfung'
     WHERE id = $1`,
    [purged.act.id, alice],
  );
  assertOfficeCounts(purged.act.id, 1, 'Büro-Daten bestehen vor dem Purge');

  await actor(alice);
  const usage = (await read(
    'SELECT public.legal_corpus_admin_act_usage($1) AS result',
    [purged.act.id],
  ))[0].result;
  assert.equal(usage.text_highlights, 1, 'Textmarkierung wird gezählt');
  assert.equal(usage.private_notes, 1, 'private Notiz wird gezählt');
  assert.equal(usage.task_links, 1, 'Aufgabenbezug wird gezählt');
  assert.equal(usage.watchlist, 1, 'Beobachtung wird gezählt');

  await rejectsWith(
    read('SELECT public.legal_corpus_admin_act_purge($1,$2,false)', [
      purged.act.id,
      purged.act.revision,
    ]),
    '55000',
    'Purge mit Büro-Daten verlangt eine ausdrückliche Bestätigung',
  );

  assert.deepEqual(
    await officeCounts(purged.act.id),
    { highlights: 1, notes: 1, tasks: 1, watches: 1 },
    'Verweigerter Purge lässt die Büro-Daten unangetastet',
  );

  const purgeResult = (await read(
    'SELECT public.legal_corpus_admin_act_purge($1,$2,true) AS result',
    [purged.act.id, purged.act.revision],
  ))[0].result;
  assert.equal(purgeResult.text_highlights, 1, 'Purge meldet die gelöschte Textmarkierung');
  assert.equal(purgeResult.private_notes, 1, 'Purge meldet die gelöschte private Notiz');
  assert.equal(purgeResult.task_links, 1, 'Purge meldet den gelöschten Aufgabenbezug');
  assert.equal(purgeResult.watchlist, 1, 'Purge meldet die gelöschte Beobachtung');

  await owner();
  assert.equal(
    (await read('SELECT count(*)::integer AS n FROM public.legal_acts WHERE id=$1', [purged.act.id]))[0].n,
    0,
    'Bestätigter Purge entfernt die Akte',
  );
  await assertOfficeCounts(purged.act.id, 0, 'Bestätigter Purge entfernt die Büro-Daten');

  // Fall B: Soft Delete erhält alles; Purge bleibt der endgültige Schritt.
  const soft = await seedAct('selftest.f03-soft', 'F-03 Soft-Delete-Akte');
  await seedOfficeData(soft, 'Soft');
  assertOfficeCounts(soft.act.id, 1, 'Büro-Daten bestehen vor dem Soft Delete');

  await actor(alice);
  const softResult = (await read(
    'SELECT public.legal_corpus_admin_act_soft_delete($1,$2,$3) AS result',
    [soft.act.id, soft.act.revision, 'F-03: nur ausblenden'],
  ))[0].result;
  assert.ok(softResult.deleted_at, 'Soft Delete setzt den Marker');
  assert.equal(softResult.text_highlights, 1, 'Soft Delete meldet die erhaltene Textmarkierung');
  assert.equal(softResult.private_notes, 1, 'Soft Delete meldet die erhaltene private Notiz');
  assert.equal(softResult.task_links, 1, 'Soft Delete meldet den erhaltenen Aufgabenbezug');
  assert.equal(softResult.watchlist, 1, 'Soft Delete meldet die erhaltene Beobachtung');

  await owner();
  assert.equal(
    (await read('SELECT archive_reason FROM public.legal_acts WHERE id=$1', [soft.act.id]))[0].archive_reason,
    'Soft Delete: F-03: nur ausblenden',
    'Soft Delete markiert den Archivgrund als Ausblendung',
  );
  assert.equal(
    (await read('SELECT count(*)::integer AS n FROM public.legal_acts WHERE id=$1', [soft.act.id]))[0].n,
    1,
    'Soft Delete lässt die Akte bestehen',
  );
  assert.equal(
    (await read('SELECT deleted_at IS NOT NULL AS deleted FROM public.legal_acts WHERE id=$1', [soft.act.id]))[0].deleted,
    true,
    'Die Akte ist nach dem Soft Delete ausgeblendet',
  );
  await assertOfficeCounts(soft.act.id, 1, 'Soft Delete erhält alle Büro-Daten');

  const softRevision = (await read(
    'SELECT revision FROM public.legal_acts WHERE id=$1',
    [soft.act.id],
  ))[0].revision;

  await actor(alice);
  await rejectsWith(
    read('SELECT public.legal_corpus_admin_act_restore($1,$2)', [soft.act.id, softRevision]),
    '55000',
    'Soft Delete sperrt die Archiv-Wiederherstellung',
  );
  const restored = (await read(
    'SELECT public.legal_corpus_admin_act_soft_delete_restore($1,$2) AS result',
    [soft.act.id, softRevision],
  ))[0].result;
  assert.equal(restored.deleted_at, null, 'Soft Delete lässt sich aufheben');
  assert.equal(restored.archived_at, null, 'Das Aufheben macht die Akte wieder sichtbar');

  await owner();
  await assertOfficeCounts(
    soft.act.id,
    1,
    'Büro-Daten überstehen den Soft Delete und seine Aufhebung',
  );

  const purgeRevision = (await read(
    'SELECT revision FROM public.legal_acts WHERE id=$1',
    [soft.act.id],
  ))[0].revision;
  await actor(alice);
  await rejectsWith(
    read('SELECT public.legal_corpus_admin_act_purge($1,$2,false)', [soft.act.id, purgeRevision]),
    '55000',
    'Auch nach dem Soft Delete verlangt der Purge eine Bestätigung',
  );
  const finalPurge = (await read(
    'SELECT public.legal_corpus_admin_act_purge($1,$2,true) AS result',
    [soft.act.id, purgeRevision],
  ))[0].result;
  assert.equal(finalPurge.text_highlights, 1);

  await owner();
  assert.equal(
    (await read('SELECT count(*)::integer AS n FROM public.legal_acts WHERE id=$1', [soft.act.id]))[0].n,
    0,
    'Der bestätigte Purge entfernt die zuvor ausgeblendete Akte endgültig',
  );
  await assertOfficeCounts(soft.act.id, 0, 'Der endgültige Purge entfernt die Büro-Daten');

  // Fall C: Archivierte Akten verweigern den Soft Delete, damit ihr
  // Archivgrund erhalten bleibt; dort bleibt der Purge der endgültige Weg.
  const archived = await seedAct('selftest.f03-archived', 'F-03 Archivierte Akte');
  await db.query(
    `UPDATE public.legal_acts
     SET archived_at = now(), archived_by = $2, archive_reason = 'F-03: archiviert'
     WHERE id = $1`,
    [archived.act.id, alice],
  );
  await actor(alice);
  await rejectsWith(
    read('SELECT public.legal_corpus_admin_act_soft_delete($1,$2,$3)', [
      archived.act.id,
      archived.act.revision,
      'F-03: unzulässig',
    ]),
    '22023',
    'Archivierte Akten verweigern den Soft Delete',
  );
  await owner();
  assert.equal(
    (await read('SELECT count(*)::integer AS n FROM public.legal_acts WHERE id=$1', [archived.act.id]))[0].n,
    1,
    'Die archivierte Akte bleibt nach der Verweigerung erhalten',
  );

  console.log(
    'F-03 bestanden: Der Purge zählt Textmarkierungen, private Notizen, Aufgabenbezüge und Beobachtungen, verweigert ohne Bestätigung und löscht mit Bestätigung; der Soft Delete erhält Akte und Büro-Daten, sperrt die Archiv-Wiederherstellung, lässt sich aufheben und macht die Akte wieder sichtbar; der Purge bleibt der endgültige Schritt.',
  );
} finally {
  await owner();
}
