// Isolierter PGlite-Test des parlamentarischen Vorgangsmanagements der
// Berater-Werkbank.
//
// Geprüft werden die Servergrenzen des internen Vorgangs über mehrere Runden:
// aktive Fraktionsmitgliedschaft, explizite Aktionen, Dossier-/Rechtsaktbezug,
// unveränderliche Fassungen mit vollständiger Historie, Rundenbindung an die
// bestehende Entscheidungsengine, Trennung administrativer Freigaben von
// politischen Beschlüssen, Überarbeitung nach Ablehnung sowie die
// Veröffentlichung des festgestellten Ergebnisses an mehrere ausdrücklich
// gewählte Empfänger über den vorhandenen Austauschdienst.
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
const vorgangsmanagement = await readFile(
  new URL('../supabase/migrations/20261204009000_fraktion_berater_vorgangsmanagement.sql', import.meta.url),
  'utf8',
);

const q = async (text, values = []) => (await db.query(text, values)).rows;
const scalar = async (text, values = []) => Object.values((await q(text, values))[0] ?? {})[0];
const uuid = (n) => '05000000-1000-4000-8000-' + String(n).padStart(12, '0');

const faction = uuid(1);
const otherFaction = uuid(2);
const office = uuid(3);
const secondOffice = uuid(4);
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

async function ownerScalar(text, values = []) {
  await db.exec('reset role');
  const value = await scalar(text, values);
  await as(manager);
  await request(faction);
  return value;
}

async function ownerRows(text, values = []) {
  await db.exec('reset role');
  const rows = await q(text, values);
  await as(manager);
  await request(faction);
  return rows;
}

const overview = async () => {
  const value = await scalar('select public.fraktion_berater_overview($1) as result', [faction]);
  const parsed = typeof value === 'string' ? JSON.parse(value) : value;
  return parsed.vorgaenge[0];
};

async function seedDecision({ id, kind, version, body }) {
  await db.exec('reset role');
  await q('insert into public.task_decisions (id,tenant_id,created_by) values ($1,$2,$3)', [
    id, faction, manager,
  ]);
  await q(
    `insert into private.fraktion_decision_versions
       (decision_id,tenant_id,procedure_kind,draft_version,created_by)
     values ($1,$2,$3,$4::jsonb,$5)`,
    [id, faction, kind, JSON.stringify({ version: String(version), body }), manager],
  );
  await as(manager);
  await request(faction);
}

const RESULT_ACCEPTED = {
  outcome: 'accepted', accept: 10, reject: 2, neutral: 0, answered: 12, participants: 12,
  options: [
    { key: 'yes', label: 'Ja', count: 10, outcome: 'accept' },
    { key: 'no', label: 'Nein', count: 2, outcome: 'reject' },
  ],
};
const RESULT_REJECTED = {
  outcome: 'rejected', accept: 4, reject: 8, neutral: 0, answered: 12, participants: 12,
  options: [
    { key: 'yes', label: 'Ja', count: 4, outcome: 'accept' },
    { key: 'no', label: 'Nein', count: 8, outcome: 'reject' },
  ],
};

