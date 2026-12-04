// PGlite-Prüfung der Sicherheitskorrekturen im Gesetzesbereich.
//
// Geprüft werden:
//   1. der ausdrückliche Entwurfsschutz der Read-RPC auch im Definer-Kontext,
//   2. der Rechtsstand (legal_as_of) gegen das halboffene Gültigkeitsintervall
//      der gewählten Normfassung und Rechtsaktfassung, inklusive der Pflicht
//      zu einer konkreten Fassung bei strukturierten Bezügen,
//   3. der Definer-Schutz der Norm-Notizen: kein Schreiben an Entwürfen, keine
//      Fassungsbezeichnung für depublizierte Fassungen,
//   4. der Purge-Hinweis für private Norm-Notizen und Fraktionsvermerke samt
//      Bestätigungspflicht und Kaskadenlöschung.
//
// Der gemeinsame Harness spielt den vollständigen Rechtsdatenausschnitt ein.
// Die Fraktionstabelle ist dort nur für Zähler und Kaskade simuliert; die
// echten Fraktions-RPCs prüft test-fraktion-roles.mjs.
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

const QUESTION = '5ec00000-0000-4000-8000-000000000001';

const createPublishedAct = async (title, shortTitle) => {
  await owner();
  return (await read(
    'SELECT * FROM private.legal_selftest_create_act($1,$2,$3,$4)',
    [officeA, title, shortTitle, 'land'],
  ))[0];
};

