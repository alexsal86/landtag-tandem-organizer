// Wissensbezüge auf der einheitlichen Gesetzesbasis in PGlite.
// Es gibt nur den zentralen Rechtsbestand; Fragen, Antworten, Zuordnungen und
// Normbezüge bleiben mandantenbezogen und werden ausschließlich über RPCs
// geschrieben.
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

// PGlite bringt pg_trgm nicht mit. Der unscharfe Titelfallback von
// knowledge_qa_list wird hier deterministisch nachgebildet, damit der Test
// nicht von optionalen Datenbankerweiterungen abhängt.
await owner();
await db.exec(`
  CREATE SCHEMA IF NOT EXISTS extensions;
  CREATE OR REPLACE FUNCTION extensions.similarity(text, text) RETURNS real
    LANGUAGE sql IMMUTABLE AS $$ SELECT CASE WHEN $1 = $2 THEN 1::real ELSE 0::real END $$;
  CREATE OR REPLACE FUNCTION extensions.word_similarity(text, text) RETURNS real
    LANGUAGE sql IMMUTABLE AS $$ SELECT CASE WHEN $1 = $2 THEN 1::real ELSE 0::real END $$;
`);

const createAct = async (title, shortTitle) => {
  await owner();
  const act = (await read(
    'SELECT * FROM private.legal_selftest_create_act($1,$2,$3)',
    [officeA, title, shortTitle],
  ))[0];
  await actor(alice);
  return act;
};

const askWithLaw = async (
  tenant, act, title, provision = null, date = null,
) => (await read(
  'SELECT * FROM public.knowledge_qa_create_question_with_law($1,$2,$3,$4,$5,$6,$7)',
  [tenant, title, '', null, act.id, provision, date],
))[0];

const ask = async (tenant, title) =>
  (await read('SELECT * FROM public.knowledge_qa_create_question($1,$2)', [tenant, title]))[0];

const reload = async id =>
  (await read('SELECT * FROM public.knowledge_questions WHERE id=$1', [id]))[0];

const createLink = async (question, act, provision = null, date = null) =>
  (await read(
    'SELECT * FROM public.knowledge_law_link_create($1,$2,$3,$4,$5)',
    [question.id, act.id, question.revision, provision, date],
  ))[0];

// Der Cursor ist für den Client undurchsichtig: Er wird nur unverändert
// zurückgegeben. Eine Zeichenkette gilt als bereits serialisierter Cursor,
// damit auch ungültige Zeiger geprüft werden können.
const serializedCursor = cursor =>
  cursor == null
    ? null
    : typeof cursor === 'string'
      ? cursor
      : JSON.stringify(cursor);

const lawKnowledge = async (
  tenant, act, mode = 'all', provision = null, status = '', limit = 50, cursor = null,
) =>
  (await read(
    'SELECT * FROM public.law_knowledge_list($1,$2,$3,$4,$5,$6,$7::jsonb)',
    [tenant, act.id, limit, mode, provision, status, serializedCursor(cursor)],
  ))[0];

const qaPage = async (tenant, query, status, act) =>
  (await read(
    "SELECT * FROM public.knowledge_qa_list($1,$2,$3,20,NULL,'','','updated','','',$4)",
    [tenant, query, status, act.id],
  ))[0];

