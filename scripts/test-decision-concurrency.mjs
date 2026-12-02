// Echte parallele Integrationstests für die Sperrreihenfolge der
// Entscheidungs-Schreibpfade.
//
// Voraussetzung: eine wegwerfbare PostgreSQL-Datenbank mit allen Migrationen
// (insbesondere 20261202310000_decision_lock_ordering.sql). Der Test legt
// einen eigenen Mandanten mit eigenen IDs an und räumt ihn am Ende wieder auf.
// Er öffnet mehrere echte pg-Verbindungen und führt die Transaktionen
// gleichzeitig aus; PGlite kann das nicht, weil es nur eine Verbindung hat.
//
//   DECISION_TEST_DATABASE_URL='postgresql://.../test' \
//     node scripts/test-decision-concurrency.mjs
//
// Die URL wird nie geloggt. Der Test verweigert NODE_ENV=production und
// bricht ohne URL oder ohne installiertes pg mit Exitcode 2 ab, damit ein
// fehlender Lauf nicht als bestandener Test gilt.
//
// Geprüft werden:
//  1. Zwei gleichzeitige Stimmen: keine Share-to-Update-Deadlock, beide
//     Antworten bleiben erhalten.
//  2. Antwort-Trigger (Entscheidung -> Brief -> Auftrag) gegen den
//     Folgeaktions-Processor (früher Auftrag -> Brief): keine Deadlock, Brief
//     freigegeben, genau eine Versandaufgabe, Auftrag erledigt.
//  3. Stimmänderung (Aufgabe -> Votum-Effekt) gegen Rücknahme (früher Effekt ->
//     Aufgabe): keine Deadlock, Rücknahme gewinnt sauber oder die Stimmänderung
//     bleibt als einzige Wurzelantwort bestehen.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';

const require = createRequire(new URL('../tests/database/', import.meta.url));
let Client;
try {
  ({ Client } = require('pg'));
} catch {
  console.error(
    [
      'pg ist nicht verfügbar.',
      '',
      '  npm install --prefix tests/database',
      '',
      'Die Abhängigkeit ist in tests/database/package.json deklariert, nicht im Wurzel-package.json.',
    ].join('\n'),
  );
  process.exit(2);
}

const connectionString = process.env.DECISION_TEST_DATABASE_URL;
if (!connectionString) {
  console.error(
    [
      'DECISION_TEST_DATABASE_URL fehlt.',
      '',
      'Dieser Test braucht eine echte, wegwerfbare PostgreSQL-Datenbank mit allen Migrationen:',
      "  DECISION_TEST_DATABASE_URL='postgresql://.../test' node scripts/test-decision-concurrency.mjs",
      '',
      'Er läuft bewusst nicht gegen PGlite: parallele Transaktionen brauchen mehrere echte Verbindungen.',
    ].join('\n'),
  );
  process.exit(2);
}
if (process.env.NODE_ENV === 'production') {
  console.error('Dieser Test darf nicht mit NODE_ENV=production laufen.');
  process.exit(2);
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const isDeadlock = (error) =>
  error?.code === '40P01' || /deadlock detected/i.test(String(error?.message ?? ''));
const rows = async (client, sql, params = []) => (await client.query(sql, params)).rows;

const clients = [];

async function connect(applicationName, statementTimeoutMs = 15000) {
  const client = new Client({
    connectionString,
    application_name: applicationName,
    statement_timeout: statementTimeoutMs,
    query_timeout: statementTimeoutMs,
  });
  await client.connect();
  clients.push(client);
  return client;
}

async function beginAs(client, actor, { role = 'authenticated', settings = {} } = {}) {
  await client.query('BEGIN');
  if (role) await client.query(`SET LOCAL ROLE ${role}`);
  if (actor) {
    await client.query(
      `select set_config('request.jwt.claim.sub', $1, true),
              set_config('request.jwt.claims', json_build_object('sub', $1, 'role', $2)::text, true)`,
      [actor, role ?? 'authenticated'],
    );
  }
  for (const [key, value] of Object.entries(settings)) {
    await client.query('select set_config($1, $2, true)', [key, String(value)]);
  }
}

async function rollbackQuietly(client) {
  try {
    await client.query('ROLLBACK');
  } catch {
    // Verbindung kann bereits abgebrochen sein; der Test meldet den
    // ursprünglichen Fehler.
  }
}

async function runTransaction(client, actor, callback, options = {}) {
  await beginAs(client, actor, options);
  try {
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await rollbackQuietly(client);
    throw error;
  }
}

function assertNoDeadlock(results, label) {
  for (const result of results) {
    if (result.status === 'rejected' && isDeadlock(result.reason)) {
      throw new Error(`${label}: PostgreSQL meldet einen Deadlock: ${result.reason.detail ?? result.reason.message}`);
    }
  }
}

async function waitForPgSleep(applicationName, timeoutMs = 8000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const found = await rows(
      admin,
      `select 1
         from pg_stat_activity
        where application_name = $1
          and wait_event = 'PgSleep'
        limit 1`,
      [applicationName],
    );
    if (found.length > 0) return;
    await delay(50);
  }
  throw new Error(`Verbindung ${applicationName} hat den Test-Trigger nicht erreicht (kein pg_sleep sichtbar).`);
}

