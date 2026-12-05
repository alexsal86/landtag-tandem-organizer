// PGlite-Prüfung für F-03: Purge-Zähler, Bestätigungen, Soft Delete und
// Wiederherstellung einschließlich aller personenbezogenen Bezüge.
//
// Geprüft werden:
//   A. Alle zehn Nutzungszähler werden gezählt; der Purge verlangt eine
//      Bestätigung und meldet jeden Zähler; danach sind alle Bezüge fort.
//   B. Jeder einzelne Bezug löst allein die Bestätigungspflicht aus.
//   C. Soft Delete erhält Akte, Fassungen und alle Bezüge; die Archiv-
//      Wiederherstellung ist gesperrt, der Soft Delete lässt sich aufheben,
//      danach funktionieren Archivierung und Wiederherstellung mit Erhalt.
//   D. Reguläre Nutzer erhalten für alle sechs RPCs 42501.
//   E. Archivierte Akten verweigern den Soft Delete.
import assert from 'node:assert/strict';
import {
  db,
  read,
  owner,
  actor,
  rejectsWith,
  alice,
  bob,
  officeA,
  officeB,
} from './legal-base-db-harness.mjs';

const newestRevision = async (actId) =>
  (await read('SELECT revision FROM public.legal_acts WHERE id = $1', [actId]))[0].revision;

const seedAct = async (key, title) => {
  await owner();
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
  await actor(alice);
  await read('SELECT public.legal_act_version_publish($1)', [version.id]);
  await owner();
  const refreshed = (await read(
    'SELECT * FROM public.legal_acts WHERE id = $1',
    [act.id],
  ))[0];
  return { act: refreshed, version, provision };
};

const archiveAct = async (actId) => {
  const revision = await newestRevision(actId);
  await actor(alice);
  return (await read(
    'SELECT public.legal_corpus_admin_act_archive($1,$2,$3) AS result',
    [actId, revision, 'F-03: archiviert für den Purge'],
  ))[0].result;
};

const seedQuestion = async (suffix) => (await owner(), await read(
  `INSERT INTO public.knowledge_questions (tenant_id, title, created_by, updated_by)
   VALUES ($1, $2, $3, $3) RETURNING id`,
  [officeA, `F-03-Frage ${suffix}`, alice],
))[0];

