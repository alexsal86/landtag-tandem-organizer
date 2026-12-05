// Isolierter PGlite-Test der abgeleiteten Abgeordneten-Teilnahme.
//
// Geprüft wird die Migration 20261204010200: `abgeordneter` als Fraktionsrolle
// aus der Büro-Zuordnung, Lesen und persönliche Stimme, keine manuelle
// Vergabe, Ende der Mitgliedschaft mit der Zuordnung oder dem Büro.
//
// Der Lauf ist kein Sicherheitsabnahme- und kein Browserlauf: JWT, RLS und die
// echte Entscheidungsengine bleiben der Anwendungsprüfung vorbehalten.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '../tests/database/node_modules/@electric-sql/pglite/dist/index.js';

const db = new PGlite();
const migration = await readFile(
  new URL(
    '../supabase/migrations/20261204010200_fraktion_abgeordnete_teilnahme.sql',
    import.meta.url,
  ),
  'utf8',
);

const q = async (text, values = []) => (await db.query(text, values)).rows;
const scalar = async (text, values = []) => Object.values((await q(text, values))[0] ?? {})[0];
const uuid = (n) => '05020000-1000-4000-8000-' + String(n).padStart(12, '0');

const faction = uuid(1);
const office = uuid(2);
const secondOffice = uuid(3);
const deputy = uuid(10);
const otherDeputy = uuid(11);
const platform = uuid(12);
const manual = uuid(13);

async function as(user) {
  await db.exec('reset role');
  await scalar("select set_config('request.jwt.claim.sub',$1,false)", [user ?? '']);
  await scalar("select set_config('request.jwt.claim.role','authenticated',false)");
  await db.exec('set role authenticated');
}

async function rejects(promise, code, label) {
  let error;
  try {
    await promise;
  } catch (caught) {
    error = caught;
  }
  assert.ok(error, `${label}: erwartet ${code}, kein Fehler erhalten`);
  assert.equal(error.code, code, `${label}: erwartet ${code}, erhalten ${error.code}: ${error.message}`);
}

const rolesOf = async (action) =>
  JSON.parse(await scalar('select array_to_json(public.fraktion_action_roles($1))::text as roles', [action]));

const memberships = async (tenantId, userId) =>
  q(
    `select role, is_active from public.user_tenant_memberships
     where tenant_id=$1 and user_id=$2 order by role`,
    [tenantId, userId],
  );

const derived = async (tenantId, userId) =>
  scalar(
    `select count(*)::int from private.fraktion_abgeordnete_zuordnungen
     where tenant_id=$1 and user_id=$2`,
    [tenantId, userId],
  );