try {
  const act = await createPublishedAct('Sicherheitsgesetz', 'SichG');

  // Eine zweite, abgeschlossene Fassung mit begrenztem Gültigkeitsintervall
  // über den regulären Admin-Pfad anlegen und veröffentlichen.
  await actor(alice);
  const historicalId = (await read(
    `SELECT (public.legal_act_version_create(
       $1, 'consolidated', 'Fassung 2015', DATE '2015-01-01', DATE '2016-01-01',
       NULL, 'Sicherheitsfundstelle', 'manual', NULL, NULL, NULL,
       'unverified', 'complete', 'in_force', repeat('c',64), '{}'::jsonb, NULL
     )).id AS id`,
    [act.id],
  ))[0].id;
  const historicalProvision = (await read(
    "SELECT (public.legal_provision_create($1,'selftest.historical-1','paragraph')).id AS id",
    [act.id],
  ))[0];
  const historicalProvisionVersion = (await read(
    `SELECT (public.legal_provision_version_create(
       $1, $2, '§ 1a', DATE '2015-01-01', NULL, NULL,
       'Historischer Wortlaut.', 'plain', 0, DATE '2016-01-01',
       'in_force', 'original', 'complete', 'manual', NULL, NULL, NULL,
       'unverified', repeat('d',64), '{}'::jsonb
     )).id AS id`,
    [historicalId, historicalProvision.id],
  ))[0];
  await read('SELECT public.legal_act_version_publish($1)', [historicalId]);

  // Die offene Fassung aus dem Selbsttest dient als Gegenprobe für das offene
  // Intervall und für strukturierte Bezüge ohne Rechtsstand.
  const openProvisionVersion = (await read(
    `SELECT pv.*
     FROM public.legal_provision_versions pv
     WHERE pv.act_id = $1 AND pv.valid_to IS NULL
     ORDER BY pv.valid_from DESC
     LIMIT 1`,
    [act.id],
  ))[0];
  assert.ok(openProvisionVersion, 'Offene Normfassung vorhanden');

  await owner();
  await db.query(
    `INSERT INTO public.knowledge_questions
       (id, tenant_id, title, created_by, updated_by)
     VALUES ($1,$2,'Rechtsstandsfrage',$3,$3)`,
    [QUESTION, officeA, alice],
  );

  const insertLink = (legalAsOf, provision, version, reference = '§ 1a') =>
    read(
      `INSERT INTO public.knowledge_law_links (
         tenant_id, legal_act_id, question_id, provision_reference,
         legal_as_of, legal_provision_id, legal_provision_version_id, created_by
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       RETURNING id, legal_as_of`,
      [officeA, act.id, QUESTION, reference, legalAsOf, provision.id, version.id, alice],
    );

  // 1. Rechtsstand innerhalb des halboffenen Intervalls ist zulässig.
  const validLink = (await insertLink(
    '2015-06-01',
    historicalProvision,
    historicalProvisionVersion,
  ))[0];
  assert.equal(
    (validLink.legal_as_of instanceof Date
      ? validLink.legal_as_of.toISOString()
      : String(validLink.legal_as_of)).slice(0, 10),
    '2015-06-01',
  );

  // 2. Der Austrittstag selbst ist bereits außerhalb des Intervalls.
  await rejectsWith(
    insertLink('2016-01-01', historicalProvision, historicalProvisionVersion),
    '22023',
    'Rechtsstand am exklusiven valid_to wird abgelehnt',
  );
  // 3. Ein Tag vor valid_from ist ebenfalls außerhalb.
  await rejectsWith(
    insertLink('2014-12-31', historicalProvision, historicalProvisionVersion),
    '22023',
    'Rechtsstand vor valid_from wird abgelehnt',
  );
  // 4. Auch eine spätere Änderung des Rechtsstands wird geprüft.
  await rejectsWith(
    read(
      'UPDATE public.knowledge_law_links SET legal_as_of = $1 WHERE id = $2',
      ['2016-01-01', validLink.id],
    ),
    '22023',
    'Ungültiger Rechtsstand wird auch beim Update abgelehnt',
  );

  // 5. Offenes Intervall: ein später Rechtsstand bleibt zulässig.
  const openLink = (await insertLink(
    '2035-01-01',
    { id: openProvisionVersion.provision_id },
    openProvisionVersion,
  ))[0];
  assert.ok(openLink.id);

  // 6. Reine Freitextbezüge mit Rechtsstand bleiben ohne Fassungsprüfung
  // zulässig; es gibt keine gewählte Fassung, gegen die geprüft werden könnte.
  const freeLink = (await insertLink(
    '2019-05-01',
    { id: null },
    { id: null },
    '§ 99 (Freitext)',
  ))[0];
  assert.ok(freeLink.id);

  // 7. Ein strukturierter Normbezug mit Rechtsstand braucht eine konkrete
  // Fassung; sonst wäre die Intervallprüfung über diesen Pfad umgehbar.
  await rejectsWith(
    insertLink('2015-06-01', historicalProvision, { id: null }, '§ 1a'),
    '22023',
    'Strukturierter Bezug mit Rechtsstand ohne Fassung wird abgelehnt',
  );

  // 7. Ein Entwurf darf nicht als gewählte Fassung referenziert werden.
  await actor(alice);
  const draftVersionId = (await read(
    `SELECT (public.legal_act_version_create(
       $1, 'consolidated', 'Entwurf 2030', DATE '2030-01-01', NULL,
       NULL, NULL, 'manual', NULL, NULL, NULL,
       'unverified', 'unknown', 'draft', repeat('a',64), '{}'::jsonb, NULL
     )).id AS id`,
    [act.id],
  ))[0].id;
  const draftProvision = (await read(
    "SELECT (public.legal_provision_create($1,'selftest.draft-security','paragraph')).id AS id",
    [act.id],
  ))[0];
  const draftProvisionVersion = (await read(
    `SELECT (public.legal_provision_version_create(
       $1, $2, '§ 2', DATE '2030-01-01', NULL, NULL,
       'Entwurfstext.', 'plain', 0, NULL, 'draft', 'original', 'unknown',
       'manual', NULL, NULL, NULL, 'unverified', repeat('b',64), '{}'::jsonb
     )).id AS id`,
    [draftVersionId, draftProvision.id],
  ))[0];

  await owner();
  await rejectsWith(
    insertLink('2030-06-01', draftProvision, draftProvisionVersion, '§ 2'),
    '22023',
    'Unveröffentlichte Normfassung darf nicht referenziert werden',
  );

  // 8. Read-RPC: RLS und ausdrücklicher Guard sperren den Entwurf; der
  // Superadmin liest ihn über denselben Definer-Weg wie die Admin-Vorschau.
  await owner();
  await db.exec(`
    CREATE OR REPLACE FUNCTION public.legal_security_selftest_read(p_version uuid)
    RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$ SELECT public.legal_act_version_read(p_version) $$;
    REVOKE ALL ON FUNCTION public.legal_security_selftest_read(uuid) FROM PUBLIC, anon;
    GRANT EXECUTE ON FUNCTION public.legal_security_selftest_read(uuid) TO authenticated, service_role;
  `);

  await actor(clara);
  assert.equal(
    (await read('SELECT public.legal_act_version_read($1) AS result', [draftVersionId]))[0].result,
    null,
    'Direkter Read eines Entwurfs liefert NULL',
  );
  assert.equal(
    (await read(
      'SELECT public.legal_security_selftest_read($1) AS result',
      [draftVersionId],
    ))[0].result,
    null,
    'Definer-Read ohne Adminrechte liefert den Entwurf nicht',
  );
  await actor(alice);
  const adminDraft = (await read(
    'SELECT public.legal_security_selftest_read($1) AS result',
    [draftVersionId],
  ))[0].result;
  assert.equal(adminDraft.version.id, draftVersionId);
  assert.equal(adminDraft.version.is_published, false);
  const adminPublished = (await read(
    'SELECT public.legal_security_selftest_read($1) AS result',
    [historicalId],
  ))[0].result;
  assert.equal(adminPublished.version.id, historicalId);
  assert.equal(adminPublished.version.is_published, true);

  // 9. Notiz-RPCs dürfen nur an veröffentlichte Fassungen binden. Eine Notiz
  // an einem Entwurf wird abgelehnt; nach dem Depublizieren bleibt eine
  // bestehende Notiz lesbar, aber ohne Fassungsbezeichnung.
  await actor(clara);
  const publishedNote = (await read(
    `SELECT public.law_provision_note_save(
       $1, $2, $3, $4, NULL, 'Notiz zur veröffentlichten Fassung', NULL, NULL
     ) AS result`,
    [officeA, act.id, historicalProvision.id, historicalId],
  ))[0].result;
  assert.ok(publishedNote.id, 'Notiz an veröffentlichter Fassung wird angelegt');

  await rejectsWith(
    read(
      `SELECT public.law_provision_note_save(
         $1, $2, $3, $4, NULL, 'Notiz an einem Entwurf', NULL, NULL
       )`,
      [officeA, act.id, draftProvision.id, draftVersionId],
    ),
    '42501',
    'Notiz an einer unveröffentlichten Fassung wird abgelehnt',
  );

  await actor(alice);
  const historicalRevision = (await read(
    'SELECT revision FROM public.legal_act_versions WHERE id = $1',
    [historicalId],
  ))[0].revision;
  await read('SELECT public.legal_corpus_admin_version_unpublish($1,$2)', [
    historicalId,
    historicalRevision,
  ]);
  await actor(clara);
  const notesAfterDepublish = (await read(
    'SELECT public.law_provision_notes_list($1,$2,$3,$4) AS result',
    [officeA, act.id, historicalProvision.id, historicalId],
  ))[0].result;
  assert.equal(notesAfterDepublish.total, 1);
  assert.equal(
    notesAfterDepublish.items[0].version_label,
    null,
    'Definer-Liste gibt keine Fassungsbezeichnung eines Entwurfs preis',
  );
  assert.equal(
    notesAfterDepublish.items[0].can_edit,
    false,
    'Depublizierte Notizen bieten keine Bearbeitung an',
  );
  assert.equal(
    notesAfterDepublish.items[0].can_delete,
    true,
    'Eigene depublizierte Notizen bleiben löschbar',
  );

  // 10. Purge-Hinweis: Notizen und Fraktionsvermerke zählen, erzwingen die
  // Bestätigung und werden mit der Akte kaskadierend entfernt.
  await owner();
  const purgeAct = (await read(
    `INSERT INTO public.legal_acts (
       jurisdiction, canonical_key, title, short_title,
       official_abbreviation, description, created_by, updated_by
     ) VALUES (
       'land', 'selftest.purge-security', 'Purge-Sicherheitsakte', 'PSA',
       'PSA', 'Sicherheitsprüfung', $1, $1
     ) RETURNING id, revision`,
    [alice],
  ))[0];
  const purgeVersion = (await read(
    `INSERT INTO public.legal_act_versions (
       act_id, version_kind, version_label, status, completeness,
       valid_from, source_key, content_hash, imported_by
     ) VALUES (
       $1, 'consolidated', 'Archivierte Fassung', 'in_force', 'unknown',
       DATE '2026-01-01', 'manual-security', repeat('e',64), $2
     ) RETURNING id`,
    [purgeAct.id, alice],
  ))[0];
  const purgeProvision = (await read(
    `INSERT INTO public.legal_provisions (act_id, canonical_key, provision_type, created_by)
     VALUES ($1, 'selftest.purge-security-1', 'paragraph', $2) RETURNING id`,
    [purgeAct.id, alice],
  ))[0];
  await read(
    `INSERT INTO public.legal_provision_versions (
       act_id, act_version_id, provision_id, label, text_content,
       completeness, valid_from, source_key, content_hash, imported_by
     ) VALUES (
       $1, $2, $3, '§ 1', 'Archivierter Wortlaut.', 'unknown',
       DATE '2026-01-01', 'manual-security', repeat('f',64), $4
     )`,
    [purgeAct.id, purgeVersion.id, purgeProvision.id, alice],
  );
  await actor(alice);
  await read('SELECT public.legal_act_version_publish($1)', [purgeVersion.id]);
  await owner();
  await db.query(
    `UPDATE public.legal_acts
     SET archived_at = now(), archived_by = $2,
         archive_reason = 'Sicherheitsprüfung'
     WHERE id = $1`,
    [purgeAct.id, alice],
  );
  await db.query(
    `INSERT INTO public.law_provision_notes (
       tenant_id, act_id, provision_id, version_id, body, created_by, updated_by
     ) VALUES ($1,$2,$3,$4,'Private Notiz zum Purge.',$5,$5)`,
    [officeA, purgeAct.id, purgeProvision.id, purgeVersion.id, alice],
  );
  await db.query(
    `INSERT INTO public.law_fraktion_notes (
       fraktion_tenant_id, act_id, provision_id, body, created_by, updated_by
     ) VALUES ($1,$2,$3,'Fraktionsvermerk zum Purge.',$4,$4)`,
    [officeA, purgeAct.id, purgeProvision.id, alice],
  );
  await actor(alice);
  const usage = (await read(
    'SELECT public.legal_corpus_admin_act_usage($1) AS result',
    [purgeAct.id],
  ))[0].result;
  assert.equal(usage.provision_notes, 1);
  assert.equal(usage.faction_notes, 1);
  assert.equal(usage.links, 0, 'Die archivierte Akte hat keine Wissensbezüge');

  await rejectsWith(
    read('SELECT public.legal_corpus_admin_act_purge($1,$2,false)', [purgeAct.id, purgeAct.revision]),
    '55000',
    'Purge mit Notizen verlangt ausdrückliche Bestätigung',
  );
  const purged = (await read(
    'SELECT public.legal_corpus_admin_act_purge($1,$2,true) AS result',
    [purgeAct.id, purgeAct.revision],
  ))[0].result;
  assert.equal(purged.provision_notes, 1);
  assert.equal(purged.faction_notes, 1);

  await owner();
  assert.equal(
    (await read('SELECT count(*)::integer AS n FROM public.law_provision_notes WHERE act_id=$1', [purgeAct.id]))[0].n,
    0,
    'Norm-Notizen werden mit der Akte gelöscht',
  );
  assert.equal(
    (await read('SELECT count(*)::integer AS n FROM public.law_fraktion_notes WHERE act_id=$1', [purgeAct.id]))[0].n,
    0,
    'Fraktionsvermerke werden mit der Akte gelöscht',
  );
  assert.equal(
    (await read('SELECT count(*)::integer AS n FROM public.legal_acts WHERE id=$1', [purgeAct.id]))[0].n,
    0,
    'Akte ist nach dem Purge entfernt',
  );

  console.log(
    'Rechtssicherheit bestanden: Entwurfsschutz in RLS und Read-RPC, Notiz-RPCs ohne Entwurfszugriff, Rechtsstand nur mit konkreter Fassung im halboffenen Fassungs- und Aktfassungsintervall, Purge-Hinweis für Notizen und Fraktionsvermerke samt Bestätigung und Kaskade.',
  );
} finally {
  await owner();
}