const seedReference = async (target, category, suffix) => {
  await owner();
  switch (category) {
    case 'text_highlights':
      await db.query(
        `INSERT INTO public.law_text_highlights (
           tenant_id, user_id, act_id, provision_id, version_id, paragraph_label, quote
         ) VALUES ($1,$2,$3,$4,$5,'§ 1','F-03-Wortlaut.')`,
        [officeA, alice, target.act.id, target.provision.id, target.version.id],
      );
      return;
    case 'private_notes':
      await db.query(
        `INSERT INTO public.law_private_notes (
           tenant_id, user_id, act_id, provision_id, version_id, paragraph_label, body
         ) VALUES ($1,$2,$3,$4,$5,'§ 1','Private Notiz zu F-03.')`,
        [officeA, alice, target.act.id, target.provision.id, target.version.id],
      );
      return;
    case 'task_links': {
      const task = (await read(
        `INSERT INTO public.tasks (tenant_id, user_id, title)
         VALUES ($1,$2,$3) RETURNING id`,
        [officeA, alice, `Aufgabe ${suffix}`],
      ))[0];
      await db.query(
        `INSERT INTO public.law_task_links (
           tenant_id, task_id, act_id, provision_id, version_id, paragraph_label, created_by
         ) VALUES ($1,$2,$3,$4,$5,'§ 1',$6)`,
        [officeA, task.id, target.act.id, target.provision.id, target.version.id, alice],
      );
      return;
    }
    case 'watchlist':
      await db.query(
        `INSERT INTO public.legal_watchlist (tenant_id, user_id, legal_act_id)
         VALUES ($1,$2,$3)`,
        [officeA, alice, target.act.id],
      );
      return;
    case 'provision_notes':
      await db.query(
        `INSERT INTO public.law_provision_notes (
           tenant_id, act_id, provision_id, version_id, body, created_by, updated_by
         ) VALUES ($1,$2,$3,$4,'Provisionelle Notiz zu F-03.',$5,$5)`,
        [officeA, target.act.id, target.provision.id, target.version.id, alice],
      );
      return;
    case 'faction_notes':
      await db.query(
        `INSERT INTO public.law_fraktion_notes (
           fraktion_tenant_id, act_id, provision_id, body, created_by, updated_by
         ) VALUES ($1,$2,$3,'Fraktionsnotiz zu F-03.',$4,$4)`,
        [officeB, target.act.id, target.provision.id, alice],
      );
      return;
    case 'links': {
      const question = await seedQuestion(suffix);
      await db.query(
        `INSERT INTO public.knowledge_law_links (
           tenant_id, legal_act_id, question_id, created_by
         ) VALUES ($1,$2,$3,$4)`,
        [officeA, target.act.id, question.id, alice],
      );
      return;
    }
    case 'comments': {
      const question = await seedQuestion(suffix);
      await db.query(
        `INSERT INTO public.knowledge_law_links (
           tenant_id, legal_act_id, question_id, created_by
         ) VALUES ($1,$2,$3,$4)`,
        [officeA, target.act.id, question.id, alice],
      );
      await db.query(
        `INSERT INTO public.knowledge_question_comments (
           tenant_id, question_id, created_by, body
         ) VALUES ($1,$2,$3,'Kommentar zu F-03.')`,
        [officeA, question.id, alice],
      );
      return;
    }
    case 'proceedings':
      await db.query(
        `INSERT INTO public.parlis_proceedings (
           legislature, vorgangs_id, titel, drucksache, vorgangstyp, datum
         ) VALUES (17, $1, $2, '17/1', 'Gesetzentwurf', DATE '2026-01-01')`,
        [`F03-${suffix}`, `F-03 Vorgang ${suffix}`],
      );
      await db.query(
        `INSERT INTO public.law_proceedings (
           tenant_id, legal_act_id, legislature, vorgangs_id, relation_type,
           created_by, updated_by
         ) VALUES ($1,$2,17,$3,'gesetzentwurf',$4,$4)`,
        [officeA, target.act.id, `F03-${suffix}`, alice],
      );
      return;
    default:
      throw new Error(`Unbekannter Bezug ${category}`);
  }
};

const officeCounts = async (actId) => (await read(
  `SELECT
     (SELECT count(*)::integer FROM public.law_text_highlights WHERE act_id=$1) AS text_highlights,
     (SELECT count(*)::integer FROM public.law_private_notes WHERE act_id=$1) AS private_notes,
     (SELECT count(*)::integer FROM public.law_task_links WHERE act_id=$1) AS task_links,
     (SELECT count(*)::integer FROM public.legal_watchlist WHERE legal_act_id=$1) AS watchlist,
     (SELECT count(*)::integer FROM public.law_provision_notes WHERE act_id=$1) AS provision_notes,
     (SELECT count(*)::integer FROM public.law_fraktion_notes WHERE act_id=$1) AS faction_notes,
     (SELECT count(*)::integer FROM public.knowledge_law_links WHERE legal_act_id=$1) AS links,
     (SELECT count(*)::integer FROM public.law_proceedings WHERE legal_act_id=$1) AS proceedings,
     (SELECT count(*)::integer
        FROM public.knowledge_question_comments c
        JOIN public.knowledge_law_links l
          ON l.question_id = c.question_id AND l.tenant_id = c.tenant_id
       WHERE l.legal_act_id=$1) AS comments`,
  [actId],
))[0];

const usageOf = async (actId) => {
  await actor(alice);
  return (await read(
    'SELECT public.legal_corpus_admin_act_usage($1) AS result',
    [actId],
  ))[0].result;
};

