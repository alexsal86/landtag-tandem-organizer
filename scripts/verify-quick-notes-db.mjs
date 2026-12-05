// Run against an ephemeral PostgreSQL engine, never the production database.
// node scripts/verify-quick-notes-db.mjs /tmp/notes-db/node_modules/@electric-sql/pglite/dist/index.js
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
const modulePath = process.argv[2];
const { PGlite } = await import(modulePath ? pathToFileURL(modulePath).href : '@electric-sql/pglite');
const db = new PGlite();
const id = n => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const [a,b,c,unknown,t1,t2,n1,n2,n3,n4,task1,task2] = [1,2,3,4,11,12,21,22,23,24,31,32].map(id);
await db.exec(`
create role anon; create role authenticated; create role service_role;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid',true),'')::uuid $$;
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
-- Wie die Live-Baseline: service_role behält alle Tabellenrechte (Wartung, Selbsttest, Demo-Daten).
grant all on quick_notes to service_role;
grant usage on schema auth to anon;
grant select on quick_notes,meetings to anon;
insert into tenants values('${t1}'),('${t2}');
insert into user_tenant_memberships values('${a}','${t1}',true),('${a}','${t2}',true),('${b}','${t1}',true),('${b}','${t2}',true),('${c}','${t2}',true),('${unknown}','${t1}',true),('${unknown}','${t2}',true);
insert into profiles values('${a}','${t1}','Alice',null),('${b}','${t1}','Bob',null),('${c}','${t2}','Carol',null);
insert into tasks values('${task1}','${t1}'),('${task2}','${t2}');
insert into meetings(id,tenant_id,title,is_public) values('${id(51)}','${t1}','Public',true);
insert into quick_notes(id,user_id,title,content,task_id) values('${n1}','${a}','T1','Original','${task1}'),('${n2}','${a}','T2','Private T2','${task2}');
insert into quick_notes(id,user_id,title,content) values('${n3}','${a}','Profile','Original'),('${n4}','${unknown}','Unresolved','Preserve');
insert into quick_note_global_shares(user_id,shared_with_user_id) values('${a}','${b}');
insert into quick_note_shares(note_id,shared_by_user_id,shared_with_user_id) values('${n1}','${a}','${c}');
insert into quick_note_versions(note_id,user_id,content) values('${n1}','${a}','Earlier');
alter table quick_notes disable trigger update_quick_notes_updated_at;
update quick_notes set updated_at = '2026-09-01T00:00:00Z' where id='${n3}';
alter table quick_notes enable trigger update_quick_notes_updated_at;
update quick_notes set meeting_id='${id(51)}' where id='${n1}';
`);
for (const migration of ['20261104120000_delete_quick_note_with_links_atomically.sql', '20261104220000_quick_notes_tenants_and_sync.sql']) {
  await db.exec(await readFile(new URL(`../supabase/legacy/migrations/${migration}`, import.meta.url), 'utf8'));
}
// Der Notizkonflikt ist ein Anwendungsfall, kein wiederholbarer Transaktionskonflikt:
// PT409 (HTTP 409) statt 40001, damit die Antwort nicht ausbleibt. Zweimal, weil die
// Migration die installierte Fassung liest und sich wiederholen lassen muss.
const conflictCode = await readFile(new URL('../supabase/legacy/migrations/20261128110000_note_conflict_pt409.sql', import.meta.url), 'utf8');
await db.exec(conflictCode); await db.exec(conflictCode);
// Ein Schreibpfad: Inhalte nur über save_quick_note, Historie und Quittungen nur
// lesbar, Metadaten mit Revisionsvergleich. Zweimal, damit die Migration
// wiederholbar bleibt.
const singleWritePath = await readFile(new URL('../supabase/legacy/migrations/20261128310000_quick_note_single_write_path.sql', import.meta.url), 'utf8');
await db.exec(singleWritePath); await db.exec(singleWritePath);
// Metadaten tragen jetzt eine Vorgangskennung und sind wiederholungssicher.
const metadataOffline = await readFile(new URL('../supabase/legacy/migrations/20261128320000_quick_note_metadata_offline.sql', import.meta.url), 'utf8');
await db.exec(metadataOffline); await db.exec(metadataOffline);
// Endgültiges Löschen aus dem Papierkorb ist ein eigener, geprüfter Weg.
const trashAndPurge = await readFile(new URL('../supabase/legacy/migrations/20261128330000_quick_note_trash_and_purge.sql', import.meta.url), 'utf8');
await db.exec(trashAndPurge); await db.exec(trashAndPurge);
// Stufe 1: Quittungen, Papierkorb und Versionen begrenzen, Längen prüfen.
const retentionAndLimits = await readFile(new URL('../supabase/legacy/migrations/20261128340000_quick_note_retention_and_limits.sql', import.meta.url), 'utf8');
await db.exec(retentionAndLimits); await db.exec(retentionAndLimits);
// Stufe 2: Keyset-Seiten und getrennte Zähler; die alte Liste bleibt unverändert.
const keysetPagination = await readFile(new URL('../supabase/legacy/migrations/20261129090000_quick_note_keyset_pagination.sql', import.meta.url), 'utf8');
await db.exec(keysetPagination); await db.exec(keysetPagination);
// Der Live-Stand (Baseline 20261130110000) hatte die restriktive Mandantengrenze
// der Legacy-Migration 20261104220000 verloren. 20261204009400 stellt sie im
// konsolidierten Schema wieder her; der Harness prüft deshalb den Stand *nach*
// dieser Migration, nicht den Stand davor.
const tenantBoundary = await readFile(new URL('../supabase/migrations/20261204009400_quick_note_tenant_boundary.sql', import.meta.url), 'utf8');
await db.exec(tenantBoundary);
// QN-14: Clients verlieren das direkte INSERT; Neuanlagen laufen nur noch über
// public.save_quick_note (SECURITY DEFINER).
const revokeInsert = await readFile(new URL('../supabase/migrations/20261205140000_quick_note_revoke_direct_insert.sql', import.meta.url), 'utf8');
await db.exec(revokeInsert);
// Auftrag 23 / FG-1: generierter Suchvektor, GIN-Index und serverseitige
// Volltextsuche. Zweimal, damit die Migration wiederholbar bleibt.
const fulltextSearch = await readFile(new URL('../supabase/migrations/20261205141000_quick_note_fulltext_search.sql', import.meta.url), 'utf8');
await db.exec(fulltextSearch); await db.exec(fulltextSearch);
// Auftrag 25 / QN-17: Zähler und Seitenschritt prüfen die Sichtbarkeit
// set-basiert statt über quick_note_access je Zeile. Zweimal, damit die
// Migration wiederholbar bleibt.
const queryPerformance = await readFile(new URL('../supabase/migrations/20261205142000_quick_note_query_performance.sql', import.meta.url), 'utf8');
await db.exec(queryPerformance); await db.exec(queryPerformance);
// Auftrag 27 / QN-19: Archiv und Papierkorb seitenweise, mit Suche und Filter.
// Zweimal, damit die Migration wiederholbar bleibt.
const archivePagination = await readFile(new URL('../supabase/migrations/20261205143000_quick_note_archive_pagination.sql', import.meta.url), 'utf8');
await db.exec(archivePagination); await db.exec(archivePagination);
// Auftrag 31 / QN-16: Quoten für Schreibvorgänge, Versionen und Quittungen.
// Zweimal, damit die Migration wiederholbar bleibt.
const writeQuotas = await readFile(new URL('../supabase/migrations/20261205144000_quick_note_write_quotas.sql', import.meta.url), 'utf8');
await db.exec(writeQuotas); await db.exec(writeQuotas);
// Vergleichsgrundlage für RPC-Signaturen und Spaltenrechte ist die Live-Baseline.
const baseline = await readFile(new URL('../supabase/migrations/20261130110000_live_schema_baseline.sql', import.meta.url), 'utf8');
const baselineProcedure = name => {
  const match = baseline.match(new RegExp(`CREATE OR REPLACE FUNCTION "public"\\."${name}"\\(([^)]*)\\)`));
  assert.ok(match, `Die Live-Baseline muss public.${name} definieren`);
  if (!match[1].trim()) return [];
  return match[1].split(',').map(part => part.trim().replace(/\s+DEFAULT[\s\S]*$/i, '').split(/\s+/).pop().replaceAll('"', ''));
};
const baselineUpdateColumns = [...baseline.matchAll(/GRANT UPDATE\("([a-z_]+)"\) ON TABLE "public"\."quick_notes" TO "authenticated";/g)]
  .map(match => match[1]).sort();
