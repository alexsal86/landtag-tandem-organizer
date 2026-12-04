// Isolierter PGlite-Test des kontrollierten Fraktion-Büro-Austauschs (A5).
//
// Geprüft werden die echten Migrationen 20261204003100 und 20261204009300 gegen
// ein minimales PostgreSQL-Schema mit Büro A, Büro B, Fraktion F und einer
// organisatorischen Fraktion-Büro-Zuordnung. Der Test belegt:
//  * nur Fraktion→Büro bzw. Büro→Fraktion, nie Büro→Büro,
//  * die aktive Zuordnung als einzige organisatorische Beziehungsquelle,
//  * Zuordnungsbeginn, Zuordnungsende, Deaktivierung und erneute Zuordnung,
//  * Pfeilrechte und explizite lokale Aktionen statt Beziehungsrechten,
//  * unveränderliche Veröffentlichungen und Korrekturfassungen,
//  * Widerruf sperrt Lesen, Suche und ausstehende Zustellung,
//  * Audit ohne Titel/Text und idempotente Outbox-Zustellung.
//
// Er ersetzt keine Sicherheitsabnahme mit echtem JWT/RLS/Realtime.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '../tests/database/node_modules/@electric-sql/pglite/dist/index.js';

const db = new PGlite();
const migration = file => readFile(new URL('../supabase/migrations/' + file, import.meta.url), 'utf8');
const rows = async (text, values = []) => (await db.query(text, values)).rows;
const scalar = async (text, values = []) => Object.values((await rows(text, values))[0] ?? {})[0];
const uuid = n => '03000000-1000-4000-8000-' + String(n).padStart(12, '0');

const officeA = uuid(1);
const officeB = uuid(2);
const faction = uuid(3);
const outsiderTenant = uuid(4);
const officeUser = uuid(10);
const officeHead = uuid(11);
const factionManager = uuid(12);
const factionAdvisor = uuid(13);
const outsider = uuid(14);

async function as(user, role = 'authenticated') {
  await db.exec('reset role');
  await scalar("select set_config('request.jwt.claim.sub',$1,false)", [user ?? '']);
  await scalar("select set_config('request.jwt.claim.role',$1,false)", [role]);
  await scalar("select set_config('request.headers','{}',false)");
  await scalar("select set_config('request.method','',false)");
  await db.exec('set role ' + role);
}

async function request(tenantId) {
  await scalar("select set_config('request.method','POST',false)");
  await scalar("select set_config('request.headers',$1,false)", [
    JSON.stringify(tenantId ? { 'x-tenant-id': tenantId } : {}),
  ]);
}

async function rejects(promise, code, label) {
  let error;
  try { await promise; } catch (caught) { error = caught; }
  assert.ok(error, `${label}: erwartet ${code}, kein Fehler`);
  assert.equal(error.code, code, `${label}: erwartet ${code}, erhalten ${error.code}: ${error.message}`);
}

const publish = (args) => db.query(
  `select public.publish_fraktion_exchange_package(
    $1::uuid,$2::uuid,$3::uuid,$4,$5,$6,$7,$8::jsonb,$9,$10::date,$11::timestamptz,$12::uuid,$13::uuid) as package`,
  args,
);
const base = (id, key, overrides = {}) => [
  uuid(id), faction, officeA, 'mitteilung', 'Haushaltslinie', 'Freigegebene Fraktionsmitteilung.',
  key, '{}', null, null, null, null, null,
].map((value, index) => (index in overrides ? overrides[index] : value));

async function link(office, { from = "now() - interval '1 hour'", until = null } = {}) {
  await db.exec('reset role');
  return db.query(
    `insert into public.fraktion_buero_links (fraktion_tenant_id, buero_tenant_id, valid_from, valid_until)
     values ($1,$2,${from},${until ? `'${until}'::timestamptz` : 'null'}) returning id`,
    [faction, office],
  );
}