await db.exec(`
  create schema auth;
  create schema private;
  create role anon;
  create role authenticated;
  create role service_role bypassrls;
  grant usage on schema public, auth, private to anon, authenticated, service_role;
  create function auth.uid() returns uuid language sql stable as $$
    select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''),
      nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid
  $$;
  create type public.app_role as enum (
    'abgeordneter','bueroleitung','mitarbeiter','praktikant',
    'fraktionsgeschaeftsfuehrer','parlamentarischer_berater',
    'fraktionsverwaltung','fraktionsmitglied'
  );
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
  create table public.user_status (
    user_id uuid primary key,
    tenant_id uuid not null,
    status_type text,
    notifications_enabled boolean
  );
  create table public.user_roles (user_id uuid not null, role public.app_role not null);
  create table public.users (id uuid primary key);
  create table public.superadmin_users (user_id uuid primary key);
  create table public.audit_log_entries (
    id bigserial primary key,
    tenant_id uuid,
    user_id uuid,
    action text,
    payload jsonb
  );
  create table public.fraktion_buero_links (
    id uuid primary key default gen_random_uuid(),
    fraktion_tenant_id uuid not null references public.tenants(id),
    buero_tenant_id uuid not null references public.tenants(id),
    valid_from timestamptz not null default statement_timestamp(),
    valid_until timestamptz,
    created_at timestamptz not null default statement_timestamp()
  );
  create table private.fraktion_decision_release (
    tenant_id uuid primary key,
    approved_at timestamptz not null default now(),
    evidence text not null default 'Testfreigabe'
  );
  create function public.is_superadmin(_user_id uuid) returns boolean
  language sql stable security definer set search_path = pg_catalog as $$
    select exists (select 1 from public.superadmin_users s where s.user_id = _user_id)
  $$;
  create function public.active_tenant_role_internal(_user_id uuid, _tenant_id uuid)
  returns text language sql stable security definer set search_path = pg_catalog as $$
    select m.role from public.user_tenant_memberships m
    join public.tenants t on t.id = m.tenant_id
    where m.user_id = _user_id and m.tenant_id = _tenant_id and m.is_active and t.is_active
  $$;
  create table public.action_permissions (
    tenant_id uuid not null,
    action_key text not null,
    allowed_roles public.app_role[] not null,
    primary key (tenant_id, action_key)
  );
  create function public.is_tenant_action_allowed(_user_id uuid, _tenant_id uuid, _action_key text)
  returns boolean language sql stable security definer set search_path = pg_catalog as $$
    select exists (
      select 1 from public.user_tenant_memberships m
      join public.action_permissions p
        on p.tenant_id = m.tenant_id and p.action_key = _action_key
      where m.user_id = _user_id and m.tenant_id = _tenant_id and m.is_active
        and m.role::text = any(p.allowed_roles::text[])
    )
  $$;
  create function public.permission_action_decision(
    _user_id uuid, _tenant_id uuid, _action_key text, _simulate_role text default null
  ) returns jsonb language sql stable security definer set search_path = pg_catalog as $$
    select jsonb_build_object('allowed', coalesce(exists (
      select 1 from public.user_tenant_memberships m
      join public.action_permissions p
        on p.tenant_id = m.tenant_id and p.action_key = _action_key
      where m.user_id = _user_id and m.tenant_id = _tenant_id and m.is_active
        and m.role::text = any(p.allowed_roles::text[])
    ), false))
  $$;
`);

await db.exec(migration);

// Fraktion, Büro und Plattformkonto.
await q("insert into public.tenants (id,tenant_type,name) values ($1,'fraktion','Fraktion'),($2,'buero','Büro'),($3,'buero','Zweitbüro')", [faction, office, secondOffice]);
await q('insert into public.superadmin_users (user_id) values ($1)', [platform]);
await q('insert into public.users (id) values ($1),($2),($3),($4)', [platform, deputy, otherDeputy, manual]);
await q("insert into public.user_tenant_memberships (user_id,tenant_id,role) values ($1,$2,'abgeordneter')", [deputy, office]);
await q("insert into public.user_tenant_memberships (user_id,tenant_id,role) values ($1,$2,'abgeordneter')", [otherDeputy, office]);

// Obergenze der Aktionen: Lesen und Stimme inklusive, Arbeitsbereich nicht.
assert.deepEqual((await rolesOf('fraktion.decisions.read')).sort(), [
  'abgeordneter', 'fraktionsgeschaeftsfuehrer', 'fraktionsmitglied', 'fraktionsverwaltung', 'parlamentarischer_berater',
]);
assert.ok((await rolesOf('fraktion.decisions.vote')).includes('abgeordneter'));
assert.ok(!(await rolesOf('fraktion.workspace.read')).includes('abgeordneter'));
assert.ok(!(await rolesOf('fraktion.berater.read')).includes('abgeordneter'));
assert.deepEqual(await rolesOf('fraktion.members.manage'), ['fraktionsgeschaeftsfuehrer']);

