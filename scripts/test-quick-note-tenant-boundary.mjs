// Mandantengrenze der Quick Notes (Audit QN-23) gegen eine temporäre PGlite-Datenbank.
//
// Der Test baut zuerst den Live-Stand der Baseline nach (permissive Policies,
// offene Grants) und belegt die Lücke: ein ausgeschiedenes Mitglied liest und
// schreibt weiter, ein Mitglied von A legt eine Notiz in B an, ein fremder
// Mandant sieht eine Notiz über eine öffentliche Besprechung. Danach läuft die
// Migration 20261204009400 und dieselben Zugriffe müssen scheitern.
//
// Voraussetzung: npm install --prefix tests/database
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '../tests/database/node_modules/@electric-sql/pglite/dist/index.js';

const db = new PGlite();
const q = async (sql) => (await db.query(sql)).rows;
const exec = (sql) => db.exec(sql);
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const [t1, t2] = [11, 12].map(uuid);
const [alice, bob, carol, dave] = [21, 22, 23, 24].map(uuid);
const [nAlice, nDave, nCarol, nBobT2] = [31, 32, 33, 34].map(uuid);
const [mPub] = [41].map(uuid);

let passed = 0;
const test = async (name, work) => {
  await work();
  passed++;
  console.log(`PASS ${name}`);
};

async function actor(user) {
  await exec('reset role;');
  await exec(`set test.uid = '${user ?? ''}';`);
  await exec(user ? 'set role authenticated;' : 'set role anon;');
}
const asOwner = () => exec("reset role; set test.uid = '';");

const rows = async (sql) => {
  const result = await q(sql);
  return Number(result[0].value);
};
const count = (sql) => rows(`select count(*)::int as value from ${sql} as rows_seen`);
const denied = (error) => error?.code === '42501' || /row-level security|permission denied|Kein Zugriff|nur im eigenen Namen/i.test(error?.message ?? '');