async function endAssignment(office) {
  await db.exec('reset role');
  await db.query(
    'update public.fraktion_buero_links set valid_until = statement_timestamp() where fraktion_tenant_id=$1 and buero_tenant_id=$2 and valid_until is null',
    [faction, office],
  );
}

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
      id uuid primary key, name text not null default 'Tenant',
      tenant_type public.tenant_type not null, is_active boolean not null default true,
      is_template boolean not null default false
    );
    create table public.user_tenant_memberships (
      user_id uuid not null, tenant_id uuid not null references public.tenants(id),
      role text not null, is_active boolean not null default true,
      primary key (user_id, tenant_id)
    );
    create table public.action_permissions (
      tenant_id uuid not null, action_key text not null,
      allowed_roles public.app_role[] not null, primary key (tenant_id, action_key)
    );
    create table public.tenant_collaborations (
      id uuid primary key default gen_random_uuid(),
      tenant_a_id uuid not null references public.tenants(id),
      tenant_b_id uuid not null references public.tenants(id),
      collaboration_type text not null default 'exchange',
      is_active boolean not null default true,
      approved_by_a uuid, approved_by_b uuid
    );
    create table public.fraktion_buero_links (
      id uuid primary key default gen_random_uuid(),
      fraktion_tenant_id uuid not null references public.tenants(id),
      buero_tenant_id uuid not null references public.tenants(id),
      valid_from timestamptz not null default now(),
      valid_until timestamptz,
      created_at timestamptz not null default now()
    );
    create function public.tenant_role_matches_type(_role text, _type public.tenant_type)
    returns boolean language sql immutable as $$
      select case
        when _type = 'buero' then _role in ('abgeordneter','bueroleitung','mitarbeiter','praktikant')
        when _type = 'fraktion' then _role in
          ('fraktionsgeschaeftsfuehrer','parlamentarischer_berater','fraktionsverwaltung','fraktionsmitglied')
        else false end
    $$;

    create table public.notification_types (
      id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id),
      name text not null, label text not null, description text, is_active boolean not null default true,
      category text, unique (tenant_id, name)
    );
    create table public.notifications (
      id uuid primary key default gen_random_uuid(), tenant_id uuid references public.tenants(id),
      user_id uuid not null references auth.users(id), notification_type_id uuid not null references public.notification_types(id),
      title text not null, message text not null, data jsonb, is_read boolean not null default false,
      is_pushed boolean not null default false, expires_at timestamptz, priority text not null default 'medium',
      created_at timestamptz not null default now()
    );
    create table public.notification_deliveries (
      id uuid primary key default gen_random_uuid(), notification_id uuid not null references public.notifications(id),
      channel text not null, status text not null default 'pending',
      unique (notification_id, channel, id),
      check (status in ('pending','processing','sent','failed','skipped'))
    );
    create function public.create_notification(
      user_id_param uuid, type_name text, title_param text, message_param text,
      data_param jsonb default null, priority_param text default 'medium', tenant_id_param uuid default null
    ) returns uuid language plpgsql security definer set search_path = pg_catalog as $$
    declare type_id uuid; notification_id uuid;
    begin
      select id into type_id from public.notification_types
        where tenant_id = tenant_id_param and name = type_name and is_active;
      if type_id is null then return null; end if;
      insert into public.notifications (tenant_id,user_id,notification_type_id,title,message,data,priority)
      values (tenant_id_param,user_id_param,type_id,title_param,message_param,data_param,priority_param)
      returning id into notification_id;
      insert into public.notification_deliveries (notification_id,channel,status)
      values (notification_id,'in_app','pending');
      return notification_id;
    end $$;
  `);

  await db.exec(await migration('20261204003100_fraktion_exchange.sql'));
  await db.exec(await migration('20261204009300_fraktion_exchange_organization.sql'));

  await db.exec(`
    insert into auth.users values
      ('${officeUser}'),('${officeHead}'),('${factionManager}'),('${factionAdvisor}'),('${outsider}');
    insert into public.tenants (id,name,tenant_type) values
      ('${officeA}','Büro A','buero'),
      ('${officeB}','Büro B','buero'),
      ('${faction}','Fraktion F','fraktion'),
      ('${outsiderTenant}','Büro X','buero');
    insert into public.user_tenant_memberships (user_id,tenant_id,role) values
      ('${officeUser}','${officeA}','mitarbeiter'),
      ('${officeHead}','${officeA}','bueroleitung'),
      ('${factionManager}','${faction}','fraktionsgeschaeftsfuehrer'),
      ('${factionAdvisor}','${faction}','parlamentarischer_berater'),
      ('${outsider}','${outsiderTenant}','bueroleitung');
  `);

  // Zuordnungsbeginn in der Zukunft öffnet keinen Austausch.
  await link(officeB, { from: "now() + interval '1 day'" });
  await as(factionManager);
  await rejects(publish(base(100, 'exchange-key-100', { 2: officeB })), '42501', 'Zuordnungsbeginn in der Zukunft');
  assert.equal(
    (await db.query('select public.list_fraktion_exchange_partners($1) as list', [faction])).rows[0].list.length,
    0,
  );

  // Ohne Zuordnung gibt es keine Austauschbeziehung; eine zusätzliche
  // beidseitig bestätigte Beziehung ist nicht erforderlich.
  await rejects(publish(base(101, 'exchange-key-101', { 2: officeA })), '42501', 'ohne Zuordnung');

  // Büro→Büro ist keine Austauschrichtung.
  await link(officeA);
  await as(officeHead);
  await rejects(publish(base(102, 'exchange-key-102', { 1: officeA, 2: officeB, 3: 'rueckmeldung' })), '23514', 'Büro→Büro');

  // Die aktive Zuordnung genügt für die Veröffentlichung; lokale Aktion bleibt Pflicht.
  await as(factionManager);
  const first = await publish(base(103, 'exchange-key-103'));
  assert.equal(first.rows[0].package.status, 'published');
  const partners = (await db.query('select public.list_fraktion_exchange_partners($1) as list', [faction])).rows[0].list;
  assert.equal(partners.length, 1);
  assert.equal(partners[0].id, officeA);
  assert.equal(first.rows[0].package.version, 1);
  assert.equal(first.rows[0].package.root_package_id, uuid(103));

  await db.exec('reset role');
  const deliveries = await rows(
    'select recipient_user_id,status from public.fraktion_exchange_deliveries where package_id=$1 order by recipient_user_id',
    [uuid(103)],
  );
  assert.equal(deliveries.length, 2);
  assert.ok(deliveries.every((row) => row.status === 'delivered'));
  assert.equal(await scalar(
    "select count(*) from public.notifications where data->>'exchange_package_id'=$1",
    [uuid(103)],
  ), 2);

  // Derselbe Idempotenzschlüssel und Inhalt liefert dasselbe Paket.
  await as(factionManager);
  const repeat = await publish(base(103, 'exchange-key-103'));
  assert.equal(repeat.rows[0].package.id, uuid(103));
  await db.exec('reset role');
  assert.equal(await scalar('select count(*) from public.fraktion_exchange_packages'), 1);

  // Anderer Inhalt mit demselben Schlüssel ist ein Konflikt.
  await as(factionManager);
  await rejects(publish(base(104, 'exchange-key-103', { 4: 'Andere Mitteilung' })), '40001', 'Idempotenzkonflikt');

  // Veröffentlichte Pakete sind unveränderlich; Korrekturen sind neue Fassungen.
  await db.exec('reset role');
  await rejects(db.query(
    "update public.fraktion_exchange_packages set title='Manipuliert' where id=$1", [uuid(103)],
  ), '40001', 'unveränderliche Veröffentlichung');
  await as(factionManager);
  const correction = await publish(base(105, 'exchange-key-105', {
    12: uuid(103), 13: null,
  }));
  assert.equal(correction.rows[0].package.version, 2);
  assert.equal(correction.rows[0].package.root_package_id, uuid(103));
  assert.equal(correction.rows[0].package.supersedes_id, uuid(103));

  // Büro liest das veröffentlichte Paket, aber nur über die lokale Leseaktion.
  await as(officeUser);
  await request(officeB);
  await rejects(db.query('select public.get_fraktion_exchange_package($1,$2)', [uuid(103), officeA]), '42501', 'falscher Request-Kontext');
  await request(officeA);
  const read = await db.query('select public.get_fraktion_exchange_package($1,$2) as package', [uuid(103), officeA]);
  assert.equal(read.rows[0].package.id, uuid(103));
  assert.equal(read.rows[0].package.can_respond, false);
  assert.equal((await db.query('select public.list_fraktion_exchange_packages($1,$2) as list', [officeA, 'Haushalt'])).rows[0].list.length, 2);
  const officeAudit = (await db.query('select public.get_fraktion_exchange_audit($1,$2) as audit', [uuid(103), officeA])).rows[0].audit;
  assert.ok(officeAudit.some((entry) => entry.action === 'publish'));

  // Fremde Büros sehen weder Paket noch Suche noch Partner.
  await as(outsider);
  await rejects(db.query('select public.get_fraktion_exchange_package($1,$2)', [uuid(103), outsiderTenant]), '42501', 'fremder Empfänger');
  assert.equal((await db.query('select public.list_fraktion_exchange_packages($1,$2) as list', [outsiderTenant, 'Haushalt'])).rows[0].list.length, 0);

  // Freiwillige Bürorückmeldung ist erlaubt, aber keine interne Verknüpfung.
  await as(officeUser);
  const feedback = await publish(base(106, 'exchange-key-106', {
    1: officeA, 2: faction, 3: 'rueckmeldung', 4: 'Rückmeldung zum Haushalt',
    5: 'Das Büro begrüßt die Linie.', 11: uuid(103),
  }));
  assert.equal(feedback.rows[0].package.package_type, 'rueckmeldung');
  assert.equal(feedback.rows[0].package.reply_to_package_id, uuid(103));

  // Kontaktdaten und Anhänge gehören nicht in die Freigabe.
  await as(factionManager);
  await rejects(publish(base(107, 'exchange-key-107', {
    7: JSON.stringify({ contact_email: 'privat@example.org' }),
  })), '23514', 'verbotene Metadaten');

  // Zuordnungsende: ausstehende Zustellungen werden gesperrt, Lesen und Suche
  // enden sofort. Die Zuordnungshistorie und das Paket bleiben erhalten.
  await endAssignment(officeA);
  await db.exec('reset role');
  assert.equal(await scalar(
    "select count(*) from public.notification_deliveries nd join public.fraktion_exchange_deliveries d on d.notification_id=nd.notification_id where d.package_id=$1 and nd.status='pending'",
    [uuid(103)],
  ), 0);
  assert.equal((await rows('select status from public.fraktion_exchange_deliveries where package_id=$1', [uuid(103)]))
    .every((row) => row.status === 'skipped'), true);
  await as(officeUser);
  await rejects(db.query('select public.get_fraktion_exchange_package($1,$2)', [uuid(103), officeA]), '42501', 'Zuordnungsende');
  const afterEnd = (await db.query('select public.list_fraktion_exchange_packages($1,$2) as list', [officeA, 'Haushalt'])).rows[0].list;
  assert.equal(afterEnd.some((entry) => entry.id === uuid(103)), false);
  assert.equal(afterEnd.some((entry) => entry.id === uuid(105)), false);
  await as(factionManager);
  assert.equal((await db.query('select public.list_fraktion_exchange_partners($1) as list', [faction])).rows[0].list.length, 0);

  // Erneute Zuordnung öffnet ein neues Zeitfenster und stellt nur die
  // weiterhin veröffentlichten Pakete wieder bereit.
  await link(officeA);
  await as(factionManager);
  assert.equal((await db.query('select public.list_fraktion_exchange_partners($1) as list', [faction])).rows[0].list.length, 1);
  await as(officeUser);
  const afterReassign = await db.query('select public.get_fraktion_exchange_package($1,$2) as package', [uuid(103), officeA]);
  assert.equal(afterReassign.rows[0].package.id, uuid(103));
  const afterReassignList = (await db.query('select public.list_fraktion_exchange_packages($1,$2) as list', [officeA, 'Haushalt'])).rows[0].list;
  assert.equal(afterReassignList.some((entry) => entry.id === uuid(103)), true);
  assert.equal(afterReassignList.some((entry) => entry.id === uuid(105)), true);

  // Eine deaktivierte Zuordnung ist nicht wirksam.
  await db.exec('reset role');
  await db.query('update public.tenants set is_active=false where id=$1', [officeA]);
  await as(officeUser);
  await rejects(db.query('select public.get_fraktion_exchange_package($1,$2)', [uuid(103), officeA]), '42501', 'deaktiviertes Büro');
  await db.exec('reset role');
  await db.query('update public.tenants set is_active=true where id=$1', [officeA]);

  // Widerruf durch die Fraktion sperrt Lesen, Suche und ausstehende Zustellung.
  await as(factionManager);
  const revoked = await db.query(
    'select public.revoke_fraktion_exchange_package($1,$2,$3) as result',
    [uuid(103), faction, 'Freigabe zurückgezogen'],
  );
  assert.equal(revoked.rows[0].result.changed, true);
  await db.exec('reset role');
  assert.equal((await rows('select status from public.fraktion_exchange_deliveries where package_id=$1', [uuid(103)]))
    .every((row) => row.status === 'skipped'), true);
  assert.equal(await scalar(
    "select count(*) from public.notification_deliveries nd join public.fraktion_exchange_deliveries d on d.notification_id=nd.notification_id where d.package_id=$1 and nd.status='pending'",
    [uuid(103)],
  ), 0);

  await as(officeUser);
  await rejects(db.query('select public.get_fraktion_exchange_package($1,$2)', [uuid(103), officeA]), '42501', 'gesperrtes Paket');
  const afterRevoke = (await db.query('select public.list_fraktion_exchange_packages($1,$2) as list', [officeA, 'Haushalt'])).rows[0].list;
  assert.equal(afterRevoke.some((entry) => entry.id === uuid(103)), false);
  assert.equal(afterRevoke.some((entry) => entry.id === uuid(105)), true);

  // Korrekturfassung bleibt für den Empfänger sichtbar, die widerrufene nicht.
  await db.exec('reset role');
  assert.equal((await rows('select id from public.fraktion_exchange_packages where id=$1', [uuid(105)])).length, 1);

  // Quelle liest ihr widerrufenes Paket weiterhin; Audit nennt nur IDs.
  await as(factionManager);
  const own = await db.query('select public.get_fraktion_exchange_package($1,$2) as package', [uuid(103), faction]);
  assert.equal(own.rows[0].package.status, 'revoked');
  const audit = (await db.query('select public.get_fraktion_exchange_audit($1,$2) as audit', [uuid(103), faction])).rows[0].audit;
  assert.ok(audit.some((entry) => entry.action === 'publish'));
  assert.ok(audit.some((entry) => entry.action === 'revoke'));
  assert.ok(audit.every((entry) => !('title' in entry) && !('body' in entry)));

  // Keine automatischen Fraktionsrechte aus der Zuordnung: Der Berater liest
  // über die Matrix, veröffentlicht aber nur mit ausdrücklicher Aktion.
  await as(factionAdvisor);
  assert.equal(await scalar(
    'select public.can_read_fraktion_exchange_package($1,$2)', [uuid(105), factionAdvisor],
  ), true);
  const advisorPackage = await publish(base(108, 'exchange-key-108'));
  assert.equal(advisorPackage.rows[0].package.version, 1);
  await db.exec('reset role');
  await db.query("delete from public.action_permissions where tenant_id=$1 and action_key='fraktion.exchange.publish'", [faction]);
  await as(factionAdvisor);
  await rejects(publish(base(109, 'exchange-key-109')), '42501', 'Berater ohne explizite Aktion');
  await db.exec('reset role');
  await db.query("insert into public.action_permissions values ($1,'fraktion.exchange.publish',array['fraktionsgeschaeftsfuehrer','parlamentarischer_berater']::public.app_role[])", [faction]);

  // Pakete bleiben unveränderlich und werden nie gelöscht.
  await db.exec('reset role');
  await rejects(db.query('delete from public.fraktion_exchange_packages where id=$1', [uuid(103)]), '42501', 'Löschschutz');

  console.log('fraktion-exchange A5: alle Prüfungen bestanden');
} finally {
  await db.close();
}
