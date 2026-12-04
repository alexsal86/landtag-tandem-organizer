// Isolierter PGlite-Test der parlamentarischen Berater-Werkbank.
//
// Geprüft werden die Servergrenzen des internen Vorgangs: aktive
// Fraktionsmitgliedschaft, explizite Aktionen, Dossier-/Rechtsaktbezug,
// unveränderliche Fassungen, Bindung an die bestehende Entscheidungsengine und
// die Veröffentlichung ausschließlich über den vorhandenen Austauschdienst.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '../tests/database/node_modules/@electric-sql/pglite/dist/index.js';

const db = new PGlite();
const arbeitskreise = await readFile(
  new URL('../supabase/migrations/20261204004000_fraktion_arbeitskreise.sql', import.meta.url),
  'utf8',
);
const werkbank = await readFile(
  new URL('../supabase/migrations/20261204005000_fraktion_berater_werkbank.sql', import.meta.url),
  'utf8',
);

const q = async (text, values = []) => (await db.query(text, values)).rows;
const scalar = async (text, values = []) => Object.values((await q(text, values))[0] ?? {})[0];
const uuid = (n) => '05000000-1000-4000-8000-' + String(n).padStart(12, '0');

const faction = uuid(1);
const otherFaction = uuid(2);
const office = uuid(3);
const manager = uuid(10);
const member = uuid(11);
const outsider = uuid(12);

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

