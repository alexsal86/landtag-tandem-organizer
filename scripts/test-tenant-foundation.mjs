import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '../tests/database/node_modules/@electric-sql/pglite/dist/index.js';
import { btree_gist } from '../tests/database/node_modules/@electric-sql/pglite/dist/contrib/btree_gist.js';

const migration = await readFile(new URL('../supabase/migrations/20261204000000_fraktion_tenant_foundation.sql', import.meta.url), 'utf8');
const baseline = await readFile(new URL('../supabase/migrations/20261130110000_live_schema_baseline.sql', import.meta.url), 'utf8');
const db = new PGlite({ extensions: { btree_gist } });
const rows = async (sql, params = []) => (await db.query(sql, params)).rows;
const uuid = (number) => `12345678-1000-4000-8000-${String(number).padStart(12, '0')}`;
const office = uuid(1);
const otherOffice = uuid(2);
const template = uuid(3);
const inactive = uuid(4);
const fraktion = uuid(5);
const platformAdmin = uuid(10);
const officeUser = uuid(11);
const fraktionUser = uuid(12);

function baselineStatement(start, end) {
  const index = baseline.indexOf(start);
  assert.notEqual(index, -1, start);
  const statementEnd = baseline.indexOf(end, index);
  assert.notEqual(statementEnd, -1, start);
  return baseline.slice(index, statementEnd + end.length);
}

async function asRole(role, actor) {
  await db.exec('reset role');
  await rows("select set_config('request.jwt.claim.sub', $1, false)", [actor ?? '']);
  await db.exec(`set role ${role}`);
}

function insertLink(fraktionId, officeId, from = null, until = null) {
  return rows(`insert into public.fraktion_buero_links
    (fraktion_tenant_id, buero_tenant_id, valid_from, valid_until)
    values ($1, $2, coalesce($3::timestamptz, statement_timestamp()), $4)
    returning id`, [fraktionId, officeId, from, until]);
}

const reject = (promise, ...codes) => assert.rejects(promise, (error) => codes.includes(error.code));
const linkRows = 'select id from public.fraktion_buero_links';
const activeRows = 'select id from public.fraktion_buero_aktive_links';

