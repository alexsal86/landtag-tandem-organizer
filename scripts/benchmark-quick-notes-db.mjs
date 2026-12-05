// Reproduzierbarer Vergleich der Notiz-Zähler und Seitensuche (Auftrag 25 / QN-17).
// Ephemere PGlite-Datenbank, keine Produktionsdaten.
//
//   node scripts/benchmark-quick-notes-db.mjs tests/database/node_modules/@electric-sql/pglite/dist/index.js
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const modulePath = process.argv[2];
const { PGlite } = await import(modulePath ? pathToFileURL(modulePath).href : '@electric-sql/pglite');
const db = new PGlite();
const id = n => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const tenant = id(11);
const reader = id(100);
const owners = Array.from({ length: 20 }, (_, index) => `00000000-0000-4000-9000-${String(index + 1).padStart(12, '0')}`);

await db.exec(`
create role anon; create role authenticated; create role service_role;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
grant usage on schema auth to authenticated;
create table tenants(id uuid primary key);
create table user_tenant_memberships(user_id uuid, tenant_id uuid, is_active boolean default true);
create table profiles(user_id uuid, tenant_id uuid, display_name text, avatar_url text);
create table tasks(id uuid primary key, tenant_id uuid);
create table topic_backlog(id uuid primary key, tenant_id uuid);
create table task_decisions(id uuid primary key, tenant_id uuid);
create table case_items(id uuid primary key, tenant_id uuid, status text);
create table meetings(id uuid primary key, tenant_id uuid, title text, meeting_date timestamptz, status text, is_public boolean default false, user_id uuid);
create table meeting_participants(meeting_id uuid, user_id uuid);
create table quick_notes(id uuid primary key default gen_random_uuid(),user_id uuid not null,title text,content text not null,
 color text default '#3b82f6',color_full_card boolean default false,is_pinned boolean default false,priority_level integer default 0,
 category text, tags text[], jour_fixe_reserved_meeting_id uuid,
 created_at timestamptz default now(), updated_at timestamptz default now(),
 task_id uuid references tasks on delete set null, decision_id uuid references task_decisions on delete set null,
 case_item_id uuid references case_items on delete set null, meeting_id uuid references meetings on delete set null,
 topic_backlog_id uuid, task_archived_info jsonb, decision_archived_info jsonb, meeting_archived_info jsonb,
 is_archived boolean default false, archived_at timestamptz, deleted_at timestamptz, permanent_delete_at timestamptz,
 follow_up_date timestamptz,pending_for_jour_fixe boolean default false,added_to_meeting_at timestamptz,meeting_result text);
create table quick_note_shares(id uuid primary key default gen_random_uuid(), note_id uuid references quick_notes on delete cascade, shared_by_user_id uuid, shared_with_user_id uuid, permission_type text default 'view');
create table quick_note_global_shares(id uuid primary key default gen_random_uuid(), user_id uuid, shared_with_user_id uuid, permission_type text default 'view', constraint unique_global_share unique(user_id,shared_with_user_id));
create table quick_note_versions(id uuid primary key default gen_random_uuid(),note_id uuid references quick_notes on delete cascade, user_id uuid, title text,content text,created_at timestamptz default now());
create function update_note_timestamp() returns trigger language plpgsql as $$ begin new.updated_at := now(); return new; end $$;
create trigger update_quick_notes_updated_at before update on quick_notes for each row execute function update_note_timestamp();
alter table quick_notes enable row level security;
alter table quick_note_shares enable row level security;
alter table quick_note_global_shares enable row level security;
alter table quick_note_versions enable row level security;
create policy "Users can manage their own quick notes" on quick_notes for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy public_meeting_notes on quick_notes for select using (exists(select 1 from meetings where id=quick_notes.meeting_id and is_public));
grant select,insert,update,delete on all tables in schema public to authenticated;
grant all on quick_notes to service_role;
insert into tenants values ('${tenant}');
`);

for (const migration of ['20261104220000_quick_notes_tenants_and_sync.sql', '20261129090000_quick_note_keyset_pagination.sql']) {
  await db.exec(await readFile(new URL(`../supabase/legacy/migrations/${migration}`, import.meta.url), 'utf8'));
}
await db.exec(await readFile(new URL('../supabase/migrations/20261204009400_quick_note_tenant_boundary.sql', import.meta.url), 'utf8'));
await db.exec(await readFile(new URL('../supabase/migrations/20261205100000_quick_note_fulltext_search.sql', import.meta.url), 'utf8'));