try {
  await actor(alice);
  const act = await createAct('Landesbauordnung', 'LBO');
  const otherAct = await createAct('Baugesetzbuch', 'BauGB');

  // 1. Keine lokale Gesetzes-ID mehr.
  const columns = (await read(`
    SELECT column_name FROM information_schema.columns
    WHERE table_schema='public' AND table_name='knowledge_law_links'
  `)).map(row => row.column_name);
  assert.ok(columns.includes('legal_act_id'));
  assert.ok(!columns.includes('law_id'));
  assert.equal((await read("SELECT to_regclass('public.laws') AS t"))[0].t, null);

  // 2. Frage mit zentralem Bezug wird atomar angelegt.
  let question = await askWithLaw(officeA, act, 'Frage zur LBO', '  § 23 Abs. 2  ', '2026-01-01');
  assert.equal(question.tenant_id, officeA);
  assert.equal(question.created_by, alice);
  const firstLink = (await read(
    'SELECT * FROM public.knowledge_law_links WHERE question_id=$1 AND tenant_id=$2',
    [question.id, officeA],
  ))[0];
  assert.equal(firstLink.legal_act_id, act.id);
  assert.equal(firstLink.provision_reference, '§ 23 Abs. 2');
  assert.equal(
    (firstLink.legal_as_of instanceof Date
      ? firstLink.legal_as_of.toISOString()
      : String(firstLink.legal_as_of)).slice(0, 10),
    '2026-01-01',
  );

  // 3. Doppelte Identität und Eingabegrenzen.
  await rejectsWith(
    createLink(question, act, '§ 23 Abs. 2', '2026-01-01'),
    '23505',
    'Doppelter identischer Bezug',
  );
  const second = await createLink(question, act, '   ');
  assert.equal(second.provision_reference, null, 'Leere Normangabe wird NULL');
  question = await reload(question.id);
  assert.equal(question.revision, 3, 'Jeder Bezug erhöht die Frage-Revision');
  await rejectsWith(
    createLink(question, act, 'x'.repeat(201)),
    '22023',
    'Zu lange Normangabe',
  );
  await rejectsWith(
    createLink(question, act, '§ 1\nAbs. 2'),
    '22023',
    'Steuerzeichen in der Normangabe',
  );
  await rejectsWith(
    createLink(question, otherAct, null, '2026-02-30'),
    '22008',
    'Ungültiges Rechtsstand-Datum',
  );
  await rejectsWith(
    read(
      'SELECT * FROM public.knowledge_law_link_create($1,$2,$3)',
      [question.id, '00000000-0000-4000-8000-000000000000', question.revision],
    ),
    '42501',
    'Unbekannter Rechtsakt',
  );

  // 4. Bezug umhängen und entfernen.
  let moved = (await read(
    'SELECT * FROM public.knowledge_law_link_update($1,$2,$3,$4,$5)',
    [second.id, question.revision, otherAct.id, '§ 9', '2026-03-01'],
  ))[0];
  assert.equal(moved.legal_act_id, otherAct.id);
  assert.equal(moved.provision_reference, '§ 9');
  question = await reload(question.id);
  await rejectsWith(
    read(
      'SELECT * FROM public.knowledge_law_link_update($1,$2,$3,$4,$5)',
      [moved.id, question.revision - 1, act.id, null, null],
    ),
    'PT409',
    'Veraltete Revision beim Umhängen',
  );
  await rejectsWith(
    read('SELECT public.knowledge_law_link_remove($1,$2)', [moved.id, question.revision - 1]),
    'PT409',
    'Veraltete Revision beim Entfernen',
  );
  await read('SELECT public.knowledge_law_link_remove($1,$2)', [moved.id, question.revision]);
  assert.equal(
    (await read('SELECT count(*)::int AS n FROM public.knowledge_law_links WHERE id=$1', [moved.id]))[0].n,
    0,
  );

  // 5. Sammelzuordnung ist atomar und überspringt Duplikate.
  const q2 = await ask(officeA, 'Zweite Frage');
  const q3 = await ask(officeA, 'Dritte Frage');
  await createLink(q2, act, '§ 1', '2026-04-01');
  const bulk = (await read(
    'SELECT public.knowledge_law_link_assign_many($1,$2,$3,$4) AS result',
    [act.id, [q2.id, q3.id, question.id], '§ 1', '2026-04-01'],
  ))[0].result;
  assert.equal(bulk.assigned.length, 2);
  assert.equal(bulk.skipped.length, 1);
  assert.ok(bulk.skipped.includes(q2.id));
  assert.equal(
    (await read(
      "SELECT count(*)::int AS n FROM public.knowledge_law_links WHERE tenant_id=$1 AND question_id=ANY($2)",
      [officeA, [q2.id, q3.id]],
    ))[0].n,
    2,
  );

  // 6. Lesesichten bleiben mandantenbezogen.
  let page = await lawKnowledge(officeA, act);
  assert.equal(Number(page.total_count), 3);
  assert.equal(Number(page.visible_count), 3);
  page = await lawKnowledge(officeA, act, 'exact', '§ 1');
  assert.equal(Number(page.total_count), 3);
  page = await lawKnowledge(officeA, act, 'none');
  assert.equal(Number(page.total_count), 0, 'Keine allgemeinen Bezüge ohne Paragraph');
  page = await lawKnowledge(officeA, act, 'all', null, 'open');
  assert.equal(Number(page.total_count), 3, 'Unbeantwortete Fragen zählen als offen');
  page = await lawKnowledge(officeA, act, 'all', null, 'verified');
  assert.equal(Number(page.total_count), 0);

  const filtered = await qaPage(officeA, '', 'open', act);
  assert.equal(Number(filtered.total_count), 3, 'Gesetzesfilter der Wissensliste');
  assert.equal(
    new Set(filtered.items.map(item => item.id)).size,
    filtered.items.length,
    'Keine Duplikate durch mehrere Normen',
  );
  const byTitle = await qaPage(officeA, 'Landesbauordnung', 'open', act);
  assert.equal(Number(byTitle.total_count), 3, 'Gesetzestitel wird durchsucht');

  // Die Liste sortiert nach der neuesten Frage bzw. Antwort. Reine
  // Metadatenänderungen (z. B. updated_at) verschieben keinen Eintrag.
  await owner();
  await read(
    "UPDATE public.knowledge_questions SET created_at='2026-01-01T10:00:00Z', answered_at='2026-01-10T10:00:00Z', answer_updated_at='2026-01-10T10:00:00Z', updated_at='2026-06-01T10:00:00Z', revision=revision+1 WHERE id=$1",
    [q2.id],
  );
  await read(
    "UPDATE public.knowledge_questions SET created_at='2026-02-01T10:00:00Z', answered_at=NULL, answer_updated_at=NULL, updated_at='2026-03-01T10:00:00Z', revision=revision+1 WHERE id=$1",
    [q3.id],
  );
  await read(
    "UPDATE public.knowledge_questions SET created_at='2025-12-01T10:00:00Z', answered_at=NULL, answer_updated_at=NULL, updated_at='2026-01-01T10:00:00Z', revision=revision+1 WHERE id=$1",
    [question.id],
  );
  await actor(alice);
  let ordered = await lawKnowledge(officeA, act);
  assert.deepEqual(
    ordered.items.map(item => item.id),
    [q3.id, q2.id, question.id],
    'Neueste Frage zuerst, nicht die zuletzt geänderte Metadatenzeile',
  );

  await owner();
  await read(
    "UPDATE public.knowledge_questions SET answered_at='2026-04-01T10:00:00Z', answer_updated_at='2026-04-01T10:00:00Z', revision=revision+1 WHERE id=$1",
    [q2.id],
  );
  await read(
    "UPDATE public.knowledge_questions SET updated_at='2026-05-01T10:00:00Z', revision=revision+1 WHERE id=$1",
    [q3.id],
  );
  await actor(alice);
  ordered = await lawKnowledge(officeA, act);
  assert.deepEqual(
    ordered.items.map(item => item.id),
    [q2.id, q3.id, question.id],
    'Neueste Antwort zuerst, obwohl ein anderer Eintrag später bearbeitet wurde',
  );

  // Der Keyset-Cursor folgt derselben Sortierung und meldet die harte Grenze.
  assert.equal(ordered.limit_cap, 50, 'Die Wissensliste nennt ihre harte Seitengrenze');
  const firstKnowledge = await lawKnowledge(officeA, act, 'all', null, '', 2);
  assert.deepEqual(firstKnowledge.items.map(item => item.id), [q2.id, q3.id]);
  assert.ok(firstKnowledge.next_cursor, 'Seite 1 meldet einen Cursor');
  const restKnowledge = await lawKnowledge(
    officeA, act, 'all', null, '', 2, firstKnowledge.next_cursor,
  );
  assert.deepEqual(restKnowledge.items.map(item => item.id), [question.id]);
  assert.equal(restKnowledge.next_cursor, null, 'Die letzte Seite meldet keinen Cursor');
  await rejectsWith(
    lawKnowledge(officeA, act, 'all', null, '', 20, {}),
    '22023',
    'Leerer Cursor wird abgelehnt',
  );
  await rejectsWith(
    lawKnowledge(officeA, act, 'all', null, '', 20, '[]'),
    '22023',
    'Cursor mit falschem Typ wird abgelehnt',
  );
  // Ein neuer Eintrag vor der gelieferten Position verschiebt die Folgeseite
  // über den Cursor nicht: kein Eintrag wird doppelt geliefert.
  const lateQuestion = await askWithLaw(officeA, act, 'Späte Frage', '§ 5', '2026-06-01');
  const stableKnowledge = await lawKnowledge(
    officeA, act, 'all', null, '', 2, firstKnowledge.next_cursor,
  );
  assert.deepEqual(
    stableKnowledge.items.map(item => item.id),
    [question.id],
    'Die Folgeseite bleibt trotz neuer Frage stabil',
  );
  assert.ok(
    !stableKnowledge.items.some(item => item.id === lateQuestion.id),
    'Der neue Eintrag erscheint nicht rückwirkend in der Folgeseite',
  );
  await owner();
  await read('DELETE FROM public.knowledge_questions WHERE id=$1', [lateQuestion.id]);
  await actor(alice);

  await actor(bob);
  await rejectsWith(
    lawKnowledge(officeA, act),
    '42501',
    'Fremdes Büro liest keine Wissensbezüge',
  );
  await rejectsWith(
    createLink({ id: q2.id, revision: 1 }, act),
    '42501',
    'Fremdes Büro schreibt keinen Bezug',
  );
  assert.equal(Number((await lawKnowledge(officeB, act)).total_count), 0);

  // 7. Direkte Schreibpfade sind gesperrt.
  await actor(alice);
  await rejectsWith(
    read(
      "INSERT INTO public.knowledge_law_links(tenant_id,question_id,legal_act_id,created_by) VALUES($1,$2,$3,$4)",
      [officeA, q2.id, act.id, alice],
    ),
    '42501',
    'Direkter Insert in Wissensbezüge',
  );
  await rejectsWith(
    read("UPDATE public.knowledge_law_links SET provision_reference='X' WHERE id=$1", [firstLink.id]),
    '42501',
    'Direktes Update in Wissensbezüge',
  );

  // 8. Mitglieder ohne Schreibrecht lesen, schreiben aber nicht.
  await actor(clara);
  const claraPage = await lawKnowledge(officeA, act);
  assert.equal(Number(claraPage.total_count), 3);
  const q2Current = await reload(q2.id);
  const claraLink = (await read(
    'SELECT * FROM public.knowledge_law_link_create($1,$2,$3,$4)',
    [q2.id, act.id, q2Current.revision, '§ 99'],
  ))[0];
  assert.equal(claraLink.created_by, clara, 'Mitglieder mit knowledge.write dürfen zuordnen');
  await read('SELECT public.knowledge_law_link_remove($1,$2)', [claraLink.id, q2Current.revision + 1]);
  await actor(inactive);
  await rejectsWith(lawKnowledge(officeA, act), '42501', 'Inaktive Mitgliedschaft');

  // 9. Server-Selbsttests der Bezüge, des Lebenszyklus, der Detailaktionen
  //    und des Gesetzesfilters laufen vollständig zurückgerollt.
  await actor(alice);
  const before = (await read('SELECT count(*)::int AS n FROM public.knowledge_law_links'))[0].n;
  for (const name of [
    'knowledge_law_links_selftest',
    'knowledge_law_links_lifecycle_selftest',
    'knowledge_law_detail_actions_selftest',
    'knowledge_qa_law_filter_selftest',
  ]) {
    const result = (await read(`SELECT public.${name}($1) AS result`, [officeA]))[0].result;
    assert.equal(result.ok, true, `${name}: ${JSON.stringify(result)}`);
  }
  assert.equal(
    (await read('SELECT count(*)::int AS n FROM public.knowledge_law_links'))[0].n,
    before,
    'Selbsttests hinterlassen keine Bezüge',
  );
  await actor(clara);
  const again = (await read(
    'SELECT public.knowledge_qa_law_filter_selftest($1) AS result',
    [officeA],
  ))[0].result;
  assert.equal(again.ok, true, JSON.stringify(again));

  // 11. Archivierte Fragen halten ihre Gesetzesbezüge entfernbar; nur
  //     zusammengeführte Fragen und übernommene Zuordnungen bleiben gesperrt.
  await actor(alice);
  const archivedQuestion = await ask(officeA, 'Archivierte Frage mit Bezug');
  const archivedLink = await createLink(archivedQuestion, act, null, null);
  const archivedBefore = await reload(archivedQuestion.id);
  await owner();
  await db.query(
    `UPDATE public.knowledge_questions
     SET archived_at = now(),
         archived_by = $2,
         archive_reason = 'F-05: archiviert',
         metadata_event = 'question_archived',
         metadata_revision = metadata_revision + 1,
         revision = revision + 1
     WHERE id = $1`,
    [archivedQuestion.id, alice],
  );
  await actor(alice);
  const archivedAfter = await reload(archivedQuestion.id);
  assert.notEqual(archivedAfter.revision, archivedBefore.revision);
  await read('SELECT public.knowledge_law_link_remove($1,$2)', [
    archivedLink.id,
    archivedAfter.revision,
  ]);
  assert.equal(
    (await read(
      'SELECT count(*)::int AS n FROM public.knowledge_law_links WHERE id=$1',
      [archivedLink.id],
    ))[0].n,
    0,
    'Archivierte Fragen halten Gesetzesbezüge entfernbar',
  );

  console.log('Wissensbezüge bestanden: legal_act_id statt lokalem Gesetz, atomare Frage mit Bezug, Duplikat- und Eingabegrenzen, Umhängen mit Revisionen, Entfernen, atomare Sammelzuordnung, mandantenbezogene Lese- und Filterpfade, gesperrte Direktschreibpfade, Rechte- und Mandantengrenzen, entfernbare Bezüge an archivierten Fragen sowie zurückgerollte Selbsttests.');
} catch (error) {
  console.error(error.message, error.code ?? '', error.query ?? '', error.stack);
  process.exitCode = 1;
} finally {
  await db.close();
}