const tenant = randomUUID();
const creator = randomUUID();
const participantA = randomUUID();
const participantB = randomUUID();
const decisions = [];
const tasks = [];
const letters = [];

const admin = await connect('decision-concurrency-admin');

async function createTask(label) {
  const id = randomUUID();
  await admin.query(
    `insert into public.tasks
       (id, title, user_id, tenant_id, ball_owner, ball_assignee_id, next_action, next_action_due, timeline)
     values ($1, $2, $3, $4, 'deputy', $3, 'Antrag prüfen', now() + interval '1 day', '[]'::jsonb)`,
    [id, `${label} ${id.slice(0, 8)}`, participantA, tenant],
  );
  tasks.push(id);
  return id;
}

async function createDecision({ taskId = null, letterId = null } = {}) {
  const id = randomUUID();
  await admin.query(
    `insert into public.task_decisions
       (id, task_id, created_by, title, tenant_id, status, visible_to_all, response_options, letter_id)
     values ($1, $2, $3, $4, $5, 'active', false,
             '[{"key":"yes","outcome":"accept"},{"key":"no","outcome":"reject"},{"key":"approve","outcome":"accept"},{"key":"reject","outcome":"reject"}]'::jsonb,
             $6)`,
    [id, taskId, creator, `Sperrtest ${id.slice(0, 8)}`, tenant, letterId],
  );
  decisions.push(id);
  const participants = {};
  for (const [name, userId] of [['a', participantA], ['b', participantB]]) {
    const participant = (
      await rows(
        admin,
        'insert into public.task_decision_participants(decision_id, user_id) values ($1, $2) returning id',
        [id, userId],
      )
    )[0];
    participants[name] = participant.id;
  }
  return { id, participants };
}

async function createLetter(label) {
  const id = randomUUID();
  await admin.query(
    `insert into public.letters (id, title, subject, created_by, tenant_id, status, content)
     values ($1, $2, $2, $3, $4, 'pending_approval', '')`,
    [id, `${label} ${id.slice(0, 8)}`, creator, tenant],
  );
  letters.push(id);
  return id;
}

async function countResponses(decisionId) {
  return (
    await rows(
      admin,
      'select count(*)::int as n from public.task_decision_responses where decision_id = $1 and parent_response_id is null',
      [decisionId],
    )
  )[0].n;
}

