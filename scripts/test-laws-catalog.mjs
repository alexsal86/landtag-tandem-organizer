// Zentraler Gesetzeskatalog der einheitlichen Gesetzesbasis in PGlite.
// Es gibt keine mandantenbezogenen Gesetze mehr: Der Katalog zeigt
// ausschließlich veröffentlichte zentrale Rechtsakte, Pins hängen an
// legal_act_id, und Wissen bleibt je Büro getrennt.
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

const createAct = async (title, shortTitle, jurisdiction = 'land') => {
  await owner();
  const act = (await read(
    'SELECT * FROM private.legal_selftest_create_act($1,$2,$3,$4)',
    [officeA, title, shortTitle, jurisdiction],
  ))[0];
  await actor(alice);
  return act;
};

// Der Cursor ist für den Client undurchsichtig: Er wird nur unverändert
// zurückgegeben. Eine Zeichenkette gilt als bereits serialisierter Cursor,
// damit auch ungültige Zeiger geprüft werden können.
const serializedCursor = cursor =>
  cursor == null
    ? null
    : typeof cursor === 'string'
      ? cursor
      : JSON.stringify(cursor);

const catalogPage = async (
  tenant, query = '', pinned = false, limit = 50, watched = false, cursor = null,
) =>
  (await read(
    'SELECT * FROM public.law_catalog_list($1,$2,$3,$4,$5,$6::jsonb)',
    [tenant, query, pinned, limit, watched, serializedCursor(cursor)],
  ))[0];

const pin = (tenant, actId, pinned) =>
  read('SELECT public.law_catalog_pin_set($1,$2,$3) AS result', [tenant, actId, pinned]);

const watchedCatalogPage = async (tenant, limit = 50) =>
  (await read(
    'SELECT * FROM public.law_catalog_list($1,$2,$3,$4,$5,$6::jsonb)',
    [tenant, '', false, limit, true, null],
  ))[0];