const categories = [
  'links',
  'questions',
  'comments',
  'proceedings',
  'provision_notes',
  'faction_notes',
  'text_highlights',
  'private_notes',
  'task_links',
  'watchlist',
];

const categoriesToSeed = [
  'text_highlights',
  'private_notes',
  'task_links',
  'watchlist',
  'provision_notes',
  'faction_notes',
  'links',
  'comments',
  'proceedings',
];

const allExpected = () => ({
  ...Object.fromEntries(categories.map((category) => [category, 1])),
  links: 2,
  questions: 2,
  comments: 1,
});

const seeded = async (key) => {
  const target = await seedAct(`selftest.${key}`, `F-03 ${key}`);
  for (const [index, category] of categoriesToSeed.entries()) {
    await seedReference(target, category, `${key}-${index}`);
  }
  return target;
};

const expectAllCounters = async (actId, expected, label) => {
  const expectedFor = (category) =>
    typeof expected === 'number' ? expected : expected[category];
  const usage = await usageOf(actId);
  await owner();
  for (const category of categories) {
    assert.equal(
      usage[category],
      expectedFor(category),
      `${label}: Zähler ${category} erwartet ${expectedFor(category)}, erhalten ${usage[category]}`,
    );
  }
  const counts = await officeCounts(actId);
  for (const category of categoriesToSeed) {
    assert.equal(
      counts[category],
      expectedFor(category),
      `${label}: Zeile ${category} erwartet ${expectedFor(category)}, erhalten ${counts[category]}`,
    );
  }
};