async function installVoteEffectSleepTrigger() {
  // Statement-Trigger: Er feuert nach dem Task-Lock, aber bevor die Zeile in
  // task_decision_vote_effects gesperrt wird. Genau dieses Fenster braucht der
  // Regressionstest für die frühere Effekt-vor-Aufgabe-Reihenfolge.
  await admin.query(`
    create or replace function public.decision_concurrency_test_vote_effect_sleep()
    returns trigger
    language plpgsql
    security definer
    set search_path = pg_catalog, public
    as $$
    declare
      v_ms integer := coalesce(nullif(current_setting('decision_concurrency_test.sleep_ms', true), '')::integer, 0);
    begin
      if v_ms > 0 then
        perform pg_sleep((v_ms / 1000.0)::double precision);
      end if;
      return null;
    end;
    $$;
    drop trigger if exists decision_concurrency_test_vote_effect_sleep on public.task_decision_vote_effects;
    create trigger decision_concurrency_test_vote_effect_sleep
      before insert or update on public.task_decision_vote_effects
      for each statement execute function public.decision_concurrency_test_vote_effect_sleep();
  `);
}

async function installFollowUpSleepTrigger() {
  await admin.query(`
    create or replace function public.decision_concurrency_test_follow_up_sleep()
    returns trigger
    language plpgsql
    security definer
    set search_path = pg_catalog, public
    as $$
    declare
      v_decision uuid := nullif(current_setting('decision_concurrency_test.decision_id', true), '')::uuid;
      v_ms integer := coalesce(nullif(current_setting('decision_concurrency_test.sleep_ms', true), '')::integer, 0);
    begin
      if v_decision is not null and new.decision_id = v_decision and v_ms > 0 then
        perform pg_sleep((v_ms / 1000.0)::double precision);
      end if;
      return new;
    end;
    $$;
    drop trigger if exists decision_concurrency_test_follow_up_sleep on public.decision_follow_up_effects;
    create trigger decision_concurrency_test_follow_up_sleep
      before insert or update on public.decision_follow_up_effects
      for each row execute function public.decision_concurrency_test_follow_up_sleep();
  `);
}

async function removeSleepTriggers() {
  for (const statement of [
    'drop trigger if exists decision_concurrency_test_vote_effect_sleep on public.task_decision_vote_effects',
    'drop function if exists public.decision_concurrency_test_vote_effect_sleep()',
    'drop trigger if exists decision_concurrency_test_follow_up_sleep on public.decision_follow_up_effects',
    'drop function if exists public.decision_concurrency_test_follow_up_sleep()',
  ]) {
    try {
      await admin.query(statement);
    } catch (error) {
      console.warn(`Aufräumen: ${statement} fehlgeschlagen: ${error.message}`);
    }
  }
}

async function cleanup() {
  await removeSleepTriggers();
  const decisionIds = decisions;
  const taskIds = tasks;
  const letterIds = letters;
  const statements = [
    ['delete from public.decision_notification_email_dispatches where decision_id = any($1::uuid[])', [decisionIds]],
    ['delete from public.decision_invitation_dispatches where decision_id = any($1::uuid[])', [decisionIds]],
    ['delete from public.notifications where tenant_id = $1', [tenant]],
    ['delete from public.decision_follow_up_jobs where decision_id = any($1::uuid[])', [decisionIds]],
    ['delete from public.decision_follow_up_effects where decision_id = any($1::uuid[])', [decisionIds]],
    ['delete from public.task_decision_vote_effects where decision_id = any($1::uuid[])', [decisionIds]],
    ['delete from public.task_decision_response_history where decision_id = any($1::uuid[])', [decisionIds]],
    ['delete from public.task_decision_responses where decision_id = any($1::uuid[])', [decisionIds]],
    ['delete from public.task_decision_participants where decision_id = any($1::uuid[])', [decisionIds]],
    ['delete from public.task_decisions where id = any($1::uuid[])', [decisionIds]],
    ['delete from public.tasks where id = any($1::uuid[])', [taskIds]],
    ['delete from public.letters where id = any($1::uuid[])', [letterIds]],
    ['delete from public.user_tenant_memberships where tenant_id = $1', [tenant]],
    ['delete from public.tenants where id = $1', [tenant]],
  ];
  for (const [sql, params] of statements) {
    try {
      await admin.query(sql, params);
    } catch (error) {
      console.warn(`Aufräumen: ${sql.split(' where ')[0]} fehlgeschlagen: ${error.message}`);
    }
  }
}