assert.ok(baselineUpdateColumns.length >= 20,
  `Die Spaltenrechte der Live-Baseline müssen lesbar sein (gefunden: ${baselineUpdateColumns.length})`);
let passed = 0;
const test = async (name, work) => { await work(); passed++; console.log(`PASS ${name}`); };
const actor = async user => db.exec(`reset role; set role authenticated; set test.uid='${user ?? ''}';`);
const value = async sql => (await db.query(sql)).rows[0].value;
const list = async tenant => JSON.parse(JSON.stringify(await value(`select list_quick_notes('${tenant}') as value`)));
// Die Signatur von save_quick_note trägt seit der Offline-Metadatenmigration
// p_color und p_is_pinned. Der Harness ruft sie deshalb immer vollständig auf,
// damit ein Signaturwechsel hier auffällt.
const save = async ({ user = a, note = n1, tenant = t1, op = id(101), title = 'T1', content = 'Edited', revision = 0, create = false, color = null, pinned = false } = {}) =>
 value(`select save_quick_note('${tenant}','${note}','${op}','${user}',${title === null ? 'null' : "'"+title.replaceAll("'","''")+"'"},'${content.replaceAll("'","''")}',${revision},${create},${color === null ? 'null' : "'"+color+"'"},${pinned}) as value`);
