// Mandantenprivate Norm-Notizen und aggregierte Corpus-Nutzung.
// Die Migration 20261204000000 wird unverändert über den gemeinsamen
// PGlite-Harness eingespielt; nur Auth, Mitgliedschaften und Berechtigungen
// sind simuliert.
import assert from 'node:assert/strict';
import {
  db,
  read,
  owner,
  actor,
  rejectsWith,
  officeA,
  officeB,
  alice,
  bob,
  clara,
  inactive,
} from './legal-base-db-harness.mjs';

const NOTE_BODY = 'Interner Hinweis: Frist und Zuständigkeit prüfen.';
const QUESTION_TITLE = 'Interne Frage zur Norm';

const createAct = async () => {
  await owner();
  const act = (await read(
    'SELECT * FROM private.legal_selftest_create_act($1,$2,$3,$4)',
    [officeA, 'Notiztestgesetz', 'NTG', 'land'],
  ))[0];
  const version = (await read(
    'SELECT id FROM public.legal_act_versions WHERE act_id = $1 LIMIT 1',
    [act.id],
  ))[0];
  const provision = (await read(
    'SELECT id FROM public.legal_provisions WHERE act_id = $1 LIMIT 1',
    [act.id],
  ))[0];
  return { actId: act.id, versionId: version.id, provisionId: provision.id };
};

const saveNote = async (args) => {
  const values = [...args];
  while (values.length < 10) values.push(null);
  return (await read(
    `SELECT public.law_provision_note_save(
       $1,$2,$3,$4,$5,$6,$7,$8,$9,$10
     ) AS note`,
    values,
  ))[0].note;
};

const listNotes = async (tenant, actId, provisionId, versionId = null) =>
  (await read(
    'SELECT public.law_provision_notes_list($1,$2,$3,$4) AS page',
    [tenant, actId, provisionId, versionId],
  ))[0].page;