// Die Zuordnung zieht die Abgeordneten des Büros nach.
const [link] = await q(
  'insert into public.fraktion_buero_links (fraktion_tenant_id,buero_tenant_id) values ($1,$2) returning id',
  [faction, office],
);
assert.deepEqual(await memberships(faction, deputy), [{ role: 'abgeordneter', is_active: true }]);
assert.deepEqual(await memberships(faction, otherDeputy), [{ role: 'abgeordneter', is_active: true }]);
assert.equal(await derived(faction, deputy), 1);
assert.equal(
  await scalar(
    `select count(*)::int from public.audit_log_entries
     where tenant_id=$1 and action='security.fraktion_abgeordneter_aufgenommen'`,
    [faction],
  ),
  2,
);
// Ein zweites Büro ohne Abgeordneten erzeugt keine Mitgliedschaft.
await q(
  'insert into public.fraktion_buero_links (fraktion_tenant_id,buero_tenant_id) values ($1,$2)',
  [faction, secondOffice],
);
assert.equal(
  await scalar('select count(*)::int from public.user_tenant_memberships where tenant_id=$1', [faction]),
  2,
);

// Die Rolle ist nicht von Hand vergebbar, auch nicht für die Plattform.
await as(platform);
await rejects(
  q('select public.set_fraktion_membership($1,$2,$3,$4)', [faction, otherDeputy, 'abgeordneter', true]),
  '22023',
  'set_fraktion_membership',
);
await rejects(
  q('select public.provision_fraktion_user($1,$2,$3,$4,$5)', [platform, uuid(20), faction, 'abgeordneter', 'Test']),
  '22023',
  'provision_fraktion_user',
);

// Eine bestehende manuelle Fraktionsrolle bleibt beim Zuordnungsende erhalten.
await db.exec('reset role');
await q("insert into public.user_tenant_memberships (user_id,tenant_id,role) values ($1,$2,'fraktionsmitglied')", [manual, faction]);
await q("insert into public.user_tenant_memberships (user_id,tenant_id,role) values ($1,$2,'mitarbeiter')", [manual, office]);
await q(
  'update public.fraktion_buero_links set valid_until=statement_timestamp() where id=$1',
  [link.id],
);
assert.deepEqual(await memberships(faction, deputy), [{ role: 'abgeordneter', is_active: false }]);
assert.deepEqual(await memberships(faction, manual), [{ role: 'fraktionsmitglied', is_active: true }]);
assert.equal(await derived(faction, deputy), 0);

// Eine neue Zuordnung reaktiviert die abgeleitete Mitgliedschaft.
await q(
  'insert into public.fraktion_buero_links (fraktion_tenant_id,buero_tenant_id) values ($1,$2)',
  [faction, office],
);
assert.deepEqual(await memberships(faction, deputy), [{ role: 'abgeordneter', is_active: true }]);

// Ein deaktiviertes Büro beendet die abgeleitete Mitgliedschaft.
await q('update public.tenants set is_active=false where id=$1', [office]);
assert.deepEqual(await memberships(faction, deputy), [{ role: 'abgeordneter', is_active: false }]);

// Eine Büromitgliedschaft ohne Konto in public.users (verwaister Nutzer) darf
// keine abgeleitete Mitgliedschaft und keinen Audit-Eintrag erzeugen; die
// Audit-Tabelle verlangt einen vorhandenen Nutzer.
const orphan = uuid(99);
await q("insert into public.user_tenant_memberships (user_id,tenant_id,role) values ($1,$2,'abgeordneter')", [orphan, office]);
await q('update public.tenants set is_active=true where id=$1', [office]);
await q(
  'insert into public.fraktion_buero_links (fraktion_tenant_id,buero_tenant_id) values ($1,$2)',
  [faction, office],
);
assert.equal(await derived(faction, orphan), 0);
assert.deepEqual(await memberships(faction, orphan), []);
assert.deepEqual(await memberships(faction, deputy), [{ role: 'abgeordneter', is_active: true }]);
assert.equal(
  await scalar(
    `select count(*)::int from public.audit_log_entries where user_id=$1`,
    [orphan],
  ),
  0,
);

await db.close();
console.log('Fraktion: Abgeordnete aus der Büro-Zuordnung geprüft.');
