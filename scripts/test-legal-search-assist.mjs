// PGlite-Prüfung für die Suchhilfen des Gesetzesbereichs.
//
// Geprüft werden die gemeinsame Faltung (Rechtschreibvarianten), die
// Normensuche (§ 90 SchG, Art. 12 GG, § 7 Abs. 2), Suchvorschläge inklusive
// Synonymen, die fehlertolerante Wortsuche, die typotolerante Katalogsuche
// sowie die persönliche Suchhistorie mit Bürotrennung.
import assert from 'node:assert/strict';
import {
  read,
  owner,
  actor,
  rejectsWith,
  alice,
  clara,
  officeA,
  officeB,
} from './legal-base-db-harness.mjs';

const createAct = async (title, shortTitle) => {
  await owner();
  return (
    await read('SELECT * FROM private.legal_selftest_create_act($1,$2,$3,$4)', [
      officeA,
      title,
      shortTitle,
      'land',
    ])
  )[0];
};

const norm = async (query) =>
  (await read('SELECT public.legal_norm_lookup($1,$2) AS r', [query, 10]))[0].r;

const suggest = async (query) =>
  (await read('SELECT public.legal_search_suggest($1,$2) AS r', [query, 10]))[0].r
    .items;

const fulltext = async (query) =>
  (await read('SELECT * FROM public.legal_fulltext_search($1,$2,$3)', [
    query,
    20,
    null,
  ]))[0];

const history = async () =>
  (
    await read('SELECT public.legal_search_history_list($1,$2) AS r', [
      officeA,
      20,
    ])
  )[0].r.items;

const fold = async (value) =>
  (await read('SELECT public.legal_search_fold($1) AS f', [value]))[0].f;