try {
  const { actId, versionId, provisionId } = await createAct();

  // Eine sichtbare Wissensfrage im Büro A und eine im Büro B.
  const questionA = 'aaaaaaaa-1111-4111-8111-111111111111';
  const questionB = 'bbbbbbbb-2222-4222-8222-222222222222';
  await owner();
  await db.query(
    `INSERT INTO public.knowledge_questions
       (id, tenant_id, title, created_by, updated_by)
     VALUES ($1,$2,$3,$4,$4), ($5,$6,$3,$7,$7)`,
    [questionA, officeA, QUESTION_TITLE, alice, questionB, officeB, bob],
  );
  await db.query(
    `INSERT INTO public.profiles (user_id, tenant_id, display_name)
     VALUES ($1,$2,'Clara Beispiel')`,
    [clara, officeA],
  );

  // 1. Anlegen mit Fassungs- und Fragenbezug; Autor und Datum werden geliefert.
  await actor(clara);
  const created = await saveNote([
    officeA, actId, provisionId, versionId, questionA, NOTE_BODY, null, null,
    '(2)', 'law-abs-2~2',
  ]);
  assert.equal(created.body, NOTE_BODY);
  assert.equal(created.paragraph_label, '(2)');
  assert.equal(created.paragraph_anchor, 'law-abs-2~2');
  assert.equal(created.version_id, versionId);
  assert.equal(created.question_id, questionA);
  assert.equal(created.revision, 1);
  assert.equal(created.created_by, clara);

  let page = await listNotes(officeA, actId, provisionId, versionId);
  assert.equal(page.total, 1);
  assert.equal(page.items[0].author_name, 'Clara Beispiel');
  assert.equal(page.items[0].paragraph_anchor, 'law-abs-2~2');
  assert.equal(page.items[0].version_label, 'Selbsttestfassung');
  assert.equal(page.items[0].question_title, QUESTION_TITLE);
  assert.equal(page.items[0].can_edit, true);

  // 2. Fremde Notizen sind lesbar, aber nicht änderbar oder löschbar.
  await actor(alice);
  const foreignPage = await listNotes(officeA, actId, provisionId);
  assert.equal(foreignPage.items[0].can_edit, false);
  await rejectsWith(
    saveNote([officeA, actId, provisionId, null, null, 'Fremde Änderung', created.id, 1]),
    '42501',
    'Superadmin darf fremde Notiz nicht ändern',
  );
  await rejectsWith(
    read('SELECT public.law_provision_note_delete($1,$2)', [officeA, created.id]),
    '42501',
    'Superadmin darf fremde Notiz nicht löschen',
  );

  // 3. Andere Büros sehen die Notiz weder über die RPC noch direkt über RLS.
  await actor(bob);
  await rejectsWith(
    listNotes(officeA, actId, provisionId),
    '42501',
    'Büro B darf Notizen von Büro A nicht auflisten',
  );
  const leaked = await read(
    'SELECT id FROM public.law_provision_notes WHERE id = $1',
    [created.id],
  );
  assert.equal(leaked.length, 0, 'RLS versteckt Notizen anderer Büros');

  // 4. Direkte Schreibpfade sind gesperrt.
  await actor(clara);
  await rejectsWith(
    db.query(
      `INSERT INTO public.law_provision_notes
         (tenant_id, act_id, provision_id, body, created_by, updated_by)
       VALUES ($1,$2,$3,'Direkt',$4,$4)`,
      [officeA, actId, provisionId, clara],
    ),
    '42501',
    'Direkter INSERT bleibt gesperrt',
  );

  // 5. Revision schützt vor stillen Überschreibungen.
  await rejectsWith(
    saveNote([officeA, actId, provisionId, null, null, 'Änderung', created.id, 99]),
    '40001',
    'Veraltete Revision wird abgelehnt',
  );
  const updated = await saveNote([
    officeA, actId, provisionId, null, null, 'Aktualisierter Hinweis.', created.id, 1,
  ]);
  assert.equal(updated.revision, 2);
  assert.equal(updated.body, 'Aktualisierter Hinweis.');
  assert.equal(updated.version_id, null);
  assert.equal(updated.paragraph_anchor, 'law-abs-2~2', 'Änderung ohne Anker erhält den gespeicherten Anker');

  // 6. Inaktive Mitglieder und fremde Fragen werden abgewiesen.
  await actor(inactive);
  await rejectsWith(
    listNotes(officeA, actId, provisionId),
    '42501',
    'Inaktives Mitglied hat keinen Zugriff',
  );
  await actor(clara);
  await rejectsWith(
    saveNote([officeA, actId, provisionId, null, questionB, 'Fremde Frage', null, null]),
    '22023',
    'Frage eines anderen Büros wird abgelehnt',
  );
  const otherAct = await createAct();
  await actor(clara);
  await rejectsWith(
    saveNote([
      officeA,
      otherAct.actId,
      otherAct.provisionId,
      null,
      null,
      'Verschobene Notiz',
      created.id,
      updated.revision,
    ]),
    '22023',
    'Eine Notiz lässt sich nicht auf eine andere Norm verschieben',
  );
  await rejectsWith(
    saveNote([officeA, actId, provisionId, 'cccccccc-3333-4333-8333-333333333333', null, 'Unbekannte Fassung', null, null]),
    '22023',
    'Unbekannte Fassung wird abgelehnt',
  );

  // 7. Löschen darf nur die verfassende Person.
  await actor(clara);
  assert.equal(
    (await read('SELECT public.law_provision_note_delete($1,$2) AS ok', [officeA, created.id]))[0].ok,
    true,
  );
  page = await listNotes(officeA, actId, provisionId);
  assert.equal(page.total, 0);

  // 8. Aggregierte Nutzung: Zählwerte und Akte, aber keine Inhalte oder Büro-IDs.
  await owner();
  await db.query(
    `INSERT INTO public.knowledge_law_links
       (tenant_id, legal_act_id, question_id, created_by)
     VALUES ($1,$2,$3,$4), ($5,$2,$6,$7)`,
    [officeA, actId, questionA, alice, officeB, questionB, bob],
  );
  await actor(clara);
  const noteForUsage = await saveNote([
    officeA, actId, provisionId, null, null, NOTE_BODY, null, null,
  ]);
  assert.ok(noteForUsage.id);

  await actor(alice);
  const usage = (await read('SELECT public.legal_corpus_admin_usage(30) AS usage'))[0].usage;
  assert.equal(usage.totals.questions, 2);
  assert.equal(usage.totals.open_questions, 2);
  assert.equal(usage.totals.answered_questions, 0);
  assert.equal(usage.totals.offices, 2);
  assert.equal(usage.totals.notes, 1);
  const actUsage = usage.acts.find((entry) => entry.id === actId);
  assert.ok(actUsage, 'Die genutzte Akte erscheint in der Auswertung');
  assert.equal(actUsage.questions, 2);
  assert.equal(actUsage.open_questions, 2);
  assert.equal(actUsage.offices, 2);

  const serialized = JSON.stringify(usage);
  assert.ok(!serialized.includes(QUESTION_TITLE), 'Keine Fragetexte in der Auswertung');
  assert.ok(!serialized.includes(NOTE_BODY), 'Keine Notizinhalte in der Auswertung');
  assert.ok(!serialized.includes(officeA), 'Keine Büro-IDs in der Auswertung');
  assert.ok(!serialized.includes(officeB), 'Keine Büro-IDs in der Auswertung');
  assert.ok(!serialized.includes(clara), 'Keine Autor-IDs in der Auswertung');

  await actor(clara);
  await rejectsWith(
    read('SELECT public.legal_corpus_admin_usage(30)'),
    '42501',
    'Nur Superadmins sehen die aggregierte Nutzung',
  );

  console.log(
    'Norm-Notizen und Corpus-Nutzung bestanden: CRUD, Autorprüfung, Mandantentrennung, Revisionsschutz, optionaler Fragenbezug, aggregierte Kennzahlen ohne Inhalte oder Bürozuordnung.',
  );
} finally {
  await owner();
}