try {
  await db.exec(`
    create schema auth;
    create schema extensions;
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    grant usage on schema auth, extensions to anon, authenticated, service_role;
    create function auth.uid() returns uuid language sql stable
    as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create table public.superadmin_users (user_id uuid primary key);
    create table public.user_tenant_memberships (
      user_id uuid not null, tenant_id uuid not null, role text not null, is_active boolean not null
    );
    create table public.tasks (tenant_id uuid not null, title text not null);
    ${baselineStatement('CREATE TABLE IF NOT EXISTS "public"."tenants"', ');')}
    alter table public.tenants add primary key (id);
    ${baselineStatement('CREATE OR REPLACE FUNCTION "public"."is_superadmin"', '$$;')}
    ${baselineStatement('CREATE OR REPLACE FUNCTION "public"."get_user_tenant_ids"', '$$;')}
    alter table public.tenants enable row level security;
    alter table public.tasks enable row level security;
    ${baselineStatement('CREATE POLICY "Superadmin can view all tenants"', ';')}
    ${baselineStatement('CREATE POLICY "Superadmin can update all tenants"', ';')}
    ${baselineStatement('CREATE POLICY "Superadmin can delete tenants"', ';')}
    ${baselineStatement('CREATE POLICY "Users can view tenants they belong to"', ';')}
    ${baselineStatement('CREATE POLICY "Users can view tasks in their tenant"', ';')}
    grant select, update, delete on public.tenants to authenticated;
    grant select, insert, update, delete on public.tenants to service_role;
    grant select on public.tasks to authenticated;
  `);
  await rows(`insert into public.tenants (id, name, is_active, is_template)
    values ($1, 'Büro A', true, false), ($2, 'Bestehende Fraktion im Namen', true, false),
      ($3, 'Vorlage', true, true), ($4, 'Deaktiviertes Büro', false, false)`,
  [office, otherOffice, template, inactive]);
  await rows('insert into public.superadmin_users values ($1)', [platformAdmin]);
  await rows("insert into public.user_tenant_memberships values ($1, $2, 'abgeordneter', true)", [officeUser, office]);
  await db.exec(migration);
  assert.deepEqual(await rows('select distinct tenant_type from public.tenants'), [{ tenant_type: 'buero' }]);
  assert.deepEqual(await rows(linkRows), []);
  assert.deepEqual(await rows("insert into public.tenants (name) values ('Alter Client') returning tenant_type"),
    [{ tenant_type: 'buero' }]);
  await reject(rows("insert into public.tenants (name, tenant_type) values ('Ungültig', 'office')"), '22P02');
  await reject(rows("insert into public.tenants (name, tenant_type, is_template) values ('Fraktionsvorlage', 'fraktion', true)"), '23514');

  await rows("insert into public.tenants (id, name, tenant_type) values ($1, 'Fraktion', 'fraktion')", [fraktion]);
  await reject(rows("insert into public.tenants (name, tenant_type) values ('Fraktion 2', 'fraktion')"), '23505');
  await reject(rows("update public.tenants set tenant_type = 'buero' where id = $1", [fraktion]), '23514');
  await reject(rows("update public.tenants set is_template = true where id = $1", [fraktion]), '23514');
  await rows("insert into public.user_tenant_memberships values ($1, $2, 'mitarbeiter', true)", [fraktionUser, fraktion]);
  await rows("insert into public.tasks values ($1, 'Büroaufgabe'), ($2, 'Fraktionsaufgabe')", [office, fraktion]);

  await asRole('authenticated', platformAdmin);
  await reject(insertLink(office, otherOffice), '23514');
  await reject(insertLink(fraktion, fraktion), '23514');
  await reject(insertLink(fraktion, template), '23514');
  await reject(insertLink(fraktion, inactive), '23514');
  await reject(insertLink(fraktion, uuid(999)), '23514');
  await reject(insertLink(fraktion, office, 'infinity'), '23514');
  await reject(insertLink(fraktion, office, '2026-01-02T00:00Z', '2026-01-01T00:00Z'), '23514');
  await reject(insertLink(fraktion, office, '2026-01-02T00:00Z', '2026-01-02T00:00Z'), '23514');
  const [first] = await insertLink(fraktion, office);
  assert.deepEqual(await rows(activeRows), [first]);
  const [officeStart] = await rows("select (statement_timestamp() + interval '2 days')::text as at");
  const [plannedForOtherOffice] = await insertLink(fraktion, otherOffice, officeStart.at);
  assert.equal((await rows(linkRows)).length, 2, 'Eine Fraktion darf mehreren Büros zugeordnet sein');
  assert.deepEqual(await rows('delete from public.fraktion_buero_links where id = $1 returning id', [plannedForOtherOffice.id]), [plannedForOtherOffice]);
  await reject(insertLink(fraktion, office), '23P01');
  await reject(rows('update public.fraktion_buero_links set buero_tenant_id = $1 where id = $2', [otherOffice, first.id]), '42501');
  assert.deepEqual(await rows('delete from public.fraktion_buero_links where id = $1 returning id', [first.id]), []);

  // Wechsel an einer exakten Periodengrenze. Die zweite Periode ist zunächst geplant.
  await db.exec('begin');
  const [boundary] = await rows(`update public.fraktion_buero_links
    set valid_until = statement_timestamp() + interval '1 day' where id = $1
    returning valid_until::text as at`, [first.id]);
  const [second] = await insertLink(fraktion, office, boundary.at);
  await db.exec('commit');
  assert.equal((await rows(linkRows)).length, 2);
  assert.deepEqual(await rows(activeRows), [first]);
  await reject(rows('update public.fraktion_buero_links set valid_until = null where id = $1', [first.id]), '23514');
  await reject(rows("update public.fraktion_buero_links set valid_until = statement_timestamp() - interval '1 minute' where id = $1", [first.id]), '23514');
  assert.deepEqual(await rows('delete from public.fraktion_buero_links where id = $1 returning id', [second.id]), [second]);

  await asRole('authenticated', officeUser);
  assert.deepEqual(await rows(linkRows), []);
  assert.deepEqual(await rows(activeRows), []);
  assert.deepEqual(await rows('select id from public.tenants'), [{ id: office }]);
  assert.deepEqual(await rows('select title from public.tasks'), [{ title: 'Büroaufgabe' }]);
  await reject(insertLink(fraktion, otherOffice), '42501');
  await reject(insertLink(uuid(999), otherOffice), '42501');
  assert.deepEqual(await rows('update public.fraktion_buero_links set valid_until = statement_timestamp() where id = $1 returning id', [first.id]), []);
  await asRole('authenticated', fraktionUser);
  assert.deepEqual(await rows(linkRows), []);
  assert.deepEqual(await rows('select id from public.tenants'), [{ id: fraktion }]);
  assert.deepEqual(await rows('select title from public.tasks'), [{ title: 'Fraktionsaufgabe' }]);
  await asRole('anon');
  await reject(rows(linkRows), '42501');
  await reject(rows(activeRows), '42501');

  await asRole('authenticated', platformAdmin);
  await rows('update public.tenants set is_active = false where id = $1', [office]);
  assert.deepEqual(await rows(activeRows), []);
  assert.deepEqual(await rows(linkRows), [first]);
  await reject(insertLink(fraktion, office), '23514');
  await rows('update public.tenants set is_active = true where id = $1', [office]);
  assert.deepEqual(await rows(activeRows), [first]);
  await rows('update public.tenants set is_template = true where id = $1', [office]);
  assert.deepEqual(await rows(activeRows), []);
  await rows('update public.tenants set is_template = false where id = $1', [office]);
  await rows('update public.tenants set is_active = false where id = $1', [fraktion]);
  assert.deepEqual(await rows(activeRows), []);
  await reject(insertLink(fraktion, otherOffice), '23514');
  await reject(rows('delete from public.tenants where id = $1', [fraktion]), '23503', '23001');
  await reject(rows('delete from public.tenants where id = $1', [office]), '23503', '23001');
  assert.deepEqual(await rows('delete from public.tenants where id = $1 returning id', [otherOffice]), [{ id: otherOffice }]);

  await asRole('service_role');
  await reject(rows("insert into public.tenants (name, tenant_type) values ('Fraktion 2', 'fraktion')"), '23505');
  await reject(rows('update public.fraktion_buero_links set buero_tenant_id = $1 where id = $2', [inactive, first.id]), '23514');
  await rows('update public.fraktion_buero_links set valid_until = statement_timestamp() where id = $1', [first.id]);
  await rows('update public.tenants set is_active = true where id = $1', [fraktion]);
  assert.deepEqual(await rows(activeRows), []);
  assert.deepEqual(await rows(linkRows), [first]);
  await reject(rows('update public.fraktion_buero_links set valid_until = null where id = $1', [first.id]), '23514');

  // Nach ausdrücklich bereinigter Historie kann ein Mandant regulär gelöscht werden.
  await rows('delete from public.fraktion_buero_links where id = $1', [first.id]);
  await asRole('authenticated', platformAdmin);
  assert.deepEqual(await rows('delete from public.tenants where id = $1 returning id', [fraktion]), [{ id: fraktion }]);
  await asRole('service_role');
  assert.deepEqual(await rows("insert into public.tenants (name, tenant_type) values ('Neue Fraktion', 'fraktion') returning tenant_type"),
    [{ tenant_type: 'fraktion' }]);

  console.log('Mandantenfundament: Upgrade, Typ/Singletongrenze, Zeitraum, Wechsel, RLS, Deaktivierung und Löschschutz geprüft.');
} finally {
  await db.close();
}