// Realistische Verteilung: 20 Eigentümer, 2.000 aktive Notizen (einige
// angeheftet, verknüpft, fällig, archiviert oder im Papierkorb) sowie explizite
// und globale Freigaben an eine Leserin. Rund 800 Zeilen bleiben sichtbar.
await db.exec(`
insert into user_tenant_memberships(user_id, tenant_id, is_active)
select ('00000000-0000-4000-9000-' || lpad(g::text, 12, '0'))::uuid, '${tenant}', true from generate_series(1, 20) g;
insert into profiles(user_id, tenant_id, display_name)
select ('00000000-0000-4000-9000-' || lpad(g::text, 12, '0'))::uuid, '${tenant}', 'Eigentümer ' || g from generate_series(1, 20) g;
insert into user_tenant_memberships(user_id, tenant_id, is_active) values ('${reader}', '${tenant}', true);
insert into profiles(user_id, tenant_id, display_name) values ('${reader}', '${tenant}', 'Leserin');
insert into tasks values ('${id(31)}', '${tenant}');
insert into meetings(id, tenant_id, title, meeting_date) values ('${id(51)}', '${tenant}', 'Ausschuss', now());
insert into quick_notes(id, user_id, tenant_id, title, content, is_pinned, created_at, updated_at, task_id, follow_up_date)
select
  ('00000000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid,
  ('00000000-0000-4000-9000-' || lpad((((g - 1) % 20) + 1)::text, 12, '0'))::uuid,
  '${tenant}',
  'Notiz ' || g,
  repeat('Inhalt für die Messung. ', 20),
  (g % 7 = 0),
  now() - (g || ' minutes')::interval,
  now() - ((g % 45) || ' days')::interval,
  case when g % 11 = 0 then '${id(31)}'::uuid end,
  case when g % 13 = 0 then now() - interval '1 day' end
from generate_series(1, 2000) g;
update quick_notes set is_archived = true where id::text like '%17';
update quick_notes set deleted_at = now() where id::text like '%23';
update quick_notes set meeting_id = '${id(51)}' where id::text like '%11';
insert into quick_note_shares(note_id, tenant_id, shared_by_user_id, shared_with_user_id, permission_type)
select q.id, q.tenant_id, q.user_id, '${reader}', case when q.rn % 2 = 0 then 'edit' else 'view' end
from (select id, tenant_id, user_id, row_number() over (order by id) rn from quick_notes) q
where q.rn % 20 = 0;
insert into quick_note_global_shares(user_id, tenant_id, shared_with_user_id, permission_type)
select ('00000000-0000-4000-9000-' || lpad(g::text, 12, '0'))::uuid, '${tenant}', '${reader}', 'edit'
from generate_series(1, 5) g;
`);

const value = async sql => (await db.query(sql)).rows[0].value;
const page = async () => JSON.parse(JSON.stringify(await value(`select list_quick_notes_page('${tenant}', 50) as value`)));
const counts = async () => JSON.parse(JSON.stringify(await value(`select count_quick_notes('${tenant}') as value`)));
const measure = async (work, iterations = 60) => {
  for (let index = 0; index < 10; index += 1) await work();
  const samples = [];
  for (let index = 0; index < iterations; index += 1) {
    const start = performance.now();
    await work();
    samples.push(performance.now() - start);
  }
  samples.sort((left, right) => left - right);
  return {
    median: samples[Math.floor(samples.length / 2)],
    p95: samples[Math.floor(samples.length * 0.95)],
    mean: samples.reduce((sum, sample) => sum + sample, 0) / samples.length,
  };
};

await db.exec(`reset role; set role authenticated; set test.uid = '${reader}';`);
const oldPage = await page();
const oldCounts = await counts();
const oldPageTime = await measure(page);
const oldCountTime = await measure(counts);

await db.exec("reset role; set test.uid='';");
await db.exec(await readFile(new URL('../supabase/migrations/20261205110000_quick_note_query_performance.sql', import.meta.url), 'utf8'));

await db.exec(`reset role; set role authenticated; set test.uid = '${reader}';`);
const newPage = await page();
const newCounts = await counts();
const newPageTime = await measure(page);
const newCountTime = await measure(counts);

const assertSame = (label, before, after) => {
  if (JSON.stringify(before) !== JSON.stringify(after)) {
    throw new Error(`${label} verändert das Ergebnis:\nalt ${JSON.stringify(before)}\nneu ${JSON.stringify(after)}`);
  }
};
assertSame('list_quick_notes_page', oldPage, newPage);
assertSame('count_quick_notes', oldCounts, newCounts);

const line = (label, before, after) => {
  const saving = (1 - after.median / before.median) * 100;
  return `${label}: alt ${before.median.toFixed(2)} ms, neu ${after.median.toFixed(2)} ms ` +
    `(${saving >= 0 ? '−' : '+'}${Math.abs(saving).toFixed(0)} %), p95 alt ${before.p95.toFixed(2)} ms / neu ${after.p95.toFixed(2)} ms`;
};
console.log(`Sichtbare Notizen: ${newPage.notes.length} pro Seite, ${newCounts.total} gesamt`);
console.log(line('list_quick_notes_page(50)', oldPageTime, newPageTime));
console.log(line('count_quick_notes', oldCountTime, newCountTime));
