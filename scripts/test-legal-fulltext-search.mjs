// PGlite-Prüfung für die veröffentlichte Lesesicht und die serverseitige
// Volltextsuche über die heute geltende Fassung je Rechtsakt.
//
// Der gemeinsame Harness spielt den vollständigen Rechtsdatenausschnitt samt
// Publish-Filter und Volltextsuche ein. Geprüft werden RLS, Read-RPC,
// Admin-Ausnahme, Suchvertrag, Snippets, Direktsprung-Daten und
// Eingabegrenzen.
import assert from 'node:assert/strict';
import {
  db,
  read,
  owner,
  actor,
  rejectsWith,
  alice,
  clara,
  officeA,
} from './legal-base-db-harness.mjs';

const createAct = async (title, shortTitle) => {
  await owner();
  return (await read(
    'SELECT * FROM private.legal_selftest_create_act($1,$2,$3,$4)',
    [officeA, title, shortTitle, 'land'],
  ))[0];
};

const search = async (query, limit = 20, cursor = null) =>
  (await read(
    'SELECT * FROM public.legal_fulltext_search($1,$2,$3)',
    [query, limit, cursor],
  ))[0];

try {
  const actA = await createAct('Suchgesetz Alpha', 'SuchA');
  const actB = await createAct('Suchgesetz Beta', 'SuchB');

  const publishedVersions = await read(`
    SELECT v.id, v.act_id, v.is_published
    FROM public.legal_act_versions v
    ORDER BY v.act_id
  `);
  assert.equal(publishedVersions.length, 2);
  assert.ok(publishedVersions.every((version) => version.is_published));

  // 1. Unveröffentlichte Fassung über den echten Importweg anlegen.
  await owner();
  const draftPayload = (await read(
    "SELECT public.legal_import_test_payload('de-bw/search-draft/2026', repeat('e',64), 'Entwurfstext nur intern.') AS payload",
  ))[0].payload;
  await actor(alice);
  const importResult = (await read(
    'SELECT public.legal_corpus_import($1::jsonb,$2,false,$3) AS result',
    [draftPayload, 'e'.repeat(64), 'search-draft-import-key'],
  ))[0].result;
  assert.equal(importResult.status, 'create');

  await owner();
  const draft = (await read(`
    SELECT v.id, v.is_published
    FROM public.legal_act_versions v
    JOIN public.legal_acts a ON a.id = v.act_id
    WHERE a.canonical_key = 'de-bw/search-draft/2026'
  `))[0];
  assert.equal(draft.is_published, false);

  // 2. RLS: angemeldete Person sieht nur veröffentlichte Fassungen und Normen.
  await actor(clara);
  assert.equal(
    (await read('SELECT count(*)::int AS n FROM public.legal_act_versions'))[0].n,
    2,
    'Unveröffentlichte Fassung darf nicht in der Tabelle erscheinen',
  );
  assert.equal(
    (await read('SELECT count(*)::int AS n FROM public.legal_act_versions WHERE id=$1', [draft.id]))[0].n,
    0,
    'Direkter Zugriff auf die Entwurfs-ID liefert keine Zeile',
  );
  assert.equal(
    (await read('SELECT public.legal_act_version_read($1) AS result', [draft.id]))[0].result,
    null,
    'Read-RPC liefert für Entwürfe NULL statt Inhalt',
  );
  assert.equal(
    (await read(`
      SELECT count(*)::int AS n
      FROM public.legal_provision_versions pv
      JOIN public.legal_act_versions v ON v.id = pv.act_version_id
      WHERE v.id = $1
    `, [draft.id]))[0].n,
    0,
    'Normtexte eines Entwurfs sind nicht lesbar',
  );
  const visibleNorms = (await read('SELECT count(*)::int AS n FROM public.legal_provision_versions'))[0].n;
  assert.equal(visibleNorms, 2, 'Nur die beiden veröffentlichten Normfassungen sind sichtbar');

  // 3. Administrative Vorschau: eine SECURITY-DEFINER-Funktion (wie
  // legal_corpus_admin_version) liest den Entwurf über dieselbe
  // SECURITY-INVOKER-Read-RPC weiterhin. Der Test bildet nur diesen Aufruf
  // nach, weil der Harness die Admin-Migration nicht einspielt.
  await owner();
  await db.exec(`
    CREATE OR REPLACE FUNCTION public.legal_search_selftest_definer_read(p_version uuid)
    RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$ SELECT public.legal_act_version_read(p_version) $$;
    REVOKE ALL ON FUNCTION public.legal_search_selftest_definer_read(uuid) FROM PUBLIC, anon;
    GRANT EXECUTE ON FUNCTION public.legal_search_selftest_definer_read(uuid) TO authenticated, service_role;
  `);
  await actor(alice);
  const adminDraft = (await read(
    'SELECT public.legal_search_selftest_definer_read($1) AS result',
    [draft.id],
  ))[0].result;
  assert.equal(adminDraft.version.id, draft.id);
  assert.equal(adminDraft.version.is_published, false);
  assert.ok(Array.isArray(adminDraft.provisions) && adminDraft.provisions.length >= 1);

  // 3b. Der ausdrückliche Guard der Read-RPC greift auch im Definer-Kontext:
  // ohne Superadmin-Rechte bleibt der Entwurf NULL, obwohl RLS umgangen wird.
  await actor(clara);
  assert.equal(
    (await read(
      'SELECT public.legal_search_selftest_definer_read($1) AS result',
      [draft.id],
    ))[0].result,
    null,
    'Definer-Aufruf ohne Adminrechte liefert den Entwurf nicht',
  );

  // 4. Suche: Treffer, Snippet, Fassungs- und Normschlüssel für den Sprung.
  await actor(clara);
  const hits = await search('Selbsttestnorm');
  assert.equal(Number(hits.total_count), 2);
  assert.equal(hits.items.length, 2);
  const hit = hits.items.find((item) => item.act_id === actA.id) ?? hits.items[0];
  assert.equal(typeof hit.act_title, 'string');
  assert.equal(hit.act_short_title === 'SuchA' || hit.act_short_title === 'SuchB', true);
  assert.equal(hit.canonical_key, 'selftest.paragraph-1');
  assert.equal(hit.label, '§ 1');
  assert.ok(hit.version_id);
  assert.ok(hit.valid_from);
  assert.match(hit.snippet, /Selbsttestnorm/);
  assert.match(hit.snippet, /\[\[\[.*\]\]\]/s);
  assert.ok(
    publishedVersions.some(
      (version) => version.id === hit.version_id && version.act_id === hit.act_id,
    ),
    'Treffer verweist auf die veröffentlichte Fassung desselben Akts',
  );
  const provisionRow = (await read(
    'SELECT canonical_key FROM public.legal_provisions WHERE id=$1',
    [hit.provision_id],
  ))[0];
  assert.equal(provisionRow.canonical_key, hit.canonical_key);

  // 5. Prefix-Suche trifft Komposita/Wortanfänge.
  assert.equal(Number((await search('Selbsttest')).total_count), 2);

  // 6. Unveröffentlichter Wortlaut ist nicht auffindbar.
  assert.equal(Number((await search('Entwurfstext')).total_count), 0);

  // 7. Cursor-Pagination, stabile Reihenfolge und leere Treffermenge.
  const firstPage = await search('Selbsttestnorm', 1);
  assert.equal(firstPage.items.length, 1);
  assert.equal(Number(firstPage.total_count), 2);
  assert.equal(typeof firstPage.next_cursor, 'string');
  const repeatedFirstPage = await search('Selbsttestnorm', 1);
  assert.equal(
    repeatedFirstPage.items[0].provision_id,
    firstPage.items[0].provision_id,
    'Die erste Seite muss bei gleicher Sortierung stabil bleiben',
  );
  const secondPage = await search('Selbsttestnorm', 1, firstPage.next_cursor);
  assert.equal(secondPage.items.length, 1);
  assert.equal(secondPage.next_cursor, null);
  assert.notEqual(firstPage.items[0].provision_id, secondPage.items[0].provision_id);
  assert.ok(
    firstPage.items[0].act_id < secondPage.items[0].act_id,
    'Bei gleichem Rank sortiert die RPC nach act_id aufsteigend',
  );
  assert.equal(Number((await search('gibtesnicht')).total_count), 0);
  assert.equal((await search('')).items.length, 0);
  const clampedMinimum = await search('Selbsttestnorm', 0);
  assert.equal(clampedMinimum.items.length, 1, 'p_limit wird auf mindestens 1 begrenzt');
  const clampedMaximum = await search('Selbsttestnorm', 999);
  assert.equal(clampedMaximum.items.length, 2, 'p_limit wird auf höchstens 50 begrenzt');
  assert.equal(clampedMaximum.next_cursor, null, 'Die letzte Seite liefert keinen Cursor');

  // 8. Eingabegrenzen werden serverseitig durchgesetzt.
  await rejectsWith(
    read('SELECT * FROM public.legal_fulltext_search($1)', ['a'.repeat(201)]),
    '22023',
    'Zu lange Suchanfrage',
  );
  await rejectsWith(
    read('SELECT * FROM public.legal_fulltext_search($1)', ['Schule' + String.fromCharCode(7)]),
    '22023',
    'Steuerzeichen in der Suchanfrage',
  );
  await rejectsWith(
    read('SELECT * FROM public.legal_fulltext_search($1,$2,$3)', [
      'Selbsttestnorm',
      1,
      'kein-gueltiger-cursor',
    ]),
    '22023',
    'Ungültiger Volltextsuche-Cursor',
  );
  const forgedCursor = Buffer.from(JSON.stringify({
    v: 1,
    q: 'Selbsttestnorm',
    rank: 'NaN',
    act_id: firstPage.items[0].act_id,
    sort_order: 0,
    provision_id: firstPage.items[0].provision_id,
  })).toString('base64');
  await rejectsWith(
    read('SELECT * FROM public.legal_fulltext_search($1,$2,$3)', [
      'Selbsttestnorm',
      1,
      forgedCursor,
    ]),
    '22023',
    'Cursor mit nicht-endlichem Rank',
  );
  const forgedHighRank = Buffer.from(JSON.stringify({
    v: 1,
    q: 'Selbsttestnorm',
    rank: 1e308,
    act_id: firstPage.items[0].act_id,
    sort_order: 0,
    provision_id: firstPage.items[0].provision_id,
  })).toString('base64');
  await rejectsWith(
    read('SELECT * FROM public.legal_fulltext_search($1,$2,$3)', [
      'Selbsttestnorm',
      1,
      forgedHighRank,
    ]),
    '22023',
    'Cursor mit unplausiblem Rank',
  );
  const otherQueryPage = await search('Selbsttest', 1);
  await rejectsWith(
    read('SELECT * FROM public.legal_fulltext_search($1,$2,$3)', [
      'Selbsttestnorm',
      1,
      otherQueryPage.next_cursor,
    ]),
    '22023',
    'Cursor einer anderen Suche',
  );

  // 9. Archivierte Akte verschwindet aus der Suche.
  await actor(alice);
  await read(
    'SELECT public.legal_corpus_admin_act_archive($1,$2,$3)',
    [actB.id, 1, 'Selbsttest-Archivierung für die Volltextsuche'],
  );
  await actor(clara);
  const afterArchive = await search('Selbsttestnorm');
  assert.equal(Number(afterArchive.total_count), 1);
  assert.equal(afterArchive.items[0].act_id, actA.id);

  // 10. Eine echte Drei-Seiten-Sequenz: vier weitere Akten ergeben zusammen
  // fünf Treffer; p_limit = 2 muss 2/2/1 mit fünf eindeutigen IDs liefern.
  for (let index = 0; index < 4; index += 1) {
    await createAct(`Dreiseitengesetz ${index}`, `Drei${index}`);
  }
  await actor(clara);
  const threePageIds = [];
  let threePageCursor = null;
  let threePageCount = 0;
  do {
    const page = await search('Selbsttestnorm', 2, threePageCursor);
    threePageIds.push(...page.items.map((item) => item.provision_id));
    threePageCursor = page.next_cursor;
    threePageCount += 1;
    assert.ok(threePageCount <= 4, 'Drei-Seiten-Test darf nicht in einer Schleife hängen');
  } while (threePageCursor);
  assert.equal(threePageCount, 3);
  assert.equal(threePageIds.length, 5);
  assert.equal(new Set(threePageIds).size, 5);
  assert.equal(threePageCursor, null);

  // 11. Die Obergrenze der RPC wird tatsächlich geklemmt: 51 weitere Akten
  // ergeben 56 Treffer, p_limit = 999 darf trotzdem nur 50 liefern.
  for (let index = 0; index < 51; index += 1) {
    await createAct(`Limitgesetz ${index}`, `Limit${index}`);
  }
  await actor(clara);
  const boundedPage = await search('Selbsttestnorm', 999);
  assert.equal(boundedPage.items.length, 50, 'p_limit wird auf 50 begrenzt');
  assert.equal(Number(boundedPage.total_count), 56);
  assert.equal(typeof boundedPage.next_cursor, 'string');

  // 12. Anonyme Clients haben keinen Zugriff.
  await actor(null, 'anon');
  await rejectsWith(
    read('SELECT * FROM public.legal_fulltext_search($1)', ['Selbsttestnorm']),
    '42501',
    'Anon hat keine Volltextsuche',
  );

  // 13. Struktur: generierte Spalte und Indizes sind vorhanden.
  await owner();
  assert.equal(
    (await read(`
      SELECT count(*)::int AS n FROM information_schema.columns
      WHERE table_schema='public' AND table_name='legal_provision_versions'
        AND column_name='search_vector' AND is_generated='ALWAYS'
    `))[0].n,
    1,
  );
  for (const indexName of [
    'legal_provision_versions_search_vector_idx',
    'legal_act_versions_published_validity_idx',
  ]) {
    assert.equal(
      (await read('SELECT count(*)::int AS n FROM pg_indexes WHERE schemaname=$1 AND indexname=$2', ['public', indexName]))[0].n,
      1,
      `${indexName} fehlt`,
    );
  }

  // 14. Status und Gültigkeitsintervall stehen im Volltexttreffer.
  const statusAct = await createAct('Statusgesetz Volltext', 'StatVT');
  await actor(clara);
  const statusPage = await search('Selbsttestnorm');
  const statusHit = statusPage.items.find((item) => item.act_id === statusAct.id);
  assert.ok(statusHit, 'Statusakte erscheint im Volltexttreffer');
  assert.equal(statusHit.version_status, 'in_force');
  assert.equal(statusHit.valid_from, '2020-01-01');
  assert.equal(statusHit.valid_to, null);

  console.log('Legal-Volltextsuche und Publish-Filter: alle Prüfungen bestanden.');
} finally {
  await owner();
}
