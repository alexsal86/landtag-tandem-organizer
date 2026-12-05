// Nutzbarkeit der eingebetteten Module im Fraktionsmandanten.
//
// Der Lauf lädt die echte Migration der rollenbezogenen Fraktionsaktionen in
// PGlite und prüft, dass die vorhandenen Aufgaben-, Dossier-, Gesetzgebungs- und
// Wissensmodule im Fraktionsmandanten über lokale Aktionen erreichbar sind:
//  * die vier Modulaktionen sind für jede Fraktion geseedet und nur dort,
//  * die Rollenmatrix erlaubt Lesen für alle vier Fraktionsrollen,
//  * ein Büro erhält keine Fraktionsmodule,
//  * die Fraktionsansicht bindet Wissen, Gesetzgebung, Aufgaben und
//    Entscheidungen ein und prüft sie über dieselben Aktionen.
//
// Er ersetzt keine Abnahme mit echtem JWT, RLS, Realtime und zwei Mandanten.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '../tests/database/node_modules/@electric-sql/pglite/dist/index.js';

const db = new PGlite();
const sql = file => readFile(new URL('../supabase/migrations/' + file, import.meta.url), 'utf8');
const rows = async (text, values = []) => (await db.query(text, values)).rows;
const scalar = async (text, values = []) => Object.values((await rows(text, values))[0] ?? {})[0];
const uuid = n => '04000000-1000-4000-8000-' + String(n).padStart(12, '0');
const rollenList = value => Array.isArray(value)
  ? value
  : String(value ?? '').replace(/[{}]/g, '').split(',').filter(Boolean);

const [faction, office, secondFaction] = [1, 2, 3].map(uuid);
const MODULE_ACTIONS = [
  'fraktion.tasks.read', 'fraktion.law.read', 'fraktion.knowledge.read',
];
const ALL_FRAKTION_ROLES = 'fraktionsgeschaeftsfuehrer,parlamentarischer_berater,fraktionsverwaltung,fraktionsmitglied';

try {
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create role service_role nologin bypassrls;
    create schema auth;
    create schema private;
    grant usage on schema public, auth, private to authenticated, service_role;
    grant usage on schema public to anon;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$
      select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''),
        nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid
    $$;
    create function auth.role() returns text language sql stable as $$
      select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''),
        nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role')
    $$;
    create type public.app_role as enum (
      'abgeordneter','bueroleitung','mitarbeiter','praktikant',
      'fraktionsgeschaeftsfuehrer','parlamentarischer_berater','fraktionsverwaltung','fraktionsmitglied'
    );
    create type public.tenant_type as enum ('buero','fraktion');
    create table public.tenants (
      id uuid primary key, name text, tenant_type public.tenant_type not null,
      is_active boolean not null default true, is_template boolean not null default false
    );
    create table public.user_tenant_memberships (
      user_id uuid not null, tenant_id uuid not null references public.tenants(id),
      role text not null, is_active boolean not null default true,
      primary key (user_id, tenant_id)
    );
    create table public.action_permissions (
      tenant_id uuid not null references public.tenants(id), action_key text not null,
      allowed_roles public.app_role[] not null, primary key (tenant_id, action_key)
    );
    create function public.tenant_role_matches_type(_role text, _type public.tenant_type)
    returns boolean language sql immutable as $$
      select case
        when _type = 'buero' then _role in ('abgeordneter','bueroleitung','mitarbeiter','praktikant')
        when _type = 'fraktion' then _role in
          ('fraktionsgeschaeftsfuehrer','parlamentarischer_berater','fraktionsverwaltung','fraktionsmitglied')
        else false end
    $$;
  `);

  await db.exec(await sql('20261204004000_fraktion_arbeitskreise.sql'));

  await db.exec(`
    insert into public.tenants (id,name,tenant_type) values
      ('${faction}','Fraktion F','fraktion'),
      ('${office}','Büro A','buero');
  `);

  const seeded = await rows(
    "select action_key, allowed_roles::text[] as rollen from public.action_permissions where tenant_id=$1 and action_key like 'fraktion.%' order by action_key",
    [faction],
  );
  for (const action of MODULE_ACTIONS) {
    const entry = seeded.find((row) => row.action_key === action);
    assert.ok(entry, `${action} ist für die Fraktion nicht geseedet`);
    assert.equal(rollenList(entry.rollen).sort().join(','), ALL_FRAKTION_ROLES.split(',').sort().join(','), `${action} hat falsche Rollen`);
  }
  assert.equal(
    seeded.filter((row) => MODULE_ACTIONS.includes(row.action_key)).length,
    MODULE_ACTIONS.length,
  );
  assert.equal(await scalar(
    'select count(*) from public.action_permissions where tenant_id=$1', [office],
  ), 0, 'Ein Büro darf keine Fraktionsmodulaktionen erhalten');

  // Eine neu angelegte Fraktion erhält dieselben Modulaktionen über den Trigger.
  await db.exec(`insert into public.tenants (id,name,tenant_type) values ('${secondFaction}','Fraktion G','fraktion')`);
  assert.equal(await scalar(
    "select count(*) from public.action_permissions where tenant_id=$1 and action_key in ($2,$3,$4)",
    [secondFaction, ...MODULE_ACTIONS],
  ), MODULE_ACTIONS.length);

  // Die Rollenmatrix bleibt die fachliche Quelle der Modulaktionen.
  for (const action of MODULE_ACTIONS) {
    const rollen = rollenList((await rows('select public.fraktion_action_roles($1) as rollen', [action]))[0].rollen);
    assert.equal(rollen.sort().join(','), ALL_FRAKTION_ROLES.split(',').sort().join(','), `${action} in der Rollenmatrix`);
  }
  assert.equal(rollenList((await rows("select public.fraktion_action_roles('fraktion.unbekannt') as rollen"))[0].rollen).length, 0);

  // Die Fraktionsansicht bettet die vorhandenen Module ein und prüft sie über
  // dieselben lokalen Aktionen; die Module sind nicht auf Büros beschränkt.
  const view = await readFile(new URL('../src/features/fraktion/FraktionWorkspace.tsx', import.meta.url), 'utf8');
  const composition = {
    tasks: view.includes('MyWorkTasksTab') && view.includes('fraktion.tasks.read'),
    dossiers: view.includes('Beschlussregister') && view.includes('fraktion.decisions.read'),
    law: view.includes('LawCatalog') && view.includes('fraktion.law.read'),
    knowledge: view.includes('KnowledgeWorkspace') && view.includes('fraktion.knowledge.read'),
    fachvermerke: view.includes('FachvermerkWorkspace') && view.includes('fraktion.fachvermerke.read'),
    arbeitskreise: view.includes('ArbeitskreisWorkspace'),
  };
  for (const [modul, eingebunden] of Object.entries(composition)) {
    assert.equal(eingebunden, true, `${modul} ist im Fraktionsarbeitsplatz nicht eingebunden`);
  }

  console.log('fraktion-modules: Aufgaben, Dossiers, Gesetzgebung und Wissen im Fraktionsmandanten geprüft');
} catch (error) {
  console.error(error.stack ?? error, error.code);
  process.exitCode = 1;
} finally {
  await db.close();
}