async function testParallelVotes() {
  const decision = await createDecision();
  const voteA = runTransaction(
    await connect('decision-concurrency-vote-a'),
    participantA,
    (client) => client.query('select public.respond_to_decision($1, $2, $3)', [decision.id, 'yes', 'parallel A']),
  );
  const voteB = runTransaction(
    await connect('decision-concurrency-vote-b'),
    participantB,
    (client) => client.query('select public.respond_to_decision($1, $2, $3)', [decision.id, 'no', 'parallel B']),
  );
  const results = await Promise.allSettled([voteA, voteB]);
  assertNoDeadlock(results, 'Zwei parallele Stimmen');
  for (const result of results) {
    assert.equal(result.status, 'fulfilled', `Stimme fehlgeschlagen: ${result.reason?.message ?? ''}`);
  }
  assert.equal(await countResponses(decision.id), 2, 'Beide parallelen Stimmen bleiben erhalten');
  console.log('✓ Zwei parallele Stimmen: keine Deadlock, beide Antworten gespeichert');
}

async function testProcessorAgainstResponseTrigger() {
  const letterId = await createLetter('Freigabe');
  const decision = await createDecision({ letterId });
  // Die vorbereitete Antwort dient nur als Bezug für den Auftrag; der
  // Folgeaktions-Trigger darf den Brief noch nicht freigeben, sonst gäbe es
  // keinen offenen Auftrag für den parallelen Processor.
  let preparedResponse;
  await admin.query('alter table public.task_decision_responses disable trigger trg_decision_apply_follow_ups');
  try {
    preparedResponse = (
      await admin.query(
        `insert into public.task_decision_responses
           (decision_id, participant_id, response_type, comment)
         values ($1, $2, 'approve', 'Vorbereitete Freigabe')
         returning id`,
        [decision.id, decision.participants.a],
      )
    ).rows[0].id;
  } finally {
    await admin.query('alter table public.task_decision_responses enable trigger trg_decision_apply_follow_ups');
  }
  const job = (
    await admin.query(
      `insert into public.decision_follow_up_jobs
         (decision_id, response_id, kind, actor, response_type, comment, status, next_attempt_at)
       values ($1, $2, 'letter_approval', $3, 'approve', 'Vorbereitete Freigabe', 'pending', now())
       returning id`,
      [decision.id, preparedResponse, participantA],
    )
  ).rows[0].id;

  await installFollowUpSleepTrigger();

  const vote = runTransaction(
    await connect('decision-concurrency-letter-vote'),
    participantB,
    (client) =>
      client.query('select public.respond_to_decision($1, $2, $3)', [
        decision.id,
        'approve',
        'Freigabe per Antwort',
      ]),
    {
      settings: {
        'decision_concurrency_test.decision_id': decision.id,
        'decision_concurrency_test.sleep_ms': 2000,
      },
    },
  );
  await waitForPgSleep('decision-concurrency-letter-vote');

  const processor = runTransaction(
    await connect('decision-concurrency-letter-processor'),
    null,
    (client) => client.query('select public.process_decision_follow_up_jobs(1, $1)', [tenant]),
    { role: 'service_role' },
  );

  const results = await Promise.allSettled([vote, processor]);
  assertNoDeadlock(results, 'Antwort-Trigger gegen Folgeaktions-Processor');
  for (const result of results) {
    assert.equal(result.status, 'fulfilled', `Folgeaktion fehlgeschlagen: ${result.reason?.message ?? ''}`);
  }

  const letter = (
    await rows(admin, 'select status from public.letters where id = $1', [letterId])
  )[0];
  const sendTasks = (
    await rows(
      admin,
      `select count(*)::int as n from public.tasks
        where source_type = 'letter_send' and source_id = $1`,
      [letterId],
    )
  )[0].n;
  const savedJob = (
    await rows(admin, 'select status from public.decision_follow_up_jobs where id = $1', [job])
  )[0];
  assert.equal(letter.status, 'approved', 'Brief ist freigegeben');
  assert.equal(sendTasks, 1, 'Genau eine Versandaufgabe');
  assert.equal(savedJob.status, 'succeeded', 'Auftrag ist ohne Deadlock erledigt');
  console.log('✓ Antwort-Trigger gegen Processor: keine Deadlock, Brief und Auftrag konsistent');
}

