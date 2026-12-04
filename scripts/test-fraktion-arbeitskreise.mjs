// Isolierter PGlite-Test der Fraktionsarbeitskreise.
//
// Der Test spielt die echte Migration gegen ein minimales PostgreSQL-Schema
// und prüft die Servergrenzen: explizite Aktionen, Request-Kontext, aktive
// Fraktionsmitgliedschaft, genau einen Vorsitz, Themen/Sprecher und die
// Trennung zu anderen Mandanten.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '../tests/database/node_modules/@electric-sql/pglite/dist/index.js';

const db = new PGlite();
const migration = await readFile(
  new URL('../supabase/migrations/20261204004000_fraktion_arbeitskreise.sql', import.meta.url),
  'utf8',
);
const q = async (text, values = []) => (await db.query(text, values)).rows;
const scalar = async (text, values = []) => Object.values((await q(text, values))[0] ?? {})[0];
const uuid = (n) => '04000000-1000-4000-8000-' + String(n).padStart(12, '0');

const faction = uuid(1);
const otherFaction = uuid(2);
const manager = uuid(10);
const advisor = uuid(11);
const member = uuid(12);
const member2 = uuid(13);
const outsider = uuid(14);

async function as(user) {
  await db.exec('reset role');
  await scalar("select set_config('request.jwt.claim.sub',$1,false)", [user ?? '']);
  await scalar("select set_config('request.jwt.claim.role','authenticated',false)");
  await scalar("select set_config('request.headers','{}',false)");
  await scalar("select set_config('request.method','',false)");
  await db.exec('set role authenticated');
}

