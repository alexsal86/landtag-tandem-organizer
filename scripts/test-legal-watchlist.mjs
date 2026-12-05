// PGlite-Prüfung der Beobachtungsliste für zentrale Rechtsakte und Themen.
//
// Geprüft werden: zulässige Ziele, persönliche Sichtbarkeit, Meldungen bei
// Veröffentlichung und Rückzug, genau eine Meldung bei Akte plus Thema,
// Mandantentrennung und das Umhängen bei einer Themen-Zusammenführung.
// Es werden weder Suchbegriffe noch Personenkennungen ausgeliefert.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  read,
  owner,
  actor,
  rejectsWith,
  alice,
  bob,
  clara,
  officeA,
  officeB,
} from './legal-base-db-harness.mjs';

const notificationCount = async (user, tenant) =>
  (
    await read(
      `SELECT count(*)::integer AS n
       FROM public.notifications n
       JOIN public.notification_types t ON t.id = n.notification_type_id
       WHERE n.user_id = $1 AND n.tenant_id = $2 AND t.name = 'legal_watch_update'`,
      [user, tenant],
    )
  )[0].n;

const lastNotification = async (user, tenant) =>
  (
    await read(
      `SELECT n.data, n.title, n.message
       FROM public.notifications n
       JOIN public.notification_types t ON t.id = n.notification_type_id
       WHERE n.user_id = $1 AND n.tenant_id = $2 AND t.name = 'legal_watch_update'
       ORDER BY n.created_at DESC, n.id DESC
       LIMIT 1`,
      [user, tenant],
    )
  )[0];