async function decide(decisionId, result) {
  await db.exec('reset role');
  await q(
    `update public.task_decisions
       set decided_at = now(), decision_result = $2::jsonb, status = 'decided'
     where id = $1`,
    [decisionId, JSON.stringify(result)],
  );
  await as(manager);
  await request(faction);
}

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
    create function public.decision_result_summary(_decision_id uuid)
    returns text language sql stable as $$
      select coalesce(
        string_agg((item->>'count') || ' ' || (item->>'label'), ' · ' order by ord),
        'Keine Antworten')
      from public.task_decisions d,
        jsonb_array_elements(coalesce(d.decision_result->'options', '[]'::jsonb))
          with ordinality as x(item, ord)
      where d.id = _decision_id and (item->>'count')::integer > 0
    $$;
  `);

  await db.exec(arbeitskreise);

  await db.exec(`
    insert into auth.users (id) values
      ('${manager}'),('${member}'),('${outsider}');
    insert into public.tenants (id,name,tenant_type) values
      ('${faction}','Fraktion Test','fraktion'),
      ('${otherFaction}','Fraktion Andere','fraktion'),
      ('${office}','Büro Test','buero'),
      ('${secondOffice}','Büro Zweit','buero');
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
  await db.exec(vorgangsmanagement);
  await db.exec(`
    insert into public.action_permissions (tenant_id, action_key, allowed_roles) values
      ('${faction}','fraktion.exchange.publish',
       array['fraktionsgeschaeftsfuehrer','parlamentarischer_berater']::public.app_role[])
    on conflict (tenant_id, action_key) do nothing;
  `);

  // Der vorhandene Austauschdienst wird im Test durch einen Stub ersetzt, der
  // nur die erzeugten Pakete aufzeichnet. Die Werkbank darf keinen eigenen
  // Veröffentlichungspfad daneben aufbauen.
  await db.exec(`
    create function public.publish_fraktion_exchange_package(
      _id uuid, _source_tenant_id uuid, _recipient_tenant_id uuid,
      _package_type text, _title text, _body text, _idempotency_key text,
      _metadata jsonb default '{}'::jsonb, _decision_outcome text default null,
      _decision_date date default null, _response_deadline timestamptz default null,
      _reply_to_package_id uuid default null, _supersedes_id uuid default null
    ) returns jsonb language plpgsql as $$
    declare saved_at timestamptz := now();
    begin
      insert into public.fraktion_exchange_packages
        (id, source_tenant_id, recipient_tenant_id, package_type, title, body,
         decision_outcome, decision_date, metadata, status, published_at)
      values
        (_id, _source_tenant_id, _recipient_tenant_id, _package_type, _title, _body,
         _decision_outcome, _decision_date, _metadata, 'published', saved_at);
      return jsonb_build_object(
        'id', _id, 'package_type', _package_type, 'title', _title,
        'body', _body, 'decision_outcome', _decision_outcome,
        'decision_date', _decision_date, 'metadata', _metadata,
        'status', 'published', 'published_at', saved_at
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
  assert.equal((await overview()).status, 'analyse');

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

  // Runde 1: Mitzeichnung auf einer abweichenden Fassung wird abgelehnt.
  const mitzeichnungDecision = uuid(40);
  await seedDecision({
    id: mitzeichnungDecision, kind: 'mitzeichnung', version: 1, body: 'Abweichende Fassung',
  });
  await rejects(
    q('select public.fraktion_berater_entscheidung_verknuepfen($1,$2,$3)',
      [faction, vorgangId, mitzeichnungDecision]),
    '40001',
    'Abweichende Entwurfsfassung wird nicht verknüpft',
  );

  await q('select public.fraktion_berater_entwurf_feststellen($1,$2,$3)', [
    faction, vorgangId, revisedDraft.id,
  ]);
  await db.exec('reset role');
  await q(
    `update private.fraktion_decision_versions set draft_version = $2::jsonb where decision_id = $1`,
    [mitzeichnungDecision, JSON.stringify({ version: '2', body: 'Fassung B' })],
  );
  await as(manager);
  await request(faction);

  const roundOne = await scalar(
    'select public.fraktion_berater_entscheidung_verknuepfen($1,$2,$3)',
    [faction, vorgangId, mitzeichnungDecision],
  );
  const roundOneValue = typeof roundOne === 'string' ? JSON.parse(roundOne) : roundOne;
  assert.equal(roundOneValue.runde, 1);
  assert.equal(roundOneValue.verfahrensart, 'mitzeichnung');
  assert.equal(roundOneValue.ebene, 'politisch');
  assert.equal(roundOneValue.entwurf_version, 2);
  assert.equal(roundOneValue.entwurf_hash, await scalar('select md5($1)', ['Fassung B']));
  assert.equal(roundOneValue.entscheidung, 'offen');

  await rejects(
    q('select public.fraktion_berater_entwurf_save($1,$2,$3)', [faction, vorgangId, 'Nach Start']),
    '40001',
    'Während einer laufenden Runde ist der Entwurf gesperrt',
  );
  await rejects(
    q('select public.fraktion_berater_entscheidung_verknuepfen($1,$2,$3)',
      [faction, vorgangId, uuid(41)]),
    '40001',
    'Eine zweite Runde ist erst nach Abschluss der laufenden Runde möglich',
  );

  let item = await overview();
  assert.equal(item.decision_id, mitzeichnungDecision);
  assert.equal(item.status, 'mitzeichnung');
  assert.equal(item.runden.length, 1);
  assert.equal(item.runden[0].runde, 1);
  assert.equal(item.runden[0].entwurf_hash, roundOneValue.entwurf_hash);
  assert.equal(item.fassungen.length, 2, 'Die Fassungshistorie bleibt vollständig');
  assert.ok(!JSON.stringify(item).includes('Freigegebener Text'), 'Projektion enthält keinen Pakettext');

  await rejects(
    q('select public.fraktion_berater_veroeffentlichen($1,$2,$3,$4,$5,$6,$7)', [
      faction, vorgangId, [office], 'Beschluss', 'Text', true, 'test-key-0001',
    ]),
    '40001',
    'Veröffentlichung vor der Beschlussfassung ist gesperrt',
  );

  // Runde 1 wird abgelehnt: derselbe Vorgang geht in die Überarbeitung.
  await decide(mitzeichnungDecision, RESULT_REJECTED);
  item = await overview();
  assert.equal(item.runden[0].entscheidung, 'abgelehnt');
  assert.equal(item.runden[0].decision_result.outcome, 'rejected');
  assert.equal(item.status, 'ueberarbeitung');

  const revision = await scalar(
    'select public.fraktion_berater_entwurf_save($1,$2,$3)',
    [faction, vorgangId, 'Fassung C nach Überarbeitung'],
  );
  const revisionDraft = typeof revision === 'string' ? JSON.parse(revision) : revision;
  assert.equal(revisionDraft.version, 3, 'Nach einer Ablehnung ist eine Überarbeitung möglich');

  await rejects(
    q('select public.fraktion_berater_entscheidung_verknuepfen($1,$2,$3)',
      [faction, vorgangId, uuid(42)]),
    '40001',
    'Eine neue Runde setzt die festgestellte Fassung voraus',
  );

  await q('select public.fraktion_berater_entwurf_feststellen($1,$2,$3)', [
    faction, vorgangId, revisionDraft.id,
  ]);

  // Ein politischer Beschluss ohne vorherige administrative Freigabe ist gesperrt.
  const beschlussDecision = uuid(43);
  await seedDecision({
    id: beschlussDecision, kind: 'beschluss', version: 3, body: 'Fassung C nach Überarbeitung',
  });
  await rejects(
    q('select public.fraktion_berater_entscheidung_verknuepfen($1,$2,$3)',
      [faction, vorgangId, beschlussDecision]),
    '40001',
    'Politischer Beschluss ohne angenommene fachliche Freigabe wird abgelehnt',
  );

  // Runde 2: administrative fachliche Freigabe derselben Fassung.
  const freigabeDecision = uuid(44);
  await seedDecision({
    id: freigabeDecision, kind: 'fachliche_freigabe', version: 3,
    body: 'Fassung C nach Überarbeitung',
  });
  const roundTwo = await scalar(
    'select public.fraktion_berater_entscheidung_verknuepfen($1,$2,$3)',
    [faction, vorgangId, freigabeDecision],
  );
  const roundTwoValue = typeof roundTwo === 'string' ? JSON.parse(roundTwo) : roundTwo;
  assert.equal(roundTwoValue.runde, 2);
  assert.equal(roundTwoValue.ebene, 'administrativ');

  await decide(freigabeDecision, RESULT_ACCEPTED);
  item = await overview();
  assert.equal(item.runden[1].entscheidung, 'angenommen');
  assert.equal(item.status, 'festgestellt', 'Eine administrative Freigabe ist kein Beschluss');

  await rejects(
    q('select public.fraktion_berater_veroeffentlichen($1,$2,$3,$4,$5,$6,$7)', [
      faction, vorgangId, [office], 'Beschluss', 'Text', true, 'test-key-0002',
    ]),
    '40001',
    'Eine administrative Freigabe wird nicht als Beschluss veröffentlicht',
  );

  // Runde 3: politischer Beschluss auf derselben freigegebenen Fassung.
  const roundThree = await scalar(
    'select public.fraktion_berater_entscheidung_verknuepfen($1,$2,$3)',
    [faction, vorgangId, beschlussDecision],
  );
  const roundThreeValue = typeof roundThree === 'string' ? JSON.parse(roundThree) : roundThree;
  assert.equal(roundThreeValue.runde, 3);
  assert.equal(roundThreeValue.ebene, 'politisch');
  assert.equal(roundThreeValue.entwurf_version, 3);

  await decide(beschlussDecision, RESULT_ACCEPTED);

  item = await overview();
  assert.equal(item.status, 'beschlossen');
  assert.equal(item.entscheidung, 'angenommen');
  assert.equal(item.runden.length, 3);
  assert.deepEqual(item.runden.map((round) => round.entwurf_version), [2, 3, 3]);
  assert.equal(item.fassungen.length, 3);

  // Veröffentlichung: bestätigter Text, abgelehntes Ergebnis des Beschlusses,
  // mehrere ausdrücklich ausgewählte Empfänger.
  await rejects(
    q('select public.fraktion_berater_veroeffentlichen($1,$2,$3,$4,$5,$6,$7)', [
      faction, vorgangId, [office], 'Beschluss', 'Öffentlicher Text', false, 'test-key-0003',
    ]),
    '22023',
    'Ohne ausdrückliche Textbestätigung wird nicht veröffentlicht',
  );
  await rejects(
    q('select public.fraktion_berater_veroeffentlichen($1,$2,$3,$4,$5,$6,$7)', [
      faction, vorgangId, [faction], 'Beschluss', 'Öffentlicher Text', true, 'test-key-0004',
    ]),
    '22023',
    'Die eigene Fraktion ist kein Empfänger',
  );
  await rejects(
    q('select public.fraktion_berater_veroeffentlichen($1,$2,$3,$4,$5,$6,$7)', [
      faction, vorgangId, [otherFaction], 'Beschluss', 'Öffentlicher Text', true, 'test-key-0005',
    ]),
    '42501',
    'Empfänger muss ein aktives Büro sein',
  );
  assert.equal(
    await ownerScalar('select count(*) from public.fraktion_exchange_packages'),
    0,
    'Ein abgelehnter Empfänger erzeugt kein Teilpaket',
  );

  const published = await scalar(
    'select public.fraktion_berater_veroeffentlichen($1,$2,$3,$4,$5,$6,$7)', [
      faction, vorgangId, [office, secondOffice, office],
      'Beschluss Schulgesetz', 'Freigegebener Beschluss zur Schulstruktur.', true,
      'test-key-0006',
    ],
  );
  const publishedValue = typeof published === 'string' ? JSON.parse(published) : published;
  assert.equal(publishedValue.entscheidung, 'angenommen');
  assert.equal(publishedValue.decision_outcome, 'Angenommen · 10 Ja · 2 Nein');
  assert.equal(publishedValue.packages.length, 2, 'Doppelte Empfänger werden zusammengefasst');

  const packages = await ownerRows(
    `select recipient_tenant_id, package_type, body, decision_outcome, decision_date, metadata
     from public.fraktion_exchange_packages order by recipient_tenant_id`,
  );
  assert.equal(packages.length, 2);
  assert.deepEqual(
    packages.map((row) => row.recipient_tenant_id).sort(),
    [office, secondOffice].sort(),
  );
  assert.equal(packages[0].package_type, 'beschlusszusammenfassung');
  assert.equal(packages[0].decision_outcome, 'Angenommen · 10 Ja · 2 Nein');
  assert.equal(packages[0].metadata.vorgang_id, vorgangId);
  assert.equal(packages[0].metadata.fraktion_decision_id, beschlussDecision);
  assert.equal(packages[0].metadata.entwurf_version, 3);
  assert.equal(packages[0].metadata.text_bestaetigt, true);
  assert.equal(packages[0].metadata.text_aus_entwurf, false);
  assert.equal(packages[0].metadata.runde, 3);
  assert.ok(
    packages.every((row) => row.body === 'Freigegebener Beschluss zur Schulstruktur.'),
    'Veröffentlicht wird der ausdrücklich bestätigte Text',
  );
  assert.ok(
    packages.every((row) => row.body !== 'Fassung C nach Überarbeitung'),
    'Der interne Entwurf wird nicht automatisch zum Pakettext',
  );

  item = await overview();
  assert.equal(item.status, 'veroeffentlicht');
  assert.equal(item.veroeffentlichungen.length, 2);
  assert.equal(item.package_id, publishedValue.packages[0].package_id);
  assert.ok(
    !JSON.stringify(item).includes('Freigegebener Beschluss zur Schulstruktur.'),
    'Pakettext bleibt im Austauschdienst',
  );
  assert.equal(
    await ownerScalar('select count(*) from public.fraktion_berater_veroeffentlichungen'),
    2,
  );

  await rejects(
    q('select public.fraktion_berater_veroeffentlichen($1,$2,$3,$4,$5,$6,$7)', [
      faction, vorgangId, [office], 'Nochmal', 'Text', true, 'test-key-0007',
    ]),
    '40001',
    'Doppelte Veröffentlichung wird abgelehnt',
  );
  await rejects(
    q('select public.fraktion_berater_entwurf_save($1,$2,$3)', [faction, vorgangId, 'Danach']),
    '40001',
    'Nach der Veröffentlichung ist der Vorgang unveränderlich',
  );

  // Nachweis der Unveränderlichkeit: Runden und Veröffentlichungen sind keine
  // frei beschreibbaren Tabellen.
  await db.exec('reset role');
  await rejects(
    q("update public.fraktion_berater_runden set entscheidung='abgelehnt' where vorgang_id=$1", [vorgangId]),
    '40001',
    'Rundenergebnisse sind unveränderlich',
  );
  await rejects(
    q("update public.fraktion_berater_runden set entwurf_hash='manipuliert' where vorgang_id=$1", [vorgangId]),
    '40001',
    'Die Fassungsbindung einer Runde ist unveränderlich',
  );
  await rejects(
    q('delete from public.fraktion_berater_veroeffentlichungen where vorgang_id=$1', [vorgangId]),
    '42501',
    'Veröffentlichungen bleiben aufbewahrt',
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

  console.log('PGlite: Berater-Werkbank und Vorgangsmanagement bestanden.');
} finally {
  await db.close();
}