async function testVoteChangeAgainstWithdrawal() {
  const taskId = await createTask('Rücknahme');
  const decision = await createDecision({ taskId });
  await runTransaction(
    await connect('decision-concurrency-vote-seed'),
    participantA,
    (client) => client.query('select public.respond_to_decision($1, $2)', [decision.id, 'yes']),
  );

  await installVoteEffectSleepTrigger();

  const change = runTransaction(
    await connect('decision-concurrency-vote-change'),
    participantA,
    (client) =>
      client.query('select public.respond_to_decision($1, $2, $3)', [
        decision.id,
        'no',
        'Änderung während Rücknahme',
      ]),
    {
      settings: {
        'decision_concurrency_test.sleep_ms': 2000,
      },
    },
  );
  await waitForPgSleep('decision-concurrency-vote-change');

  const withdrawal = runTransaction(
    await connect('decision-concurrency-withdraw'),
    participantA,
    (client) =>
      client.query('select public.withdraw_decision_response($1, $2)', [
        decision.id,
        decision.participants.a,
      ]),
  );

  const results = await Promise.allSettled([change, withdrawal]);
  assertNoDeadlock(results, 'Stimmänderung gegen Rücknahme');
  for (const result of results) {
    assert.equal(result.status, 'fulfilled', `Rücknahme/Änderung fehlgeschlagen: ${result.reason?.message ?? ''}`);
  }

  const remaining = await countResponses(decision.id);
  assert.ok(remaining === 0 || remaining === 1, 'Höchstens eine Wurzelantwort bleibt bestehen');
  const task = (
    await rows(admin, 'select ball_owner, next_action from public.tasks where id = $1', [taskId])
  )[0];
  if (remaining === 0) {
    assert.equal(task.ball_owner, 'deputy', 'Nach der Rücknahme liegt der Ball wieder beim Abgeordneten');
    assert.equal(task.next_action, 'Antrag prüfen', 'Die Aufgabe wurde vollständig zurückgedreht');
  } else {
    assert.equal(task.ball_owner, 'office', 'Die verbliebene Nein-Stimme liegt beim Büro');
    assert.equal(task.next_action, 'Votum umsetzen', 'Die Aufgabe folgt der verbliebenen Stimme');
  }
  console.log(`✓ Stimmänderung gegen Rücknahme: keine Deadlock, ${remaining} Wurzelantwort(en), Aufgabe konsistent`);
}

let failure;
try {
  const version = (await rows(admin, 'select current_database() as db, version() as version'))[0];
  console.log(`Ziel: ${version.db} (${version.version.split(',')[0]})`);

  await admin.query('insert into public.tenants(id, name) values ($1, $2)', [
    tenant,
    'Entscheidungs-Sperrtest',
  ]);
  await admin.query(
    `insert into public.user_tenant_memberships(user_id, tenant_id, role, is_active)
     values ($1, $4, 'bueroleitung', true),
            ($2, $4, 'abgeordneter', true),
            ($3, $4, 'abgeordneter', true)`,
    [creator, participantA, participantB, tenant],
  );

  await testParallelVotes();
  await testProcessorAgainstResponseTrigger();
  await testVoteChangeAgainstWithdrawal();

  console.log('Decision concurrency passed: echte parallele Transaktionen ohne Deadlock, konsistente Brief-, Auftrags- und Aufgabenstände.');
} catch (error) {
  failure = error;
  console.error('FAILED:', error.code ?? '', error.message);
  if (error.detail) console.error('DETAIL:', error.detail);
  if (error.hint) console.error('HINT:', error.hint);
  process.exitCode = 1;
} finally {
  await cleanup();
  for (const client of clients) {
    try {
      await client.end();
    } catch {
      // Bereits abgebrochene Verbindungen brauchen kein weiteres Aufräumen.
    }
  }
  await admin.end();
}