try {
  await actor(alice);

  // 1. Der lokale Bestand ist vollständig entfernt.
  assert.equal((await read("SELECT to_regclass('public.laws') AS t"))[0].t, null);
  for (const signature of [
    'public.laws_create(uuid,text,text,text,text,text)',
    'public.laws_create_linked(uuid,text,text,text,text,text,uuid)',
    'public.laws_update(uuid,integer,text,text,text,text,text)',
    'public.laws_archive(uuid,integer)',
    'public.laws_restore(uuid,integer)',
    'public.laws_list(uuid,text,text,integer,integer,text)',
    'public.laws_legal_act_search(uuid,text,integer)',
  ]) {
    assert.equal(
      (await read('SELECT to_regprocedure($1) AS p', [signature]))[0].p,
      null,
      `${signature} muss entfernt sein`,
    );
  }
  const linkColumns = (await read(`
    SELECT column_name FROM information_schema.columns
    WHERE table_schema='public' AND table_name='knowledge_law_links'
  `)).map(row => row.column_name);
  assert.ok(linkColumns.includes('legal_act_id'));
  assert.ok(!linkColumns.includes('law_id'), 'Wissensbezüge haben keine lokale Gesetzes-ID mehr');
  const pinColumns = (await read(`
    SELECT column_name FROM information_schema.columns
    WHERE table_schema='public' AND table_name='law_catalog_pins'
  `)).map(row => row.column_name);
  assert.deepEqual(pinColumns.sort(), ['created_at', 'id', 'legal_act_id', 'tenant_id', 'user_id']);

  // 2. Nur veröffentlichte zentrale Akte erscheinen im Katalog.
  const actA = await createAct('Landesbauordnung', 'LBO', 'land');
  const actB = await createAct('Baugesetzbuch', 'BauGB', 'bund');
  let page = await catalogPage(officeA);
  assert.ok(page.items.some(item => item.id === actA.id && item.catalog_kind === 'central'));
  assert.ok(page.items.some(item => item.id === actB.id && item.catalog_kind === 'central'));
  assert.ok(page.items.every(item => item.catalog_kind === 'central'), 'Es gibt keine lokalen Katalogeinträge');
  assert.ok(page.items.every(item => item.tenant_id === officeA), 'Sichtbare Zählwerte bleiben mandantenbezogen');
  assert.ok(page.total_count >= 2);

  page = await catalogPage(officeA, 'LBO');
  assert.deepEqual(page.items.map(item => item.id), [actA.id], 'Suche über die Kurzbezeichnung');
  page = await catalogPage(officeA, 'Landesbau');
  assert.ok(page.items.some(item => item.id === actA.id), 'Suche über den Titel');
  page = await catalogPage(officeA, '__kein_treffer__');
  assert.equal(page.items.length, 0);

  // 3. Pins sind persönlich, zentral und überleben die Suche.
  await pin(officeA, actA.id, true);
  let pinned = await catalogPage(officeA, '', true);
  assert.deepEqual(pinned.items.map(item => item.id), [actA.id]);
  assert.equal(pinned.items[0].pinned, true);
  const all = await catalogPage(officeA);
  assert.equal(all.items[0].id, actA.id, 'Angepinntes steht oben');

  await actor(clara);
  assert.equal((await catalogPage(officeA, '', true)).items.length, 0, 'Pins sind persönlich');
  await actor(alice);
  await pin(officeA, actA.id, false);
  assert.equal((await catalogPage(officeA, '', true)).items.length, 0, 'Lösen entfernt die Markierung');

  // 3b. Beobachtete Akten sind markiert und über den Filter erreichbar.
  await read('SELECT public.legal_watch_set($1,$2,NULL,true) AS r', [officeA, actA.id]);
  const watchedPage = await watchedCatalogPage(officeA);
  assert.deepEqual(watchedPage.items.map(item => item.id), [actA.id]);
  assert.equal(watchedPage.items[0].watched, true);
  const markedPage = await catalogPage(officeA);
  assert.equal(markedPage.items.find(item => item.id === actA.id).watched, true);
  assert.equal(markedPage.items.find(item => item.id === actB.id).watched, false);
  const watchedSearch = (await read(
    'SELECT * FROM public.law_catalog_list($1,$2,$3,$4,$5,$6::jsonb)',
    [officeA, 'Landesbau', false, 50, true, null],
  ))[0];
  assert.deepEqual(
    watchedSearch.items.map(item => item.id),
    [actA.id],
    'Beobachtet-Filter und Titelsuche ergänzen sich',
  );
  await pin(officeA, actA.id, true);
  const watchedPinned = (await read(
    'SELECT * FROM public.law_catalog_list($1,$2,$3,$4,$5,$6::jsonb)',
    [officeA, '', true, 50, true, null],
  ))[0];
  assert.deepEqual(
    watchedPinned.items.map(item => item.id),
    [actA.id],
    'Beobachtet- und Angepinnt-Filter ergänzen sich',
  );
  await pin(officeA, actA.id, false);
  await actor(clara);
  assert.equal(
    (await watchedCatalogPage(officeA)).items.length,
    0,
    'Beobachtungen sind persönlich',
  );
  await actor(alice);
  await read('SELECT public.legal_watch_set($1,$2,NULL,false) AS r', [officeA, actA.id]);
  assert.equal(
    (await watchedCatalogPage(officeA)).items.length,
    0,
    'Beenden entfernt die Markierung',
  );

  // 4. Wissen bleibt im Büro und zählt nur dort.
  const question = (await read(
    'SELECT * FROM public.knowledge_qa_create_question_with_law($1,$2,$3,$4,$5)',
    [officeA, 'Frage zur Landesbauordnung', '', null, actA.id],
  ))[0];
  page = await catalogPage(officeA);
  const counted = page.items.find(item => item.id === actA.id);
  assert.equal(Number(counted.knowledge_count), 1);
  assert.equal(Number(counted.open_count), 1);
  await actor(bob);
  const bobPage = await catalogPage(officeB);
  const bobCounted = bobPage.items.find(item => item.id === actA.id);
  assert.equal(Number(bobCounted.knowledge_count), 0, 'Fremdes Bürowissen wird nicht gezählt');
  assert.ok(bobPage.items.some(item => item.id === actA.id), 'Der zentrale Bestand ist überall sichtbar');

  // 5. Mandantengrenzen und Rechte.
  await rejectsWith(
    catalogPage(officeA),
    '42501',
    'Bob darf den Katalog von Büro A nicht abfragen',
  );
  await rejectsWith(
    pin(officeA, actA.id, true),
    '42501',
    'Pin im Namen eines fremden Büros',
  );
  await rejectsWith(
    read(
      'SELECT * FROM public.knowledge_qa_create_question_with_law($1,$2,$3,$4,$5)',
      [officeA, 'Fremde Frage', '', null, actA.id],
    ),
    '42501',
    'Wissensfrage in einem fremden Büro',
  );

  await actor(clara);
  pinned = await catalogPage(officeA, '', true);
  assert.equal(pinned.items.length, 0);
  await rejectsWith(
    read(
      "INSERT INTO public.legal_acts(jurisdiction,canonical_key,title,short_title,created_by,updated_by) VALUES('land','x','X','X',$1,$1)",
      [clara],
    ),
    '42501',
    'Ein Büro kann keinen zentralen Rechtsakt anlegen',
  );
  await rejectsWith(
    read("UPDATE public.legal_acts SET title='X' WHERE id=$1", [actA.id]),
    '42501',
    'Ein Büro kann den zentralen Rechtsakt nicht ändern',
  );

  await actor(inactive);
  await rejectsWith(catalogPage(officeA), '42501', 'Inaktive Mitgliedschaft liest den Katalog nicht');
  await actor(null, 'anon');
  await rejectsWith(catalogPage(officeA), '42501', 'anon liest den Katalog nicht');

  // 6. Archivierte Akte verschwinden aus Liste und Pin.
  await owner();
  await read(
    "UPDATE public.legal_acts SET archived_at=now(), archived_by='33333333-3333-4333-8333-333333333333', archive_reason='Synthetischer Katalogtest' WHERE id=$1",
    [actB.id],
  );
  await actor(alice);
  page = await catalogPage(officeA);
  assert.ok(!page.items.some(item => item.id === actB.id), 'Archivierte zentrale Akte ist nicht im Katalog');
  await rejectsWith(pin(officeA, actB.id, true), '22023', 'Archivierte Akte ist nicht anpinnbar');
  await owner();
  await read(
    'UPDATE public.legal_acts SET archived_at=NULL, archived_by=NULL, archive_reason=NULL WHERE id=$1',
    [actB.id],
  );
  await actor(alice);

  // 7. Der Server-Selbsttest prüft dieselben Regeln zurückgerollt.
  const selftest = (await read('SELECT public.law_catalog_central_selftest($1) AS result', [officeA]))[0].result;
  assert.equal(selftest.ok, true, JSON.stringify(selftest));
  assert.equal(selftest.mode, 'rollback');
  assert.equal(selftest.checks.no_local_law_links, true);
  assert.equal(selftest.checks.local_laws_removed, true);
  const baseSelftest = (await read('SELECT public.legal_base_selftest($1) AS result', [officeA]))[0].result;
  assert.equal(baseSelftest.ok, true, JSON.stringify(baseSelftest));
  assert.equal(baseSelftest.checks.central_act_is_source, true);
  const before = (await read('SELECT count(*)::int AS n FROM public.legal_acts'))[0].n;
  await read('SELECT public.legal_base_selftest($1)', [officeA]);
  assert.equal(
    (await read('SELECT count(*)::int AS n FROM public.legal_acts'))[0].n,
    before,
    'Der Selbsttest rollt seine Fixtures zurück',
  );

  // 8. Menge, harte Seitengrenze und Cursor-Pagination.
  const limited = await catalogPage(officeA, '', false, 1);
  assert.equal(limited.items.length, 1);
  assert.ok(Number(limited.total_count) >= 2);
  assert.equal(limited.limit_cap, 50, 'Der Katalog nennt seine harte Seitengrenze');
  assert.ok(limited.next_cursor, 'Seite 1 meldet einen Cursor, solange weitere Einträge folgen');
  const second = await catalogPage(officeA, '', false, 1, false, limited.next_cursor);
  assert.equal(second.items.length, 1);
  assert.notEqual(second.items[0].id, limited.items[0].id, 'Die Folgeseite wiederholt keinen Eintrag');
  const single = await catalogPage(officeA, '', false, 50);
  assert.equal(single.next_cursor, null, 'Die letzte Seite meldet keinen Cursor');
  const huge = await catalogPage(officeA, '', false, 500);
  assert.ok(huge.items.length <= 50, 'Die Seitengröße wird hart begrenzt');
  assert.equal(huge.limit_cap, 50, 'Die gemeldete Grenze entspricht der harten Begrenzung');

  await rejectsWith(
    catalogPage(officeA, '', false, 20, false, {}),
    '22023',
    'Leerer Cursor wird abgelehnt statt auf Seite 1 zu springen',
  );
  await rejectsWith(
    catalogPage(officeA, '', false, 20, false, { pinned: false, title: 'x', id: 'keine-uuid' }),
    '22023',
    'Cursor mit ungültiger ID wird abgelehnt',
  );
  await rejectsWith(
    catalogPage(officeA, '', false, 20, false, []),
    '22023',
    'Cursor mit falschem Typ wird abgelehnt',
  );

  // 9. Ein Cursor bleibt stabil, wenn zwischen den Seiten Einträge entstehen
  //    oder ein bereits gelieferter Eintrag nach hinten wandert. Der Cursor
  //    zeigt auf die tatsächliche Sortierung (pinned, Titel, ID), nicht auf
  //    einen Zähler; dadurch entstehen keine Doppelungen oder Lücken.
  await createAct('Cursor Alpha', 'CUA');
  await createAct('Cursor Beta', 'CUB');
  await createAct('Cursor Gamma', 'CUG');
  const cursorPage = await catalogPage(officeA, 'Cursor', false, 2);
  assert.deepEqual(
    cursorPage.items.map(item => item.short_title),
    ['CUA', 'CUB'],
    'Die Cursor-Suche sortiert nach Titel',
  );
  assert.ok(cursorPage.next_cursor, 'Seite 1 meldet einen Cursor');
  // Ein Eintrag entsteht vor der gelieferten Position: Er bleibt bewusst
  // ungeliefert, statt die Folgeseite zu verschieben.
  await createAct('Cursor Aaa', 'CU0');
  // Ein bereits gelieferter Eintrag wandert nach hinten.
  await owner();
  await read("UPDATE public.legal_acts SET title='Cursor Zulu' WHERE short_title='CUB'");
  await actor(alice);
  const cursorNext = await catalogPage(officeA, 'Cursor', false, 1, false, cursorPage.next_cursor);
  assert.deepEqual(
    cursorNext.items.map(item => item.short_title),
    ['CUG'],
    'Die Folgeseite enthält keinen gelieferten und keinen verdrängten Eintrag',
  );
  assert.equal(
    new Set([...cursorPage.items, ...cursorNext.items].map(item => item.id)).size,
    3,
    'Über den Cursor kommt kein Eintrag doppelt',
  );
  assert.equal(question.tenant_id, officeA);

  console.log('Zentraler Gesetzeskatalog bestanden: keine lokalen Gesetze oder RPCs, ausschließlich veröffentlichte zentrale Akte, Suche, persönliche Pins, mandantenbezogene Wissenszähler, Rechte- und Mandantengrenzen, Archivfilter, harte Seitengrenze und stabile Cursor-Pagination und zurückgerollte Selbsttests.');
} catch (error) {
  console.error(error.message, error.code ?? '', error.query ?? '', error.stack);
  process.exitCode = 1;
} finally {
  await db.close();
}
