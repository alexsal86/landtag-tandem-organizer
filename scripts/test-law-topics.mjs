import assert from 'node:assert/strict';
import {
  actor, alice, bob, clara, db, officeA, officeB, owner, read, readFile, rejectsWith,
} from './legal-base-db-harness.mjs';

try {
  await db.exec(`
    ALTER TABLE public.topics
      ADD COLUMN is_active boolean NOT NULL DEFAULT true,
      ADD COLUMN merged_into uuid,
      ADD UNIQUE (tenant_id, id);
    GRANT SELECT ON public.topics TO authenticated;
    UPDATE public.action_permissions SET allowed_roles = ARRAY['bueroleitung']::public.app_role[]
    WHERE tenant_id = '${officeA}' AND action_key = 'knowledge.write';
  `);
  for (const migration of ['20261204001600_legal_published_read', '20261204001800_legal_act_topics']) {
    await db.exec(await readFile(new URL(`../supabase/migrations/${migration}.sql`, import.meta.url), 'utf8'));
  }

  const first = crypto.randomUUID();
  const second = crypto.randomUUID();
  const foreign = crypto.randomUUID();
  const disabled = crypto.randomUUID();
  await read("INSERT INTO public.topics (tenant_id,id,label,is_active) VALUES ($1,$2,'A',true),($1,$3,'B',true),($1,$4,'C',false),($5,$6,'D',true)",
    [officeA, first, second, disabled, officeB, foreign]);
  const [{ id: actId }] = await read(
    "SELECT * FROM private.legal_selftest_create_act($1,'Thementest','ThemenG','land')",
    [officeA],
  );

  const assign = (tenantId, topicId) => read(
    'INSERT INTO public.legal_act_topics VALUES ($1,$2,$3) ON CONFLICT DO NOTHING',
    [tenantId, actId, topicId],
  );
  const topics = async () => (await read(
    'SELECT topic_id FROM public.legal_act_topics WHERE legal_act_id=$1 ORDER BY topic_id',
    [actId],
  )).map(row => row.topic_id);
  const remove = (tenantId, topicId) => read(
    'DELETE FROM public.legal_act_topics WHERE tenant_id=$1 AND legal_act_id=$2 AND topic_id=$3',
    [tenantId, actId, topicId],
  );

  await actor(alice);
  await assign(officeA, first);
  await assign(officeA, first);
  assert.deepEqual(await topics(), [first]);
  await rejectsWith(assign(officeA, disabled), '42501', 'Inaktives Thema');
  await rejectsWith(assign(officeA, foreign), '42501', 'Thema aus fremdem Büro');
  await rejectsWith(assign(officeB, foreign), '42501', 'Schreiben in fremdem Büro');

  await actor(clara);
  assert.deepEqual(await topics(), [first]);
  await rejectsWith(assign(officeA, second), '42501', 'Nur-Lese-Zugriff');
  await remove(officeA, first);
  assert.deepEqual(await topics(), [first]);

  await actor(bob);
  assert.deepEqual(await topics(), []);
  await assign(officeB, foreign);
  assert.deepEqual(await topics(), [foreign]);

  await actor(alice);
  await assign(officeA, second);
  await owner();
  await read('UPDATE public.topics SET merged_into=$1 WHERE tenant_id=$2 AND id=$3', [second, officeA, first]);
  await actor(alice);
  assert.deepEqual(await topics(), [second]);
  await rejectsWith(assign(officeA, first), '42501', 'Zusammengeführtes Thema');
  await remove(officeA, second);
  assert.deepEqual(await topics(), []);
  await assign(officeA, second);

  const [{ revision }] = await read('SELECT revision FROM public.legal_acts WHERE id=$1', [actId]);
  await read("SELECT public.legal_corpus_admin_act_archive($1,$2,'Testarchivierung')", [actId, revision]);
  await remove(officeA, second);
  assert.deepEqual(await topics(), [second]);
  await rejectsWith(assign(officeA, second), '42501', 'Archivierter Rechtsakt');

  const [{ revision: archivedRevision }] = await read('SELECT revision FROM public.legal_acts WHERE id=$1', [actId]);
  await read('SELECT public.legal_corpus_admin_act_restore($1,$2)', [actId, archivedRevision]);
  const [{ id: versionId, revision: versionRevision }] = await read(
    'SELECT id, revision FROM public.legal_act_versions WHERE act_id=$1', [actId],
  );
  await read('SELECT public.legal_corpus_admin_version_unpublish($1,$2)', [versionId, versionRevision]);
  assert.deepEqual(await topics(), []);
  console.log('Gesetzesthemen: Mandantengrenze, Schreibrechte, Zusammenführung und Veröffentlichungsstatus geprüft.');
} finally {
  await db.close();
}