try {
  await owner();

  // Zwei veröffentlichte Akten; Akte A gehört zunächst zu einem Thema.
  const actA = (
    await read('SELECT * FROM private.legal_selftest_create_act($1,$2,$3)', [
      officeA,
      'Beobachtungsgesetz A',
      'BeobA',
    ])
  )[0];
  const actB = (
    await read('SELECT * FROM private.legal_selftest_create_act($1,$2,$3)', [
      officeA,
      'Beobachtungsgesetz B',
      'BeobB',
    ])
  )[0];
  const topicId = randomUUID();
  const mergedTopicId = randomUUID();
  await read(
    "INSERT INTO public.topics (id, tenant_id, label) VALUES ($1,$2,'Bildung'), ($3,$2,'Bildung alt')",
    [topicId, officeA, mergedTopicId],
  );
  await read(
    'INSERT INTO public.legal_act_topics (tenant_id, legal_act_id, topic_id) VALUES ($1,$2,$3), ($1,$4,$5)',
    [officeA, actA.id, topicId, actB.id, mergedTopicId],
  );

  // 1. Zulässige Ziele -------------------------------------------------------
  await actor(alice);
  const setAct = (
    await read('SELECT public.legal_watch_set($1,$2,NULL,true) AS r', [
      officeA,
      actA.id,
    ])
  )[0].r;
  assert.equal(setAct.watching, true);
  assert.equal(setAct.legal_act_id, actA.id);
  assert.equal(setAct.topic_id, null);

  await actor(clara);
  await read('SELECT public.legal_watch_set($1,NULL,$2,true)', [officeA, topicId]);
  await read('SELECT public.legal_watch_set($1,$2,NULL,true)', [officeA, actA.id]);

  // Wiederholtes Setzen bleibt idempotent.
  await read('SELECT public.legal_watch_set($1,$2,NULL,true)', [officeA, actA.id]);

  // 2. Persönliche Sichtbarkeit ---------------------------------------------
  const claraList = (
    await read('SELECT public.legal_watchlist_list($1) AS r', [officeA])
  )[0].r;
  assert.equal(claraList.acts.length, 1, 'Clara sieht genau ihre Akte');
  assert.equal(claraList.topics.length, 1, 'Clara sieht genau ihr Thema');
  assert.equal(claraList.acts[0].legal_act_id, actA.id);
  const serialized = JSON.stringify(claraList);
  for (const forbidden of [clara, 'user_id', 'search', 'query', 'follower']) {
    assert.ok(!serialized.includes(forbidden), `Antwort enthält ${forbidden} nicht`);
  }
  assert.ok(
    typeof claraList.acts[0].published_version_id === 'string',
    'Die Liste nennt die jüngste veröffentlichte Fassung',
  );

  await actor(alice);
  const aliceList = (
    await read('SELECT public.legal_watchlist_list($1) AS r', [officeA])
  )[0].r;
  assert.equal(aliceList.acts.length, 1);
  assert.equal(aliceList.topics.length, 0, 'Alice sieht Claras Thema nicht');

  const ownRows = (await read('SELECT count(*)::integer AS n FROM public.legal_watchlist'))[0].n;
  assert.equal(ownRows, 1, 'RLS liefert nur die eigenen Zeilen');

  await rejectsWith(
    read("INSERT INTO public.legal_watchlist (tenant_id, user_id, legal_act_id) VALUES ($1,$2,$3)", [
      officeA,
      alice,
      actB.id,
    ]),
    '42501',
    'Direktes Schreiben ist gesperrt',
  );

  // 3. Veröffentlichung meldet genau einmal je Person ------------------------
  await owner();
  const provision = (
    await read("SELECT id FROM public.legal_provisions WHERE act_id = $1 LIMIT 1", [actA.id])
  )[0];
  const version2 = (
    await read(
      `INSERT INTO public.legal_act_versions
         (act_id, version_kind, version_label, status, completeness, valid_from,
          source_key, content_hash, imported_by)
       VALUES ($1,'consolidated','Fassung 2026','in_force','complete',DATE '2026-01-01',
               'watchlist-zwei',$2,$3)
       RETURNING id`,
      [actA.id, 'a'.repeat(64), alice],
    )
  )[0];
  await read(
    `INSERT INTO public.legal_provision_versions
       (act_id, act_version_id, provision_id, label, text_content, completeness,
        valid_from, source_key, content_hash, imported_by)
     VALUES ($1,$2,$3,'§ 1','Neuer Wortlaut.','complete',DATE '2026-01-01',
             'watchlist-zwei',$4,$5)`,
    [actA.id, version2.id, provision.id, 'b'.repeat(64), alice],
  );

  const initialVersion = (
    await read(
      `SELECT id FROM public.legal_act_versions
       WHERE act_id = $1 AND is_published
       ORDER BY valid_from DESC, id DESC LIMIT 1`,
      [actA.id],
    )
  )[0];

  await actor(alice);
  await read('SELECT public.legal_act_version_publish($1)', [version2.id]);

  assert.equal(await notificationCount(alice, officeA), 1, 'Alice erhält eine Meldung');
  assert.equal(
    await notificationCount(clara, officeA),
    1,
    'Clara erhält trotz Akte und Thema genau eine Meldung',
  );
  assert.equal(await notificationCount(bob, officeB), 0, 'Fremdes Büro erhält nichts');

  const published = await lastNotification(clara, officeA);
  assert.equal(published.data.watch_event, 'published');
  assert.equal(published.data.legal_act_id, actA.id);
  assert.equal(published.data.legal_act_version_id, version2.id);
  assert.ok(!('search_term' in published.data));
  assert.ok(!('user_id' in published.data));
  assert.equal(
    published.data.affected_norm_count,
    1,
    'Die Meldung nennt eine betroffene Norm',
  );
  assert.equal(published.data.affected_norms[0].provision_id, provision.id);
  assert.equal(
    published.data.affected_norms[0].canonical_key,
    'selftest.paragraph-1',
  );
  assert.equal(published.data.affected_norms[0].change, 'changed');
  assert.equal(published.data.previous_version_id, initialVersion.id);
  assert.equal(published.data.comparison_available, true);

  // Ein zweiter Trigger auf demselben Ereignis simuliert den wiederholten
  // Aufruf. Die Zustellmarke verhindert eine zweite Meldung je Empfänger.
  await owner();
  await read(
    `CREATE TRIGGER trg_test_duplicate_watch_notification
       AFTER UPDATE OF is_published ON public.legal_act_versions
       FOR EACH ROW EXECUTE FUNCTION public.legal_watch_notify_version()`,
  );
  await actor(alice);
  assert.equal(await notificationCount(alice, officeA), 1, 'Keine Doppelmeldung');
  assert.equal(await notificationCount(clara, officeA), 1, 'Keine Doppelmeldung bei Clara');
  await owner();
  const deliveries = (
    await read(
      `SELECT count(*)::integer AS n
       FROM private.law_watch_notification_deliveries
       WHERE version_id = $1 AND watch_event = 'published'`,
      [version2.id],
    )
  )[0].n;
  assert.equal(deliveries, 2, 'Genau eine Zustellmarke je Empfänger');

  await read(
    'DROP TRIGGER IF EXISTS trg_test_duplicate_watch_notification ON public.legal_act_versions',
  );
  await actor(alice);

  // 4. Rückzug meldet ohne Fassungsverweis -----------------------------------
  const revision = (
    await read('SELECT revision FROM public.legal_act_versions WHERE id = $1', [version2.id])
  )[0].revision;
  await read('SELECT public.legal_corpus_admin_version_unpublish($1,$2)', [
    version2.id,
    revision,
  ]);

  assert.equal(await notificationCount(alice, officeA), 2);
  assert.equal(await notificationCount(clara, officeA), 2);
  const withdrawn = await lastNotification(alice, officeA);
  assert.equal(withdrawn.data.watch_event, 'unpublished');
  assert.equal(withdrawn.data.legal_act_version_id, null);
  assert.equal(withdrawn.data.legal_act_id, actA.id);
  assert.equal(withdrawn.data.affected_norm_count, 1);
  assert.equal(withdrawn.data.affected_norms[0].provision_id, provision.id);
  assert.equal(withdrawn.data.affected_norms[0].change, 'removed');
  assert.equal(withdrawn.data.previous_version_id, null);
  assert.equal(withdrawn.data.comparison_available, false);

  // 5. Mandantentrennung ----------------------------------------------------
  await actor(bob);
  await rejectsWith(
    read('SELECT public.legal_watch_set($1,$2,NULL,true)', [officeA, actA.id]),
    '42501',
    'Beobachten in einem fremden Büro',
  );
  await rejectsWith(
    read('SELECT public.legal_watchlist_list($1)', [officeA]),
    '42501',
    'Liste eines fremden Büros',
  );
  await rejectsWith(
    read('SELECT public.legal_watch_set($1,NULL,$2,true)', [officeB, topicId]),
    '22023',
    'Thema eines anderen Büros',
  );

  // 6. Unzulässige Ziele ----------------------------------------------------
  await actor(alice);
  await rejectsWith(
    read('SELECT public.legal_watch_set($1,$2,$3,true)', [officeA, actA.id, topicId]),
    '22023',
    'Zwei Ziele gleichzeitig',
  );

  await owner();
  const draftAct = (
    await read(
      `INSERT INTO public.legal_acts
         (jurisdiction, canonical_key, title, short_title, created_by, updated_by)
       VALUES ('land','selftest.watch-draft','Unveröffentlichte Akte','BeobD',$1,$1)
       RETURNING id`,
      [alice],
    )
  )[0];
  await actor(alice);
  await rejectsWith(
    read('SELECT public.legal_watch_set($1,$2,NULL,true)', [officeA, draftAct.id]),
    '22023',
    'Akte ohne veröffentlichte Fassung',
  );

  await owner();
  await read(
    "UPDATE public.legal_acts SET archived_at = now(), archived_by = $2, archive_reason = 'Beobachtungstest' WHERE id = $1",
    [actB.id, alice],
  );
  await actor(alice);
  await rejectsWith(
    read('SELECT public.legal_watch_set($1,$2,NULL,true)', [officeA, actB.id]),
    '22023',
    'Archivierte Akte',
  );

  // 7. Themen-Zusammenführung hängt Beobachtungen um -------------------------
  await actor(clara);
  await read('SELECT public.legal_watch_set($1,NULL,$2,true)', [officeA, mergedTopicId]);
  await owner();
  await read('UPDATE public.topics SET merged_into = $1 WHERE id = $2', [
    topicId,
    mergedTopicId,
  ]);
  const mergedRows = (
    await read(
      "SELECT topic_id FROM public.legal_watchlist WHERE user_id = $1 AND topic_id IS NOT NULL",
      [clara],
    )
  ).map((row) => row.topic_id);
  assert.deepEqual(mergedRows, [topicId], 'Genau eine Beobachtung bleibt auf dem Zielthema');

  const afterMerge = (
    await read('SELECT public.legal_watchlist_list($1) AS r', [officeA])
  )[0].r;
  assert.equal(afterMerge.topics.length, 1);

  console.log('OK: Beobachtungsliste prüft Ziele, persönliche Sichtbarkeit, Meldungen, Mandantentrennung und Themen-Merge.');
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await owner();
}
