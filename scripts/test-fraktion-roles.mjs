import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '../tests/database/node_modules/@electric-sql/pglite/dist/index.js';

const db = new PGlite();
const sql = file => readFile(new URL('../supabase/migrations/' + file, import.meta.url), 'utf8');
const baseline = await sql('20261130110000_live_schema_baseline.sql');
const legacy = await sql('20261204000300_legacy_office_role_boundaries.sql');
const uuid = n => '02100000-1000-4000-8000-' + String(n).padStart(12, '0');
const [officeA, officeB, faction, managing, advising, secretary, member, platform, outsider] =
  [1, 2, 3, 10, 11, 12, 13, 14, 15].map(uuid);
const query = async (statement, args = []) => (await db.query(statement, args)).rows;
const scalar = async (statement, args = []) => Object.values((await query(statement, args))[0])[0];
const reject = (promise, code) => assert.rejects(promise, error => error.code === code);
const membership = 'insert into public.user_tenant_memberships (user_id, tenant_id, role) values ($1,$2,$3)';
const setRole = (scope, subject, role, active = true) => query(
  'select public.set_fraktion_membership($1,$2,$3,$4)', [scope, subject, role, active]);
const action = (actor, scope, key) => scalar(
  'select public.is_tenant_action_allowed($1,$2,$3)', [actor, scope, key]);

function originalFunction(name) {
  const beginning = baseline.indexOf('CREATE OR REPLACE FUNCTION "public"."' + name + '"(');
  assert.notEqual(beginning, -1, name);
  return baseline.slice(beginning, baseline.indexOf('$$;', beginning) + 3);
}
async function as(actor, role = 'authenticated') {
  await db.exec('reset role');
  await scalar("select set_config('request.jwt.claim.sub', $1, false)", [actor ?? '']);
  await scalar("select set_config('request.jwt.claim.role', $1, false)", [role]);
  await db.exec('set role ' + role);
}