try {
  await exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create schema auth;
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    grant usage on schema auth to anon, authenticated, service_role;
    grant usage on schema public to anon, authenticated, service_role;

    create table public.tenants (id uuid primary key, name text);
    create table public.user_tenant_memberships (
      user_id uuid not null, tenant_id uuid not null, is_active boolean not null default true);
    create table public.profiles (user_id uuid not null, tenant_id uuid not null, display_name text);
    create table public.tasks (id uuid primary key, tenant_id uuid not null);
    create table public.topic_backlog (id uuid primary key, tenant_id uuid not null);
    create table public.task_decisions (id uuid primary key, tenant_id uuid not null);
    create table public.case_items (id uuid primary key, tenant_id uuid not null);
    create table public.meetings (
      id uuid primary key, tenant_id uuid not null, user_id uuid, title text, is_public boolean not null default false);
    create table public.meeting_participants (meeting_id uuid not null, user_id uuid not null);

    create table public.quick_notes (
      id uuid primary key default gen_random_uuid(),
      user_id uuid not null,
      tenant_id uuid,
      title text,
      content text not null default '',
      color text,
      color_full_card boolean default false,
      revision integer not null default 0,
      is_pinned boolean default false,
      priority_level integer default 0,
      category text,
      tags text[],
      is_archived boolean default false,
      archived_at timestamptz,
      deleted_at timestamptz,
      permanent_delete_at timestamptz,
      follow_up_date timestamptz,
      meeting_id uuid,
      meeting_result text,
      added_to_meeting_at timestamptz,
      pending_for_jour_fixe boolean default false,
      task_archived_info jsonb,
      decision_archived_info jsonb,
      meeting_archived_info jsonb,
      task_id uuid,
      case_item_id uuid,
      topic_backlog_id uuid,
      decision_id uuid,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now());
    create table public.quick_note_shares (
      id uuid primary key default gen_random_uuid(),
      note_id uuid not null,
      tenant_id uuid,
      shared_by_user_id uuid,
      shared_with_user_id uuid not null,
      permission_type text not null default 'view');
    create table public.quick_note_global_shares (
      id uuid primary key default gen_random_uuid(),
      user_id uuid not null,
      tenant_id uuid,
      shared_with_user_id uuid not null,
      permission_type text not null default 'view');
    create table public.quick_note_versions (
      id uuid primary key default gen_random_uuid(),
      note_id uuid not null,
      tenant_id uuid,
      user_id uuid not null,
      title text,
      content text,
      created_at timestamptz not null default now());
    create table public.quick_note_write_receipts (
      operation_id uuid primary key,
      user_id uuid not null,
      tenant_id uuid,
      note_id uuid,
      result jsonb,
      created_at timestamptz not null default now());

    alter table public.quick_notes enable row level security;
    alter table public.quick_note_shares enable row level security;
    alter table public.quick_note_global_shares enable row level security;
    alter table public.quick_note_versions enable row level security;
    alter table public.quick_note_write_receipts enable row level security;
  `);

  // Zentrale Helfer wie in der Baseline.
  await exec(`
    create or replace function public.quick_note_member(p_tenant_id uuid, p_user_id uuid)
    returns boolean language sql stable security definer set search_path = public as $$
      select exists (select 1 from public.user_tenant_memberships
                     where tenant_id = p_tenant_id and user_id = p_user_id and is_active);
    $$;
    create or replace function public.get_shared_note_ids(_user_id uuid) returns setof uuid
    language sql stable security definer set search_path = public as $$
      select note_id from public.quick_note_shares where shared_with_user_id = _user_id;
    $$;
    create or replace function public.get_globally_shared_user_ids(_user_id uuid) returns setof uuid
    language sql stable security definer set search_path = public as $$
      select user_id from public.quick_note_global_shares where shared_with_user_id = _user_id;
    $$;
    create or replace function public.is_note_owner(_note_id uuid, _user_id uuid)
    returns boolean language sql stable security definer set search_path = public as $$
      select exists (select 1 from public.quick_notes where id = _note_id and user_id = _user_id);
    $$;
    create or replace function public.quick_note_owned(p_note_id uuid) returns boolean
    language sql stable security definer set search_path = public as $$
      select exists (select 1 from public.quick_notes
                     where id = p_note_id and user_id = auth.uid()
                       and public.quick_note_member(tenant_id, auth.uid()));
    $$;
    create or replace function public.quick_note_access(p_note_id uuid, p_edit boolean default false)
    returns boolean language sql stable security definer set search_path = public as $$
      select exists (
        select 1 from public.quick_notes n where n.id = p_note_id
          and public.quick_note_member(n.tenant_id, auth.uid())
          and (n.user_id = auth.uid() or (
            public.quick_note_member(n.tenant_id, n.user_id) and (
              exists (select 1 from public.quick_note_shares s where s.note_id = n.id and s.tenant_id = n.tenant_id and s.shared_with_user_id = auth.uid() and (not p_edit or s.permission_type = 'edit'))
              or exists (select 1 from public.quick_note_global_shares s where s.user_id = n.user_id and s.tenant_id = n.tenant_id and s.shared_with_user_id = auth.uid() and (not p_edit or s.permission_type = 'edit'))
            )
          ))
      );
    $$;
    revoke all on function public.get_shared_note_ids(uuid) from public, anon;
    revoke all on function public.get_globally_shared_user_ids(uuid) from public, anon;
    revoke all on function public.is_note_owner(uuid, uuid) from public, anon;
    grant execute on function public.get_shared_note_ids(uuid) to authenticated, service_role;
    grant execute on function public.get_globally_shared_user_ids(uuid) to authenticated, service_role;
    grant execute on function public.is_note_owner(uuid, uuid) to authenticated, service_role;
  `);

  // Live-Stand: permissive Policies ohne Mandantenbezug.
  await exec(`
    create policy "Users can manage their own quick notes" on public.quick_notes
      using (auth.uid() = user_id);
    create policy "Users can view shared notes" on public.quick_notes for select
      using (id in (select public.get_shared_note_ids(auth.uid()))
             or user_id in (select public.get_globally_shared_user_ids(auth.uid())));
    create policy "Shared users with edit permission can update notes" on public.quick_notes for update
      using (id in (select note_id from public.quick_note_shares
                    where shared_with_user_id = auth.uid() and permission_type = 'edit'))
      with check (id in (select note_id from public.quick_note_shares
                    where shared_with_user_id = auth.uid() and permission_type = 'edit'));
    create policy "Meeting participants can view linked notes" on public.quick_notes for select
      using (meeting_id is not null and (
        exists (select 1 from public.meeting_participants mp
                where mp.meeting_id = quick_notes.meeting_id and mp.user_id = auth.uid())
        or exists (select 1 from public.meetings m
                   where m.id = quick_notes.meeting_id and (m.is_public or m.user_id = auth.uid()))));
    create policy "Meeting participants can update note results" on public.quick_notes for update
      using (meeting_id is not null and (
        exists (select 1 from public.meeting_participants mp
                where mp.meeting_id = quick_notes.meeting_id and mp.user_id = auth.uid())
        or exists (select 1 from public.meetings m
                   where m.id = quick_notes.meeting_id and m.user_id = auth.uid())))
      with check (meeting_id is not null and (
        exists (select 1 from public.meeting_participants mp
                where mp.meeting_id = quick_notes.meeting_id and mp.user_id = auth.uid())
        or exists (select 1 from public.meetings m
                   where m.id = quick_notes.meeting_id and m.user_id = auth.uid())));
    create policy "Note owners can manage shares" on public.quick_note_shares
      using (public.is_note_owner(note_id, auth.uid()));
    create policy "Recipients can view their shares" on public.quick_note_shares for select
      using (shared_with_user_id = auth.uid());
    create policy "Users can manage their own global shares" on public.quick_note_global_shares
      using (user_id = auth.uid());
    create policy "Users can see global shares with them" on public.quick_note_global_shares for select
      using (shared_with_user_id = auth.uid());
    create policy "Users can view own note versions" on public.quick_note_versions for select
      using (user_id = auth.uid());
    create policy "Users can insert own note versions" on public.quick_note_versions for insert
      with check (user_id = auth.uid());
    create policy note_receipt_own on public.quick_note_write_receipts for select to authenticated
      using (user_id = auth.uid() and public.quick_note_member(tenant_id, auth.uid())
             and public.quick_note_access(note_id, true));
  `);

  // Grants wie in der Baseline: anon undauthenticated auf alles außer Inhalt,
  // Inhaltstitel nur über die RPC (Spaltenrechte).
  await exec(`
    grant select, insert, references, trigger, truncate, maintain on public.quick_notes to anon, authenticated;
    grant all on public.quick_notes to service_role;
    grant update (category, color, is_pinned, tags, is_archived, archived_at, meeting_id, meeting_result,
                  added_to_meeting_at, priority_level, follow_up_date, deleted_at, permanent_delete_at,
                  pending_for_jour_fixe, decision_id, task_archived_info, decision_archived_info,
                  meeting_archived_info, color_full_card) on public.quick_notes to authenticated;
    grant all on public.quick_note_shares to anon, authenticated, service_role;
    grant all on public.quick_note_global_shares to anon, authenticated, service_role;
    grant select on public.quick_note_versions to authenticated;
    grant all on public.quick_note_versions to service_role;
    grant select on public.quick_note_write_receipts to authenticated;
    grant all on public.quick_note_write_receipts to service_role;
    grant select on public.meetings, public.meeting_participants to authenticated, anon;
  `);

  // Anlage-Trigger in der Fassung der Baseline (ohne Mitgliedsprüfung).
  await exec(`
    create or replace function public.enforce_quick_note_scope() returns trigger
    language plpgsql security definer set search_path to 'public' as $$
    declare note_tenant uuid; begin
      if tg_table_name = 'quick_notes' then
        if tg_op = 'INSERT' and new.tenant_id is null then
          select (array_agg(tenant_id))[1] into new.tenant_id from public.user_tenant_memberships
           where user_id = new.user_id and is_active having count(*) = 1;
        end if;
        if new.tenant_id is null then raise exception 'Mandant muss eindeutig angegeben werden'; end if;
        if tg_op = 'UPDATE' then new.revision := old.revision + 1; end if;
      elsif tg_table_name in ('quick_note_shares', 'quick_note_versions') then
        select tenant_id into note_tenant from public.quick_notes where id = new.note_id;
        new.tenant_id := note_tenant;
      end if;
      return new;
    end $$;
    create trigger enforce_quick_note_scope before insert or update on public.quick_notes
      for each row execute function public.enforce_quick_note_scope();
    create trigger enforce_quick_note_scope before insert or update on public.quick_note_shares
      for each row execute function public.enforce_quick_note_scope();
    create trigger enforce_quick_note_scope before insert or update on public.quick_note_versions
      for each row execute function public.enforce_quick_note_scope();
    create trigger enforce_quick_note_scope before insert or update on public.quick_note_global_shares
      for each row execute function public.enforce_quick_note_scope();
  `);

  // Datenlage: Alice und Dave in A, Carol in B, Bob zunächst in beiden.
  // Dave ist ausgeschieden (inaktive Mitgliedschaft), besitzt aber noch eine Notiz.
  await exec(`
    insert into public.tenants (id, name) values ('${t1}', 'Büro A'), ('${t2}', 'Büro B');
    insert into public.user_tenant_memberships (user_id, tenant_id, is_active) values
      ('${alice}', '${t1}', true),
      ('${bob}', '${t1}', true),
      ('${bob}', '${t2}', true),
      ('${carol}', '${t2}', true),
      ('${dave}', '${t1}', false);
    insert into public.profiles (user_id, tenant_id, display_name) values
      ('${alice}', '${t1}', 'Alice'), ('${bob}', '${t1}', 'Bob'),
      ('${bob}', '${t2}', 'Bob'), ('${carol}', '${t2}', 'Carol'), ('${dave}', '${t1}', 'Dave');
    insert into public.meetings (id, tenant_id, user_id, title, is_public)
      values ('${mPub}', '${t1}', '${alice}', 'Öffentliche Sitzung', true);
    insert into public.meeting_participants (meeting_id, user_id) values ('${mPub}', '${alice}'), ('${mPub}', '${bob}');
    insert into public.quick_notes (id, user_id, tenant_id, title, content) values
      ('${nAlice}', '${alice}', '${t1}', 'A-Notiz', 'Inhalt A'),
      ('${nDave}', '${dave}', '${t1}', 'D-Notiz', 'Inhalt D'),
      ('${nCarol}', '${carol}', '${t2}', 'B-Notiz', 'Inhalt B'),
      ('${nBobT2}', '${bob}', '${t2}', 'B-Notiz Bob', 'Inhalt B2');
    update public.quick_notes set meeting_id = '${mPub}' where id = '${nAlice}';
  `);

  // --- Lücke im Live-Stand: das muss vor der Migration noch möglich sein ---
  await actor(dave);
  await test('Live-Stand: ausgeschiedenes Mitglied liest eigene und öffentlich verknüpfte Notizen', async () => {
    assert.equal(await count('public.quick_notes'), 2,
      'Ohne restriktive Policy sieht Dave seine Notiz und die öffentlich verknüpfte Notiz aus A');
  });
  await test('Live-Stand: ausgeschiedenes Mitglied schreibt weiter in seinen Mandanten', async () => {
    await exec(`insert into public.quick_notes (id, user_id, tenant_id, title, content)
      values ('${uuid(51)}', '${dave}', '${t1}', 'Nachzügler', 'x')`);
    assert.equal(await rows(`select count(*)::int as value from public.quick_notes where id = '${uuid(51)}'`), 1);
    await asOwner();
    await exec(`delete from public.quick_notes where id = '${uuid(51)}'`);
  });
  await actor(carol);
  await test('Live-Stand: fremder Mandant liest über eine öffentliche Besprechung mit', async () => {
    assert.equal(await count('public.quick_notes'), 2,
      'Carol (B) sieht ihre Notiz und die Notiz aus A, weil die Besprechungs-Policy den Mandanten nicht prüft');
  });
  await actor(alice);
  await test('Live-Stand: Mitglied von A legt Inhalt in B an (Einschleusung)', async () => {
    await exec(`insert into public.quick_notes (id, user_id, tenant_id, title, content)
      values ('${uuid(52)}', '${alice}', '${t2}', 'Eingeschleust', 'Fremder Text')`);
    await asOwner();
    assert.equal(await rows(`select count(*)::int as value from public.quick_notes where id = '${uuid(52)}'`), 1,
      'Ohne restriktive WITH CHECK entsteht die fremde Zeile');
    await exec(`delete from public.quick_notes where id = '${uuid(52)}'`);
  });

  // --- Migration anwenden ---
  await asOwner();
  await db.exec(await readFile(
    new URL('../supabase/migrations/20261204009400_quick_note_tenant_boundary.sql', import.meta.url), 'utf8'));

  // --- Nach der Migration ---
  await test('genau eine restriktive Policy schützt quick_notes', async () => {
    const policies = await q(`
      select policyname, permissive, cmd, coalesce(qual, '') as qual
      from pg_policies where schemaname = 'public' and tablename = 'quick_notes'`);
    const restrictive = policies.filter((policy) => policy.permissive === 'RESTRICTIVE');
    assert.equal(restrictive.length, 1, 'quick_notes braucht genau eine restriktive Policy');
    assert.equal(restrictive[0].policyname, 'quick_notes_tenant_boundary');
    assert.match(restrictive[0].qual, /quick_note_member/);
    assert.ok(policies.every((policy) => !/get_shared_note_ids|get_globally_shared_user_ids/.test(policy.qual)),
      'Keine Policy darf mehr die Fan-out-Helfer mit frei wählbarer Nutzerkennung nutzen');
  });

  await actor(dave);
  await test('ausgeschiedenes Mitglied liest keine Notizen mehr', async () => {
    assert.equal(await count('public.quick_notes'), 0);
  });
  await test('ausgeschiedenes Mitglied kann Metadaten nicht mehr ändern', async () => {
    const updated = await q(`update public.quick_notes set is_pinned = true where id = '${nDave}' returning id`);
    assert.equal(updated.length, 0, 'Ohne aktive Mitgliedschaft ist die Zeile auch für UPDATE unsichtbar');
  });
  await test('ausgeschiedenes Mitglied kann keine Notiz mehr anlegen', async () => {
    await assert.rejects(
      exec(`insert into public.quick_notes (id, user_id, tenant_id, title, content)
        values ('${uuid(53)}', '${dave}', '${t1}', 'Zurück', 'x')`),
      denied,
      'Die restriktive WITH CHECK verlangt eine aktive Mitgliedschaft');
  });

  await actor(alice);
  await test('Inhaltseinschleusung in einen fremden Mandanten wird abgewiesen', async () => {
    await assert.rejects(
      exec(`insert into public.quick_notes (id, user_id, tenant_id, title, content)
        values ('${uuid(54)}', '${alice}', '${t2}', 'Eingeschleust', 'Fremder Text')`),
      denied);
    await assert.rejects(
      exec(`insert into public.quick_notes (id, user_id, tenant_id, title, content)
        values ('${uuid(55)}', '${bob}', '${t1}', 'Im fremden Namen', 'x')`),
      denied,
      'Eine Notiz kann nur im eigenen Namen angelegt werden');
    await asOwner();
    assert.equal(await rows(`select count(*)::int as value from public.quick_notes
      where id in ('${uuid(54)}', '${uuid(55)}')`), 0);
  });

  await actor(alice);
  await test('Freigabe an ein Mitglied des anderen Mandanten wird abgewiesen', async () => {
    await assert.rejects(
      exec(`insert into public.quick_note_shares (note_id, tenant_id, shared_by_user_id, shared_with_user_id)
        values ('${nAlice}', '${t1}', '${alice}', '${carol}')`),
      denied);
    await assert.rejects(
      exec(`insert into public.quick_note_global_shares (user_id, tenant_id, shared_with_user_id)
        values ('${alice}', '${t1}', '${carol}')`),
      denied);
  });

  await test('Freigabe im eigenen Mandanten bleibt möglich und sichtbar', async () => {
    await exec(`insert into public.quick_note_shares (note_id, tenant_id, shared_by_user_id, shared_with_user_id)
      values ('${nAlice}', '${t1}', '${alice}', '${bob}')`);
    await exec(`insert into public.quick_note_global_shares (user_id, tenant_id, shared_with_user_id)
      values ('${alice}', '${t1}', '${bob}')`);
    assert.equal(await rows(`select count(*)::int as value from public.quick_note_shares
      where note_id = '${nAlice}' and shared_with_user_id = '${bob}'`), 1);
  });

  await test('Eigene Metadaten bleiben über Spaltenrechte änderbar', async () => {
    const updated = await q(`update public.quick_notes set color = '#10b981' where id = '${nAlice}' returning id`);
    assert.equal(updated.length, 1);
  });

  await actor(bob);
  await test('Empfänger sieht die geteilte Notiz, solange er Mitglied ist', async () => {
    assert.deepEqual((await q(`select id from public.quick_notes order by id`)).map((row) => row.id).sort(),
      [nAlice, nBobT2].sort());
  });
  await test('Fremde Freigabe lässt sich nicht selbst anlegen', async () => {
    await assert.rejects(
      exec(`insert into public.quick_note_shares (note_id, tenant_id, shared_by_user_id, shared_with_user_id)
        values ('${nAlice}', '${t1}', '${bob}', '${carol}')`),
      denied);
  });

  await asOwner();
  await exec(`update public.user_tenant_memberships set is_active = false where user_id = '${bob}' and tenant_id = '${t1}'`);
  await actor(bob);
  await test('nach dem Ausscheiden ist die Freigabe aus A unsichtbar, B bleibt lesbar', async () => {
    assert.deepEqual((await q(`select id from public.quick_notes order by id`)).map((row) => row.id), [nBobT2]);
  });
  await test('Besprechungsteilnahme ohne Mitgliedschaft erlaubt kein Besprechungsergebnis', async () => {
    const updated = await q(`update public.quick_notes set meeting_result = 'nachgetragen' where id = '${nAlice}' returning id`);
    assert.equal(updated.length, 0,
      'Die Besprechungs-Policy verlangt jetzt die aktive Mitgliedschaft im Mandanten der Notiz');
    await asOwner();
    assert.equal(await rows(`select count(*)::int as value from public.quick_notes
      where id = '${nAlice}' and meeting_result is not null`), 0);
  });

  await actor(carol);
  await test('öffentliche Besprechung öffnet keinen fremden Mandanten', async () => {
    assert.equal(await count('public.quick_notes'), 1, 'Carol sieht nur ihre eigene Notiz');
    assert.equal(await rows(`select count(*)::int as value from public.quick_notes
      where id = '${nAlice}'`), 0);
  });

  await actor(null);
  await test('anonym ist der Notizbereich vollständig gesperrt', async () => {
    await assert.rejects(q('select count(*)::int as value from public.quick_notes'), /permission denied/);
    await assert.rejects(q('select count(*)::int as value from public.quick_note_shares'), /permission denied/);
    await assert.rejects(q('select count(*)::int as value from public.quick_note_global_shares'), /permission denied/);
  });

  await asOwner();
  await test('Grant-Hygiene: kein anon-Zugriff, keine Strukturrechte, keine Fan-out-RPCs', async () => {
    const checks = (await q(`
      select
        has_table_privilege('anon', 'public.quick_notes', 'SELECT') as anon_notes,
        has_table_privilege('anon', 'public.quick_note_shares', 'SELECT') as anon_shares,
        has_table_privilege('anon', 'public.quick_note_global_shares', 'SELECT') as anon_global,
        has_table_privilege('authenticated', 'public.quick_notes', 'TRUNCATE') as truncate_notes,
        has_table_privilege('authenticated', 'public.quick_note_shares', 'REFERENCES') as references_shares,
        has_table_privilege('authenticated', 'public.quick_notes', 'UPDATE') as table_update,
        has_column_privilege('authenticated', 'public.quick_notes', 'deleted_at', 'UPDATE') as trash_update,
        has_column_privilege('authenticated', 'public.quick_notes', 'title', 'UPDATE') as title_update,
        has_column_privilege('authenticated', 'public.quick_notes', 'content', 'UPDATE') as content_update,
        has_function_privilege('authenticated', 'public.get_shared_note_ids(uuid)', 'EXECUTE') as helper_shared,
        has_function_privilege('authenticated', 'public.get_globally_shared_user_ids(uuid)', 'EXECUTE') as helper_global,
        has_function_privilege('authenticated', 'public.is_note_owner(uuid,uuid)', 'EXECUTE') as helper_owner,
        has_table_privilege('authenticated', 'public.quick_notes', 'INSERT') as insert_notes
    `))[0];
    assert.equal(checks.anon_notes, false);
    assert.equal(checks.anon_shares, false);
    assert.equal(checks.anon_global, false);
    assert.equal(checks.truncate_notes, false, 'TRUNCATE aus dem Blanket-Grant ist entzogen');
    assert.equal(checks.references_shares, false);
    assert.equal(checks.table_update, false, 'UPDATE bleibt spaltenweise');
    assert.equal(checks.trash_update, true, 'Papierkorb-Felder bleiben änderbar');
    assert.equal(checks.title_update, false, 'Inhalt und Titel nur über die RPC');
    assert.equal(checks.content_update, false);
    assert.equal(checks.helper_shared, false, 'Die Fan-out-Helfer beantworten keine fremden Kennungen mehr');
    assert.equal(checks.helper_global, false);
    assert.equal(checks.helper_owner, false);
    assert.equal(checks.insert_notes, true,
      'INSERT bleibt bis zur Umstellung der Anlagepfade auf save_quick_note (QN-14) erhalten');
  });

  await test('Versionen und Quittungen bleiben lesend und mandantengebunden', async () => {
    const checks = (await q(`
      select
        has_table_privilege('authenticated', 'public.quick_note_versions', 'INSERT') as version_insert,
        has_table_privilege('authenticated', 'public.quick_note_write_receipts', 'INSERT') as receipt_insert,
        has_table_privilege('authenticated', 'public.quick_note_versions', 'SELECT') as version_select
    `))[0];
    assert.equal(checks.version_insert, false);
    assert.equal(checks.receipt_insert, false);
    assert.equal(checks.version_select, true);
  });

  console.log(`${passed} database checks passed`);
} finally {
  await db.close();
}
