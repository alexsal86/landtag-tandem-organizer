// Isolierter PGlite-Test der gemeinsamen Nutzung vorhandener Aufgaben.
//
// Geprüft wird Migration 20261205090000: Ein Abgeordnetenbüro erstellt eine
// normale Aufgabe und weist sie einem parlamentarischen Berater der
// zugeordneten Fraktion zu. Der Berater sieht ausschließlich diese Aufgabe,
// bearbeitet sie und kommentiert sie; das Büro behält seinen normalen
// Bearbeitungsstatus. Nicht zugewiesene Aufgaben und das Ende der Zuordnung
// bleiben gesperrt.
//
// Der Lauf ist kein Sicherheitsabnahme- und kein Browserlauf: JWT, die echte
// Entscheidungsengine, Realtime und Zustellung bleiben der Anwendungsprüfung
// vorbehalten.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '../tests/database/node_modules/@electric-sql/pglite/dist/index.js';

const db = new PGlite();
const migration = await readFile(
  new URL(
    '../supabase/migrations/20261205090000_fraktion_shared_workflows.sql',
    import.meta.url,
  ),
  'utf8',
);

const q = async (text, values = []) => (await db.query(text, values)).rows;
const scalar = async (text, values = []) => Object.values((await q(text, values))[0] ?? {})[0];
const uuid = (n) => '05030000-2000-4000-8000-' + String(n).padStart(12, '0');

const fraktion = uuid(1);
const office = uuid(2);
const otherOffice = uuid(3);
const adviser = uuid(10);
const deputy = uuid(11);
const officeLead = uuid(12);
const outsider = uuid(13);

async function as(user) {
  await db.exec('reset role');
  await scalar("select set_config('request.jwt.claim.sub',$1,false)", [user ?? '']);
  await scalar("select set_config('request.jwt.claim.role','authenticated',false)");
  const tenant = await scalar(
    `select tenant_id from public.user_tenant_memberships where user_id=$1 and is_active limit 1`,
    [user],
  );
  await scalar(
    "select set_config('request.headers', json_build_object('x-tenant-id', $1::text)::text, false)",
    [tenant],
  );
  await db.exec('set role authenticated');
}