await test('backfill follows linked tenant and preserves ambiguous notes in quarantine', async () => {
 assert.equal(await value(`select tenant_id::text as value from quick_notes where id='${n2}'`),t2);
 assert.equal(await value(`select tenant_id::text as value from quick_notes where id='${n3}'`),t1);
 assert.equal(await value(`select tenant_id::text as value from quick_notes where id='${n4}'`),null);
 assert.equal(await value(`select tenant_id::text as value from quick_note_versions where note_id='${n1}'`),t1);
 assert.equal(await value(`select updated_at < '2026-10-01'::timestamptz as value from quick_notes where id='${n3}'`),true);
});
await test('RPC-Signaturen entsprechen der Live-Baseline (keine Altfassung mehr)', async () => {
 const expected = {
  quick_note_member: ['uuid', 'uuid'],
  quick_note_access: ['uuid', 'boolean'],
  quick_note_owned: ['uuid'],
  save_quick_note: ['uuid', 'uuid', 'uuid', 'uuid', 'text', 'text', 'integer', 'boolean', 'text', 'boolean'],
  update_quick_note: ['uuid', 'uuid', 'uuid', 'uuid', 'integer', 'jsonb'],
  list_quick_notes: ['uuid', 'uuid'],
  list_quick_notes_page: ['uuid', 'integer', 'jsonb'],
  count_quick_notes: ['uuid'],
  delete_quick_note_with_links: ['uuid', 'boolean', 'boolean', 'boolean', 'boolean'],
  purge_quick_note_with_links: ['uuid'],
  cleanup_quick_note_receipts: ['integer', 'integer'],
  prune_quick_note_versions: ['integer', 'integer', 'integer'],
  purge_quick_note_trash: ['integer'],
  run_quick_note_retention: []
 };
 for (const [name, types] of Object.entries(expected)) {
  assert.deepEqual(baselineProcedure(name), types, `Die Live-Baseline public.${name} weicht von der erwarteten Signatur ab`);
  const rows = (await db.query(`
   select p.oid::regprocedure::text as signature, oidvectortypes(p.proargtypes) as args
   from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = '${name}'`)).rows;
  assert.equal(rows.length, 1,
   `public.${name} darf genau eine Fassung haben (gefunden: ${rows.map(row => row.signature).join(', ') || 'keine'})`);
  assert.equal(rows[0].args.replaceAll(' ', ''), types.join(','),
   `public.${name} muss die aktuelle Signatur der Baseline tragen`);
 }
});
await actor(a);
await test('read RPC returns only the selected workspace', async () => {
 assert.deepEqual((await list(t1)).map(n=>n.id).sort(),[n1,n3]);
 assert.deepEqual((await list(t2)).map(n=>n.id),[n2]);
});
await actor(b);
await test('global grant in T1 cannot expose T2 even to a member of both tenants', async () => {
 assert.equal((await list(t1)).length,2); assert.equal((await list(t2)).length,0);
});
await test('view-only shared notes cannot be edited and no history is exposed', async () => {
 await assert.rejects(save({user:b}), /Keine Bearbeitungsberechtigung/);
 assert.equal(await value('select count(*)::int as value from quick_note_versions'),0);
});
await actor(c);
await test('legacy cross-tenant share cannot grant membership or read access', async () => {
 await assert.rejects(list(t1), /Kein Zugriff/); assert.equal((await list(t2)).length,0);
 assert.equal(await value('select count(*)::int as value from quick_notes'),0);
});
await actor(a);
await test('cross-tenant shares and links are rejected at the database', async () => {
 await assert.rejects(db.exec(`insert into quick_note_shares(note_id,shared_by_user_id,shared_with_user_id) values('${n3}','${a}','${c}')`), /row-level security/);
 await assert.rejects(db.exec(`update quick_notes set task_id='${task2}' where id='${n1}'`), /anderem Mandanten/);
 await assert.rejects(db.exec(`update quick_notes set tenant_id='${t2}' where id='${n1}'`), /permission denied/);
 await assert.rejects(db.exec(`update quick_notes set user_id='${b}' where id='${n1}'`), /permission denied/);
});
await test('save snapshots history atomically and rejects stale revisions', async () => {
 const saved=await save(); assert.equal(saved.revision,1); assert.equal(saved.content,'Edited');
 await assert.rejects(save({op:id(102),content:'stale'}),
   error => error.code === 'PT409' && /NOTE_CONFLICT/.test(error.message),
   'Ein veralteter Notizstand meldet PT409 (HTTP 409) und behält die Marke NOTE_CONFLICT');
 assert.equal(await value(`select content as value from quick_notes where id='${n1}'`),'Edited');
 assert.equal(await value(`select count(*)::int as value from quick_note_versions where note_id='${n1}'`),2);
});
await test('transport retry returns receipt without duplicate version or note', async () => {
 const saved=await save(); assert.equal(saved.revision,1);
 assert.equal(await value(`select count(*)::int as value from quick_note_versions where note_id='${n1}'`),2);
 const created=await save({note:id(41),op:id(103),create:true,title:'Offline'});
 const retried=await save({note:id(41),op:id(103),create:true,title:'Offline'});
 assert.equal(created.id,retried.id); assert.equal(await value(`select count(*)::int as value from quick_notes where id='${id(41)}'`),1);
});
await test('create takes the current signature including color and pin', async () => {
 const created = await save({ note: id(49), op: id(111), create: true, title: 'Farbig', color: '#10b981', pinned: true });
 assert.equal(created.color, '#10b981'); assert.equal(created.is_pinned, true);
 const retried = await save({ note: id(49), op: id(111), create: true, title: 'Farbig', color: '#10b981', pinned: true });
 assert.equal(retried.id, created.id, 'Die Wiederholung bleibt eine Quittung');
 assert.equal(await value(`select count(*)::int as value from quick_notes where id='${id(49)}'`), 1);
});
await test('queue cannot be submitted under a different signed-in user', async () => {
 await assert.rejects(save({user:b,note:id(42),op:id(104),create:true}), /Benutzer hat sich geändert/);
});
await db.exec(`update quick_note_global_shares set permission_type='edit' where user_id='${a}' and shared_with_user_id='${b}'`);
await actor(b);
await test('same-tenant editor can save, but cannot reassign or archive shared notes', async () => {
 await save({user:b,op:id(105),revision:1,content:'Shared edit'});
 await assert.rejects(db.exec(`update quick_notes set is_archived=true where id='${n1}'`), /nur Inhalts/);
 await assert.rejects(db.exec(`update quick_notes set meeting_result='Forged result' where id='${n1}'`), /Nur Besprechungsteilnehmer/);
 await assert.rejects(db.exec(`update quick_notes set user_id='${b}' where id='${n1}'`), /permission denied/);
 await assert.rejects(value(`select update_quick_note('${t1}','${n1}','${id(306)}','${b}',1,'{"tenant_id":"${t2}"}'::jsonb) as value`), /Nicht erlaubte Felder/);
});
await db.exec(`reset role; insert into meeting_participants values('${id(51)}','${b}');`);
await actor(b);
await test('a shared editor who is also a meeting participant can still record the meeting result', async () => {
 await db.exec(`update quick_notes set meeting_result='Legitimate meeting result' where id='${n1}'`);
 assert.equal(await value(`select meeting_result as value from quick_notes where id='${n1}'`),'Legitimate meeting result');
});
await db.exec('reset role');
await db.exec(`update user_tenant_memberships set is_active=false where user_id='${b}' and tenant_id='${t1}'`);
await actor(b);
await test('revoked membership blocks notes, versions and receipts', async () => {
 await assert.rejects(list(t1), /Kein Zugriff/);
 assert.equal(await value('select count(*)::int as value from quick_note_versions'),0);
 assert.equal(await value('select count(*)::int as value from quick_note_write_receipts'),0);
});
await actor(null);
await test('anonymous requests cannot use read or write RPCs', async () => { await assert.rejects(list(t1), /Kein Zugriff/); });
await db.exec('reset role; set role anon;');
await test('public meeting policy cannot bypass the anonymous tenant boundary', async () => {
 try { assert.equal(await value('select count(*)::int as value from quick_notes'),0); }
 catch(error) { assert.match(error.message,/permission denied/); }
});
// Force the final delete step to fail after the linked task has been deleted.
await actor(a);
await test('direct content writes are denied; content only moves through the save RPC', async () => {
 await assert.rejects(db.exec(`update quick_notes set content='direkt' where id='${n1}'`), /permission denied/);
 await assert.rejects(db.exec(`update quick_notes set title='direkt' where id='${n1}'`), /permission denied/);
 assert.equal(await value(`select content as value from quick_notes where id='${n1}'`),'Shared edit');
 const saved = await save({op:id(106),revision:3,content:'Nur über RPC'});
 assert.equal(saved.content,'Nur über RPC'); assert.equal(saved.revision,4);
});
await test('history and write receipts are read-only for clients', async () => {
 await assert.rejects(db.exec(`insert into quick_note_versions(note_id,user_id,content) values('${n1}','${a}','gefälscht')`), /permission denied/);
 await assert.rejects(db.exec(`insert into quick_note_write_receipts(operation_id,user_id,tenant_id,note_id,result)
   values('${id(201)}','${a}','${t1}','${n1}','{}'::jsonb)`), /permission denied/);
 await assert.rejects(db.exec(`delete from quick_note_versions where note_id='${n1}'`), /permission denied/);
 assert.equal(await value(`select count(*)::int as value from quick_note_versions where note_id='${n1}'`),4);
});
await test('metadata patches are idempotent, need the current revision and reject content', async () => {
 const patch = async (op, actor, revision, body) =>
   value(`select update_quick_note('${t1}','${n1}','${op}','${actor}',${revision},'${body}'::jsonb) as value`);
 const patched = JSON.parse(JSON.stringify(await patch(id(301), a, 4, '{"is_pinned":true}')));
 assert.equal(patched.is_pinned,true); assert.equal(patched.revision,5);
 const retried = JSON.parse(JSON.stringify(await patch(id(301), a, 4, '{"is_pinned":true}')));
 assert.equal(retried.revision,5,'Eine wiederholte Antwort erzeugt keine zweite Revision');
 assert.equal(await value(`select count(*)::int as value from quick_note_write_receipts where operation_id='${id(301)}'`),1);
 await assert.rejects(patch(id(302), a, 4, '{"is_pinned":false}'),
   error => error.code === 'PT409' && /NOTE_CONFLICT/.test(error.message));
 await assert.rejects(patch(id(303), b, 5, '{"is_pinned":false}'), /Benutzer hat sich geändert/);
 await assert.rejects(patch(id(304), a, 5, '{"content":"umgang"}'), /Nicht erlaubte Felder/);
 await assert.rejects(patch(id(305), a, 5, '{"revision":99}'), /Nicht erlaubte Felder/);
 await assert.rejects(db.exec(`update quick_notes set revision=99 where id='${n1}'`), /permission denied/);
});
await test('gewährte Update-Spalten entsprechen exakt der RPC-Whitelist', async () => {
 const granted = (await value(`select string_agg(attname, ',' order by attname) as value
   from pg_attribute
   where attrelid = 'public.quick_notes'::regclass and attnum > 0 and not attisdropped
     and has_column_privilege('authenticated', 'public.quick_notes', attname, 'UPDATE')`)).split(',').filter(Boolean);
 const definition = await value(`select pg_get_functiondef(p.oid) as value from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.proname = 'update_quick_note'`);
 const block = definition.match(/allowed text\[\] := array\[([\s\S]*?)\]/);
 assert.ok(block, 'Die Whitelist von update_quick_note muss als allowed-Array lesbar sein');
 const whitelist = [...new Set([...block[1].matchAll(/'([a-z0-9_]+)'/g)].map(match => match[1]))].sort();
 assert.ok(whitelist.length >= 20, `Whitelist unerwartet kurz (${whitelist.length}) – die Prüfung wäre sonst leer`);
 assert.ok(whitelist.includes('deleted_at') && whitelist.includes('permanent_delete_at'),
   'Papierkorb-Felder gehören bewusst in beide Listen');
 assert.equal(granted.length, new Set(granted).size, 'Jede Spalte darf nur einmal gewährt sein');
 assert.deepEqual(granted.slice().sort(), whitelist,
   'Spaltenrechte und RPC-Whitelist müssen dieselben Felder nennen');
 assert.deepEqual(granted.slice().sort(), baselineUpdateColumns,
   'Spaltenrechte müssen dem GRANT-Stand der Live-Baseline entsprechen');
 assert.equal(await value(`select has_table_privilege('authenticated', 'public.quick_notes', 'UPDATE') as value`), false,
   'Nur Spaltenrechte, kein Tabellenrecht');
 assert.equal(await value(`select has_table_privilege('authenticated', 'public.quick_notes', 'DELETE') as value`), false);
});
await test('Policies und Tabellenrechte entsprechen dem Live-Stand', async () => {
 const policies = (await db.query(`
  select policyname, permissive, coalesce(qual, '') as qual
  from pg_policies where schemaname = 'public' and tablename = 'quick_notes'`)).rows;
 const restrictive = policies.filter(policy => policy.permissive === 'RESTRICTIVE');
 assert.equal(restrictive.length, 1, 'quick_notes braucht genau eine restriktive Policy');
 assert.equal(restrictive[0].policyname, 'quick_notes_tenant_boundary');
 assert.match(restrictive[0].qual, /quick_note_member/);
 for (const name of ['Users can manage their own quick notes', 'Users can view shared notes',
   'Shared users with edit permission can update notes', 'Meeting participants can view linked notes',
   'Meeting participants can update note results']) {
  assert.ok(policies.some(policy => policy.policyname === name), `Die Policy „${name}“ fehlt`);
 }
 assert.ok(policies.every(policy => !/get_shared_note_ids|get_globally_shared_user_ids/.test(policy.qual)),
  'Keine Policy darf die Fan-out-Helfer mit frei wählbarer Nutzerkennung nutzen');
 const privileges = (await db.query(`
  select
    has_table_privilege('anon', 'public.quick_notes', 'SELECT') as anon_select,
    has_table_privilege('authenticated', 'public.quick_notes', 'TRUNCATE') as truncate_notes,
    has_table_privilege('authenticated', 'public.quick_notes', 'REFERENCES') as references_notes,
    has_table_privilege('authenticated', 'public.quick_notes', 'TRIGGER') as trigger_notes,
    has_table_privilege('authenticated', 'public.quick_notes', 'INSERT') as insert_notes`)).rows[0];
 assert.equal(privileges.anon_select, false, 'anon hat im Notizbereich keinen Tabellenzugriff');
 assert.equal(privileges.truncate_notes, false);
 assert.equal(privileges.references_notes, false);
 assert.equal(privileges.trigger_notes, false);
 assert.equal(privileges.insert_notes, false, 'QN-14: authenticated hat kein direktes INSERT mehr');
 const insertPrivileges = (await db.query(`
  select
    has_table_privilege('anon', 'public.quick_notes', 'INSERT') as anon_insert,
    has_table_privilege('service_role', 'public.quick_notes', 'INSERT') as service_insert`)).rows[0];
 assert.equal(insertPrivileges.anon_insert, false, 'anon darf nicht direkt einfügen');
 assert.equal(insertPrivileges.service_insert, true, 'service_role behält das INSERT für Wartung und Selbsttest');
});
await actor(a);
await test('direktes INSERT ist entzogen, save_quick_note legt weiterhin an', async () => {
 await assert.rejects(db.exec(`insert into quick_notes(id,user_id,tenant_id,title,content)
   values('${id(69)}','${a}','${t1}','Direkt','x')`), /permission denied/,
   'QN-14: Der Schreibpfad lässt sich nicht mehr umgehen');
 assert.equal(await value(`select count(*)::int as value from quick_notes where id='${id(69)}'`),0);
 const created = await save({ note: id(70), op: id(112), create: true, title: 'Über RPC', color: '#10b981' });
 assert.equal(created.id, id(70)); assert.equal(created.title, 'Über RPC');
 assert.equal(await value(`select count(*)::int as value from quick_notes where id='${id(70)}'`),1);
 await db.exec(`reset role; delete from quick_notes where id='${id(70)}';`);
 await actor(a);
});
await test('Papierkorb ist ein Spaltenupdate; endgültig löschen nur über die RPC', async () => {
 const created = await save({note:id(43),op:id(107),create:true,title:'Papierkorb'});
 const base = created.revision;
 const trashed = JSON.parse(JSON.stringify(await value(`select update_quick_note('${t1}','${id(43)}','${id(307)}','${a}',${base},'{"deleted_at":"2026-11-28T11:00:00Z","permanent_delete_at":"2026-12-28T11:00:00Z"}'::jsonb) as value`)));
 assert.ok(trashed.deleted_at,'Der Papierkorb setzt deleted_at'); assert.ok(trashed.permanent_delete_at);
 await assert.rejects(value(`select update_quick_note('${t1}','${id(43)}','${id(308)}','${a}',${trashed.revision},'{"deleted_at":"2026-11-28T12:00:00Z"}'::jsonb) as value`),
   /Keine Bearbeitungsberechtigung/);
 await assert.rejects(value(`select purge_quick_note_with_links('${n1}') as value`), /Nur eigene Notizen im Papierkorb/);
 await assert.rejects(db.exec(`delete from quick_notes where id='${id(43)}'`), /permission denied/);
 await value(`select purge_quick_note_with_links('${id(43)}') as value`);
 assert.equal(await value(`select count(*)::int as value from quick_notes where id='${id(43)}'`),0);
 assert.equal(await value(`select count(*)::int as value from quick_note_versions where note_id='${id(43)}'`),0,'Versionen hängen an der Notiz');
});
await db.exec('reset role');
await test('Aufbewahrung räumt Quittungen, Papierkorb und Versionen begrenzt auf', async () => {
 // Quittungen: nur die 40 Tage alte verschwindet, frische bleiben.
 await db.exec(`update quick_note_write_receipts set created_at = now() - interval '40 days' where operation_id = '${id(103)}'`);
 const receiptsBefore = await value('select count(*)::int as value from quick_note_write_receipts');
 assert.equal(await value('select cleanup_quick_note_receipts(30) as value'), 1);
 assert.equal(await value('select count(*)::int as value from quick_note_write_receipts'), receiptsBefore - 1);
 assert.equal(await value(`select count(*)::int as value from quick_note_write_receipts where operation_id = '${id(103)}'`), 0);
 await assert.rejects(value('select cleanup_quick_note_receipts(3) as value'), /mindestens 7 Tage/);

 // Versionen: 25 alte (100+ Tage) → nur die neuesten 20 bleiben, die neueste immer.
 await db.exec(`insert into quick_note_versions(note_id,tenant_id,user_id,content,created_at)
   select '${n3}','${t1}','${a}','Alt', now() - (interval '100 days' + (g || ' days')::interval)
   from generate_series(1,25) g`);
 const newestOld = await value(`select id::text as value from quick_note_versions where note_id='${n3}'
   order by created_at desc, id desc limit 1`);
 assert.equal(await value('select prune_quick_note_versions() as value'), 5);
 assert.equal(await value(`select count(*)::int as value from quick_note_versions where note_id='${n3}'`), 20);
 assert.equal(await value(`select count(*)::int as value from quick_note_versions where id='${newestOld}'`), 1,
   'Die neueste Version bleibt auch jenseits der Frist');

 // 22 frische Versionen bleiben vollständig, obwohl es mehr als 20 sind.
 const freshBefore = await value(`select count(*)::int as value from quick_note_versions where note_id='${n2}'`);
 await db.exec(`insert into quick_note_versions(note_id,tenant_id,user_id,content,created_at)
   select '${n2}','${t2}','${a}','Neu', now() - (g || ' minutes')::interval from generate_series(1,22) g`);
 assert.equal(await value('select prune_quick_note_versions() as value'), 0);
 assert.equal(await value(`select count(*)::int as value from quick_note_versions where note_id='${n2}'`), freshBefore + 22);

 // Papierkorb: fällige Zeile samt Versionen weg, spätere bleibt.
 await db.exec(`insert into quick_notes(id,user_id,tenant_id,title,content,deleted_at,permanent_delete_at) values
   ('${id(44)}','${a}','${t1}','Fällig','x', now() - interval '31 days', now() - interval '1 day'),
   ('${id(45)}','${a}','${t1}','Später','x', now() - interval '1 day', now() + interval '29 days')`);
 await db.exec(`insert into quick_note_versions(note_id,tenant_id,user_id,content) values('${id(44)}','${t1}','${a}','x')`);
 assert.equal(await value('select purge_quick_note_trash() as value'), 1);
 assert.equal(await value(`select count(*)::int as value from quick_notes where id='${id(44)}'`), 0);
 assert.equal(await value(`select count(*)::int as value from quick_note_versions where note_id='${id(44)}'`), 0,
   'Versionen hängen an der gelöschten Notiz');
 assert.equal(await value(`select count(*)::int as value from quick_notes where id='${id(45)}'`), 1);
 const summary = JSON.parse(JSON.stringify(await value('select run_quick_note_retention() as value')));
 assert.ok(typeof summary.receipts === 'number' && typeof summary.trash === 'number' && typeof summary.versions === 'number');
});
await actor(a);
await test('Längengrenzen lehnen zu lange Titel und Inhalte ab, ohne zu kürzen', async () => {
 await assert.rejects(save({ note: id(46), op: id(108), create: true, title: 'T'.repeat(301) }), /quick_notes_title_length/);
 await assert.rejects(save({ note: id(47), op: id(109), create: true, title: 'T', content: 'x'.repeat(100001) }), /quick_notes_content_length/);
 assert.equal(await value(`select count(*)::int as value from quick_notes where id in ('${id(46)}','${id(47)}')`), 0);
 const boundary = await save({ note: id(48), op: id(110), create: true, title: 'T'.repeat(300), content: 'x'.repeat(100000) });
 assert.equal(boundary.title.length, 300); assert.equal(boundary.content.length, 100000);
});
await db.exec('reset role');
await test('Seiten-RPC folgt dem Keyset-Cursor, die alte Liste bleibt vollständig', async () => {
 // Acht zusätzliche aktive Notizen, gemischt angeheftet; eine ohne Anheft-Wert
 // und eine mit fälliger Wiedervorlage für die Zähler.
 const rows = [
  [60, 'true', '2026-11-01T10:00:00Z'], [61, 'true', '2026-11-05T10:00:00Z'], [62, 'true', '2026-11-10T10:00:00Z'],
  [63, 'false', '2026-11-25T10:00:00Z'], [64, 'false', '2026-11-22T10:00:00Z'], [65, 'false', '2026-11-20T10:00:00Z'],
  [66, 'false', '2026-11-18T10:00:00Z'], [67, 'null', '2026-11-17T10:00:00Z'],
 ];
 await db.exec(`insert into quick_notes(id,user_id,tenant_id,title,content,is_pinned,created_at) values
  ${rows.map(([n, pinned, created]) => `('${id(n)}','${a}','${t1}','Seite ${n}','x',${pinned},'${created}')`).join(',')}`);
 await db.exec(`insert into quick_notes(id,user_id,tenant_id,title,content,follow_up_date) values('${id(68)}','${a}','${t1}','Fällig','x', now() - interval '1 day')`);
 await actor(a);
 const all = await list(t1);
 assert.ok(all.length > 6, `Für die Seitentests sind zu wenige aktive Notizen geladen (${all.length})`);
 const page = async (limit = 3, cursor = null) => JSON.parse(JSON.stringify(await value(
   `select list_quick_notes_page('${t1}', ${limit}, ${cursor ? `'${JSON.stringify(cursor)}'::jsonb` : 'null'}) as value`)));
 const pageIds = async (result) => result.notes.map(note => note.id);

 const first = await page();
 assert.equal(first.limit, 3);
 assert.deepEqual(await pageIds(first), all.slice(0, 3).map(note => note.id));
 assert.ok(first.next_cursor, 'Die erste Seite einer längeren Liste braucht einen Cursor');
 assert.equal(first.next_cursor.id, all[2].id);
 assert.equal(first.next_cursor.is_pinned, Boolean(all[2].is_pinned));
 assert.equal(Date.parse(first.next_cursor.created_at), Date.parse(all[2].created_at));

 const second = await page(3, first.next_cursor);
 const firstIds = await pageIds(first);
 const secondIds = await pageIds(second);
 assert.deepEqual(secondIds, all.slice(3, 6).map(note => note.id));
 assert.ok(secondIds.every(note => !firstIds.includes(note)), 'Seiten überlappen nicht');

 // Alle Seiten ablaufen: jede Notiz genau einmal, in derselben Reihenfolge.
 const walked = []; let cursor = null; let guard = 0;
 do {
  const result = await page(2, cursor);
  walked.push(...(await pageIds(result)));
  cursor = result.next_cursor;
 } while (cursor && ++guard < 50);
 assert.deepEqual(walked, all.map(note => note.id), 'Der Cursor lauft lückenlos durch alle Notizen');
 assert.equal(new Set(walked).size, walked.length, 'Keine Notiz erscheint auf zwei Seiten');
 assert.equal(cursor, null, 'Die letzte Seite liefert keinen Cursor');

 // Grenzen und ungültige Cursor.
 assert.equal((await page(0)).limit, 1);
 assert.equal((await page(500)).limit, 200);
 const wide = await page(500);
 assert.deepEqual(await pageIds(wide), all.map(note => note.id));
 assert.equal(wide.next_cursor, null);
 await assert.rejects(value(`select list_quick_notes_page('${t1}', 3, '{"id":"${n1}","is_pinned":true}'::jsonb) as value`), /Ungültiger Cursor/);
 await assert.rejects(value(`select list_quick_notes_page('${t1}', 3, '{"id":"${n1}","is_pinned":true,"created_at":"kein Datum"}'::jsonb) as value`), /Ungültiger Cursor/);
 await assert.rejects(value(`select list_quick_notes_page('${t1}', 3, '"cursor"'::jsonb) as value`), /Ungültiger Cursor/);
 assert.equal(await value(`select count(*)::int as value from pg_indexes where indexname = 'quick_notes_tenant_page_idx'`), 1,
  'Der Teilindex für die Seitensortierung existiert');

 // Fremder Mandant und fehlende Mitgliedschaft bleiben gesperrt.
 await actor(c);
 await assert.rejects(value(`select list_quick_notes_page('${t1}', 3) as value`), /Kein Zugriff/);
 await assert.rejects(value(`select count_quick_notes('${t1}') as value`), /Kein Zugriff/);
 await actor(a);

 // Zähler kommen aus einer eigenen RPC und decken alle Seiten ab.
 const counts = JSON.parse(JSON.stringify(await value(`select count_quick_notes('${t1}') as value`)));
 assert.equal(counts.total, all.length, 'Der Gesamtzähler zählt alle aktiven Notizen, nicht nur die Seite');
 assert.equal(counts.by_filter.all, all.length);
 assert.equal(counts.by_filter.pinned, all.filter(note => note.is_pinned).length);
 assert.equal(counts.by_filter.open + counts.by_filter.linked, all.length, 'Offen und Verknüpft teilen die Liste');
 assert.ok(counts.by_filter.shared >= 1, 'Die geteilte Notiz zählt als geteilt');
 assert.ok(counts.by_filter.due >= 1, 'Die fällige Wiedervorlage zählt als fällig');
 assert.ok(counts.by_filter.stale >= 1, 'Die seit September unveränderte Notiz zählt als älter denn 30 Tage');
 assert.ok(all.some(note => note.id === n3), 'Die alte Notiz bleibt in der Liste');
});
await test('Sichtbarkeit und can_edit bleiben bei Freigaben und inaktiven Eigentümern gleich', async () => {
 const reader = id(79);
 await db.exec("reset role; set test.uid='';");
 await db.exec(`insert into user_tenant_memberships(user_id,tenant_id,is_active) values('${reader}','${t1}',true);
   insert into quick_note_shares(note_id,tenant_id,shared_by_user_id,shared_with_user_id,permission_type)
     values('${n1}','${t1}','${a}','${reader}','view');
   insert into quick_notes(id,user_id,tenant_id,title,content) values('${id(80)}','${unknown}','${t1}','Geteilt vom Eigentümer','x');
   insert into quick_note_shares(note_id,tenant_id,shared_by_user_id,shared_with_user_id,permission_type)
     values('${id(80)}','${t1}','${unknown}','${reader}','view');`);
 const readPage = async () => JSON.parse(JSON.stringify(await value(
   `select list_quick_notes_page('${t1}', 200) as value`)));
 const readCounts = async () => JSON.parse(JSON.stringify(await value(`select count_quick_notes('${t1}') as value`)));

 await actor(reader);
 const visible = await readPage();
 assert.deepEqual(visible.notes.map(note => note.id), [n1, id(80)]);
 assert.equal(visible.notes.every(note => note.is_shared && note.can_edit === false), true,
   'Nur-Lese-Freigaben bleiben sichtbar, aber nicht bearbeitbar');
 const viewCounts = await readCounts();
 assert.equal(viewCounts.total, 2);
 assert.equal(viewCounts.by_filter.all, 2);
 assert.equal(viewCounts.by_filter.shared, 2, 'Beide nur lesbaren Freigaben zählen als geteilt');
 assert.equal(viewCounts.by_filter.open + viewCounts.by_filter.linked, 2);

 // Ein ausgeschiedener Eigentümer entzieht auch die explizit freigegebene Notiz.
 await db.exec(`reset role; set test.uid=''; update user_tenant_memberships set is_active=false where user_id='${unknown}' and tenant_id='${t1}';`);
 await actor(reader);
 assert.deepEqual((await readPage()).notes.map(note => note.id), [n1]);
 assert.equal((await readCounts()).total, 1, 'Der Zähler folgt derselben Sichtbarkeit wie die Seite');

 await db.exec(`reset role; set test.uid=''; update user_tenant_memberships set is_active=true where user_id='${unknown}' and tenant_id='${t1}';
   delete from quick_notes where id='${id(80)}';
   delete from quick_note_shares where note_id='${n1}' and shared_with_user_id='${reader}';
   delete from user_tenant_memberships where user_id='${reader}' and tenant_id='${t1}';`);
 await actor(a);
});
await db.exec("reset role; set test.uid='';");
await test('Volltextsuche liefert nur berechtigte, aktive Treffer seitenweise mit Ausschnitt', async () => {
 const [s1,s2,s3,s4,s5,s6,s7] = [71,72,73,74,75,76,77].map(id);
 const reader = id(78);
 await db.exec(`insert into quick_notes(id,user_id,tenant_id,title,content,created_at) values
  ('${s1}','${a}','${t1}','Haushaltsplan','Der <b>Haushaltsplan</b> 2027 wird beraten.','2026-11-28T10:00:00Z'),
  ('${s2}','${a}','${t1}','Schulgesetz','Änderung am Schulgesetz und am Haushaltsplan.','2026-11-27T10:00:00Z'),
  ('${s3}','${a}','${t1}','Ohne Treffer','Nur Verkehr und Bau.','2026-11-26T10:00:00Z'),
  ('${s4}','${a}','${t1}','Archiv','Haushaltsplan im Archiv','2026-11-25T10:00:00Z'),
  ('${s5}','${a}','${t1}','Papierkorb','Haushaltsplan im Papierkorb','2026-11-24T10:00:00Z'),
  ('${s6}','${a}','${t1}','Geteilt','Haushaltsplan geteilt','2026-11-23T10:00:00Z');
  update quick_notes set is_archived=true where id='${s4}';
  update quick_notes set deleted_at=now() where id='${s5}';`);
 await db.exec(`insert into quick_notes(id,user_id,tenant_id,title,content) values('${s7}','${c}','${t2}','Haushaltsplan','Fremder Mandant');
  insert into user_tenant_memberships values('${reader}','${t1}',true);
  insert into quick_note_shares(note_id,shared_by_user_id,shared_with_user_id) values('${s6}','${a}','${reader}');`);
 const search = async (tenant, query, limit = 50, cursor = null) => JSON.parse(JSON.stringify(await value(
  `select search_quick_notes('${tenant}', $q$${query}$q$, ${limit}, ${cursor ? `'${JSON.stringify(cursor).replaceAll("'", "''")}'::jsonb` : 'null'}) as value`)));

 await actor(a);
 const all = await search(t1, 'Haushaltsplan');
 assert.deepEqual(all.items.map(item => item.id).sort(), [s1, s2, s6].sort(),
  'Archiv, Papierkorb und fremde Mandanten sind nicht Teil des Suchraums');
 assert.equal(all.total_count, 3);
 assert.equal(all.next_cursor, null, 'Eine vollständige Seite liefert keinen Cursor');
 const marked = all.items.find(item => item.id === s1);
 assert.ok(marked.search_snippet.includes('[[[Haushaltsplan]]]'),
  `Der Ausschnitt markiert den Treffer (${marked.search_snippet})`);
 assert.ok(!marked.search_snippet.includes('<b>'), 'Der Ausschnitt enthält keine HTML-Auszeichnung');
 assert.equal(marked.search, undefined, 'Der Suchvektor gehört nicht in die Listenzeile');

 // Zwei Seiten über den Cursor: dieselben Treffer, ohne Überlappung.
 const first = await search(t1, 'Haushaltsplan', 2);
 assert.equal(first.items.length, 2); assert.ok(first.next_cursor, 'Die erste Seite einer längeren Suche braucht einen Cursor');
 const second = await search(t1, 'Haushaltsplan', 2, first.next_cursor);
 assert.equal(second.items.length, 1); assert.equal(second.next_cursor, null);
 assert.deepEqual([...first.items, ...second.items].map(item => item.id).sort(), [s1, s2, s6].sort());
 assert.equal((await search(t1, 'Haushaltsplan', 0)).limit, 1,
  'Die Seitengröße wird serverseitig begrenzt statt abgelehnt');
 await assert.rejects(value(`select search_quick_notes('${t1}', 'Schulgesetz', 2, '${JSON.stringify(first.next_cursor)}'::jsonb) as value`), /Ungültiger Cursor/,
  'Ein Cursor aus einer anderen Suche wird abgewiesen');
 await assert.rejects(search(t1, 'Haushaltsplan', 2, { ...first.next_cursor, version: 2 }), /Ungültiger Cursor/);
 await assert.rejects(search(t1, 'Haushaltsplan', 2, { ...first.next_cursor, q: 'Schulgesetz' }), /Ungültiger Cursor/);

 // Leere Begriffe, reine Stoppwörter und zu lange Eingaben.
 assert.equal((await search(t1, '   ')).total_count, 0);
 assert.equal((await search(t1, 'und der')).total_count, 0);
 await assert.rejects(search(t1, 'x'.repeat(201)), /Ungültiger Suchbegriff/);

 // Freigaben gelten, fremde Mandanten und Nicht-Mitglieder nicht.
 await actor(reader);
 assert.deepEqual((await search(t1, 'Haushaltsplan')).items.map(item => item.id), [s6],
  'Eine freigegebene Notiz erscheint, fremde Notizen nicht');
 await actor(a);
 assert.deepEqual((await search(t2, 'Haushaltsplan')).items.map(item => item.id), [],
  'Fremde Notizen desselben Mandanten bleiben ohne Freigabe unsichtbar');
 await actor(c);
 assert.deepEqual((await search(t2, 'Haushaltsplan')).items.map(item => item.id), [s7],
  'Die Suche bleibt im gewählten Mandanten');
 await assert.rejects(search(t1, 'Haushaltsplan'), /Kein Zugriff/);
 await actor(null);
 await assert.rejects(search(t1, 'Haushaltsplan'), /Kein Zugriff/,
  'Anonyme Aufrufe haben keinen Zugriff auf die Suche');

 await db.exec('reset role');
 assert.equal(await value(`select count(*)::int as value from pg_indexes where indexname = 'quick_notes_search_idx'`), 1,
  'Der GIN-Index der Volltextsuche existiert');
 assert.equal(await value(`select search is not null as value from quick_notes where id='${s1}'`), true,
  'Der Suchvektor wird beim Schreiben erzeugt');
});
await actor(a);
await test('Archiv und Papierkorb liefern 50er-Keyset-Seiten mit Suche und Filter', async () => {
 const archiveIds = Array.from({ length: 55 }, (_, i) => id(120 + i));
 const trashIds = Array.from({ length: 55 }, (_, i) => id(180 + i));
 await db.exec("reset role; set test.uid='';");
 await db.exec(`insert into quick_notes(id,user_id,tenant_id,title,content,is_archived,archived_at,is_pinned,task_id)
  select ('00000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid, '${a}', '${t1}',
    'Archiv ' || n,
    '<p>Archiv Eintrag ' || n || '</p>' || case when n = 121 then ' Archiv-Suchbegriff' else '' end,
    true, '2026-11-01T10:00:00Z'::timestamptz - (n || ' minutes')::interval,
    n % 10 = 0, case when n = 120 then '${task1}'::uuid else null end
  from generate_series(120, 174) n;
  insert into quick_notes(id,user_id,tenant_id,title,content,deleted_at,permanent_delete_at)
  select ('00000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid, '${a}', '${t1}',
    'Papierkorb ' || n, '<p>Papierkorb Eintrag ' || n || '</p>',
    '2026-11-20T10:00:00Z'::timestamptz - (n || ' minutes')::interval,
    case when n = 180 then now() + interval '1 day' else now() + interval '20 days' end
  from generate_series(180, 234) n;`);
 const archiveOrder = async () => (await db.query(`select id::text as id from quick_notes
   where tenant_id='${t1}' and user_id='${a}' and deleted_at is null and is_archived is true
   order by coalesce(deleted_at, archived_at, updated_at, created_at) desc, id desc`)).rows.map(row => row.id);
 const trashOrder = async () => (await db.query(`select id::text as id from quick_notes
   where tenant_id='${t1}' and user_id='${a}' and deleted_at is not null
   order by coalesce(deleted_at, archived_at, updated_at, created_at) desc, id desc`)).rows.map(row => row.id);
 const expectedArchive = await archiveOrder();
 const expectedTrash = await trashOrder();
 assert.ok(expectedArchive.length >= 55, 'Archiv enthält die 55 neuen Zeilen');
 assert.ok(expectedTrash.length >= 55, 'Papierkorb enthält die 55 neuen Zeilen');

 const call = async (fn, { query = null, filter = 'all', limit = 50, cursor = null } = {}) => JSON.parse(JSON.stringify(await value(
   `select ${fn}('${t1}', ${query === null ? 'null' : `$q$${query}$q$`}, '${filter}', ${limit}, ${cursor ? `'${JSON.stringify(cursor).replaceAll("'", "''")}'::jsonb` : 'null'}) as value`)));
 const archivePage = (options) => call('list_quick_notes_archive', options);
 const trashPage = (options) => call('list_quick_notes_trash', options);
 const pageIds = result => result.items.map(item => item.id);

 await actor(a);
 const first = await archivePage();
 assert.equal(first.limit, 50);
 assert.equal(first.bucket, 'archive');
 assert.equal(pageIds(first).length, 50);
 assert.deepEqual(pageIds(first), expectedArchive.slice(0, 50), 'Die erste Archivseite folgt der Sortierung');
 assert.ok(first.next_cursor, 'Eine volle Seite braucht einen Cursor');
 assert.equal(first.next_cursor.id, expectedArchive[49]);
 assert.equal(first.next_cursor.bucket, 'archive');
 assert.equal(first.next_cursor.filter, 'all');
 assert.equal(first.next_cursor.q, '');
 const second = await archivePage({ cursor: first.next_cursor });
 assert.deepEqual(pageIds(second), expectedArchive.slice(50), 'Die zweite Archivseite setzt lückenlos fort');
 assert.equal(second.next_cursor, null);

 const trashFirst = await trashPage();
 assert.equal(pageIds(trashFirst).length, 50);
 assert.deepEqual(pageIds(trashFirst), expectedTrash.slice(0, 50), 'Die Papierkorb-Seite folgt der Löschzeit-Sortierung');
 assert.ok(trashFirst.next_cursor, 'Eine volle Papierkorbseite braucht einen Cursor');
 const trashSecond = await trashPage({ cursor: trashFirst.next_cursor });
 assert.deepEqual(pageIds(trashSecond), expectedTrash.slice(50), 'Die zweite Papierkorbseite setzt lückenlos fort');
 assert.equal(trashSecond.next_cursor, null);

 const archiveSearch = await archivePage({ query: 'archiv-suchbegriff' });
 assert.deepEqual(pageIds(archiveSearch), [id(121)], 'Die Suche findet Titel/Inhalt ohne Beachtung der Groß-/Kleinschreibung');
 const trashSearch = await trashPage({ query: 'Papierkorb Eintrag 181' });
 assert.deepEqual(pageIds(trashSearch), [id(181)], 'Auch der Papierkorb sucht serverseitig');
 const pinned = await archivePage({ filter: 'pinned', limit: 100 });
 assert.deepEqual(pinned.items.map(item => item.id).sort(), archiveIds.filter((_, i) => (120 + i) % 10 === 0).sort());
 assert.equal(pinned.items.every(item => item.is_pinned), true, 'Der Filter Angeheftet liefert nur angeheftete Zeilen');
 const linked = await archivePage({ filter: 'linked' });
 assert.deepEqual(pageIds(linked), [id(120)], 'Der Filter Verknüpft liefert nur verknüpfte Zeilen');
 const expectedExpiring = (await db.query(`select id::text as id from quick_notes
   where tenant_id='${t1}' and user_id='${a}' and deleted_at is not null
     and coalesce(permanent_delete_at, deleted_at + interval '30 days') <= now() + interval '3 days'
   order by coalesce(deleted_at, archived_at, updated_at, created_at) desc, id desc`)).rows.map(row => row.id);
 const expiring = await trashPage({ filter: 'expiring', limit: 100 });
 assert.deepEqual(pageIds(expiring), expectedExpiring, 'Der Filter Läuft bald ab nutzt die wirksame Löschfrist');
 assert.ok(pageIds(expiring).includes(id(180)), 'Die bald ablaufende Testzeile ist enthalten');

 assert.equal((await archivePage({ limit: 0 })).limit, 1, 'Die Seitengröße wird serverseitig begrenzt');
 assert.equal((await archivePage({ limit: 500 })).limit, 100, 'Die Seitengröße wird serverseitig begrenzt');
 await assert.rejects(archivePage({ cursor: { ...first.next_cursor, q: 'Archiv' } }), /Ungültiger Cursor/,
  'Ein Cursor aus einer anderen Suche wird abgewiesen');
 await assert.rejects(archivePage({ cursor: { ...first.next_cursor, filter: 'pinned' } }), /Ungültiger Cursor/,
  'Ein Cursor mit anderem Filter wird abgewiesen');
 await assert.rejects(trashPage({ cursor: first.next_cursor }), /Ungültiger Cursor/,
  'Ein Archiv-Cursor wird im Papierkorb abgewiesen');
 await assert.rejects(archivePage({ cursor: 'kaputt' }), /Ungültiger Cursor/);
 await assert.rejects(archivePage({ filter: 'unbekannt' }), /Ungültiger Filter/);
 await assert.rejects(archivePage({ query: 'x'.repeat(201) }), /Ungültiger Suchbegriff/);

 // Ein früherer Test hat die Mitgliedschaft von b in t1 deaktiviert; für die
 // Sichtbarkeitsprüfung wird sie wie im Ausgangszustand wieder aktiviert.
 await db.exec(`reset role; set test.uid=''; update user_tenant_memberships set is_active=true where user_id='${b}' and tenant_id='${t1}';`);
 await actor(b);
 assert.deepEqual(pageIds(await archivePage()), [], 'Ein anderes Mitglied sieht keine fremden Archivzeilen');
 assert.deepEqual(pageIds(await trashPage()), [], 'Ein anderes Mitglied sieht keine fremden Papierkorbzeilen');
 await actor(c);
 await assert.rejects(archivePage(), /Kein Zugriff/);
 await assert.rejects(trashPage(), /Kein Zugriff/);
 await actor(null);
 await assert.rejects(archivePage(), /Kein Zugriff/, 'Anonyme Aufrufe haben keinen Zugriff');
 await actor(a);
 assert.deepEqual(pageIds(await archivePage({ query: 'Papierkorb' })), [], 'Archiv und Papierkorb bleiben getrennte Sichten');

 await db.exec('reset role');
 assert.equal(await value(`select count(*)::int as value from pg_indexes where indexname = 'quick_notes_archive_page_idx'`), 1,
  'Der Teilindex für Archivseiten existiert');
 assert.equal(await value(`select count(*)::int as value from pg_indexes where indexname = 'quick_notes_trash_page_idx'`), 1,
  'Der Teilindex für Papierkorbseiten existiert');
 const signatures = (await db.query(`select p.oid::regprocedure::text as signature, oidvectortypes(p.proargtypes) as args
   from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('list_quick_notes_archive','list_quick_notes_trash')
   order by p.proname`)).rows;
 assert.deepEqual(signatures.map(row => row.args.replaceAll(' ', '')), ['uuid,text,text,integer,jsonb', 'uuid,text,text,integer,jsonb'],
  'Beide Sichten tragen die erwartete Seitensignatur');
});
await actor(a);
await test('Quoten: Schreibfenster antwortet mit PT429, Wiederholung und Konflikt bleiben frei', async () => {
 await db.exec('reset role');
 await db.exec(`update private.quick_note_quota_settings set writes_per_window=2`);
 await db.exec('delete from private.quick_note_write_quotas');
 await actor(a);
 await save({ note: id(600), op: id(6001), create: true, title: 'Quote 1' });
 await save({ note: id(601), op: id(6002), create: true, title: 'Quote 2' });
 await assert.rejects(save({ note: id(602), op: id(6003), create: true, title: 'Quote 3' }),
   error => error.code === 'PT429' && /QUOTA_EXCEEDED/.test(error.message) && /erneut in \d+ s/.test(error.message),
   'Eine erschöpfte Quote meldet PT429 mit Wartezeit');
 assert.equal(await value(`select count(*)::int as value from quick_notes where id='${id(602)}'`), 0,
   'Ein abgewiesener Vorgang wird nicht angelegt');
 const retried = JSON.parse(JSON.stringify(await save({ note: id(600), op: id(6001), create: true, title: 'Quote 1' })));
 assert.equal(retried.id, id(600), 'Die Wiederholung mit Quittung verbraucht kein Kontingent');
 await db.exec('reset role');
 await db.exec(`update private.quick_note_quota_settings set writes_per_window=1800`);
 await db.exec('delete from private.quick_note_write_quotas');
 await actor(a);
});
await test('Quoten: Versionen und Quittungen bleiben je Notiz begrenzt', async () => {
 await db.exec('reset role');
 await db.exec(`update private.quick_note_quota_settings set versions_per_note=3, receipts_per_note=2`);
 await db.exec('delete from private.quick_note_write_quotas');
 await actor(a);
 const note = id(610);
 await save({ note, op: id(6010), create: true, title: 'Begrenzt', content: '0' });
 for (let index = 1; index <= 5; index++) {
   await save({ note, op: id(6010 + index), revision: index - 1, title: 'Begrenzt', content: `Stand ${index}` });
 }
 assert.equal(await value(`select count(*)::int as value from quick_note_versions where note_id='${note}'`), 3,
   'Nur die neuesten drei Versionen bleiben');
 assert.equal(await value(`select count(*)::int as value from quick_note_write_receipts where note_id='${note}'`), 2,
   'Nur die neuesten zwei Quittungen bleiben');
 await db.exec('reset role');
 await db.exec(`update private.quick_note_quota_settings set versions_per_note=300, receipts_per_note=1000`);
 await db.exec('delete from private.quick_note_write_quotas');
});
await actor(a);
await db.exec(`reset role; create function test_reject_delete() returns trigger language plpgsql as $$ begin if new.deleted_at is not null then raise exception 'simulated final failure'; end if; return new; end $$;
create trigger reject_delete before update on quick_notes for each row execute function test_reject_delete();`);
await actor(a);
await test('linked deletion still rolls back every earlier operation on final error', async () => {
 await assert.rejects(db.exec(`select delete_quick_note_with_links('${n1}',true,false,false,false)`), /simulated final failure/);
 assert.equal(await value(`select count(*)::int as value from tasks where id='${task1}'`),1);
 assert.equal(await value(`select deleted_at is null as value from quick_notes where id='${n1}'`),true);
});
console.log(`${passed} database checks passed`);
await db.close();