try {
  await owner();

  // Der registrierte Selbsttest besteht vollständig und rollt zurück.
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

  // Fall A: alle Zähler, Bestätigung, Purge-Ergebnis und Ende aller Bezüge.
  const all = await seeded('all');
  await expectAllCounters(all.act.id, allExpected(), 'Alle Bezüge vor dem Purge');

  await archiveAct(all.act.id);
  await actor(alice);
  await rejectsWith(
    read('SELECT public.legal_corpus_admin_act_purge($1,$2,false)', [
      all.act.id,
      await newestRevision(all.act.id),
    ]),
    '55000',
    'Purge mit personenbezogenen Bezügen verlangt eine Bestätigung',
  );
  await owner();
  await expectAllCounters(all.act.id, allExpected(), 'Verweigerter Purge lässt alle Bezüge bestehen');

  await actor(alice);
  const purge = (await read(
    'SELECT public.legal_corpus_admin_act_purge($1,$2,true) AS result',
    [all.act.id, await newestRevision(all.act.id)],
  ))[0].result;
  const expectedAfterGate = allExpected();
  for (const category of categories.filter((name) => name !== 'tenants')) {
    const field = category === 'links' ? 'links_released' : category;
    assert.equal(
      purge[field],
      expectedAfterGate[category],
      `Purge meldet Zähler ${category}`,
    );
  }
  assert.equal(purge.tenants, undefined, 'Purge meldet den internen Mandantenzähler nicht');

  await owner();
  assert.equal(
    (await read('SELECT count(*)::integer AS n FROM public.legal_acts WHERE id=$1', [all.act.id]))[0].n,
    0,
    'Bestätigter Purge entfernt die Akte',
  );
  assert.deepEqual(
    await officeCounts(all.act.id),
    Object.fromEntries(categoriesToSeed.map((category) => [category, 0])),
    'Bestätigter Purge entfernt alle Bezüge',
  );

  // Fall B: jeder einzelne Bezug löst allein die Bestätigungspflicht aus.
  for (const category of categoriesToSeed) {
    const target = await seedAct(`selftest.${category}`, `F-03 ${category}`);
    await seedReference(target, category, category);
    const usage = await usageOf(target.act.id);
    assert.equal(usage[category], 1, `Einzelner Bezug ${category} wird gezählt`);
    await archiveAct(target.act.id);
    await actor(alice);
    await rejectsWith(
      read('SELECT public.legal_corpus_admin_act_purge($1,$2,false)', [
        target.act.id,
        await newestRevision(target.act.id),
      ]),
      '55000',
      `Einzelner Bezug ${category} verlangt eine Bestätigung`,
    );
    const single = (await read(
      'SELECT public.legal_corpus_admin_act_purge($1,$2,true) AS result',
      [target.act.id, await newestRevision(target.act.id)],
    ))[0].result;
    const counter = category === 'links' ? 'links_released' : category;
    assert.equal(single[counter], 1, `Purge meldet den Einzelbezug ${category}`);
    await owner();
    assert.equal(
      (await read('SELECT count(*)::integer AS n FROM public.legal_acts WHERE id=$1', [target.act.id]))[0].n,
      0,
      `Einzelner Bezug ${category}: Akte ist nach dem Purge fort`,
    );
  }

  // Fall C: Soft Delete und Wiederherstellung mit allen Bezügen.
  const soft = await seeded('soft');
  await actor(alice);
  const softResult = (await read(
    'SELECT public.legal_corpus_admin_act_soft_delete($1,$2,$3) AS result',
    [soft.act.id, soft.act.revision, 'F-03: nur ausblenden'],
  ))[0].result;
  assert.ok(softResult.deleted_at, 'Soft Delete setzt den Sichtbarkeitsmarker');
  assert.equal(softResult.text_highlights, 1);
  assert.equal(softResult.private_notes, 1);
  assert.equal(softResult.task_links, 1);
  assert.equal(softResult.watchlist, 1);

  await owner();
  const afterSoft = await officeCounts(soft.act.id);
  const softExpected = allExpected();
  assert.equal(afterSoft.links, softExpected.links, 'Soft Delete erhält Gesetzesbezüge');
  assert.equal(afterSoft.comments, softExpected.comments, 'Soft Delete erhält Kommentare');
  assert.equal(afterSoft.proceedings, 1, 'Soft Delete erhält Vorgänge');
  assert.equal(afterSoft.provision_notes, 1, 'Soft Delete erhält Normnotizen');
  assert.equal(afterSoft.faction_notes, 1, 'Soft Delete erhält Fraktionsnotizen');
  await expectAllCounters(soft.act.id, allExpected(), 'Soft Delete erhält alle Zähler');

  const softRevision = await newestRevision(soft.act.id);
  await actor(alice);
  await rejectsWith(
    read('SELECT public.legal_corpus_admin_act_restore($1,$2)', [soft.act.id, softRevision]),
    '55000',
    'Soft Delete sperrt die Archiv-Wiederherstellung',
  );
  const softRestored = (await read(
    'SELECT public.legal_corpus_admin_act_soft_delete_restore($1,$2) AS result',
    [soft.act.id, softRevision],
  ))[0].result;
  assert.equal(softRestored.deleted_at, null, 'Soft Delete lässt sich aufheben');
  assert.equal(softRestored.archived_at, null, 'Das Aufheben macht die Akte sichtbar');

  await owner();
  assert.equal(
    (await read('SELECT delete_reason FROM public.legal_acts WHERE id=$1', [soft.act.id]))[0].delete_reason,
    null,
    'Das Aufheben leert den Löschgrund',
  );
  await expectAllCounters(soft.act.id, allExpected(), 'Alle Bezüge überstehen den Soft Delete');

  const restoreRevision = await newestRevision(soft.act.id);
  await actor(alice);
  const archiveResult = (await read(
    'SELECT public.legal_corpus_admin_act_archive($1,$2,$3) AS result',
    [soft.act.id, restoreRevision, 'F-03: archiviert für die Wiederherstellung'],
  ))[0].result;
  assert.ok(archiveResult.archived_at, 'Archivierung setzt den Archivmarker');
  const restoreRevision2 = await newestRevision(soft.act.id);
  const restored = (await read(
    'SELECT public.legal_corpus_admin_act_restore($1,$2) AS result',
    [soft.act.id, restoreRevision2],
  ))[0].result;
  assert.equal(restored.archived_at, null, 'Archiv-Wiederherstellung macht die Akte sichtbar');
  assert.equal(restored.archived_by, null);
  assert.equal(restored.archive_reason, null);

  await owner();
  await expectAllCounters(soft.act.id, allExpected(), 'Alle Bezüge überstehen Archivierung und Wiederherstellung');

  await archiveAct(soft.act.id);
  await actor(alice);
  const finalPurge = (await read(
    'SELECT public.legal_corpus_admin_act_purge($1,$2,true) AS result',
    [soft.act.id, await newestRevision(soft.act.id)],
  ))[0].result;
  assert.equal(finalPurge.watchlist, 1);
  await owner();
  assert.deepEqual(
    await officeCounts(soft.act.id),
    Object.fromEntries(categoriesToSeed.map((category) => [category, 0])),
    'Der bestätigte Purge entfernt auch die zuvor erhaltenen Bezüge',
  );

  // Fall D: reguläre Nutzer erhalten für alle sechs RPCs 42501.
  const deniedAct = await seedAct('selftest.denied', 'F-03 Zugriffsschutz');
  await actor(bob);
  await rejectsWith(
    read('SELECT public.legal_corpus_admin_act_usage($1)', [deniedAct.act.id]),
    '42501',
    'Nutzungszähler ohne Superadmin',
  );
  await rejectsWith(
    read('SELECT public.legal_corpus_admin_act_purge($1,$2,true)', [deniedAct.act.id, deniedAct.act.revision]),
    '42501',
    'Purge ohne Superadmin',
  );
  await rejectsWith(
    read('SELECT public.legal_corpus_admin_act_soft_delete($1,$2,$3)', [
      deniedAct.act.id,
      deniedAct.act.revision,
      'F-03 unzulässig',
    ]),
    '42501',
    'Soft Delete ohne Superadmin',
  );
  await rejectsWith(
    read('SELECT public.legal_corpus_admin_act_soft_delete_restore($1,$2)', [
      deniedAct.act.id,
      deniedAct.act.revision,
    ]),
    '42501',
    'Aufheben des Soft Delete ohne Superadmin',
  );
  await rejectsWith(
    read('SELECT public.legal_corpus_admin_act_archive($1,$2,$3)', [
      deniedAct.act.id,
      deniedAct.act.revision,
      'F-03 unzulässig',
    ]),
    '42501',
    'Archivierung ohne Superadmin',
  );
  await rejectsWith(
    read('SELECT public.legal_corpus_admin_act_restore($1,$2)', [
      deniedAct.act.id,
      deniedAct.act.revision,
    ]),
    '42501',
    'Wiederherstellung ohne Superadmin',
  );

  // Fall E: archivierte Akten verweigern den Soft Delete.
  const archivedAct = await seedAct('selftest.archived', 'F-03 Archiviert');
  await db.query(
    `UPDATE public.legal_acts
     SET archived_at = now(), archived_by = $2, archive_reason = 'F-03: archiviert'
     WHERE id = $1`,
    [archivedAct.act.id, alice],
  );
  await actor(alice);
  await rejectsWith(
    read('SELECT public.legal_corpus_admin_act_soft_delete($1,$2,$3)', [
      archivedAct.act.id,
      archivedAct.act.revision,
      'F-03: unzulässig',
    ]),
    '22023',
    'Archivierte Akten verweigern den Soft Delete',
  );

  console.log(
    'F-03 bestanden: alle elf Nutzungszähler und personenbezogenen Bezüge werden gezählt; jeder einzelne Bezug löst die Bestätigungspflicht aus; der Purge meldet jeden gemeldeten Zähler (der interne Mandantenzähler bleibt im Nutzungs-RPC) und entfernt danach alle Bezüge; Soft Delete und Aufhebung erhalten Akte, Fassungen und Bezüge; Archivierung und Wiederherstellung funktionieren mit Erhalt; sechs RPCs verweigern regulären Nutzern den Zugriff; archivierte Akten verweigern den Soft Delete.',
  );
} finally {
  await owner();
}