await db.exec(`
  create schema auth;
  create schema private;
  create role anon;
  create role authenticated;
  create role service_role bypassrls;
  grant usage on schema public, auth, private to anon, authenticated, service_role;
  create function auth.role() returns text language sql stable as $$
    select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''),
      nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role')
  $$;
  create function auth.uid() returns uuid language sql stable as $$
    select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''),
      nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid
  $$;
  create type public.tenant_type as enum ('buero','fraktion');
  create table public.tenants (
    id uuid primary key default gen_random_uuid(),
    tenant_type public.tenant_type not null,
    is_active boolean not null default true,
    name text,
    description text
  );
  create table public.user_tenant_memberships (
    user_id uuid not null,
    tenant_id uuid not null references public.tenants(id),
    role text not null,
    is_active boolean not null default true,
    created_at timestamptz not null default now(),
    primary key (user_id, tenant_id)
  );
  create table public.profiles (
    user_id uuid primary key,
    tenant_id uuid not null,
    display_name text
  );
  create table public.fraktion_buero_links (
    id uuid primary key default gen_random_uuid(),
    fraktion_tenant_id uuid not null references public.tenants(id),
    buero_tenant_id uuid not null references public.tenants(id),
    valid_from timestamptz not null default statement_timestamp(),
    valid_until timestamptz,
    created_at timestamptz not null default statement_timestamp()
  );
  create table public.tasks (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null,
    tenant_id uuid not null references public.tenants(id),
    title text not null,
    status text not null default 'todo',
    assigned_to text,
    ball_owner text not null default 'office',
    next_action text
  );
  create table public.task_assignees (
    task_id uuid not null references public.tasks(id) on delete cascade,
    user_id uuid not null,
    assigned_by uuid,
    created_at timestamptz not null default now(),
    primary key (task_id, user_id)
  );
  create table public.task_comments (
    id uuid primary key default gen_random_uuid(),
    task_id uuid not null references public.tasks(id) on delete cascade,
    user_id uuid not null,
    comment text not null
  );
  create function public.is_tenant_member(_tenant_id uuid, _user_id uuid)
  returns boolean language sql stable security definer set search_path = pg_catalog as $$
    select exists (select 1 from public.user_tenant_memberships m
      where m.tenant_id = _tenant_id and m.user_id = _user_id and m.is_active)
  $$;
  create function public.get_user_tenant_ids(_user_id uuid)
  returns uuid[] language sql stable security definer set search_path = pg_catalog as $$
    select coalesce(array_agg(m.tenant_id), '{}'::uuid[])
    from public.user_tenant_memberships m
    join public.tenants t on t.id = m.tenant_id
    where m.user_id = _user_id and m.is_active and t.is_active
  $$;
  create function public.tenant_role_matches_type(_role text, _type public.tenant_type)
  returns boolean language sql stable as $$
    select (_type = 'buero' and _role in ('abgeordneter','bueroleitung','mitarbeiter','praktikant'))
        or (_type = 'fraktion' and _role in ('fraktionsgeschaeftsfuehrer','parlamentarischer_berater',
              'fraktionsverwaltung','fraktionsmitglied','abgeordneter'))
  $$;
  create function private.matches_office_request(p_tenant uuid)
  returns boolean language sql stable security definer set search_path = pg_catalog as $$
    select case
      when nullif(current_setting('request.headers', true), '') is null then true
      when p_tenant is null or auth.uid() is null then false
      else lower(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-tenant-id')
        = p_tenant::text
    end
  $$;
  alter table public.tasks enable row level security;
  grant select, update on public.tasks to authenticated;
  grant select, insert on public.task_comments to authenticated;
  grant select, insert on public.task_assignees to authenticated;
  grant select on public.user_tenant_memberships, public.tenants, public.profiles to authenticated;
  alter table public.task_comments enable row level security;
  alter table public.task_assignees enable row level security;
  create policy "Users can view tasks in their tenant" on public.tasks
    for select to authenticated using (tenant_id = any(public.get_user_tenant_ids(auth.uid())));
  create policy "Users can update tasks in their tenant" on public.tasks
    for update to authenticated using (tenant_id = any(public.get_user_tenant_ids(auth.uid())))
    with check (tenant_id = any(public.get_user_tenant_ids(auth.uid())));
  create policy "Tenant members can view task comments" on public.task_comments
    for select to authenticated using (user_id = auth.uid() or exists (
      select 1 from public.tasks t
      where t.id = task_comments.task_id
        and t.tenant_id = any(public.get_user_tenant_ids(auth.uid()))));
  create policy "Users can create comments on their tasks" on public.task_comments
    for insert to authenticated with check (user_id = auth.uid() and exists (
      select 1 from public.tasks t
      where t.id = task_comments.task_id
        and t.tenant_id = any(public.get_user_tenant_ids(auth.uid()))));
  create policy "Assignees can view task assignments" on public.task_assignees
    for select to authenticated using (user_id = auth.uid() or exists (
      select 1 from public.tasks t
      where t.id = task_assignees.task_id
        and t.tenant_id = any(public.get_user_tenant_ids(auth.uid()))));
  create policy "Tenant members can assign tasks" on public.task_assignees
    for insert to authenticated with check (exists (
      select 1 from public.tasks t
      where t.id = task_assignees.task_id
        and t.tenant_id = any(public.get_user_tenant_ids(auth.uid()))));
`);

await db.exec(migration);

await q("insert into public.tenants (id,tenant_type,name) values ($1,'fraktion','Fraktion'),($2,'buero','Büro A'),($3,'buero','Büro B')", [fraktion, office, otherOffice]);
await q("insert into public.user_tenant_memberships (user_id,tenant_id,role) values ($1,$2,'parlamentarischer_berater')", [adviser, fraktion]);
await q("insert into public.user_tenant_memberships (user_id,tenant_id,role) values ($1,$2,'abgeordneter')", [deputy, office]);
await q("insert into public.user_tenant_memberships (user_id,tenant_id,role) values ($1,$2,'bueroleitung')", [officeLead, office]);
await q("insert into public.user_tenant_memberships (user_id,tenant_id,role) values ($1,$2,'abgeordneter')", [outsider, otherOffice]);
await q("insert into public.profiles (user_id,tenant_id,display_name) values ($1,$2,'Berater')", [adviser, fraktion]);
await q("insert into public.profiles (user_id,tenant_id,display_name) values ($1,$2,'Abgeordneter')", [deputy, office]);
await q("insert into public.profiles (user_id,tenant_id,display_name) values ($1,$2,'Büroleitung')", [officeLead, office]);
await q("insert into public.profiles (user_id,tenant_id,display_name) values ($1,$2,'Außenstehende')", [outsider, otherOffice]);
const [link] = await q("insert into public.fraktion_buero_links (fraktion_tenant_id,buero_tenant_id) values ($1,$2) returning id", [fraktion, office]);