try {
  await db.exec(`
    create schema auth;
    create schema private;
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    grant usage on schema auth to anon, authenticated, service_role;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    create function auth.role() returns text language sql stable as $$
      select current_setting('request.jwt.claim.role', true)
    $$;
    create type public.app_role as enum ('abgeordneter','bueroleitung','mitarbeiter','praktikant');
    create type public.tenant_type as enum ('buero','fraktion');
    create table public.tenants (id uuid primary key, tenant_type public.tenant_type not null, is_active boolean not null default true);
    create table public.user_tenant_memberships (
      user_id uuid not null, tenant_id uuid not null references public.tenants(id), role text not null,
      is_active boolean not null default true, created_at timestamptz not null default now(),
      primary key(user_id,tenant_id)
    );
    create table public.superadmin_users (user_id uuid primary key);
    create table public.user_roles (user_id uuid not null, role public.app_role not null);
    create table public.action_permissions (
      tenant_id uuid not null, action_key text not null, allowed_roles public.app_role[] not null,
      primary key(tenant_id,action_key)
    );
    create table public.knowledge_documents (
      id uuid, tenant_id uuid, created_by uuid, is_published boolean, is_locked boolean
    );
    create table public.knowledge_document_permissions (document_id uuid, user_id uuid, permission_type text);
    create table public.appointments (id uuid, tenant_id uuid);
    create table public.appointment_polls (id uuid, tenant_id uuid);
    create table public.poll_time_slots (id uuid);
    create table public.facts (id uuid, tenant_id uuid, usage_count integer, last_used_at timestamptz);
    create table public.tasks (id uuid primary key, tenant_id uuid not null, title text);
    create table public.task_decisions (id uuid primary key, tenant_id uuid not null, created_by uuid);
    create table public.field_permissions (role public.app_role not null);
    create table public.audit_log_entries (tenant_id uuid, user_id uuid, action text, payload jsonb);
    alter table public.task_decisions enable row level security;
    create policy task_decisions_insert_policy on public.task_decisions for insert with check (created_by = auth.uid());
    ${['is_superadmin', 'is_tenant_action_allowed'].map(originalFunction).join('\n')}
    create function public.is_admin_of(employee uuid) returns boolean language sql as $$ select false $$;
    alter table public.tenants enable row level security;
    alter table public.user_tenant_memberships enable row level security;
    alter table public.action_permissions enable row level security;
    alter table public.user_roles enable row level security;
    alter table public.tasks enable row level security;
    create policy "Own membership" on public.user_tenant_memberships for select using (user_id = auth.uid());
    create policy "Platform membership" on public.user_tenant_memberships using (public.is_superadmin(auth.uid()));
    create policy "Platform tenants" on public.tenants using (public.is_superadmin(auth.uid()));
    create policy "Admins can view all user roles" on public.user_roles for select using (true);
    create policy "Permissive old task endpoint" on public.tasks using (true) with check (true);
    grant all on all tables in schema public to authenticated, service_role;
  `);
  const fixtureColumns = {
    team_announcement_dismissals: 'announcement_id uuid',
    annual_task_completions: 'annual_task_id uuid',
    employee_settings: 'admin_id uuid',
    field_permissions: 'role public.app_role',
    profiles: '',
  };
  // Stand in for baseline domain tables. The migration itself installs every actual changed policy.
  for (const [, policy, table, clause] of legacy.matchAll(/alter policy "([^"]+)" on public\.(\w+)\s+(using|with check)/g)) {
    if (!await scalar('select to_regclass($1) is not null', ['public.' + table])) {
      const extra = fixtureColumns[table];
      await db.exec(`create table public.${table} (id uuid, tenant_id uuid, user_id uuid, uploaded_by uuid${extra ? ', ' + extra : ''});
        alter table public.${table} enable row level security`);
    }
    if (table !== 'user_roles') {
      await db.exec(`create policy "${policy}" on public.${table}
        ${clause === 'using' ? 'using (true)' : 'for insert with check (true)'}`);
    }
  }
  await db.exec('create table public.annual_tasks (id uuid, tenant_id uuid)');
  await query("insert into public.tenants values ($1,'buero',true), ($2,'buero',true), ($3,'fraktion',true)", [officeA, officeB, faction]);
  await query('insert into public.superadmin_users values ($1)', [platform]);
  await query(membership, [managing, officeA, 'praktikant']);
  await query(membership, [advising, officeB, 'abgeordneter']);
  await query('insert into public.user_roles values ($1,$2),($3,$2)', [managing, 'abgeordneter', advising]);
  await db.exec(await sql('20261204000100_fraktion_role_values.sql'));
  await db.exec(await sql('20261204000200_scoped_tenant_roles.sql'));
  await db.exec(legacy);
  await query("insert into public.tasks values ($1,$2,'Fraktionsobjekt'),($3,$4,'Büroobjekt')", [uuid(30), faction, uuid(31), officeA]);
  await query('insert into public.profiles (id,tenant_id,user_id) values ($1,$2,$3)', [uuid(34), officeB, advising]);
  await db.exec('grant select on public.profiles to authenticated');

  await as(platform);
  await reject(query(membership, [managing, faction, 'fraktionsgeschaeftsfuehrer']), '42501');
  await setRole(faction, managing, 'fraktionsgeschaeftsfuehrer');
  await setRole(faction, advising, 'parlamentarischer_berater');
  await setRole(faction, secretary, 'fraktionsverwaltung');
  await setRole(faction, member, 'fraktionsmitglied');
  assert.equal(await scalar("select count(*) from public.audit_log_entries where tenant_id=$1 and action='security.fraktion_membership_changed'", [faction]), 4);
  assert.equal(await action(platform, faction, 'fraktion.members.manage'), false);
  await reject(setRole(officeA, member, 'fraktionsmitglied'), '42501');
  await reject(query('select public.execute_archive_sick_days($1)', [officeB]), '42501');
  await reject(query('select public.generate_current_year_stats($1)', [faction]), '42501');
  await reject(query('select public.get_poll_availability($1,array[]::text[])', [faction]), '42501');

  for (const [actor, role, read, manage] of [
    [managing, 'fraktionsgeschaeftsfuehrer', true, true],
    [advising, 'parlamentarischer_berater', false, false],
    [secretary, 'fraktionsverwaltung', true, false],
    [member, 'fraktionsmitglied', false, false],
  ]) {
    await as(actor);
    assert.equal(await scalar('select public.get_current_tenant_role($1)', [faction]), role);
    assert.equal(await action(actor, faction, 'fraktion.workspace.read'), true);
    assert.equal(await action(actor, faction, 'fraktion.members.read'), read);
    assert.equal(await action(actor, faction, 'fraktion.members.manage'), manage);
    assert.equal(await action(actor, faction, 'tenant.invite_user'), false);
    assert.equal(await action(actor, faction, 'fraktion.unbekannt'), false);
    assert.equal(await action(actor, officeA, 'fraktion.workspace.read'), false);
    assert.equal(await action(managing, faction, 'fraktion.members.manage'), actor === managing);
    assert.equal(await scalar('select public.is_tenant_member($1,$2)', [faction, actor]), false);
    assert.equal(await scalar('select public.is_tenant_admin($2,$1)', [faction, actor]), false);
    assert.deepEqual(await query('select title from public.tasks where tenant_id=$1', [faction]), []);
    const roster = await query('select user_id from public.user_tenant_memberships where tenant_id=$1', [faction]);
    assert.equal(roster.length, read ? 4 : 1);
  }

  await as(managing);
  assert.equal(await scalar('select public.get_current_tenant_role($1)', [officeA]), 'praktikant');
  assert.equal(await scalar("select public.has_active_tenant_role($1,$2,array['parlamentarischer_berater'])", [advising, faction]), false);
  assert.deepEqual(await query('select user_id from public.profiles where user_id=$1', [advising]), []);
  assert.equal(await scalar('select public.get_current_tenant_role($1)', [officeB]), null);
  assert.equal(await scalar('select public.is_tenant_admin($1,$2)', [managing, officeA]), false);
  assert.equal(await scalar("select public.has_role($1,'abgeordneter')", [managing]), false);
  assert.equal(await action(managing, officeA, 'tenant.invite_user'), true, 'bestehender Bürostandard');
  assert.equal(await scalar("select public.is_action_allowed($1,'tenant.invite_user')", [managing]), false);
  await reject(query('select public.get_my_work_counts($1,false)', [managing]), '42501');
  assert.equal(await action(managing, officeB, 'tenant.invite_user'), false);
  await reject(setRole(faction, outsider, 'fraktionsmitglied'), '42501');
  await reject(setRole(faction, managing, 'fraktionsmitglied'), '42501');
  await reject(setRole(faction, member, 'fraktionsgeschaeftsfuehrer'), '42501');
  await reject(setRole(officeA, member, 'fraktionsmitglied'), '42501');
  await reject(query('select public.permission_action_decision($1,$2,$3,$4)', [member, faction, 'fraktion.members.manage', 'fraktionsgeschaeftsfuehrer']), '42501');
  await reject(query('insert into public.user_roles values ($1,$2)', [member, 'abgeordneter']), '42501');
  await reject(query('insert into public.tasks values ($1,$2,$3)', [uuid(32), faction, 'abweisen']), '42501');
  await reject(query('insert into public.tasks values ($1,$2,$3)', [uuid(32), officeB, 'abweisen']), '42501');
  await reject(query('insert into public.task_decisions values ($1,$2,$3)', [uuid(33), officeB, managing]), '42501');
  await query('insert into public.tasks values ($1,$2,$3)', [uuid(32), officeA, 'Büroarbeit']);
  await query('insert into public.task_decisions values ($1,$2,$3)', [uuid(33), officeA, managing]);
  await setRole(faction, member, 'parlamentarischer_berater');
  await setRole(faction, member, 'fraktionsmitglied', false);

  await as(member);
  assert.equal(await scalar('select public.get_current_tenant_role($1)', [faction]), null);
  assert.equal(await action(member, faction, 'fraktion.workspace.read'), false);
  await reject(setRole(faction, member, 'fraktionsmitglied'), '42501');
  await as(outsider);
  assert.deepEqual(await query('select id from public.tenants where id=$1', [faction]), []);
  assert.equal(await action(outsider, faction, 'fraktion.workspace.read'), false);

  await as(null, 'service_role');
  await reject(query(membership, [outsider, faction, 'abgeordneter']), '23514');
  await reject(query(membership, [outsider, officeA, 'fraktionsmitglied']), '23514');
  await reject(query('insert into public.user_roles values ($1,$2)', [outsider, 'fraktionsmitglied']), '23514');
  await reject(query("update public.action_permissions set allowed_roles = array['fraktionsmitglied']::public.app_role[] where tenant_id=$1 and action_key='fraktion.members.manage'", [faction]), '23514');
  await reject(query("insert into public.action_permissions values ($1,'fraktion.unknown', '{}')", [faction]), '23514');
  await query("delete from public.action_permissions where tenant_id=$1 and action_key='fraktion.members.manage'", [faction]);

  await as(managing);
  assert.equal(await action(managing, faction, 'fraktion.members.manage'), false);
  await reject(setRole(faction, member, 'fraktionsmitglied'), '42501');
  await as(null, 'service_role');
  await query('update public.tenants set is_active=false where id=$1', [faction]);
  await as(managing);
  assert.equal(await action(managing, faction, 'fraktion.workspace.read'), false);
  assert.equal(await scalar('select public.get_current_tenant_role($1)', [faction]), null);
  assert.equal(await scalar('select public.get_current_tenant_role($1)', [officeA]), 'praktikant');
  await as(null, 'anon');
  await reject(setRole(faction, member, 'fraktionsmitglied'), '42501');
  console.log('Fraktionsrollen: Matrix, Default Deny, getrennte Bürorechte, RPC- und RLS-Grenzen geprüft.');
} catch (error) {
  console.error(error.message, error.code);
  process.exitCode = 1;
} finally {
  await db.close();
}