const overview = async () => {
  const value = await scalar('select public.fraktion_berater_overview($1) as result', [faction]);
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

    create table public.dossiers (
      id uuid primary key default gen_random_uuid(),
      tenant_id uuid not null references public.tenants(id),
      title text not null,
      status text not null default 'aktiv',
      topic_id uuid,
      positions text default ''
    );
    create table public.legal_acts (
      id uuid primary key default gen_random_uuid(),
      short_title text not null,
      official_abbreviation text,
      archived_at timestamptz
    );
    create table public.fraktion_exchange_packages (
      id uuid primary key,
      source_tenant_id uuid,
      recipient_tenant_id uuid,
      package_type text,
      title text,
      body text,
      decision_outcome text,
      decision_date date,
      metadata jsonb default '{}'::jsonb,
      status text default 'published',
      published_at timestamptz default now()
    );
    create table public.task_decisions (
      id uuid primary key,
      tenant_id uuid not null references public.tenants(id),
      created_by uuid not null references auth.users(id),
      title text not null default 'Verfahren',
      status text not null default 'open',
      decided_at timestamptz,
      decision_result jsonb
    );
    create table private.fraktion_decision_versions (
      decision_id uuid primary key,
      tenant_id uuid not null references public.tenants(id),
      procedure_kind text not null,
      draft_version jsonb not null,
      created_by uuid not null
    );
  `);

  await db.exec(arbeitskreise);

  await db.exec(`
    insert into auth.users (id) values
      ('${manager}'),('${member}'),('${outsider}');
    insert into public.tenants (id,name,tenant_type) values
      ('${faction}','Fraktion Test','fraktion'),
      ('${otherFaction}','Fraktion Andere','fraktion'),
      ('${office}','Büro Test','buero');
    insert into public.user_tenant_memberships (user_id,tenant_id,role) values
      ('${manager}','${faction}','fraktionsgeschaeftsfuehrer'),
      ('${manager}','${otherFaction}','fraktionsgeschaeftsfuehrer'),
      ('${member}','${faction}','fraktionsmitglied'),
      ('${outsider}','${otherFaction}','fraktionsmitglied');
    insert into public.dossiers (id,tenant_id,title,positions) values
      ('${uuid(20)}','${faction}','Schulgesetz','Bestehende Position zur Schulstruktur'),
      ('${uuid(21)}','${otherFaction}','Fremdes Dossier','Nicht lesbar');
    insert into public.legal_acts (id,short_title,official_abbreviation) values
      ('${uuid(30)}','Schulgesetz','SchG');
  `);

  await db.exec(werkbank);
  await db.exec(`
    insert into public.action_permissions (tenant_id, action_key, allowed_roles) values
      ('${faction}','fraktion.exchange.publish',
       array['fraktionsgeschaeftsfuehrer','parlamentarischer_berater']::public.app_role[])
    on conflict (tenant_id, action_key) do nothing;
  `);

  // Der vorhandene Austauschdienst wird im Test durch einen Stub ersetzt, der
  // nur das erzeugte Paket aufzeichnet. Die Werkbank darf keinen eigenen
  // Veröffentlichungspfad daneben aufbauen.
  await db.exec(`
    create function public.publish_fraktion_exchange_package(
      _id uuid, _source_tenant_id uuid, _recipient_tenant_id uuid,
      _package_type text, _title text, _body text, _idempotency_key text,
      _metadata jsonb default '{}'::jsonb, _decision_outcome text default null,
      _decision_date date default null, _response_deadline timestamptz default null,
      _reply_to_package_id uuid default null, _supersedes_id uuid default null
    ) returns jsonb language plpgsql as $$
    begin
      insert into public.fraktion_exchange_packages
        (id, source_tenant_id, recipient_tenant_id, package_type, title, body,
         decision_outcome, decision_date, metadata, status)
      values
        (_id, _source_tenant_id, _recipient_tenant_id, _package_type, _title, _body,
         _decision_outcome, _decision_date, _metadata, 'published');
      return jsonb_build_object(
        'id', _id, 'package_type', _package_type, 'title', _title,
        'body', _body, 'decision_outcome', _decision_outcome,
        'decision_date', _decision_date, 'metadata', _metadata,
        'status', 'published'
      );
    end
    $$;
  `);

  await as(manager);
  await request(faction);

  const vorgangId = await scalar(
    'select public.fraktion_berater_save($1,$2,$3,$4,$5)',
    [faction, 'Antrag Schulgesetz', uuid(20), uuid(30), 'Drucksache 17/1234'],
  );
  assert.ok(vorgangId, 'Beratungsvorgang wird angelegt');
  assert.equal((await overview()).vorgaenge[0].status, 'analyse');

  await rejects(
    q('select public.fraktion_berater_save($1,$2,$3)', [faction, 'Fremd', uuid(21)]),
    '42501',
    'Dossier eines anderen Mandanten wird abgelehnt',
  );

  const draft = await scalar(
    'select public.fraktion_berater_entwurf_save($1,$2,$3)',
    [faction, vorgangId, 'Fassung A'],
  );
  const firstDraft = typeof draft === 'string' ? JSON.parse(draft) : draft;
  assert.equal(firstDraft.version, 1);

  const locked = await scalar(
    'select public.fraktion_berater_entwurf_feststellen($1,$2,$3)',
    [faction, vorgangId, firstDraft.id],
  );
  const lockedDraft = typeof locked === 'string' ? JSON.parse(locked) : locked;
  assert.equal(lockedDraft.status, 'festgelegt');
  assert.equal(lockedDraft.content_hash, await scalar('select md5($1)', ['Fassung A']));

  await rejects(
    q("update public.fraktion_berater_entwuerfe set text='Manipuliert' where id=$1", [firstDraft.id]),
    '42501',
    'Direkter Schreibzugriff auf Entwürfe ist gesperrt',
  );
  const revised = await scalar(
    'select public.fraktion_berater_entwurf_save($1,$2,$3)',
    [faction, vorgangId, 'Fassung B'],
  );
  const revisedDraft = typeof revised === 'string' ? JSON.parse(revised) : revised;
  assert.equal(revisedDraft.version, 2, 'Korrekturen erzeugen eine neue Fassung');

  const decisionId = uuid(40);
  await db.exec('reset role');
  await db.exec(`
    insert into public.task_decisions (id,tenant_id,created_by) values
      ('${decisionId}','${faction}','${manager}');
    insert into private.fraktion_decision_versions
      (decision_id,tenant_id,procedure_kind,draft_version,created_by) values
      ('${decisionId}','${faction}','mitzeichnung',
       '{"version":"1","body":"Abweichende Fassung"}'::jsonb,'${manager}');
  `);
  await as(manager);
  await request(faction);

  await rejects(
    q('select public.fraktion_berater_entscheidung_verknuepfen($1,$2,$3)', [faction, vorgangId, decisionId]),
    '40001',
    'Abweichende Entwurfsfassung wird nicht verknüpft',
  );

  await rejects(
    q('select public.fraktion_berater_entscheidung_verknuepfen($1,$2,$3)', [faction, vorgangId, decisionId]),
    '40001',
    'Nur die festgestellte aktuelle Fassung wird verknüpft',
  );

  await q('select public.fraktion_berater_entwurf_feststellen($1,$2,$3)', [
    faction, vorgangId, revisedDraft.id,
  ]);
  await rejects(
    q('select public.fraktion_berater_entscheidung_verknuepfen($1,$2,$3)', [faction, vorgangId, decisionId]),
    '40001',
    'Abweichende Entwurfsfassung wird nicht verknüpft',
  );
  await db.exec('reset role');
  await db.exec(`
    update private.fraktion_decision_versions
      set draft_version = '{"version":"2","body":"Fassung B"}'::jsonb
      where decision_id = '${decisionId}';
  `);
  await as(manager);
  await request(faction);
  await q('select public.fraktion_berater_entscheidung_verknuepfen($1,$2,$3)', [faction, vorgangId, decisionId]);

  await rejects(
    q('select public.fraktion_berater_entwurf_save($1,$2,$3)', [faction, vorgangId, 'Nach Start']),
    '40001',
    'Nach dem Verfahrensstart ist der Entwurf gesperrt',
  );

  let data = await overview();
  assert.equal(data.vorgaenge[0].decision_id, decisionId);
  assert.equal(data.vorgaenge[0].status, 'mitzeichnung');
  assert.ok(!JSON.stringify(data).includes('Abweichende Fassung'), 'interne Projektion enthält keinen Pakettext');

  await rejects(
    q('select public.fraktion_berater_veroeffentlichen($1,$2,$3,$4,$5,$6,$7,$8)', [
      faction, vorgangId, office, 'Beschluss', 'Text', 'Angenommen', '2026-12-04', 'test-key-0001',
    ]),
    '40001',
    'Veröffentlichung vor der Beschlussfassung ist gesperrt',
  );

  await db.exec('reset role');
  await db.exec(`update public.task_decisions set decided_at = now(), status = 'decided' where id = '${decisionId}'`);
  await as(manager);
  await request(faction);

  const pkg = await scalar(
    'select public.fraktion_berater_veroeffentlichen($1,$2,$3,$4,$5,$6,$7,$8)',
    [faction, vorgangId, office, 'Beschluss Schulgesetz', 'Freigegebener Text', 'Angenommen', '2026-12-04', 'test-key-0001'],
  );
  const published = typeof pkg === 'string' ? JSON.parse(pkg) : pkg;
  assert.equal(published.package_type, 'beschlusszusammenfassung');
  assert.equal(published.metadata.vorgang_id, vorgangId);

  data = await overview();
  assert.equal(data.vorgaenge[0].status, 'veroeffentlicht');
  assert.ok(data.vorgaenge[0].package_id, 'Paket wird mit dem Vorgang verknüpft');
  assert.ok(!JSON.stringify(data).includes('Freigegebener Text'), 'Pakettext bleibt im Austauschdienst');

  await rejects(
    q('select public.fraktion_berater_veroeffentlichen($1,$2,$3,$4,$5,$6,$7,$8)', [
      faction, vorgangId, office, 'Nochmal', 'Text', 'Angenommen', '2026-12-04', 'test-key-0002',
    ]),
    '40001',
    'Doppelte Veröffentlichung wird abgelehnt',
  );

  await as(outsider);
  await request(faction);
  await rejects(
    q('select public.fraktion_berater_overview($1)', [faction]),
    '42501',
    'Fremde Fraktion liest die Werkbank nicht',
  );
  await rejects(
    q('select public.fraktion_berater_save($1,$2,$3)', [faction, 'Fremd', uuid(20)]),
    '42501',
    'Fremde Fraktion schreibt nicht in die Werkbank',
  );

  await as(manager);
  await request(otherFaction);
  await rejects(
    q('select public.fraktion_berater_overview($1)', [faction]),
    '42501',
    'Request-Kontext muss zum Zielmandanten passen',
  );

  console.log('PGlite: Berater-Werkbank bestanden.');
} finally {
  await db.close();
}