// Das Büro legt eine normale Aufgabe an und weist sie dem Berater zu.
const [shared] = await q("insert into public.tasks (user_id,tenant_id,title) values ($1,$2,'Stellungnahme') returning id", [officeLead, office]);
const [privateTask] = await q("insert into public.tasks (user_id,tenant_id,title) values ($1,$2,'Internes Büro') returning id", [officeLead, office]);
const [foreignTask] = await q("insert into public.tasks (user_id,tenant_id,title) values ($1,$2,'Fremdes Büro') returning id", [outsider, otherOffice]);
await q("insert into public.task_assignees (task_id,user_id,assigned_by) values ($1,$2,$3)", [shared.id, adviser, officeLead]);

// Der Berater sieht ausschließlich die zugewiesene Aufgabe und arbeitet daran.
await as(adviser);
assert.deepEqual((await q("select title from public.tasks order by title")).map((r) => r.title), ['Stellungnahme']);
await q("update public.tasks set status='in_progress', next_action='Antwort senden' where id=$1", [shared.id]);
await q("insert into public.task_comments (task_id,user_id,comment) values ($1,$2,'Rückmeldung')", [shared.id, adviser]);
// Die vorhandene Aufgaben-Stafette gibt die Aufgabe zurück.
await q("update public.tasks set ball_owner='office' where id=$1", [shared.id]);
assert.equal(await scalar("select count(*)::int from public.tasks where id=$1", [privateTask.id]), 0);
assert.equal(await scalar("select count(*)::int from public.tasks where id=$1", [foreignTask.id]), 0);

// Die Empfängerauswahl benennt beide Seiten mit Mandant und Rolle. Das Büro
// sieht seine Mitglieder und die zugeordnete Fraktion, aber kein fremdes Büro.
await as(officeLead);
const officeOptions = await q(
  "select display_name, role, is_linked from public.list_task_assignees($1)",
  [office],
);
assert.deepEqual(
  officeOptions.map((o) => `${o.display_name}:${o.role}:${o.is_linked}`).sort(),
  [
    'Abgeordneter:abgeordneter:false',
    'Berater:parlamentarischer_berater:true',
    'Büroleitung:bueroleitung:false',
  ].sort(),
);
assert.equal(
  await scalar(
    "select count(*)::int from public.list_task_assignees($1) where display_name='Außenstehende'",
    [office],
  ),
  0,
);
// Die Fraktion sieht umgekehrt die Abgeordneten des zugeordneten Büros.
await as(adviser);
assert.deepEqual(
  (await q("select display_name from public.list_task_assignees($1)", [fraktion])).map((r) => r.display_name).sort(),
  ['Abgeordneter', 'Berater'].sort(),
);

// Das Büro sieht den normalen Bearbeitungsstatus und den Kommentar.
await as(officeLead);
assert.equal(await scalar("select status from public.tasks where id=$1", [shared.id]), 'in_progress');
assert.equal(await scalar("select count(*)::int from public.task_comments where task_id=$1", [shared.id]), 1);
assert.equal(await scalar("select count(*)::int from public.tasks"), 2);

// Ende der Zuordnung entzieht den Zugriff; das Büro behält seine Aufgabe.
await db.exec('reset role');
await q("update public.fraktion_buero_links set valid_until=valid_from where id=$1", [link.id]);
await as(adviser);
assert.equal(await scalar("select count(*)::int from public.tasks"), 0);
// Der eigene Kommentar bleibt nach der bestehenden Eigenzeilen-Regel sichtbar;
// die Aufgabe selbst und fremde Kommentare sind gesperrt.
assert.equal(await scalar("select count(*)::int from public.task_comments where user_id <> $1", [adviser]), 0);
await db.exec('reset role');
assert.equal(await scalar("select status from public.tasks where id=$1", [shared.id]), 'in_progress');

await db.close();
console.log('Fraktion: gemeinsame Aufgaben und Empfängerauswahl geprüft.');
