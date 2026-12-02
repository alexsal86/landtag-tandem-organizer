// Prüft die serverseitige Sortierung offener Entscheidungen in get_decision_page.
//
// Die frühere Übersicht sortierte im Browser: Priorität, ausstehende eigene
// Antwort, offene Rückfrage, Erstellungsdatum. Mit der Cursor-Pagination muss
// genau diese Reihenfolge im RPC und im Cursor liegen, sonst überspringt oder
// wiederholt eine Folgeseite Zeilen. Der Test läuft gegen PGlite mit einem
// minimalen Schema (nur die vom RPC gelesenen Tabellen und Helfer).
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '../tests/database/node_modules/@electric-sql/pglite/dist/index.js';

const MIGRATION = new URL('../supabase/migrations/20261202420000_decision_open_page_pending_order.sql', import.meta.url);

const db = new PGlite();
const q = async (text, values = []) => (await db.query(text, values)).rows;

await db.exec(`
  do $$ begin
    if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
    if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  end $$;
  create schema if not exists auth;
  create or replace function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  create table public.tasks (id uuid primary key default gen_random_uuid(), title text);
  create table public.task_decisions (
    id uuid primary key default gen_random_uuid(),
    tenant_id uuid not null,
    task_id uuid references public.tasks(id),
    title text,
    description text,
    response_deadline timestamptz,
    created_at timestamptz not null default now(),
    created_by uuid,
    status text not null default 'open',
    phase text,
    decided_at timestamptz,
    implementation_started_at timestamptz,
    archived_at timestamptz,
    archived_by uuid,
    visible_to_all boolean not null default false,
    priority integer,
    response_options jsonb,
    decision_rule jsonb,
    decision_result jsonb,
    search_vector tsvector
  );
  create table public.task_decision_participants (
    id uuid primary key default gen_random_uuid(),
    decision_id uuid not null,
    user_id uuid not null
  );
  create table public.task_decision_responses (
    id uuid primary key default gen_random_uuid(),
    decision_id uuid not null,
    participant_id uuid not null references public.task_decision_participants(id),
    parent_response_id uuid,
    response_type text
  );
  create table public.task_decision_attachments (id uuid primary key default gen_random_uuid(), decision_id uuid not null);
  create table public.decision_follow_up_jobs (
    id uuid primary key default gen_random_uuid(),
    decision_id uuid not null,
    status text not null default 'pending'
  );
  create or replace function public.is_tenant_member(p_tenant uuid, p_user uuid)
    returns boolean language sql stable as $$ select true $$;
  create or replace function public.can_access_decision(p_decision uuid, p_user uuid)
    returns boolean language sql stable as $$ select true $$;
`);

await db.exec(await readFile(MIGRATION, 'utf8'));

const tenant = '11111111-1111-4111-8111-111111111111';
const user = '33333333-3333-4333-8333-333333333333';
const other = '44444444-4444-4444-8444-444444444444';
await db.query("select set_config('request.jwt.claim.sub', $1, false)", [user]);

const insertDecision = async ({ title, createdAt, priority = 0, status = 'open', archivedAt = null }) =>
  (await q(
    `insert into public.task_decisions (tenant_id, title, created_by, status, priority, created_at, archived_at)
     values ($1, $2, $3, $4, $5, $6, $7) returning id`,
    [tenant, title, other, status, priority, createdAt, archivedAt],
  ))[0].id;

const addParticipant = async (decisionId, userId) =>
  (await q(
    'insert into public.task_decision_participants (decision_id, user_id) values ($1, $2) returning id',
    [decisionId, userId],
  ))[0].id;

const base = Date.parse('2026-12-01T12:00:00Z');
const at = (minutes) => new Date(base - minutes * 60_000).toISOString();

