// PGlite-Prüfung der Worttrennung im Rechtsbestand.
//
// Geprüft werden:
//   A. Der Scan findet alle vier Trennartefakte und filtert nach Prüffallart.
//   B. Eine unveröffentlichte Fassung wird in place berichtigt; Normidentität,
//      Fassungsbezug und Überschrift bleiben erhalten.
//   C. Eine veröffentlichte Fassung bleibt unverändert; die Korrektur entsteht
//      als neue unveröffentlichte Korrekturfassung mit derselben Norm.
//   D. Wiederholung schreibt nichts; das Protokoll bleibt append-only.
//   E. Reguläre Nutzer erhalten für Scan und Korrektur 42501.
//   F. Der zurückgerollte Selbsttest meldet alle Prüfungen als bestanden.
import assert from 'node:assert/strict';
import { db, read, owner, actor, rejectsWith, alice, bob } from './legal-base-db-harness.mjs';

const clean =
  'Die Verfassungsänderung gilt für Baden-Württemberg; Fortsetzung folgt auf der nächsten Seite.';
const defects = {
  hyphenation_space: 'Geltung für Baden- Württemberg.',
  hyphenation_missing: 'Die Regel gilt in BadenWürttemberg.',
  hyphenation_split_word: 'Die Verfassung derung gilt fort.',
  hyphenation_dangling: 'Fortsetzung folgt auf der nächs-',
};

await owner();
const act = (
  await read(
    `INSERT INTO public.legal_acts (
       jurisdiction, canonical_key, title, short_title, description, created_by, updated_by
     ) VALUES ('land', 'selftest/legal-hyphenation/pglite', 'Synthetische Worttrennung',
       'SYN-TRENN', 'PGlite-Prüfung', $1, $1)
     RETURNING id`,
    [alice],
  )
)[0];
const version = (
  await read(
    `INSERT INTO public.legal_act_versions (
       act_id, version_kind, version_label, status, completeness, valid_from,
       source_key, content_hash, verification_status, imported_by
     ) VALUES ($1, 'consolidated', 'Fassung 2026', 'in_force', 'complete',
       DATE '2026-01-01', 'selftest/legal-hyphenation/pglite/version',
       repeat('a', 64), 'unverified', $2)
     RETURNING id`,
    [act.id, alice],
  )
)[0];

const seedProvision = async (key, label, text) => {
  const provision = (
    await read(
      `INSERT INTO public.legal_provisions (act_id, canonical_key, provision_type, created_by)
       VALUES ($1, $2, 'paragraph', $3)
       RETURNING id, canonical_key`,
      [act.id, key, alice],
    )
  )[0];
  const provisionVersion = (
    await read(
      `INSERT INTO public.legal_provision_versions (
         act_id, act_version_id, provision_id, label, heading, text_content,
         text_format, sort_order, status, change_type, completeness, valid_from,
         source_key, content_hash, verification_status, imported_by
       ) VALUES ($1, $2, $3, $4, 'Worttrennung', $5, 'plain', 0, 'in_force',
         'original', 'complete', DATE '2026-01-01', $6,
         public.legal_admin_provision_hash($4, 'Worttrennung', $5),
         'unverified', $7)
       RETURNING id, revision, content_hash`,
      [
        act.id,
        version.id,
        provision.id,
        label,
        text,
        `${key}/version`,
        alice,
      ],
    )
  )[0];
  return { provision, provisionVersion };
};

const space = await seedProvision(
  'selftest/legal-hyphenation/pglite/paragraph-1',
  '§ 1',
  defects.hyphenation_space,
);
await seedProvision(
  'selftest/legal-hyphenation/pglite/paragraph-2',
  '§ 2',
  defects.hyphenation_missing,
);
await seedProvision(
  'selftest/legal-hyphenation/pglite/paragraph-3',
  '§ 3',
  defects.hyphenation_split_word,
);
await seedProvision(
  'selftest/legal-hyphenation/pglite/paragraph-4',
  '§ 4',
  defects.hyphenation_dangling,
);

// A. Scan
await actor(alice);
const scan = (
  await read(`SELECT public.legal_corpus_hyphenation_scan(200, true, NULL, NULL) AS page`)
)[0].page;
assert.equal(scan.limit_cap, 200);
const issues = scan.items
  .filter((row) => row.version_id === version.id)
  .map((row) => row.issue);
for (const issue of Object.keys(defects)) {
  assert.ok(issues.includes(issue), `Scan fehlt ${issue}`);
}
const filteredPage = (
  await read(
    `SELECT public.legal_corpus_hyphenation_scan(200, true, 'hyphenation_split_word', NULL) AS page`,
  )
)[0].page;
const filtered = filteredPage.items.filter((row) => row.version_id === version.id);
assert.deepEqual(filtered.map((row) => row.issue), ['hyphenation_split_word']);
const publishedOnly = (
  await read(`SELECT public.legal_corpus_hyphenation_scan(200, false, NULL, NULL) AS page`)
)[0].page;
const unpublishedOff = publishedOnly.items.filter((row) => row.version_id === version.id);
assert.equal(unpublishedOff.length, 0, 'Unveröffentlichte Fassung darf nicht erscheinen');