async function request(tenantId) {
  await scalar("select set_config('request.method','POST',false)");
  await scalar("select set_config('request.headers',$1,false)", [
    JSON.stringify(tenantId ? { 'x-tenant-id': tenantId } : {}),
  ]);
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

const overview = async (tenantId = faction) => {
  const value = await scalar('select public.fraktion_arbeitskreis_overview($1) as result', [tenantId]);
  return typeof value === 'string' ? JSON.parse(value) : value;
};

try {
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create role service_role nologin bypassrls;
    create schema auth;
    create schema private;
    grant usage on schema public, auth, private to authenticated, service_role;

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
      id uuid primary key, name text not null default 'Tenant',
      tenant_type public.tenant_type not null, is_active boolean not null default true
    );
    create table public.user_tenant_memberships (
      user_id uuid not null references auth.users(id),
      tenant_id uuid not null references public.tenants(id),
      role text not null, is_active boolean not null default true,
      primary key (user_id, tenant_id)
    );
    create table public.action_permissions (
      tenant_id uuid not null references public.tenants(id),
      action_key text not null,
      allowed_roles public.app_role[] not null,
      primary key (tenant_id, action_key)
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
  await db.exec(migration);

  await db.exec(`
    insert into auth.users (id) values
      ('${manager}'),('${advisor}'),('${member}'),('${member2}'),('${outsider}');
    insert into public.tenants (id,name,tenant_type) values
      ('${faction}','Fraktion Test','fraktion'),
      ('${otherFaction}','Fraktion Andere','fraktion');
    insert into public.user_tenant_memberships (user_id,tenant_id,role) values
      ('${manager}','${faction}','fraktionsgeschaeftsfuehrer'),
      ('${advisor}','${faction}','parlamentarischer_berater'),
      ('${member}','${faction}','fraktionsmitglied'),
      ('${member2}','${faction}','fraktionsmitglied'),
      ('${manager}','${otherFaction}','fraktionsgeschaeftsfuehrer');
  `);

  await as(manager);
  await request(faction);
  let data = await overview();
  assert.deepEqual(data.arbeitskreise, [], 'frische Fraktion hat keine Arbeitskreise');
  assert.equal(data.kandidaten.length, 4, 'nur aktive Mitglieder der Fraktion sind Kandidaten');

  const circleId = await scalar(
    'select public.fraktion_arbeitskreis_save($1,$2,$3)',
    [faction, 'Arbeitskreis Haushalt', 'Haushalt, Finanzen und Kommunalfinanzen'],
  );
  assert.ok(circleId, 'Arbeitskreis wird angelegt');

  const topicId = await scalar(
    'select public.fraktion_arbeitskreis_thema_save($1,$2,$3,$4)',
    [faction, circleId, 'Kommunaler Haushalt', 'Eckwerte und Prüfaufträge'],
  );
  assert.ok(topicId, 'Thema wird zugeordnet');

  await q('select public.fraktion_arbeitskreis_mitglied_set($1,$2,$3,$4,true)',
    [faction, circleId, manager, 'vorsitz']);
  await q('select public.fraktion_arbeitskreis_mitglied_set($1,$2,$3,$4,true)',
    [faction, circleId, member, 'mitglied']);
  await q('select public.fraktion_arbeitskreis_mitglied_set($1,$2,$3,$4,true)',
    [faction, circleId, advisor, 'parlamentarischer_berater']);
  await q('select public.fraktion_arbeitskreis_sprecher_set($1,$2,$3,$4)',
    [faction, circleId, topicId, member]);

  data = await overview();
  assert.equal(data.arbeitskreise.length, 1);
  assert.equal(data.arbeitskreise[0].themen[0].bezeichnung, 'Kommunaler Haushalt');
  assert.equal(data.arbeitskreise[0].mitglieder.find((entry) => entry.rolle === 'vorsitz').user_id, manager);
  assert.equal(data.arbeitskreise[0].mitglieder.filter((entry) => entry.rolle === 'mitglied').length, 1);
  assert.equal(data.arbeitskreise[0].sprecher[0].user_id, member);

  await rejects(
    q('select public.fraktion_arbeitskreis_mitglied_set($1,$2,$3,$4,true)',
      [faction, circleId, member2, 'vorsitz']),
    '23505',
    'ein zweiter Vorsitz wird abgelehnt',
  );
  await rejects(
    q('select public.fraktion_arbeitskreis_mitglied_set($1,$2,$3,$4,true)',
      [faction, circleId, outsider, 'mitglied']),
    '42501',
    'Nicht-Fraktionsmitglieder werden abgelehnt',
  );
  await rejects(
    q('select public.fraktion_arbeitskreis_sprecher_set($1,$2,$3,$4)',
      [faction, circleId, topicId, outsider]),
    '42501',
    'Sprecher müssen aktive Fraktionsmitglieder sein',
  );

  await as(member);
  await request(faction);
  data = await overview();
  assert.equal(data.arbeitskreise.length, 1, 'einfaches Mitglied darf lesen');
  await rejects(
    q('select public.fraktion_arbeitskreis_save($1,$2)', [faction, 'Unbefugter Kreis']),
    '42501',
    'einfaches Mitglied darf keine Arbeitskreise anlegen',
  );
  await rejects(
    q('select public.fraktion_arbeitskreis_thema_save($1,$2,$3)', [faction, circleId, 'Unbefugt']),
    '42501',
    'einfaches Mitglied darf keine Themen anlegen',
  );

  await as(manager);
  await request(otherFaction);
  await rejects(
    overview(faction),
    '42501',
    'falscher Request-Kontext wird abgelehnt',
  );
  await request(faction);
  await rejects(
    q('select public.fraktion_arbeitskreis_overview($1)', [otherFaction]),
    '42501',
    'fremde Fraktion wird nicht gelesen',
  );

  await as(outsider);
  await request(faction);
  await rejects(overview(), '42501', 'Person ohne Fraktionsmitgliedschaft wird abgelehnt');

  await as(manager);
  await request(faction);
  await rejects(
    q('insert into public.fraktion_arbeitskreise (tenant_id,name,created_by) values ($1,$2,$3)',
      [faction, 'Direkter Schreibzugriff', manager]),
    '42501',
    'direkter Tabellenzugriff bleibt gesperrt',
  );

  console.log('fraktion-arbeitskreise: alle Prüfungen bestanden');
} finally {
  await db.close();
}
