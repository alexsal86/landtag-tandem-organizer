import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '../tests/database/node_modules/@electric-sql/pglite/dist/index.js';

const db = new PGlite();
const sql = file => readFile(new URL('../supabase/migrations/' + file, import.meta.url), 'utf8');
const baseline = await sql('20261130110000_live_schema_baseline.sql');
const legacy = await sql('20261204000300_legacy_office_role_boundaries.sql');
const audit = await sql('20261204000500_office_access_audit.sql');
const officeContext = await sql('20261204001100_office_request_context.sql');
const lawSelectionTaskPermission = await sql('20261204002300_law_selection_task_permission.sql');
const retryableProvisioning = await sql('20261204001200_retryable_tenant_provisioning.sql');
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
function originalPolicy(name) {
  const beginning = baseline.indexOf('CREATE POLICY "' + name + '"');
  assert.notEqual(beginning, -1, name);
  return baseline.slice(beginning, baseline.indexOf(';', beginning) + 1);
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
    create schema storage;
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    grant usage on schema public, auth to anon, authenticated, service_role;
    grant usage on schema private to authenticated, service_role;
    grant usage on schema storage to authenticated;
    create function auth.uid() returns uuid language sql stable as $$
      select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''),
        nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid
    $$;
    create function auth.role() returns text language sql stable as $$
      select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''),
        nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role')
    $$;
    create type public.app_role as enum ('abgeordneter','bueroleitung','mitarbeiter','praktikant');
    create type public.tenant_type as enum ('buero','fraktion');
    create table public.tenants (id uuid primary key default gen_random_uuid(), tenant_type public.tenant_type not null,
      is_active boolean not null default true, name text, description text, settings jsonb);
    create unique index one_faction on public.tenants (tenant_type) where tenant_type = 'fraktion';
    create table public.app_settings (tenant_id uuid references public.tenants(id), setting_key text not null,
      setting_value text, unique (tenant_id, setting_key));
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
    create table public.tasks (id uuid primary key, tenant_id uuid not null, title text,
      assigned_to text, user_id uuid, status text default 'open', created_at timestamptz default now());
    create table public.task_decisions (id uuid primary key, tenant_id uuid not null, created_by uuid,
      status text default 'open', visible_to_all boolean default false);
    create table public.field_permissions (role public.app_role not null, tenant_id uuid, table_name text,
      column_name text, can_read boolean, can_write boolean, read_mode text);
    create table public.user_navigation_visits (user_id uuid, navigation_context text, last_visited_at timestamptz);
    create unique index idx_user_navigation_visits_unique on public.user_navigation_visits(user_id,navigation_context);
    create table public.task_decision_participants (id uuid, decision_id uuid, user_id uuid, invited_at timestamptz default now());
    create table public.task_decision_responses (decision_id uuid not null, participant_id uuid not null, created_at timestamptz default now());
    create table public.task_decision_attachments (decision_id uuid, file_path text);
    create table storage.objects (bucket_id text, name text);
    alter table storage.objects enable row level security;
    grant all on storage.objects to authenticated;
    create policy "Decision members read attachments of accessible decisions" on storage.objects for select using (true);
    create policy "Authenticated users can upload decision attachments" on storage.objects for insert with check (true);
    create policy "Users can update their own decision attachments" on storage.objects for update using (true);
    create policy "Users can delete their own decision attachments" on storage.objects for delete using (true);
    create table public.meetings (id uuid, tenant_id uuid, user_id uuid, created_at timestamptz default now(), status text default 'open');
    create table public.meeting_participants (meeting_id uuid, user_id uuid, created_at timestamptz default now());
    create table public.case_files (tenant_id uuid, user_id uuid, created_at timestamptz default now());
    create table public.case_items (tenant_id uuid, user_id uuid, created_at timestamptz default now(), updated_at timestamptz);
    create table public.event_plannings (id uuid, tenant_id uuid, user_id uuid, created_at timestamptz default now());
    create table public.event_planning_collaborators (event_planning_id uuid, user_id uuid, created_at timestamptz default now());
    create table public.notifications (tenant_id uuid, user_id uuid, is_read boolean default false, navigation_context text, created_at timestamptz default now());
    create table public.appointment_feedback (tenant_id uuid, feedback_status text default 'completed', completed_at timestamptz default now());
    create table public.contacts (id uuid, tenant_id uuid, email text);
    create table public.profiles (id uuid, tenant_id uuid, user_id uuid, display_name text, badge_color text, avatar_url text);
    create table public.letters (id uuid, tenant_id uuid, user_id uuid, content text);
    create table public.bulk_action_audit (tenant_id uuid, actor_id uuid);
    create table public.tenant_collaborations (tenant_a_id uuid not null, tenant_b_id uuid not null);
    create table public.audit_log_entries (tenant_id uuid, user_id uuid, action text, payload jsonb);
    alter table public.task_decisions enable row level security;
    create policy task_decisions_insert_policy on public.task_decisions for insert with check (created_by = auth.uid());
    ${['is_superadmin', 'is_tenant_action_allowed', 'get_my_work_new_counts', 'get_unread_notification_counts', 'user_belongs_to_tenant',
      'field_row_visible', 'field_read_rule', 'enforce_configured_field_writes', 'read_secured_contacts'].map(originalFunction).join('\n')}
    create function public.is_admin_of(employee uuid) returns boolean language sql as $$ select false $$;
    alter table public.tenants enable row level security;
    alter table public.user_tenant_memberships enable row level security;
    alter table public.action_permissions enable row level security;
    alter table public.user_roles enable row level security;
    alter table public.tasks enable row level security;
    alter table public.profiles enable row level security;
    alter table public.contacts enable row level security;
    alter table public.letters enable row level security;
    alter table public.case_files enable row level security;
    alter table public.case_items enable row level security;
    alter table public.bulk_action_audit enable row level security;
    alter table public.user_navigation_visits enable row level security;
    alter table public.task_decision_participants enable row level security;
    alter table public.task_decision_responses enable row level security;
    alter table public.task_decision_attachments enable row level security;
    create policy fixture_participants on public.task_decision_participants for select using (true);
    create policy fixture_responses on public.task_decision_responses for select using (true);
    create policy fixture_attachments on public.task_decision_attachments using (true) with check (true);
    alter table public.tenant_collaborations enable row level security;
    ${['Superadmin can view all profiles', 'Users can insert their own profile', 'Users can update their own profile',
      'configured_contact_reads', 'Tenant admins can manage collaborations',
      'Users can view collaborations for their tenant'].map(originalPolicy).join('\n')}
    create policy fixture_contacts on public.contacts using (true) with check (true);
    create trigger enforce_configured_field_writes before update on public.contacts
      for each row execute function public.enforce_configured_field_writes();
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
        ${table === 'profiles' ? 'for select using (true)'
          : clause === 'using' ? 'using (true)' : 'for insert with check (true)'}`);
    }
  }
  await db.exec('create table public.annual_tasks (id uuid, tenant_id uuid)');
  await query("insert into public.tenants (id,tenant_type) values ($1,'buero'), ($2,'buero')", [officeA, officeB]);
  await query('insert into public.superadmin_users values ($1)', [platform]);
  await query(membership, [managing, officeA, 'praktikant']);
  await query(membership, [advising, officeB, 'abgeordneter']);
  await query('insert into public.user_roles values ($1,$2),($3,$2)', [managing, 'abgeordneter', advising]);
  await db.exec(await sql('20261204000100_fraktion_role_values.sql'));
  await db.exec(await sql('20261204000200_scoped_tenant_roles.sql'));
  await db.exec(`
    ${originalPolicy('Users can view tenants they belong to')}
    ${originalPolicy('Users can manage their own navigation visits')}
    ${originalPolicy('bulk_audit_select')}
    create policy fixture_decisions on public.task_decisions for select using (public.is_tenant_member(tenant_id, auth.uid()));
  `);
  await db.exec(legacy);
  await query("insert into public.tasks (id,tenant_id,title,user_id) values ($1,$2,'Büroobjekt',$3),($4,$5,'Büro B',$3)",
    [uuid(31), officeA, advising, uuid(35), officeB]);
  await query("insert into public.appointment_feedback (tenant_id) values ($1),($2),($2)", [officeA, officeB]);
  await query('insert into public.profiles (id,tenant_id,user_id) values ($1,$2,$3)', [uuid(34), officeB, advising]);
  await query('insert into public.profiles (id,tenant_id,user_id) values ($1,$2,$3)', [uuid(36), officeA, managing]);
  await query(membership, [advising, officeA, 'mitarbeiter']);
  await query("insert into public.contacts values ($1,$2,'kontakt@example.org')", [uuid(38), officeA]);
  await query("insert into public.field_permissions values ('praktikant',$1,'contacts','email',false,false,'mask')", [officeA]);

  const legacyCounts = (actor) => scalar('select public.get_my_work_new_counts($1,array[\'mywork_tasks\'])', [actor]);
  const counts = (actor, scope, contexts = null) =>
    scalar('select public.get_my_work_new_counts($1,$2,$3)', [actor, scope, contexts]);
  const visibleProfile = (subject) => query('select user_id from public.profiles where user_id=$1', [subject]);
  const provision = (settings) => scalar("select public.provision_fraktion_tenant('Fraktion',null,'{}',$1::jsonb)", [JSON.stringify(settings)]);

  // Establish the effective pre-fix behavior on the shipped definitions.
  await as(managing);
  assert.deepEqual(await legacyCounts(advising), { tasks: 2 });
  assert.deepEqual(await visibleProfile(advising), [{ user_id: advising }]);
  assert.equal((await scalar('select public.get_user_tenant_ids($1)', [advising])).length, 2);
  await as(platform);
  assert.deepEqual(await visibleProfile(advising), [{ user_id: advising }]);
  assert.equal(await action(platform, officeA, 'contact.delete'), true);

  await db.exec('reset role');
  await db.exec(audit);

  await as(platform);
  await reject(provision([{ setting_key: 'app_name', setting_value: 'Fraktion' }]), '42501');
  assert.equal(await action(platform, officeA, 'contact.delete'), false);
  assert.deepEqual(await visibleProfile(advising), []);
  assert.equal(await scalar("select public.field_row_visible($1,'contacts')", [officeA]), false);
  assert.deepEqual(await query('select * from public.read_secured_contacts($1,null)', [officeA]), []);

  await as(null, 'service_role');
  assert.equal((await scalar('select public.get_user_tenant_ids($1)', [advising])).length, 2);
  await reject(provision([{}]), '23502');
  assert.equal(await scalar("select count(*) from public.tenants where tenant_type='fraktion'"), 0);
  const factionSettings = [{ setting_key: 'app_name', setting_value: 'Fraktion' }];
  const provisioned = await provision(factionSettings);
  assert.equal(await scalar('select setting_value from public.app_settings where tenant_id=$1', [provisioned]), 'Fraktion');
  assert.equal(await scalar('select count(*) from public.action_permissions where tenant_id=$1', [provisioned]), 3);
  await reject(provision(factionSettings), '23505');
  await query('delete from public.app_settings where tenant_id=$1', [provisioned]);
  await query('delete from public.action_permissions where tenant_id=$1', [provisioned]);
  await query('delete from public.tenants where id=$1', [provisioned]);
  await query("insert into public.tenants (id,tenant_type) values ($1,'fraktion')", [faction]);
  await query("insert into public.tasks (id,tenant_id,title) values ($1,$2,'Fraktionsobjekt')", [uuid(30), faction]);
  await query(membership, [platform, officeA, 'praktikant']);
  await query("insert into public.action_permissions values ($1,'contact.delete',array['bueroleitung']::public.app_role[])", [officeA]);
  await query("insert into public.action_permissions values ($1,'tasks.create',array['bueroleitung']::public.app_role[])", [officeA]);

  await as(platform);
  assert.equal(await action(platform, officeA, 'contact.delete'), false);
  assert.deepEqual(await query('select email from public.read_secured_contacts($1,null)', [officeA]), [{ email: null }]);
  await as(null, 'service_role');
  await query("update public.field_permissions set can_read=true where tenant_id=$1 and column_name='email'", [officeA]);
  await as(platform);
  await reject(query("update public.contacts set email='masked@example.org' where id=$1", [uuid(38)]), '42501');

  await as(advising);
  const collaboration = 'insert into public.tenant_collaborations values ($1,$2)';
  await query(collaboration, [officeB, officeA]);
  await reject(query(collaboration, [officeB, faction]), '42501');
  await reject(query(collaboration, [officeB, officeB]), '42501');
  await reject(query('update public.tenant_collaborations set tenant_b_id=$1 where tenant_a_id=$2', [faction, officeB]), '42501');
  assert.deepEqual(await visibleProfile(managing), [{ user_id: managing }]);
  assert.deepEqual(await visibleProfile(advising), [{ user_id: advising }]);
  await reject(query('update public.profiles set tenant_id=$1 where user_id=$2', [officeA, advising]), '42501');
  await reject(legacyCounts(advising), '42501');
  assert.deepEqual(await counts(advising, officeA, ['mywork_tasks']), { tasks: 1 });
  assert.deepEqual(await counts(advising, officeA, ['mywork_feedbackfeed']), { feedbackFeed: 1 });
  assert.deepEqual(await counts(advising, officeB), {
    tasks: 1, decisions: 0, jourFixe: 0, caseFiles: 0, caseItems: 0, plannings: 0, team: 0, feedbackFeed: 2,
  });
  await reject(counts(advising, faction), '42501');
  await reject(counts(advising, null), '42501');
  await as(managing);
  assert.deepEqual(await visibleProfile(advising), []);
  assert.deepEqual(await scalar('select public.get_user_tenant_ids($1)', [managing]), [officeA]);
  assert.equal(await scalar('select public.get_user_tenant_ids($1)', [advising]), null);
  await reject(legacyCounts(advising), '42501');
  assert.deepEqual(await legacyCounts(managing), { tasks: 0 });
  await reject(counts(managing, officeB), '42501');
  assert.equal(await action(managing, officeA, 'buero.unbekannt'), false);
  await as(outsider);
  await reject(query('insert into public.profiles (id,tenant_id,user_id) values ($1,$2,$3)', [uuid(39), officeA, outsider]), '42501');

  await as(null, 'service_role');
  await query('delete from public.user_tenant_memberships where user_id=$1 and tenant_id=$2', [platform, officeA]);
  await query('update public.user_tenant_memberships set is_active=false where user_id=$1 and tenant_id=$2', [advising, officeA]);
  await query(collaboration, [officeB, faction]);
  await as(advising);
  assert.deepEqual(await query('select tenant_b_id from public.tenant_collaborations'), [{ tenant_b_id: officeA }]);
  await reject(counts(advising, officeA), '42501');
  assert.deepEqual(await visibleProfile(managing), []);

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
  // Fraktionsweiter Fachvermerk: eigene Tabelle, eine Zeile je Fraktion und
  // dauerhafter Norm, Lesen für verknüpfte Büros, Schreiben nur für den
  // parlamentarischen Berater.
  await db.exec('reset role');
  await db.exec(`
    create table public.legal_acts (
      id uuid primary key,
      title text not null
    );
    create table public.legal_provisions (
      id uuid not null,
      act_id uuid not null references public.legal_acts(id) on delete cascade,
      primary key (act_id, id)
    );
    create or replace function public.update_updated_at_column()
    returns trigger language plpgsql as $$
    begin
      new.updated_at = now();
      return new;
    end
    $$;
    create table public.fraktion_buero_links (
      id uuid primary key default gen_random_uuid(),
      fraktion_tenant_id uuid not null references public.tenants(id),
      buero_tenant_id uuid not null references public.tenants(id),
      valid_from timestamptz not null default statement_timestamp(),
      valid_until timestamptz
    );
    create view public.fraktion_buero_aktive_links as
    select link.*
    from public.fraktion_buero_links link
    join public.tenants fraktion on fraktion.id = link.fraktion_tenant_id
    join public.tenants buero on buero.id = link.buero_tenant_id
    where fraktion.is_active and buero.is_active
      and tstzrange(link.valid_from, link.valid_until, '[)') @> statement_timestamp();
  `);
  await db.exec(await sql('20261204000600_law_fraktion_notes.sql'));
  await db.exec(await sql('20261204010200_law_fraktion_note_polling.sql'));

  const factionAct = uuid(41);
  const factionProvision = uuid(42);
  await query('update public.tenants set name=$2 where id=$1', [faction, 'Testfraktion']);
  await query('update public.profiles set display_name=$2 where user_id=$1', [advising, 'Beraterin Beispiel']);
  await query(
    'insert into public.fraktion_buero_links (fraktion_tenant_id, buero_tenant_id) values ($1,$2),($1,$3)',
    [faction, officeA, officeB],
  );
  await query('insert into public.legal_acts (id,title) values ($1,$2)', [factionAct, 'Fraktionsgesetz']);
  await query('insert into public.legal_provisions (id,act_id) values ($1,$2)', [factionProvision, factionAct]);
  assert.equal(
    await scalar("select public.fraktion_action_roles('fraktion.law-note.write')::text"),
    '{parlamentarischer_berater}',
  );
  assert.equal(
    await scalar(
      "select count(*) from public.action_permissions where tenant_id=$1 and action_key='fraktion.law-note.write' and allowed_roles=array['parlamentarischer_berater']::public.app_role[]",
      [faction],
    ),
    1,
  );

  const factionPage = async (tenant) =>
    (await query(
      'select public.law_fraktion_note_get($1,$2,$3) as page',
      [tenant, factionAct, factionProvision],
    ))[0].page;
  const factionContext = async (tenant) =>
    (await query(
      'select public.law_fraktion_note_context($1) as context',
      [tenant],
    ))[0].context;
  const saveFactionNote = (tenant, body, revision = null) =>
    query(
      'select public.law_fraktion_note_save($1,$2,$3,$4,$5) as note',
      [tenant, factionAct, factionProvision, body, revision],
    );

  await as(advising);
  const emptyNote = await factionPage(officeB);
  assert.equal(emptyNote.faction_id, faction);
  assert.equal(emptyNote.faction_name, 'Testfraktion');
  assert.equal(emptyNote.can_write, true);
  assert.equal(emptyNote.note, null);
  const advisingContext = await factionContext(officeB);
  assert.equal(advisingContext.faction_id, faction);
  assert.equal(advisingContext.faction_name, 'Testfraktion');
  assert.equal(advisingContext.can_write, true);
  assert.equal(advisingContext.note, undefined);

  const body =
    'Achtung: § 8 Abs. 2 wird im kommenden Haushaltsbegleitgesetz geändert; ' +
    'Streitpunkt: Kita-Finanzierung; Fraktionslinie: Ablehnung der Deckelung.';
  const created = (await saveFactionNote(officeB, body))[0].note;
  assert.equal(created.body, body);
  assert.equal(created.revision, 1);
  assert.equal(created.faction_id, faction);

  const visibleInOfficeB = await factionPage(officeB);
  assert.equal(visibleInOfficeB.note.body, body);
  assert.equal(visibleInOfficeB.note.author_name, 'Beraterin Beispiel');

  await as(managing);
  const visibleInOfficeA = await factionPage(officeA);
  assert.equal(visibleInOfficeA.note.body, body);
  assert.equal(visibleInOfficeA.can_write, false);
  const managingContext = await factionContext(officeA);
  assert.equal(managingContext.faction_id, faction);
  assert.equal(managingContext.can_write, false);
  await reject(
    saveFactionNote(officeA, 'Nicht erlaubte Änderung'),
    '42501',
    'Nur parlamentarische Berater dürfen den Fraktionsvermerk ändern',
  );

  await as(secretary);
  const visibleInFaction = await factionPage(faction);
  assert.equal(visibleInFaction.note.body, body);
  assert.equal(visibleInFaction.can_write, false);

  await as(outsider);
  await reject(
    factionPage(faction),
    '42501',
    'Ohne Fraktionsmitgliedschaft ist der Fachvermerk nicht lesbar',
  );
  await reject(
    factionContext(officeA),
    '42501',
    'Ohne Mitgliedschaft ist auch der leichte Kontext nicht lesbar',
  );

  await as(advising);
  await reject(
    saveFactionNote(officeB, 'Veraltete Änderung', 99),
    '40001',
    'Veraltete Revision wird abgelehnt',
  );
  const updated = (await saveFactionNote(officeB, 'Aktualisierte Fraktionslinie.', 1))[0].note;
  assert.equal(updated.revision, 2);
  assert.equal(updated.body, 'Aktualisierte Fraktionslinie.');
    await db.exec('reset role');
  assert.equal(
    await scalar('select count(*) from public.law_fraktion_notes where fraktion_tenant_id=$1', [faction]),
    1,
    'Pro Fraktion und Norm existiert genau ein offizieller Vermerk',
  );
  await as(advising);
  await reject(saveFactionNote(officeB, ''),
    '22023',
    'Leerer Fraktionsvermerk wird abgelehnt',
  );
  await reject(
    query('select public.law_fraktion_note_get($1,$2,$3)', [officeB, factionAct, uuid(99)]),
    '22023',
    'Fremde Norm wird abgelehnt',
  );
  await reject(
    query(
      `insert into public.law_fraktion_notes
         (fraktion_tenant_id, act_id, provision_id, body, created_by, updated_by)
       values ($1,$2,$3,'Direkt',$4,$4)`,
      [faction, factionAct, factionProvision, advising],
    ),
    '42501',
    'Direkter INSERT bleibt gesperrt',
  );

  // Eine beendete Büro-Verknüpfung entfernt die Lesbarkeit, ohne den Vermerk
  // zu löschen; nach Wiederherstellung ist er erneut sichtbar.
  await db.exec('reset role');
  await query(
    'update public.fraktion_buero_links set valid_until=statement_timestamp() where buero_tenant_id=$1',
    [officeA],
  );
  await as(managing);
  const withoutLink = await factionPage(officeA);
  assert.equal(withoutLink.faction_id, null);
  assert.equal(withoutLink.note, null);
  const contextWithoutLink = await factionContext(officeA);
  assert.equal(contextWithoutLink.faction_id, null);
  assert.equal(contextWithoutLink.can_write, false);
  await db.exec('reset role');
  await query(
    'update public.fraktion_buero_links set valid_until=null where buero_tenant_id=$1',
    [officeA],
  );

  await as(managing);
  await reject(
    query('select public.law_fraktion_note_delete($1,$2,$3)', [officeA, factionAct, factionProvision]),
    '42501',
    'Nur parlamentarische Berater dürfen den Fraktionsvermerk entfernen',
  );
  await as(advising);
  assert.equal(
    (await query('select public.law_fraktion_note_delete($1,$2,$3) as ok', [officeB, factionAct, factionProvision]))[0].ok,
    true,
  );
  await db.exec('reset role');
  assert.equal(
    await scalar('select count(*) from public.law_fraktion_notes where fraktion_tenant_id=$1', [faction]),
    0,
  );

  await as(null, 'service_role');
  await query('update public.tenants set is_active=false where id=$1', [faction]);
  await as(managing);
  assert.equal(await action(managing, faction, 'fraktion.workspace.read'), false);
  assert.equal(await scalar('select public.get_current_tenant_role($1)', [faction]), null);
  assert.equal(await scalar('select public.get_current_tenant_role($1)', [officeA]), 'praktikant');
  await as(null, 'anon');
  await reject(setRole(faction, member, 'fraktionsmitglied'), '42501');

  await db.exec('reset role');
  await query('update public.user_tenant_memberships set is_active=true where user_id=$1 and tenant_id=$2', [advising, officeA]);
  await query('insert into public.user_navigation_visits (user_id,navigation_context,last_visited_at) values ($1,$3,now()),($2,$3,now())',
    [managing, advising, 'mywork_tasks']);
  await query('update public.profiles set display_name=$1 where user_id=$2', ['Name in B', advising]);
  await query('insert into public.bulk_action_audit values ($1,$2)', [officeA, managing]);
  await query('insert into public.task_decisions (id,tenant_id,created_by) values ($1,$2,$3)', [uuid(55), officeB, advising]);
  await query('insert into public.task_decision_participants (id,decision_id,user_id) values ($1,$2,$3)', [uuid(56), uuid(55), advising]);
  await query('insert into public.task_decision_responses (participant_id,decision_id) values ($1,$2),($1,$3)',
    [uuid(56), uuid(55), uuid(33)]);
  const uploaded = advising + '/linked-synthetic.pdf';
  const draft = advising + '/staging-synthetic.pdf';
  await query("insert into storage.objects values ('decision-attachments',$1),('decision-attachments',$2)", [uploaded, draft]);
  await query('insert into public.task_decision_attachments values ($1,$2)', [uuid(55), uploaded]);
  await db.exec(officeContext);
  await db.exec(lawSelectionTaskPermission);
  await as(managing);
  assert.equal(
    await action(managing, officeA, 'tasks.create'),
    false,
    'Eine ausdrücklich eingeschränkte tasks.create-Regel bleibt nach der Migration erhalten',
  );
  await as(advising);
  assert.equal(
    await action(advising, officeB, 'tasks.create'),
    true,
    'Büro-Abgeordneter erhält die Standardfreigabe für Aufgaben aus einer Gesetzesmarkierung',
  );
  const freshOffice = uuid(85);
  await db.exec('reset role');
  await query("insert into public.tenants (id,tenant_type) values ($1,'buero')", [freshOffice]);
  assert.equal(
    await scalar("select count(*) from public.action_permissions where tenant_id=$1 and action_key='tasks.create'", [freshOffice]),
    1,
    'Neu angelegte Büros erhalten tasks.create über den Seed-Trigger',
  );
  await db.exec('reset role');
  assert.equal(await scalar('select tenant_id from public.user_navigation_visits where user_id=$1', [managing]), officeA);
  assert.equal(await scalar('select tenant_id from public.user_navigation_visits where user_id=$1', [advising]), null);
  await as(advising);
  const request = async (tenantId, path = '/tasks') => {
    await scalar("select set_config('request.method', 'GET', false)");
    await scalar("select set_config('request.path', $1, false)", [path]);
    await scalar("select set_config('request.headers', $1, false)", [JSON.stringify(tenantId ? { 'x-tenant-id': tenantId } : {})]);
  };
  await request(officeA);
  assert.deepEqual(await query('select title from public.tasks where tenant_id=$1', [officeB]), []);
  await reject(query('insert into public.tasks (id,tenant_id,title) values ($1,$2,$3)', [uuid(57), officeB, 'fremd']), '42501');
  assert.deepEqual(await query('select * from public.task_decision_responses'), []);
  assert.deepEqual(await query('select * from public.task_decision_attachments'), []);
  assert.deepEqual(await query('delete from public.task_decision_attachments where decision_id=$1 returning file_path', [uuid(55)]), []);
  assert.equal(await scalar('select public.can_access_decision($1,$2)', [uuid(55), advising]), false);
  assert.deepEqual(await query('select display_name from public.list_office_profiles($1,array[$2::uuid])', [officeA, advising]),
    [{ display_name: 'Name in B' }]);
  await reject(query('select * from public.list_office_profiles($1)', [officeB]), '42501');
  await request(officeA, '/rpc/has_active_tenant_role');
  assert.equal(await scalar("select public.has_active_tenant_role($1,$2,array['praktikant'])", [managing, officeA]), false);
  assert.equal(await scalar("select public.has_active_tenant_role($1,$2,array['mitarbeiter'])", [advising, officeA]), true);
  await request(officeA, '/rpc/has_role');
  assert.equal(await scalar("select public.has_role($1,'praktikant')", [managing]), false);
  await as(managing);
  assert.equal(await scalar("select public.has_role($1,'praktikant')", [managing]), true);
  await as(advising);
  assert.equal(await action(advising, officeB, 'tenant.invite_user'), false);
  await query("insert into public.user_navigation_visits (tenant_id,user_id,navigation_context,last_visited_at) values ($1,$2,'mywork_tasks',now())", [officeA, advising]);
  await reject(query("insert into public.user_navigation_visits (tenant_id,user_id,navigation_context,last_visited_at) values ($1,$2,'mywork_tasks',now())", [officeB, advising]), '42501');
  assert.deepEqual(await counts(advising, officeA, ['mywork_tasks']), { tasks: 0 });
  await request(officeB);
  assert.deepEqual(await counts(advising, officeB, ['mywork_tasks']), { tasks: 1 });
  assert.equal((await query('select * from public.task_decision_responses')).length, 1);
  assert.deepEqual(await query('select file_path from public.task_decision_attachments'), [{ file_path: uploaded }]);
  assert.equal(await scalar('select public.can_access_decision($1,$2)', [uuid(55), advising]), true);
  assert.equal((await query('select name from storage.objects where name=$1', [uploaded])).length, 1);
  await request(null);
  assert.deepEqual(await query('select title from public.tasks'), []);
  await as(platform);
  await request(officeA);
  assert.deepEqual(await query('select * from public.bulk_action_audit'), []);
  await as(null, 'service_role');
  await query("delete from public.action_permissions where tenant_id=$1 and action_key='tenant.invite_user'", [officeA]);
  await as(advising);
  await request(officeA);
  assert.equal(await action(advising, officeA, 'tenant.invite_user'), false);

  await db.exec('reset role');
  await db.exec(await sql('20261204001400_scope_law_fraktion_notes.sql'));
  await query('update public.tenants set is_active=true where id=$1', [faction]);
  await query(membership, [outsider, officeA, 'mitarbeiter']);
  await query('insert into public.tasks (id,tenant_id,title) values ($1,$2,$3)', [uuid(84), faction, 'Fraktionsintern']);
  await as(advising);
  await request(officeB);
  await saveFactionNote(officeB, 'Vermerk im bestätigten Anfragekontext');
  await reject(factionPage(officeA), '42501');
  await reject(factionPage(faction), '42501');
  await reject(saveFactionNote(officeA, 'Falscher Anfragekontext'), '42501');
  await request(faction);
  assert.equal(
    await action(advising, faction, 'tasks.create'),
    false,
    'Fraktionsmandanten erhalten keine Büro-Aufgabenaktion',
  );
  assert.equal((await factionPage(faction)).note.author_name, 'Name in B');
  assert.equal(Object.hasOwn((await factionPage(faction)).note, 'created_by'), false);
  await as(outsider);
  await request(officeA);
  assert.equal((await factionPage(officeA)).note.body, 'Vermerk im bestätigten Anfragekontext');
  await reject(query('select * from public.law_fraktion_notes'), '42501');
  assert.equal(await scalar('select public.get_current_tenant_role($1)', [faction]), null);
  assert.equal(await action(outsider, faction, 'fraktion.workspace.read'), false);
  assert.deepEqual(await query('select title from public.tasks where tenant_id=$1', [faction]), []);
  await request(faction);
  assert.deepEqual(await query('select title from public.tasks where tenant_id=$1', [faction]), []);
  await as(platform);
  await request(officeA);
  await reject(factionPage(officeA), '42501');
  await db.exec('reset role');
  await query('update public.fraktion_buero_links set valid_until=statement_timestamp() where buero_tenant_id=$1', [officeA]);
  await as(outsider);
  await request(officeA);
  assert.equal((await factionPage(officeA)).note, null);
  await db.exec('reset role');
  await db.exec(`
    alter table public.app_settings enable row level security;
    ${originalPolicy("Superadmin can manage global settings")}
  `);
  await db.exec(await sql('20261204001500_scope_platform_app_settings.sql'));
  await query("insert into public.app_settings values ($1,'app_name','Name'),($1,'private_office_setting','Intern'),(null,'platform_setting','Plattform')", [officeA]);
  await as(platform);
  assert.deepEqual(await query('select setting_key from public.app_settings order by setting_key'), [
    { setting_key: 'app_name' }, { setting_key: 'platform_setting' },
  ]);
  assert.equal(await scalar("update public.app_settings set setting_value='Neuer Name' where tenant_id=$1 and setting_key='app_name' returning setting_value", [officeA]), 'Neuer Name');
  assert.deepEqual(await query("update public.app_settings set setting_value='Fremd' where tenant_id=$1 and setting_key='private_office_setting' returning setting_value", [officeA]), []);
  await reject(query("insert into public.app_settings values ($1,'private_setting','Fremd')", [officeB]), '42501');
  await db.exec('reset role');
  await db.exec(retryableProvisioning);
  await as(advising);
  const keyedProvision = (key, input, batches = null, actor = platform) => scalar(
    'select public.provision_tenant_request($1,$2,$3::jsonb,$4::jsonb)',
    [key, actor, JSON.stringify(input), batches === null ? null : JSON.stringify(batches)]);
  const input = { name: 'Wiederaufnehmbares Büro', tenant_type: 'buero' };
  await reject(keyedProvision(uuid(80), input), '42501');
  await as(null, 'service_role');
  assert.equal(await keyedProvision(uuid(80), input), null);
  const stagedSettings = { table: 'app_settings', rows: [{ setting_key: 'app_name', setting_value: 'Test' }] };
  await reject(keyedProvision(uuid(80), input, [stagedSettings, { table: 'app_settings', rows: [{}] }]), '23502');
  assert.equal(await scalar('select count(*) from public.tenants where id=$1', [uuid(80)]), 0);
  assert.equal(await scalar('select count(*) from public.app_settings where tenant_id=$1', [uuid(80)]), 0);
  const firstProvision = await keyedProvision(uuid(80), input, [stagedSettings]);
  assert.deepEqual(firstProvision, { tenant_id: uuid(80), seed_counts: { app_settings: 1 }, replayed: false });
  assert.deepEqual(await keyedProvision(uuid(80), input), { ...firstProvision, replayed: true });
  assert.deepEqual(await keyedProvision(uuid(80), input, [stagedSettings, stagedSettings]), { ...firstProvision, replayed: true });
  assert.equal(await scalar('select count(*) from public.app_settings where tenant_id=$1', [uuid(80)]), 1);
  await reject(keyedProvision(uuid(80), { ...input, name: 'Geänderte Eingabe' }), '22023');
  await reject(keyedProvision(uuid(81), input, [stagedSettings], outsider), '22023');
  await reject(keyedProvision(uuid(81), input, [{ table: 'profiles', rows: [{ user_id: outsider }] }]), '22023');
  await query('update public.user_tenant_memberships set is_active=false where user_id=$1 and tenant_id=$2', [advising, officeB]);
  await as(advising);
  await scalar("select set_config('request.method', '', false)");
  assert.deepEqual(await query('select name from storage.objects order by name'), [{ name: draft }]);
  assert.deepEqual(await query('delete from storage.objects where name=$1 returning name', [uploaded]), []);
  console.log('Fraktionsrollen, Fraktions-Fachvermerke, Büro-Request-Kontext, Profilprojektion, Besuchszeiten und Provisionierungs-Wiederanlauf geprüft.');
} catch (error) {
  console.error(error.stack, error.code);
  process.exitCode = 1;
} finally {
  await db.close();
}