// B. Korrektur in place
const inPlace = (
  await read(
    `SELECT public.legal_corpus_hyphenation_correct($1, $2, $3, $4) AS result`,
    [space.provisionVersion.id, space.provisionVersion.revision, clean, 'PGlite: Wörter zusammenführen'],
  )
)[0].result;
assert.equal(inPlace.applied, true);
assert.equal(inPlace.published_source, false);
assert.equal(inPlace.correction_version_id, null);
assert.equal(inPlace.canonical_key, space.provision.canonical_key);

await owner();
const corrected = (
  await read(
    `SELECT provision_id, act_version_id, label, heading, text_content,
            verification_status, revision
     FROM public.legal_provision_versions WHERE id = $1`,
    [space.provisionVersion.id],
  )
)[0];
assert.equal(corrected.text_content, clean);
assert.equal(corrected.provision_id, space.provision.id);
assert.equal(corrected.act_version_id, version.id);
assert.equal(corrected.label, '§ 1');
assert.equal(corrected.heading, 'Worttrennung');
assert.equal(corrected.verification_status, 'unverified');
assert.equal(corrected.revision, space.provisionVersion.revision + 1);

await owner();
const versionAfter = (
  await read(`SELECT verification_status FROM public.legal_act_versions WHERE id = $1`, [version.id])
)[0];
assert.equal(versionAfter.verification_status, 'unverified');

await actor(alice);
const repeated = (
  await read(
    `SELECT public.legal_corpus_hyphenation_correct($1, $2, $3, $4) AS result`,
    [space.provisionVersion.id, corrected.revision, clean, 'PGlite: Wiederholung'],
  )
)[0].result;
assert.equal(repeated.unchanged, true);
assert.equal(repeated.applied, false);

// C. Veröffentlichte Fassung
await actor(alice);
await read(`SELECT public.legal_act_version_publish($1)`, [version.id]);
const correctedText = `${clean} Ergänzung der Prüfung.`;
await actor(alice);
const publishedResult = (
  await read(
    `SELECT public.legal_corpus_hyphenation_correct($1, $2, $3, $4) AS result`,
    [space.provisionVersion.id, corrected.revision, correctedText, 'PGlite: veröffentlichte Fassung'],
  )
)[0].result;
assert.equal(publishedResult.applied, false);
assert.equal(publishedResult.published_source, true);
assert.ok(publishedResult.correction_version_id, 'Korrekturfassung fehlt');

await owner();
const originalAfter = (
  await read(`SELECT text_content FROM public.legal_provision_versions WHERE id = $1`, [
    space.provisionVersion.id,
  ])
)[0];
assert.equal(originalAfter.text_content, clean);

const draft = (
  await read(
    `SELECT pv.provision_id, pv.text_content, av.is_published
     FROM public.legal_provision_versions pv
     JOIN public.legal_act_versions av ON av.id = pv.act_version_id
     WHERE pv.act_version_id = $1 AND pv.provision_id = $2`,
    [publishedResult.correction_version_id, space.provision.id],
  )
)[0];
assert.equal(draft.text_content, correctedText);
assert.equal(draft.is_published, false);
assert.equal(draft.provision_id, space.provision.id);

await owner();
const snapshot = (
  await read(
    `SELECT text_content, label FROM public.legal_provision_versions WHERE id = $1`,
    [space.provisionVersion.id],
  )
)[0];
assert.equal(snapshot.text_content, clean);
assert.equal(snapshot.label, '§ 1');

// D. Protokoll
await owner();
const reports = await read(
  `SELECT correction_version_id, note FROM public.legal_hyphenation_reports WHERE act_id = $1
   ORDER BY created_at`,
  [act.id],
);
assert.equal(reports.length, 2);
assert.equal(reports[1].correction_version_id, publishedResult.correction_version_id);
assert.equal(reports[1].note, 'PGlite: veröffentlichte Fassung');
const historyPage = (
  await read(`SELECT public.legal_corpus_hyphenation_history(50, NULL) AS page`)
)[0].page;
assert.equal(historyPage.limit_cap, 200);
assert.ok(historyPage.items.length >= 2);

// E. Reguläre Nutzer
await actor(bob);
await rejectsWith(
  read(`SELECT public.legal_corpus_hyphenation_scan(10, true, NULL, NULL)`),
  '42501',
  'Scan ohne Superadmin',
);
await rejectsWith(
  read(`SELECT public.legal_corpus_hyphenation_correct($1, $2, $3, $4)`, [
    space.provisionVersion.id,
    corrected.revision,
    'Text',
    'Unzulässig',
  ]),
  '42501',
  'Korrektur ohne Superadmin',
);
await rejectsWith(
  read(`SELECT * FROM public.legal_hyphenation_reports LIMIT 1`),
  '42501',
  'Protokoll ohne Recht',
);

// F. Selbsttest
await actor(alice);
const selftest = (
  await read(`SELECT public.legal_corpus_hyphenation_selftest() AS result`)
)[0].result;
const failed = Object.entries(selftest.checks ?? {})
  .filter(([, value]) => value !== true)
  .map(([name]) => name);
assert.equal(
  selftest.ok,
  true,
  `Selbsttest nicht bestanden: ${failed.join(', ') || selftest.message || 'kein Ergebnis'}`,
);

console.log('Worttrennung: Scan, Korrektur, Korrekturfassung, Protokoll und Selbsttest bestanden.');