// D: prioritär und am ältesten. A: unbeteiligt. B: eigene unbeantwortete
// Teilnahme. C: offene Rückfrage eines anderen. E: Teilnehmer hat geantwortet.
const priorityDecision = await insertDecision({ title: 'D', createdAt: at(200), priority: 1 });
const plainDecision = await insertDecision({ title: 'A', createdAt: at(180) });
const unansweredDecision = await insertDecision({ title: 'B', createdAt: at(120) });
await addParticipant(unansweredDecision, user);
const questionDecision = await insertDecision({ title: 'C', createdAt: at(60) });
const questionParticipant = await addParticipant(questionDecision, other);
await q(
  "insert into public.task_decision_responses (decision_id, participant_id, response_type) values ($1, $2, 'question')",
  [questionDecision, questionParticipant],
);
const answeredDecision = await insertDecision({ title: 'E', createdAt: at(30) });
const answeredParticipant = await addParticipant(answeredDecision, user);
await q(
  `insert into public.task_decision_responses (decision_id, participant_id, response_type)
   values ($1, $2, 'yes')`,
  [answeredDecision, answeredParticipant],
);

const page = async (bucket, limit, cursor = null) =>
  (await db.query('select public.get_decision_page($1,$2,$3,$4,$5) as page', [tenant, bucket, null, cursor, limit]))
    .rows[0].page;

const pageTitles = async (bucket, limit, cursor = null) => {
  const result = await page(bucket, limit, cursor);
  const ids = result.items.map((item) => item.id);
  const rows = await q('select id, title from public.task_decisions where id = any($1::uuid[])', [ids]);
  const titleById = new Map(rows.map((row) => [row.id, row.title]));
  return { titles: ids.map((id) => titleById.get(id)), ids, hasMore: result.has_more, cursor: result.next_cursor };
};

// 1. Die bisherige Reihenfolge: Priorität, ausstehende Antwort, Rückfrage, Datum.
const all = await pageTitles('open', 50);
assert.deepEqual(
  all.titles,
  ['D', 'B', 'C', 'E', 'A'],
  'offene Seite sortiert Priorität, ausstehende eigene Antwort, Rückfrage, Datum',
);

// 2. Keyset-Pagination ohne Lücken und ohne Wiederholungen.
const first = await pageTitles('open', 2);
const second = await pageTitles('open', 2, first.cursor);
const third = await pageTitles('open', 2, second.cursor);
assert.deepEqual(first.titles, ['D', 'B']);
assert.deepEqual(second.titles, ['C', 'E']);
assert.deepEqual(third.titles, ['A']);
assert.deepEqual([first.hasMore, second.hasMore, third.hasMore], [true, true, false]);
assert.equal(new Set([...first.ids, ...second.ids, ...third.ids]).size, 5, 'Seiten überschneiden sich nicht');

// 3. Cursor aus der Zeit vor den Sortier-Flags lädt an der Datumsposition weiter.
const legacyCursor = Buffer.from(
  JSON.stringify({
    bucket: 'open',
    tenant,
    search: '',
    priority: 0,
    created_at: (await q('select created_at from public.task_decisions where id = $1', [unansweredDecision]))[0]
      .created_at,
    id: unansweredDecision,
  }),
).toString('base64');
const legacyPage = await pageTitles('open', 10, legacyCursor);
assert.deepEqual(legacyPage.titles, ['A'], 'alter Cursor lädt ohne Fehler weiter');

// 4. Das Archiv bleibt datumsbasiert und paginiert korrekt.
const archivedNew = await insertDecision({ title: 'ArchNeu', createdAt: at(10), status: 'archived', archivedAt: at(10) });
await insertDecision({ title: 'ArchAlt', createdAt: at(300), status: 'archived', archivedAt: at(300) });
await addParticipant(archivedNew, user);
assert.deepEqual((await pageTitles('archived', 10)).titles, ['ArchNeu', 'ArchAlt']);
const archivedFirst = await pageTitles('archived', 1);
const archivedSecond = await pageTitles('archived', 1, archivedFirst.cursor);
assert.deepEqual(archivedFirst.titles, ['ArchNeu']);
assert.deepEqual(archivedSecond.titles, ['ArchAlt']);
assert.equal(archivedSecond.hasMore, false);

assert.ok(priorityDecision && plainDecision);
console.log('[decision-page-order] Sortierung, Keyset-Seiten und Archiv sind korrekt.');
await db.close();
