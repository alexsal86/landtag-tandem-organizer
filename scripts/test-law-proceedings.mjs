// Parlamentarische Vorgänge und Chronik auf der einheitlichen Gesetzesbasis.
// Zuordnungen hängen ausschließlich an legal_act_id; die PARLIS-Originale
// bleiben unverändert, Wissen bleibt im Büro.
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
  inactive,
} from './legal-base-db-harness.mjs';

const createAct = async (tenant = officeA, title = 'Landesbauordnung') => {
  await owner();
  const act = (await read(
    'SELECT * FROM private.legal_selftest_create_act($1,$2,$3)',
    [tenant, title, 'LBO'],
  ))[0];
  await actor(alice);
  return act;
};

const createLink = async (
  tenant, act, legislature, vorgangsId, relation = 'gesetzentwurf', provision = null, note = null,
) => (await read(
  'SELECT * FROM public.law_proceeding_link_create($1,$2,$3,$4,$5,$6,$7)',
  [tenant, act.id, legislature, vorgangsId, relation, provision, note],
))[0];

const updateLink = async (link, revision, relation, provision = null, note = null) =>
  (await read(
    'SELECT * FROM public.law_proceeding_link_update($1,$2,$3,$4,$5)',
    [link.id, revision, relation, provision, note],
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

const listPage = async (
  tenant, act, legislature = null, relation = null, limit = 20, cursor = null,
) =>
  (await read(
    'SELECT * FROM public.law_proceeding_list($1,$2,$3,$4,$5,$6::jsonb)',
    [tenant, act.id, legislature, relation, limit, serializedCursor(cursor)],
  ))[0];

const chronology = async (
  tenant, act, kind = 'all', from = null, to = null, provision = null, limit = 20, cursor = null,
) => (await read(
  'SELECT * FROM public.law_chronology($1,$2,$3,$4,$5,$6,$7,$8::jsonb)',
  [tenant, act.id, kind, from, to, provision, limit, serializedCursor(cursor)],
))[0];

const insertProceeding = async (legislature, vorgangsId, title) => {
  await owner();
  await read(
    `INSERT INTO public.parlis_proceedings(legislature,vorgangs_id,titel,drucksache,vorgangstyp,datum)
     VALUES($1,$2,$3,$4,'Gesetzentwurf',DATE '2026-02-01')`,
    [legislature, vorgangsId, title, `Drucksache ${legislature}/1`],
  );
  await actor(alice);
};

try {
  await actor(alice);
  const act = await createAct();
  await insertProceeding(16, 'V-16-001', 'Vorgang 16/1');
  await insertProceeding(17, 'V-17-001', 'Vorgang 17/1');

  // 1. Lokale Gesetzes-IDs sind verschwunden.
  const columns = (await read(`
    SELECT column_name FROM information_schema.columns
    WHERE table_schema='public' AND table_name='law_proceedings'
  `)).map(row => row.column_name);
  assert.ok(columns.includes('legal_act_id'));
  assert.ok(!columns.includes('law_id'));
  const eventColumns = (await read(`
    SELECT column_name FROM information_schema.columns
    WHERE table_schema='public' AND table_name='law_proceeding_events'
  `)).map(row => row.column_name);
  assert.ok(eventColumns.includes('legal_act_id'));
  assert.ok(!eventColumns.includes('law_id'));

  // 2. Anlegen, Trimmen, Duplikate und Validierung.
  let link = await createLink(officeA, act, 16, 'V-16-001', 'gesetzentwurf', '  Art. 1  ', '  Bezug  ');
  assert.equal(link.legal_act_id, act.id);
  assert.equal(link.provision_reference, 'Art. 1');
  assert.equal(link.note, 'Bezug');
  assert.equal(link.created_by, alice);
  assert.equal(link.updated_by, alice);
  assert.equal(link.revision, 1);

  await rejectsWith(
    createLink(officeA, act, 16, 'V-16-001', 'gesetzentwurf'),
    '23505',
    'Doppelte Zuordnung',
  );
  await rejectsWith(
    createLink(officeA, act, 16, 'V-16-001', 'erfunden'),
    '22023',
    'Ungültige Einordnung',
  );
  await rejectsWith(
    createLink(officeA, act, 16, 'V-UNBEKANNT', 'antrag'),
    '23503',
    'Unbekannter Vorgang',
  );
  await rejectsWith(
    updateLink(link, 99, 'stellungnahme'),
    'PT409',
    'Veraltete Revision',
  );

  const second = await createLink(officeA, act, 17, 'V-17-001', 'aenderungsantrag');
  assert.notEqual(second.id, link.id);
  link = await updateLink(link, 1, 'stellungnahme', 'Art. 2', 'Überarbeitet');
  assert.equal(link.revision, 2);
  assert.equal(link.relation_type, 'stellungnahme');
  assert.equal(link.provision_reference, 'Art. 2');

  // 3. Liste filtert nach Wahlperiode und Einordnung.
  let page = await listPage(officeA, act);
  assert.equal(Number(page.total_count), 2);
  assert.equal(page.items.length, 2);
  const only16 = await listPage(officeA, act, 16);
  assert.deepEqual(only16.items.map(item => item.vorgangs_id), ['V-16-001']);
  const onlyAmend = await listPage(officeA, act, null, 'aenderungsantrag');
  assert.deepEqual(onlyAmend.items.map(item => item.vorgangs_id), ['V-17-001']);
  assert.equal(Number((await listPage(officeA, act, 99)).total_count), 0);
  const paged = await listPage(officeA, act, null, null, 1);
  assert.equal(paged.items.length, 1);
  assert.ok(Number(paged.total_count) >= 2);
  assert.equal(paged.limit_cap, 50, 'Die Vorgangsliste nennt ihre harte Seitengrenze');
  assert.ok(paged.next_cursor, 'Seite 1 meldet einen Cursor, solange weitere Einträge folgen');
  const pagedNext = await listPage(officeA, act, null, null, 1, paged.next_cursor);
  assert.equal(pagedNext.items.length, 1);
  assert.notEqual(pagedNext.items[0].id, paged.items[0].id, 'Die Folgeseite wiederholt keinen Eintrag');
  await rejectsWith(
    listPage(officeA, act, null, null, 20, {}),
    '22023',
    'Leerer Vorgangs-Cursor wird abgelehnt',
  );
  await rejectsWith(
    listPage(officeA, act, null, null, 20, []),
    '22023',
    'Vorgangs-Cursor mit falschem Typ wird abgelehnt',
  );

  // 4. Verlauf ist append-only und mandantenbezogen.
  await rejectsWith(
    read(
      "INSERT INTO public.law_proceeding_events(tenant_id,link_id,legal_act_id,event_type,revision,snapshot) VALUES($1,$2,$3,'created',1,'{}')",
      [officeA, link.id, act.id],
    ),
    '42501',
    'Direkte Verlaufseinträge sind gesperrt',
  );
  const events = await read(
    'SELECT event_type,revision FROM public.law_proceeding_events WHERE link_id=$1 ORDER BY created_at,id',
    [link.id],
  );
  assert.deepEqual(events.map(row => row.event_type), ['created', 'updated']);

  // 5. Chronik verbindet Wissen und Vorgänge.
  const question = (await read(
    'SELECT * FROM public.knowledge_qa_create_question_with_law($1,$2,$3,$4,$5,$6,$7)',
    [officeA, 'Chronikfrage', '', null, act.id, 'Art. 1', '2026-01-15'],
  ))[0];
  const questionLink = (await read(
    'SELECT id FROM public.knowledge_law_links WHERE question_id=$1 AND legal_act_id=$2 AND superseded_at IS NULL',
    [question.id, act.id],
  ))[0];
  const questionRevision = (await read(
    'SELECT revision FROM public.knowledge_questions WHERE id=$1',
    [question.id],
  ))[0].revision;
  const createdEvents = (await read(
    "SELECT count(*)::int AS n FROM public.knowledge_question_events WHERE question_id=$1 AND event_type='law_link_created'",
    [question.id],
  ))[0].n;
  assert.equal(
    createdEvents,
    1,
    'Das Anlegen erzeugt ein Ereignis, das die Chronik ausblendet',
  );
  await read(
    'SELECT public.knowledge_law_link_update($1,$2,$3,$4,$5)',
    [questionLink.id, questionRevision, act.id, 'Art. 1', '2026-02-01'],
  );
  let chronik = await chronology(officeA, act);
  assert.equal(
    Number(chronik.total_count),
    4,
    'Zwei Vorgänge, ein Wissenseintrag und die Änderung des Gesetzesbezugs',
  );
  assert.equal(chronik.limit_cap, 50, 'Die Chronik nennt ihre harte Seitengrenze');
  const chronikFirst = await chronology(officeA, act, 'all', null, null, null, 2);
  assert.equal(chronikFirst.items.length, 2);
  assert.ok(chronikFirst.next_cursor, 'Seite 1 meldet einen Cursor');
  const chronikRest = await chronology(
    officeA, act, 'all', null, null, null, 2, chronikFirst.next_cursor,
  );
  assert.equal(chronikRest.items.length, 2);
  assert.equal(chronikRest.next_cursor, null, 'Die letzte Seite meldet keinen Cursor');
  const chronikKeys = item => `${item.kind}:${item.id}`;
  const pagedKeys = [...chronikFirst.items, ...chronikRest.items].map(chronikKeys);
  assert.equal(new Set(pagedKeys).size, 4, 'Der Cursor liefert jede Chronikzeile genau einmal');
  assert.deepEqual(
    pagedKeys.slice().sort(),
    chronik.items.map(chronikKeys).sort(),
    'Die Cursor-Seiten ergeben zusammen die vollständige Chronik',
  );
  await rejectsWith(
    chronology(officeA, act, 'all', null, null, null, 20, {}),
    '22023',
    'Leerer Chronik-Cursor wird abgelehnt',
  );
  await rejectsWith(
    chronology(officeA, act, 'all', null, null, null, 20, '[]'),
    '22023',
    'Chronik-Cursor mit falschem Typ wird abgelehnt',
  );
  assert.ok(
    chronik.items.every(item => item.event_type !== 'law_link_created'),
    'Die Chronik zeigt keinen Eintrag zum Anlegen des Gesetzesbezugs',
  );
  const linkUpdates = chronik.items.filter(
    item => item.event_type === 'law_link_updated',
  );
  assert.equal(linkUpdates.length, 1, 'Die Chronik zeigt die Änderung des Gesetzesbezugs');
  assert.equal(linkUpdates[0].kind, 'event');
  const eventsOnly = await chronology(officeA, act, 'event');
  assert.equal(Number(eventsOnly.total_count), 1);
  assert.ok(eventsOnly.items.every(item => item.kind === 'event'));
  assert.ok(chronik.items.some(item => item.kind === 'knowledge'));
  assert.ok(chronik.items.some(item => item.kind === 'proceeding'));
  assert.ok(chronik.items.every(item =>
    ['knowledge', 'proceeding', 'event'].includes(item.kind)));
  const proceedingsOnly = await chronology(officeA, act, 'proceeding');
  assert.ok(proceedingsOnly.items.every(item => item.kind === 'proceeding'));
  const knowledgeOnly = await chronology(officeA, act, 'knowledge');
  assert.equal(Number(knowledgeOnly.total_count), 1);
  assert.equal(knowledgeOnly.items[0].legal_as_of, '2026-02-01');

  // 5a. Unbeantwortete Fragen werden in Chronik, Zeitraumfiltern und
  // Kennzahlen gleich behandelt: Tag der Frage, offen, kein Wissensstand.
  const openState = (await read(
    `SELECT answered_at,
            (created_at AT TIME ZONE 'Europe/Berlin')::date AS question_day
     FROM public.knowledge_questions WHERE id=$1`,
    [question.id],
  ))[0];
  assert.equal(openState.answered_at, null, 'Die Chronikfrage ist noch unbeantwortet');
  const openItem = knowledgeOnly.items.find(item => item.question_id === question.id);
  assert.ok(openItem, 'Die offene Frage erscheint in der Chronik');
  assert.equal(openItem.open, true, 'Die Chronik kennzeichnet die fehlende Antwort');
  assert.equal(openItem.knowledge_as_of, null, 'Ohne Antwort gibt es keinen Wissensstand');
  const asDay = value =>
    (value instanceof Date ? value.toISOString() : String(value)).slice(0, 10);
  const openDay = asDay(openState.question_day);
  assert.equal(
    asDay(openItem.event_date),
    openDay,
    'Die offene Frage zählt in der Chronik mit dem Tag der Frage',
  );
  const allDays = await chronology(officeA, act);
  assert.equal(
    Number(allDays.total_count),
    4,
    'Ohne Zeitraumfilter bleibt die offene Frage in der Chronik',
  );
  const inOpenDay = await chronology(officeA, act, 'knowledge', openDay, openDay);
  assert.equal(Number(inOpenDay.total_count), 1, 'Der Zeitraumfilter zählt die offene Frage');
  assert.equal(inOpenDay.items.length, 1, 'Der Zeitraumfilter zeigt die offene Frage');
  const beforeOpenDay = await chronology(officeA, act, 'knowledge', '2000-01-01', '2000-12-31');
  assert.equal(
    Number(beforeOpenDay.total_count),
    0,
    'Ein Zeitraum vor der Frage enthält die offene Frage nicht',
  );
  const knowledgeCounts = (await read(
    'SELECT * FROM public.law_knowledge_list($1,$2,$3)',
    [officeA, act.id, 50],
  ))[0];
  assert.equal(
    Number(knowledgeCounts.open_count),
    Number(inOpenDay.total_count),
    'Kennzahlen und Chronik zählen dieselbe offene Frage',
  );
  const archived = (await read(
    'SELECT * FROM public.knowledge_qa_create_question_with_law($1,$2,$3,$4,$5,$6,$7)',
    [officeA, 'Archivierte Chronikfrage', '', null, act.id, null, null],
  ))[0];
  await read(
    "SELECT * FROM public.knowledge_qa_manage($1,$2,'archive')",
    [archived.id, archived.revision],
  );
  const afterArchive = await chronology(officeA, act);
  assert.equal(
    Number(afterArchive.total_count),
    4,
    'Archivierte Fragen erscheinen nicht als offenes Wissen in der Chronik',
  );
  const countsAfterArchive = (await read(
    'SELECT * FROM public.law_knowledge_list($1,$2,$3)',
    [officeA, act.id, 50],
  ))[0];
  assert.equal(
    Number(countsAfterArchive.open_count),
    1,
    'Archivierte Fragen zählen nicht als offen',
  );
  const ordering = (await read(
    'SELECT public.law_knowledge_ordering_selftest($1) AS result',
    [officeA],
  ))[0].result;
  assert.equal(ordering.ok, true, 'Der Sortier-Selbsttest ist erfolgreich');
  assert.equal(ordering.checks.newestAnswerFirst, true);
  assert.equal(ordering.checks.newestQuestionOrAnswerFirst, true);
  assert.equal(ordering.checks.updatedAtIgnored, true);

  const byProvision = await chronology(officeA, act, 'all', null, null, 'Art. 1');
  assert.ok(Number(byProvision.total_count) >= 1);
  assert.ok(byProvision.items.every(item =>
    `${item.provision_reference ?? ''}`.includes('Art. 1')));

  // Ereignisse zu einer anderen Akte erscheinen nicht in dieser Chronik.
  await owner();
  const otherAct = (await read(
    'SELECT * FROM private.legal_selftest_create_act($1,$2,$3)',
    [officeA, 'Zweites Gesetz', 'ZWEI'],
  ))[0];
  await actor(alice);
  const otherQuestion = (await read(
    'SELECT * FROM public.knowledge_qa_create_question_with_law($1,$2,$3,$4,$5,$6,$7)',
    [officeA, 'Andere Frage', '', null, otherAct.id, 'Art. 9', '2026-03-01'],
  ))[0];
  const otherLink = (await read(
    'SELECT id FROM public.knowledge_law_links WHERE question_id=$1 AND legal_act_id=$2 AND superseded_at IS NULL',
    [otherQuestion.id, otherAct.id],
  ))[0];
  const otherRevision = (await read(
    'SELECT revision FROM public.knowledge_questions WHERE id=$1',
    [otherQuestion.id],
  ))[0].revision;
  await read(
    'SELECT public.knowledge_law_link_update($1,$2,$3,$4,$5)',
    [otherLink.id, otherRevision, otherAct.id, 'Art. 9', '2026-03-15'],
  );
  const afterOtherAct = await chronology(officeA, act);
  assert.equal(
    Number(afterOtherAct.total_count),
    4,
    'Änderungen an einer anderen Akte erscheinen nicht in dieser Chronik',
  );
  assert.ok(afterOtherAct.items.every(item => item.title !== 'Andere Frage'));

  // Mehrdeutige Bezüge: Das Ereignis nennt keine Norm, statt die falsche zu zeigen.
  const ambiguousRevision = (await read(
    'SELECT revision FROM public.knowledge_questions WHERE id=$1',
    [otherQuestion.id],
  ))[0].revision;
  await read(
    'SELECT * FROM public.knowledge_law_link_create($1,$2,$3,$4,$5)',
    [otherQuestion.id, otherAct.id, ambiguousRevision, 'Art. 10', null],
  );
  const revisionAfterSecond = (await read(
    'SELECT revision FROM public.knowledge_questions WHERE id=$1',
    [otherQuestion.id],
  ))[0].revision;
  await read(
    'SELECT public.knowledge_law_link_update($1,$2,$3,$4,$5)',
    [otherLink.id, revisionAfterSecond, otherAct.id, 'Art. 11', '2026-03-20'],
  );
  const ambiguous = await chronology(officeA, otherAct);
  const ambiguousEvents = ambiguous.items.filter(
    item => item.event_type === 'law_link_updated',
  );
  assert.equal(ambiguousEvents.length, 2);
  const ambiguousWithoutNorm = ambiguousEvents.filter(
    item => item.provision_reference === null,
  );
  assert.equal(
    ambiguousWithoutNorm.length,
    1,
    'Mehrdeutige Bezüge nennen keine womöglich falsche Norm',
  );
  assert.equal(ambiguousWithoutNorm[0].legal_as_of, null);
  assert.ok(
    ambiguousEvents.every(item => item.provision_reference !== 'Art. 10'),
    'Kein Ereignis gibt den unveränderten zweiten Bezug als geänderte Norm aus',
  );
  const ambiguousKnowledge = ambiguous.items
    .filter(item => item.kind === 'knowledge')
    .map(item => item.provision_reference)
    .sort();
  assert.deepEqual(ambiguousKnowledge, ['Art. 10', 'Art. 11']);

  // Ein neues Ereignis vor der bereits gelieferten Position darf die
  // Folgeseite über den Cursor weder doppeln noch einen noch nicht
  // gelieferten Eintrag überspringen.
  const currentQuestionRevision = (await read(
    'SELECT revision FROM public.knowledge_questions WHERE id=$1',
    [question.id],
  ))[0].revision;
  await read(
    'SELECT public.knowledge_law_link_update($1,$2,$3,$4,$5)',
    [questionLink.id, currentQuestionRevision, act.id, 'Art. 1', '2026-02-03'],
  );
  const stableChronikRest = await chronology(
    officeA, act, 'all', null, null, null, 2, chronikFirst.next_cursor,
  );
  assert.deepEqual(
    stableChronikRest.items.map(chronikKeys),
    chronikRest.items.map(chronikKeys),
    'Die Folgeseite bleibt trotz neuerem Ereignis stabil',
  );

  // 6. Mandantengrenzen für Lesen und Schreiben.
  await actor(bob);
  await rejectsWith(listPage(officeA, act), '42501', 'Fremdes Büro liest keine Vorgänge');
  await rejectsWith(chronology(officeA, act), '42501', 'Fremdes Büro liest keine Chronik');
  await rejectsWith(
    createLink(officeA, act, 17, 'V-17-001', 'antrag'),
    '42501',
    'Fremdes Büro schreibt keine Zuordnung',
  );
  const bobChronik = await chronology(officeB, act);
  assert.ok(bobChronik.items.every(item => item.kind === 'knowledge' ? false : true),
    'Zentraler Rechtsakt zeigt im fremden Büro keine fremden Wissenseinträge');

  // 7. Entfernen mit Revision und Rechteprüfung.
  await actor(alice);
  await rejectsWith(
    read('SELECT public.law_proceeding_link_remove($1,$2)', [second.id, 99]),
    'PT409',
    'Veraltete Revision beim Entfernen',
  );
  await read('SELECT public.law_proceeding_link_remove($1,$2)', [second.id, 1]);
  assert.equal((await listPage(officeA, act)).items.length, 1);
  assert.ok((await read(
    'SELECT event_type FROM public.law_proceeding_events WHERE link_id=$1',
    [second.id],
  )).some(row => row.event_type === 'removed'));

  // 8. PARLIS bleibt unverändert; Server-Selbsttests laufen zurückgerollt.
  const parlisBefore = (await read('SELECT count(*)::int AS n FROM public.parlis_proceedings'))[0].n;
  const selftest = (await read('SELECT public.law_proceedings_selftest($1) AS result', [officeA]))[0].result;
  assert.equal(selftest.ok, true, JSON.stringify(selftest));
  assert.equal(selftest.checks.parlis_unchanged, true);
  assert.equal(selftest.checks.direct_writes_revoked, true);
  const memory = (await read('SELECT public.legislative_memory_selftest($1) AS result', [officeA]))[0].result;
  assert.equal(memory.ok, true, JSON.stringify(memory));
  assert.equal(memory.checks.local_laws_removed, true);
  assert.equal(
    (await read('SELECT count(*)::int AS n FROM public.parlis_proceedings'))[0].n,
    parlisBefore,
  );

  // 9. Inaktive Mitgliedschaft und anon sind gesperrt.
  await actor(inactive);
  await rejectsWith(listPage(officeA, act), '42501', 'Inaktive Mitgliedschaft');
  await actor(null, 'anon');
  await rejectsWith(listPage(officeA, act), '42501', 'anon');

  console.log('Vorgänge und Chronik bestanden: legal_act_id statt lokalem Gesetz, Trimmen, Duplikate, Einordnungen, unbekannte Vorgänge, Revisionen, append-only Verlauf, Filter, Pagination, Chronik aus Wissen und Vorgängen, Mandanten- und Rechtgrenzen, unveränderte PARLIS-Daten und zurückgerollte Selbsttests.');
} catch (error) {
  console.error(error.message, error.code ?? '', error.query ?? '', error.stack);
  process.exitCode = 1;
} finally {
  await db.close();
}
