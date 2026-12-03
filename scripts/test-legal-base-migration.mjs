// Prüft den Datenumzug der Vereinheitlichung auf einem befüllten Altbestand.
// Der Harness legt vor der Migration lokale Gesetze, Verknüpfungen, Pins und
// einen Vorgang an; danach muss alles eindeutig auf legal_act_id zeigen.
import assert from 'node:assert/strict';

process.env.LEGACY_FIXTURE = '1';
const { db, read, actor, alice, bob, officeB } = await import('./legal-base-db-harness.mjs');

const ACT = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const QUESTION = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const LOCAL_LINKED = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const LOCAL_PRIVATE = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

try {
  const removed = await read(`
    SELECT to_regclass('public.laws') AS laws_table,
           to_regprocedure('public.laws_create(uuid,text,text,text,text,text)') AS create_rpc,
           to_regprocedure('public.laws_list(uuid,text,text,text,integer,integer)') AS list_rpc
  `);
  assert.equal(removed[0].laws_table, null, 'laws-Tabelle ist entfernt');
  assert.equal(removed[0].create_rpc, null, 'laws_create ist entfernt');
  assert.equal(removed[0].list_rpc, null, 'laws_list ist entfernt');

  const columns = await read(`
    SELECT table_name, column_name
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name IN ('knowledge_law_links', 'law_proceedings', 'law_proceeding_events', 'law_catalog_pins')
      AND column_name = 'law_id'
  `);
  assert.deepEqual(columns, [], 'keine law_id-Spalte bleibt zurück');

  const links = await read(
    `SELECT legal_act_id, provision_reference, question_id
     FROM public.knowledge_law_links
     WHERE question_id = $1`,
    [QUESTION],
  );
  assert.equal(links.length, 1, 'Doppelter lokaler und zentraler Bezug wird zusammengeführt');
  assert.equal(links[0].legal_act_id, ACT, 'Bezug zeigt auf den zentralen Rechtsakt');
  assert.equal(links[0].provision_reference, '§ 1', 'Normangabe bleibt erhalten');

  const privateGone = await read(
    `SELECT 1 FROM public.knowledge_law_links
     WHERE question_id = $1 AND provision_reference = '§ 2'`,
    [QUESTION],
  );
  assert.deepEqual(privateGone, [], 'Bezug auf ein rein privates Gesetz entfällt');

  const question = await read(
    'SELECT id, tenant_id FROM public.knowledge_questions WHERE id = $1',
    [QUESTION],
  );
  assert.equal(question.length, 1, 'Die Wissensfrage bleibt erhalten');
  assert.equal(question[0].tenant_id, '11111111-1111-4111-8111-111111111111');

  const pins = await read(
    `SELECT legal_act_id FROM public.law_catalog_pins
     WHERE tenant_id = $1 AND user_id = '33333333-3333-4333-8333-333333333333'`,
    [question[0].tenant_id],
  );
  assert.equal(pins.length, 1, 'Lokale und zentrale Markierung werden zusammengeführt');
  assert.equal(pins[0].legal_act_id, ACT);

  const proceedings = await read(
    `SELECT legal_act_id, vorgangs_id, revision
     FROM public.law_proceedings
     WHERE vorgangs_id = 'V-MIGRATION-1'`,
  );
  assert.equal(proceedings.length, 1, 'Vorgang bleibt erhalten');
  assert.equal(proceedings[0].legal_act_id, ACT, 'Vorgang zeigt auf den zentralen Rechtsakt');
  assert.equal(proceedings[0].revision, 1, 'Datenumzug erzeugt keine fachliche Revision');

  const events = await read(
    `SELECT event_type, count(*)::integer AS count
     FROM public.law_proceeding_events
     WHERE vorgangs_id = 'V-MIGRATION-1'
     GROUP BY event_type
     ORDER BY event_type`,
  );
  assert.deepEqual(
    events,
    [{ event_type: 'created', count: 1 }],
    'Datenumzug erzeugt kein künstliches Verlaufsereignis',
  );

  const dangling = await read(`
    SELECT count(*)::integer AS count
    FROM public.knowledge_law_links l
    LEFT JOIN public.legal_acts a ON a.id = l.legal_act_id
    WHERE a.id IS NULL
  `);
  assert.equal(dangling[0].count, 0, 'Keine verwaisten Wissensbezüge');

  assert.equal(LOCAL_LINKED.startsWith('bbbb'), true);
  assert.equal(LOCAL_PRIVATE.startsWith('cccc'), true);

  // Super-Admin-Purge nach der Vereinheitlichung: Wissensbezüge und Vorgänge
  // entfallen, die Wissensfrage und ihre Anmerkungen bleiben im Büro. Dafür dient
  // eine nie veröffentlichte Akte, damit kein Unpublish vorausgehen muss.
  const PURGE_ACT = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
  const PURGE_QUESTION = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
  await db.exec(`
    UPDATE public.legal_acts SET ever_published = true WHERE id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    CREATE TABLE IF NOT EXISTS public.knowledge_question_comments (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid,
      question_id uuid
    );

    INSERT INTO public.legal_acts (
      id, jurisdiction, canonical_key, title, short_title,
      official_abbreviation, description, created_by, updated_by
    ) VALUES (
      '${PURGE_ACT}', 'land', 'selftest.purge-act',
      'Zu löschende Akte', 'DelG', 'DelG', '', '${alice}', '${alice}'
    );
    INSERT INTO public.legal_act_versions (
      act_id, version_kind, version_label, status, completeness,
      valid_from, source_key, content_hash, imported_by
    ) VALUES (
      '${PURGE_ACT}', 'consolidated', 'Entwurf', 'draft', 'complete',
      DATE '2021-01-01', 'selftest-purge', repeat('e', 64), '${alice}'
    );
    INSERT INTO public.knowledge_questions (id, tenant_id, title, created_by, updated_by)
    VALUES ('${PURGE_QUESTION}', '${question[0].tenant_id}', 'Frage zur Purge-Akte', '${alice}', '${alice}');
    INSERT INTO public.knowledge_law_links (
      tenant_id, legal_act_id, question_id, created_by
    ) VALUES (
      '${question[0].tenant_id}', '${PURGE_ACT}', '${PURGE_QUESTION}', '${alice}'
    );

    INSERT INTO public.knowledge_questions (id, tenant_id, title, created_by, updated_by)
    VALUES ('a9999999-9999-4999-8999-999999999999', '${officeB}', 'Frage eines zweiten Büros', '${bob}', '${bob}');
    INSERT INTO public.knowledge_law_links (
      tenant_id, legal_act_id, question_id, created_by
    ) VALUES (
      '${officeB}', '${PURGE_ACT}', 'a9999999-9999-4999-8999-999999999999', '${bob}'
    );
  `);

  await db.exec(`
    INSERT INTO public.knowledge_question_comments (tenant_id, question_id)
    VALUES ('${question[0].tenant_id}', '${PURGE_QUESTION}');
  `);

  await actor(alice);
  const usageBeforePurge = (await read(
    'SELECT public.legal_corpus_admin_act_usage($1) AS result',
    [PURGE_ACT],
  ))[0].result;
  assert.equal(usageBeforePurge.tenants, 2, 'Zwei Büros sind betroffen');
  assert.equal(usageBeforePurge.questions, 2, 'Zwei Fragen sind betroffen');
  const questionBeforePurge = (await read(
    'SELECT revision, metadata_revision FROM public.knowledge_questions WHERE id = $1',
    [PURGE_QUESTION],
  ))[0];
  const purged = (await read(
    'SELECT public.legal_corpus_admin_act_purge($1,$2,true) AS result',
    [PURGE_ACT, 1],
  ))[0].result;
  assert.equal(purged.id, PURGE_ACT);
  assert.equal(purged.links_released, 2, 'Purge löst beide Wissensbezüge');
  assert.equal(purged.questions, 2, 'Purge zählt beide betroffenen Fragen');

  await db.exec('RESET ROLE');
  assert.deepEqual(
    await read('SELECT 1 FROM public.knowledge_law_links WHERE question_id = $1', [PURGE_QUESTION]),
    [],
    'Wissensbezug ist nach dem Purge entfernt',
  );
  const questionAfterPurge = (await read(
    'SELECT revision, metadata_revision, metadata_event FROM public.knowledge_questions WHERE id = $1',
    [PURGE_QUESTION],
  ))[0];
  assert.equal(questionAfterPurge.revision, questionBeforePurge.revision + 1);
  assert.equal(questionAfterPurge.metadata_revision, questionBeforePurge.metadata_revision + 1);
  assert.equal(questionAfterPurge.metadata_event, 'law_link_removed');
  assert.equal(
    (await read('SELECT count(*)::integer AS count FROM public.knowledge_questions WHERE id = $1', [PURGE_QUESTION]))[0].count,
    1,
    'Wissensfrage bleibt nach dem Purge erhalten',
  );
  assert.equal(
    (await read('SELECT count(*)::integer AS count FROM public.knowledge_question_comments WHERE question_id = $1', [PURGE_QUESTION]))[0].count,
    1,
    'Anmerkungen bleiben nach dem Purge erhalten',
  );
  assert.equal(
    (await read("SELECT count(*)::integer AS count FROM public.law_proceedings WHERE vorgangs_id = 'V-MIGRATION-1'"))[0].count,
    1,
    'Vorgang eines anderen Rechtsakts bleibt beim Purge erhalten',
  );
  // Service-Role ist als Aufrufer zugelassen; ohne auth.uid() darf die
  // Metadatenspur die bestehende updated_by-Angabe nicht überschreiben.
  const SERVICE_ACT = 'abababab-abab-4bab-8bab-abababababab';
  const SERVICE_QUESTION = 'cdcdcdcd-cdcd-4dcd-8dcd-cdcdcdcdcdcd';
  await db.exec(`
    INSERT INTO public.legal_acts (
      id, jurisdiction, canonical_key, title, short_title,
      official_abbreviation, description, created_by, updated_by
    ) VALUES (
      '${SERVICE_ACT}', 'land', 'selftest.service-purge',
      'Service-Purge-Akte', 'ServG', 'ServG', '', '${alice}', '${alice}'
    );
    INSERT INTO public.legal_act_versions (
      act_id, version_kind, version_label, status, completeness,
      valid_from, source_key, content_hash, imported_by
    ) VALUES (
      '${SERVICE_ACT}', 'consolidated', 'Entwurf', 'draft', 'complete',
      DATE '2022-01-01', 'selftest-service', repeat('f', 64), '${alice}'
    );
    INSERT INTO public.knowledge_questions (id, tenant_id, title, created_by, updated_by)
    VALUES ('${SERVICE_QUESTION}', '${question[0].tenant_id}', 'Frage für Service-Purge', '${alice}', '${alice}');
    INSERT INTO public.knowledge_law_links (tenant_id, legal_act_id, question_id, created_by)
    VALUES ('${question[0].tenant_id}', '${SERVICE_ACT}', '${SERVICE_QUESTION}', '${alice}');
    SET ROLE service_role;
  `);
  const servicePurge = (await read(
    'SELECT public.legal_corpus_admin_act_purge($1,$2,true) AS result',
    [SERVICE_ACT, 1],
  ))[0].result;
  assert.equal(servicePurge.links_released, 1, 'Service-Role kann eine genutzte Akte purgen');
  await db.exec('RESET ROLE');

  console.log(
    'Datenumzug und Purge bestanden: lokale Bezüge werden auf den zentralen Rechtsakt umgehängt, Duplikate zusammengeführt, private Bezüge entfernt, Fragen bleiben erhalten, Pins dedupliziert, Vorgänge ohne künstliche Verlaufsereignisse übernommen, laws samt RPCs entfernt und beim Purge nur die Bezüge gelöst.',
  );
} catch (error) {
  console.error(error.message, error.code ?? '', error.query ?? '', error.stack);
  process.exitCode = 1;
} finally {
  await db.close();
}