try {
  await createAct('Schulgesetz Prüfung', 'SchG');
  await createAct('Schülergesetz Prüfung', 'SchuelG');

  // 1. Faltung und Normzerlegung -------------------------------------------
  assert.equal(await fold('Schüler'), 'schueler');
  assert.equal(await fold('Schueler'), 'schueler');
  assert.equal(await fold('  § 90 SchG '), '90 schg');
  const parsed = (
    await read("SELECT public.legal_search_parse_norm('§ 7 Abs. 2 SchG') AS p")
  )[0].p;
  assert.equal(parsed.kind, 'paragraph');
  assert.equal(parsed.number, '7');
  assert.equal(parsed.absatz, '2');
  assert.equal(parsed.act, 'SchG');
  assert.equal(
    (await read("SELECT public.legal_search_parse_norm('Schulgesetz') AS p"))[0]
      .p,
    null,
  );

  await actor(clara);

  // 2. Normensuche ---------------------------------------------------------
  const byShort = await norm('§ 1 SchG');
  assert.equal(byShort.length, 1, '§ 1 SchG liefert genau eine Norm');
  assert.equal(byShort[0].label, '§ 1');
  assert.equal(byShort[0].act_short_title, 'SchG');
  assert.ok(byShort[0].canonical_key);
  assert.equal(byShort[0].absatz, null);

  const withAbsatz = await norm('§ 1 Abs. 2 SchG');
  assert.equal(withAbsatz[0].absatz, '2');
  assert.equal(withAbsatz[0].absatz_available, false);

  assert.equal(
    (await norm('Art. 1 SchG')).length,
    0,
    'Artikelangabe trifft keine Paragraphennorm',
  );
  assert.equal((await norm('§ 1')).length, 2, 'Ohne Gesetz erscheinen beide Akte');

  const typo = await norm('§ 1 SchGg');
  assert.ok(
    typo.some((hit) => hit.act_short_title === 'SchG'),
    'Tippfehler in der Abkürzung wird toleriert',
  );
  const umlaut = await norm('§ 1 Schuelergesetz');
  assert.equal(umlaut.length, 1, 'Ersatzschreibung trifft Umlauttitel');
  assert.equal(umlaut[0].act_short_title, 'SchuelG');

  // 3. Vorschläge und Synonyme --------------------------------------------
  const normSuggestions = await suggest('§ 1 SchG');
  assert.equal(normSuggestions[0].kind, 'norm');
  assert.ok(normSuggestions[0].canonical_key);

  const actSuggestions = await suggest('SchuelG');
  assert.ok(
    actSuggestions.some(
      (entry) => entry.kind === 'act' && entry.act_id && entry.query,
    ),
    'Gesetzesvorschlag enthält Sprungdaten und Suchbegriff',
  );

  const termSuggestions = await suggest('Kita');
  assert.ok(
    termSuggestions.some(
      (entry) =>
        entry.kind === 'term' &&
        entry.query === 'Kindertageseinrichtung',
    ),
    'Kita wird auf den kanonischen Begriff abgebildet',
  );

  // 4. Tippfehler in Wortlaut- und Katalogsuche ---------------------------
  const exact = (
    await read('SELECT * FROM public.legal_fulltext_search($1,$2,$3)', [
      'Selbsttestnorm',
      5,
      null,
    ])
  )[0];
  assert.ok(exact.items.length >= 1);
  assert.equal(exact.fuzzy, false, 'Exakte Treffer bleiben exakt');

  const fuzzy = (
    await read('SELECT * FROM public.legal_fulltext_search($1,$2,$3)', [
      'Selbsttestnrom',
      5,
      null,
    ])
  )[0];
  assert.equal(fuzzy.fuzzy, true, 'Ohne exakten Treffer greift der Rückfall');
  assert.ok(fuzzy.items.length >= 1, 'Der Rückfall liefert ähnliche Schreibweisen');

  const catalogVariant = (
    await read('SELECT * FROM public.law_catalog_list($1,$2,false,20,false,NULL)', [
      officeA,
      'Schuelergesetz',
    ])
  )[0];
  assert.equal(catalogVariant.total_count, 1);

  const catalogTypo = (
    await read('SELECT * FROM public.law_catalog_list($1,$2,false,20,false,NULL)', [
      officeA,
      'Schulgesetz Prufung',
    ])
  )[0];
  assert.ok(
    catalogTypo.total_count >= 1,
    'Tippfehler in der Titelsuche bleibt trefferfähig',
  );

  // 5. Persönliche Suchhistorie -------------------------------------------
  const recorded = (
    await read(
      "SELECT public.legal_search_history_record($1,'§ 1 SchG','norm',1) AS r",
      [officeA],
    )
  )[0].r;
  assert.ok(recorded.id);

  let entries = await history();
  assert.equal(entries.length, 1);
  assert.equal(entries[0].id, recorded.id);
  assert.equal(entries[0].kind, 'norm');

  await read(
    "SELECT public.legal_search_history_record($1,'§ 1 SchG','norm',1)",
    [officeA],
  );
  entries = await history();
  assert.equal(entries.length, 1, 'Wiederholung erzeugt keinen zweiten Eintrag');
  assert.equal(entries[0].use_count, 2);

  await read(
    "SELECT public.legal_search_history_record($1,'Schueler','suche',0)",
    [officeA],
  );
  await read(
    "SELECT public.legal_search_history_record($1,'Schüler','suche',0)",
    [officeA],
  );
  entries = await history();
  assert.equal(
    entries.filter(
      (entry) => entry.query === 'Schueler' || entry.query === 'Schüler',
    ).length,
    1,
    'Schreibvarianten derselben Anfrage werden zusammengeführt',
  );

  await actor(alice);
  assert.ok(
    !(await history()).some((entry) => entry.id === recorded.id),
    'Andere Personen sehen den Verlauf nicht',
  );

  await actor(clara);
  await rejectsWith(
    read('SELECT public.legal_search_history_list($1,$2)', [officeB, 20]),
    '42501',
    'Fremdes Büro wird verweigert',
  );
  await rejectsWith(
    read("SELECT public.legal_search_history_record($1,'Test','suche',0)", [
      officeB,
    ]),
    '42501',
    'Schreiben in ein fremdes Büro wird verweigert',
  );

  const deleted = (
    await read('SELECT public.legal_search_history_delete($1,$2) AS r', [
      officeA,
      recorded.id,
    ])
  )[0].r;
  assert.equal(deleted.deleted, true);
  entries = await history();
  assert.ok(!entries.some((entry) => entry.id === recorded.id));

  await actor(alice);
  assert.equal(
    (
      await read('SELECT public.legal_search_history_delete($1,$2) AS r', [
        officeA,
        entries[0].id,
      ])
    )[0].r.deleted,
    false,
    'Fremde Verlaufszeilen lassen sich nicht löschen',
  );

  await actor(clara);
  const cleared = (
    await read('SELECT public.legal_search_history_clear($1) AS r', [officeA])
  )[0].r;
  assert.ok(cleared.deleted >= 1);
  assert.equal((await history()).length, 0);

  // 6. Geltende und ersatzweise verfügbare Fassung --------------------------
  const statusAct = await createAct('Statusgesetz Prüfung', 'StatG');
  await owner();
  const currentVersion = (
    await read(
      'SELECT id, status, valid_from, valid_to FROM public.legal_act_versions WHERE act_id=$1',
      [statusAct.id],
    )
  )[0];
  assert.equal(currentVersion.status, 'in_force');

  await actor(clara);
  const currentNorm = await norm('§ 1 StatG');
  assert.equal(currentNorm.length, 1, 'Geltende Fassung wird gefunden');
  assert.equal(currentNorm[0].version_id, currentVersion.id);
  assert.equal(currentNorm[0].version_status, 'in_force');
  assert.equal(
    currentNorm[0].valid_from,
    new Date(currentVersion.valid_from).toISOString().slice(0, 10),
  );
  assert.equal(currentNorm[0].valid_to, null);

  // Ersatzweise zählt die jüngste verfügbare Fassung, nicht Entwurf/Zukunft.
  await owner();
  const fallbackAct = (
    await read(`
      INSERT INTO public.legal_acts (
        jurisdiction, canonical_key, title, short_title,
        official_abbreviation, created_by, updated_by
      ) VALUES (
        'land', 'de-bw/selftest-status-fallback/2026',
        'Ersatzprüfung', 'ErsatzF', 'ErsatzF', auth.uid(), auth.uid()
      ) RETURNING id
    `)
  )[0];
  const fallbackProvision = (
    await read(
      "INSERT INTO public.legal_provisions (act_id,canonical_key,provision_type,created_by) VALUES ($1,'selftest.paragraph-1','paragraph',auth.uid()) RETURNING id",
      [fallbackAct.id],
    )
  )[0];
  const repealedVersion = (
    await read(`
      INSERT INTO public.legal_act_versions (
        act_id, version_kind, version_label, status, completeness,
        valid_from, valid_to, source_key, content_hash, imported_by
      ) VALUES ($1,'consolidated','Aufgehobene Fassung','repealed','complete',
        DATE '2020-01-01', current_date - 1, 'status-repealed',
        repeat('c',64), auth.uid()) RETURNING id
    `, [fallbackAct.id])
  )[0];
  const futureVersion = (
    await read(`
      INSERT INTO public.legal_act_versions (
        act_id, version_kind, version_label, status, completeness,
        valid_from, source_key, content_hash, imported_by
      ) VALUES ($1,'consolidated','Zukünftige Fassung','future','complete',
        current_date + 30, 'status-future', repeat('d',64), auth.uid())
      RETURNING id
    `, [fallbackAct.id])
  )[0];
  const draftVersion = (
    await read(`
      INSERT INTO public.legal_act_versions (
        act_id, version_kind, version_label, status, completeness,
        valid_from, source_key, content_hash, imported_by
      ) VALUES ($1,'parliamentary_draft','Entwurf','draft','complete',
        current_date - 10, 'status-draft', repeat('e',64), auth.uid())
      RETURNING id
    `, [fallbackAct.id])
  )[0];
  await read(
    `INSERT INTO public.legal_provision_versions (
       act_id, act_version_id, provision_id, label, text_content,
       completeness, valid_from, valid_to, source_key, content_hash, imported_by
     ) VALUES
       ($1,$2,$3,'§ 1','Statustext.','complete',DATE '2020-01-01',current_date - 1,'status-repealed-pv',repeat('c',64),auth.uid()),
       ($1,$4,$3,'§ 1','Statustext.','complete',current_date + 30,NULL,'status-future-pv',repeat('d',64),auth.uid()),
       ($1,$5,$3,'§ 1','Statustext.','complete',current_date - 10,NULL,'status-draft-pv',repeat('e',64),auth.uid())`,
    [fallbackAct.id, repealedVersion.id, fallbackProvision.id, futureVersion.id, draftVersion.id],
  );
  await read(
    'UPDATE public.legal_act_versions SET is_published=true, published_at=now(), published_by=auth.uid() WHERE id = ANY($1)',
    [[repealedVersion.id, futureVersion.id, draftVersion.id]],
  );

  await actor(clara);
  const fallbackNorm = await norm('§ 1 ErsatzF');
  assert.equal(fallbackNorm.length, 1, 'Ersatzfassung wird gefunden');
  assert.equal(fallbackNorm[0].version_id, repealedVersion.id);
  assert.equal(fallbackNorm[0].version_status, 'repealed');
  assert.ok(fallbackNorm[0].valid_to, 'Ersatzfassung trägt das Gültigkeitsende');
  const fallbackSearch = await fulltext('Statustext');
  assert.equal(Number(fallbackSearch.total_count), 1);
  assert.equal(fallbackSearch.items[0].version_id, repealedVersion.id);
  assert.equal(fallbackSearch.items[0].version_status, 'repealed');
  assert.ok(fallbackSearch.items[0].valid_to);

  // Ohne wählbare Fassung bleibt die Normensuche leer.
  await owner();
  const blockedAct = (
    await read(`
      INSERT INTO public.legal_acts (
        jurisdiction, canonical_key, title, short_title,
        official_abbreviation, created_by, updated_by
      ) VALUES (
        'land', 'de-bw/selftest-status-blocked/2026',
        'Sperrprüfung', 'SperrB', 'SperrB', auth.uid(), auth.uid()
      ) RETURNING id
    `)
  )[0];
  const blockedProvision = (
    await read(
      "INSERT INTO public.legal_provisions (act_id,canonical_key,provision_type,created_by) VALUES ($1,'selftest.paragraph-1','paragraph',auth.uid()) RETURNING id",
      [blockedAct.id],
    )
  )[0];
  const blockedFuture = (
    await read(`
      INSERT INTO public.legal_act_versions (
        act_id, version_kind, version_label, status, completeness,
        valid_from, source_key, content_hash, imported_by
      ) VALUES ($1,'consolidated','Nur Zukunft','future','complete',
        current_date + 60, 'blocked-future', repeat('f',64), auth.uid())
      RETURNING id
    `, [blockedAct.id])
  )[0];
  const blockedDraft = (
    await read(`
      INSERT INTO public.legal_act_versions (
        act_id, version_kind, version_label, status, completeness,
        valid_from, source_key, content_hash, imported_by
      ) VALUES ($1,'parliamentary_draft','Nur Entwurf','draft','complete',
        current_date - 5, 'blocked-draft', repeat('f',64), auth.uid())
      RETURNING id
    `, [blockedAct.id])
  )[0];
  await read(
    `INSERT INTO public.legal_provision_versions (
       act_id, act_version_id, provision_id, label, text_content,
       completeness, valid_from, source_key, content_hash, imported_by
     ) VALUES
       ($1,$2,$3,'§ 1','Blockierter Text.','complete',current_date + 60,'blocked-future-pv',repeat('f',64),auth.uid()),
       ($1,$4,$3,'§ 1','Blockierter Text.','complete',current_date - 5,'blocked-draft-pv',repeat('f',64),auth.uid())`,
    [blockedAct.id, blockedFuture.id, blockedProvision.id, blockedDraft.id],
  );
  await read(
    'UPDATE public.legal_act_versions SET is_published=true, published_at=now(), published_by=auth.uid() WHERE id = ANY($1)',
    [[blockedFuture.id, blockedDraft.id]],
  );

  await actor(clara);
  assert.equal((await norm('§ 1 SperrB')).length, 0, 'Weder Entwurf noch Zukunft ist wählbar');
  assert.equal(Number((await fulltext('Blockierter Text')).total_count), 0);

  await owner();
  await read('SELECT 1');
  console.log('[legal-search-assist] Alle Prüfungen bestanden.');
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}
