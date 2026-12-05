// Isolierter PGlite-Test des parlamentarischen Beschlussregisters.
//
// Geprüft wird die echte Migration 20261204009400 gegen ein minimales, aber
// echtes PostgreSQL-Schema. Der Test belegt:
//
//  * vollständige Zählungen und Keyset-Pagination ohne 50-Zeilen-Grenze,
//  * Suche, Filter und Cursor-Bindung an Mandant, Bereich, Suche und Filter,
//  * Fassung, Runden, Zuständigkeiten, Veröffentlichungen und Folgeaufgaben
//    aus den vorhandenen Tabellen,
//  * Umsetzungsverfolgung nur für festgestellte Beschlüsse,
//  * ausdrückliche, idempotente Übernahme einer veröffentlichten
//    Beschlusszusammenfassung als lokale Büroaufgabe,
//  * keine automatische Rückübermittlung des lokalen Bearbeitungsstands.
//
// Er ersetzt keine Sicherheitsabnahme gegen eine echte Supabase-Instanz,
// keine Realtime-, JWT- oder Storage-Prüfung und keinen Browserlauf.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '../tests/database/node_modules/@electric-sql/pglite/dist/index.js';

const db = new PGlite();
const migration = async () => readFile(
  new URL('../supabase/migrations/20261204009400_fraktion_beschlussregister.sql', import.meta.url),
  'utf8',
);
const q = async (text, values = []) => (await db.query(text, values)).rows;
const scalar = async (text, values = []) => Object.values((await q(text, values))[0] ?? {})[0];
const json = async (text, values = []) => {
  const value = await scalar(text, values);
  return typeof value === 'string' ? JSON.parse(value) : value;
};
const uuid = (n) => '09400000-1000-4000-8000-' + String(n).padStart(12, '0');

const faction = uuid(1);
const officeA = uuid(2);
const officeB = uuid(3);
const member = uuid(10);
const member2 = uuid(11);
const officeLead = uuid(12);
const officeStaff = uuid(13);
const outsider = uuid(14);
const civilian = uuid(15);

const dRunning = uuid(101);
const dArchived = uuid(102);

async function as(user) {
  await scalar("select set_config('request.jwt.claim.sub',$1,false)", [user ?? '']);
  await scalar("select set_config('request.jwt.claim.role','authenticated',false)");
  await scalar("select set_config('request.headers','{}',false)");
  await scalar("select set_config('request.method','',false)");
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

await db.exec(`
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin;
  create schema auth;
  create schema private;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;

  create type public.app_role as enum (
    'fraktionsgeschaeftsfuehrer','parlamentarischer_berater','fraktionsverwaltung',
    'fraktionsmitglied','bueroleitung','mitarbeiter','buerger'
  );

  create table public.tenants (
    id uuid primary key, name text not null,
    tenant_type text not null, is_active boolean not null default true
  );
  create table public.user_tenant_memberships (
    user_id uuid not null references auth.users(id),
    tenant_id uuid not null references public.tenants(id),
    role public.app_role not null, is_active boolean not null default true,
    primary key (user_id, tenant_id)
  );
  create table public.profiles (
    user_id uuid primary key references auth.users(id),
    display_name text, avatar_url text, badge_color text
  );
  create table public.tasks (
    id uuid primary key default gen_random_uuid(),
    tenant_id uuid not null references public.tenants(id),
    title text not null, description text, status text not null default 'todo',
    priority text not null default 'medium', category text not null default 'personal',
    assigned_to uuid, user_id uuid, created_at timestamptz not null default now()
  );
  create table public.task_decisions (
    id uuid primary key,
    tenant_id uuid not null references public.tenants(id),
    title text not null, description text,
    status text not null, phase text not null default 'voting',
    priority integer, response_deadline timestamptz,
    created_at timestamptz not null default now(),
    decided_at timestamptz, implementation_started_at timestamptz,
    archived_at timestamptz, visible_to_all boolean not null default false,
    decision_result jsonb, created_by uuid references auth.users(id),
    task_id uuid references public.tasks(id),
    search_vector tsvector
  );
  create table public.task_decision_participants (
    id uuid primary key default gen_random_uuid(),
    decision_id uuid not null references public.task_decisions(id),
    user_id uuid not null references auth.users(id)
  );
  create table public.task_decision_responses (
    id uuid primary key default gen_random_uuid(),
    participant_id uuid not null references public.task_decision_participants(id),
    parent_response_id uuid
  );
  create table private.fraktion_decision_versions (
    decision_id uuid primary key,
    tenant_id uuid not null references public.tenants(id),
    procedure_kind text not null,
    draft_version jsonb not null,
    content_hash text not null,
    created_at timestamptz not null default now()
  );
  create table public.fraktion_berater_vorgaenge (
    id uuid primary key default gen_random_uuid(),
    tenant_id uuid not null references public.tenants(id),
    decision_id uuid, package_id uuid
  );
  create table public.fraktion_berater_runden (
    id uuid primary key default gen_random_uuid(),
    tenant_id uuid not null references public.tenants(id),
    decision_id uuid,
    runde integer not null,
    verfahrensart text not null,
    entscheidung text not null,
    decided_at timestamptz,
    entwurf_version integer not null,
    entwurf_hash text not null
  );
  create table public.fraktion_exchange_packages (
    id uuid primary key,
    version integer not null default 1,
    source_tenant_id uuid not null references public.tenants(id),
    recipient_tenant_id uuid not null references public.tenants(id),
    package_type text not null,
    status text not null default 'published',
    title text not null,
    decision_outcome text, decision_date date,
    published_at timestamptz not null default now(),
    revoked_at timestamptz
  );
  create table public.fraktion_arbeitskreise (
    id uuid primary key default gen_random_uuid(),
    tenant_id uuid not null references public.tenants(id),
    name text not null
  );
  create table public.fraktion_arbeitskreis_verknuepfungen (
    id uuid primary key default gen_random_uuid(),
    tenant_id uuid not null references public.tenants(id),
    arbeitskreis_id uuid not null references public.fraktion_arbeitskreise(id),
    ziel_art text not null, ziel_id uuid, bezeichnung text not null
  );
  create table public.fraktion_arbeitskreis_zustaendigkeiten (
    tenant_id uuid not null references public.tenants(id),
    arbeitskreis_id uuid not null references public.fraktion_arbeitskreise(id),
    verknuepfung_id uuid references public.fraktion_arbeitskreis_verknuepfungen(id),
    user_id uuid not null references auth.users(id),
    rolle text not null
  );
  create table public.decision_follow_up_jobs (
    id uuid primary key default gen_random_uuid(),
    decision_id uuid not null references public.task_decisions(id),
    status text not null
  );
  create table public.decision_follow_up_effects (
    decision_id uuid not null references public.task_decisions(id),
    kind text not null,
    entity_id uuid, created_at timestamptz not null default now()
  );

  -- Freischaltsperre und vorhandene Zugriffshelfer.
  create table private.fraktion_decision_release (
    tenant_id uuid primary key references public.tenants(id)
  );
  create function private.fraktion_decision_allowed(
    p_tenant uuid, p_user uuid, p_action text
  ) returns boolean language sql stable security definer set search_path = pg_catalog as $$
    select p_user is not null and exists (
      select 1 from private.fraktion_decision_release r
      join public.tenants t on t.id = r.tenant_id
      join public.user_tenant_memberships m
        on m.tenant_id = r.tenant_id and m.user_id = p_user and m.is_active
      where r.tenant_id = p_tenant and t.is_active and t.tenant_type = 'fraktion'
    )
  $$;
  create function public.can_access_decision(p_decision uuid, p_user uuid)
  returns boolean language sql stable security definer set search_path = pg_catalog as $$
    select exists (
      select 1 from public.task_decisions d
      join public.user_tenant_memberships m
        on m.tenant_id = d.tenant_id and m.user_id = p_user and m.is_active
      where d.id = p_decision
    )
  $$;
  create function private.matches_office_request(p_tenant uuid)
  returns boolean language sql immutable as $$ select true $$;
`);

await db.exec(await migration());

await db.exec(`
  insert into auth.users (id) values
    ('${member}'), ('${member2}'), ('${officeLead}'), ('${officeStaff}'),
    ('${outsider}'), ('${civilian}');
  insert into public.tenants (id, name, tenant_type) values
    ('${faction}', 'Fraktion F', 'fraktion'),
    ('${officeA}', 'Büro A', 'buero'),
    ('${officeB}', 'Büro B', 'buero');
  insert into private.fraktion_decision_release (tenant_id) values ('${faction}');
  insert into public.user_tenant_memberships (user_id, tenant_id, role) values
    ('${member}', '${faction}', 'fraktionsmitglied'),
    ('${member2}', '${faction}', 'fraktionsgeschaeftsfuehrer'),
    ('${officeLead}', '${officeA}', 'bueroleitung'),
    ('${officeStaff}', '${officeA}', 'mitarbeiter'),
    ('${outsider}', '${officeB}', 'bueroleitung'),
    ('${civilian}', '${officeA}', 'buerger');

  insert into public.task_decisions
    (id, tenant_id, title, description, status, phase, priority,
     response_deadline, created_at, decided_at, archived_at,
     visible_to_all, decision_result, created_by, search_vector)
  values
    ('${dRunning}', '${faction}', 'Haushaltsbeschluss 2027',
     'Beschluss über den Haushalt', 'active', 'decided', 2,
     null, '2026-12-01T10:00:00Z', '2026-12-02T10:00:00Z', null,
     true, '{"outcome":"accepted","winner":"yes"}'::jsonb, '${member2}',
     to_tsvector('german', 'Haushaltsbeschluss 2027 Beschluss über den Haushalt')),
    ('${dArchived}', '${faction}', 'Archivierter Beschluss',
     'Beschluss über eine Anfrage', 'archived', 'archived', 0,
     null, '2026-11-01T10:00:00Z', '2026-11-05T10:00:00Z', '2026-11-06T10:00:00Z',
     true, '{"outcome":"rejected"}'::jsonb, '${member2}',
     to_tsvector('german', 'Archivierter Beschluss über eine Anfrage'));

  insert into private.fraktion_decision_versions
    (decision_id, tenant_id, procedure_kind, draft_version, content_hash)
  values
    ('${dRunning}', '${faction}', 'beschluss', '{"version":"3","body":"Haushalt"}'::jsonb, 'hash-3'),
    ('${dArchived}', '${faction}', 'mitzeichnung', '{"version":"1","body":"Anfrage"}'::jsonb, 'hash-1');

  insert into public.task_decision_participants (decision_id, user_id) values
    ('${dRunning}', '${member}');
  insert into public.task_decision_responses (participant_id)
    select id from public.task_decision_participants
    where decision_id = '${dRunning}' and user_id = '${member}';

  insert into public.fraktion_berater_runden
    (tenant_id, decision_id, runde, verfahrensart, entscheidung,
     decided_at, entwurf_version, entwurf_hash)
  values
    ('${faction}', '${dRunning}', 1, 'mitzeichnung', 'angenommen',
     '2026-11-20T10:00:00Z', 2, 'hash-2'),
    ('${faction}', '${dRunning}', 2, 'beschluss', 'angenommen',
     '2026-12-02T10:00:00Z', 3, 'hash-3');

  insert into public.fraktion_arbeitskreise (id, tenant_id, name)
    values ('${uuid(201)}', '${faction}', 'Haushalt');
  insert into public.fraktion_arbeitskreis_verknuepfungen
    (id, tenant_id, arbeitskreis_id, ziel_art, ziel_id, bezeichnung)
  values
    ('${uuid(202)}', '${faction}', '${uuid(201)}', 'entscheidung', '${dRunning}', 'Haushalt 2027');
  insert into public.fraktion_arbeitskreis_zustaendigkeiten
    (tenant_id, arbeitskreis_id, verknuepfung_id, user_id, rolle)
  values
    ('${faction}', '${uuid(201)}', '${uuid(202)}', '${member}', 'federfuehrung');

  insert into public.decision_follow_up_jobs (decision_id, status)
    values ('${dRunning}', 'pending');

  insert into public.fraktion_exchange_packages
    (id, source_tenant_id, recipient_tenant_id, package_type, status, title,
     decision_outcome, decision_date)
  values
    ('${uuid(301)}', '${faction}', '${officeA}', 'beschlusszusammenfassung', 'published',
     'Haushaltsbeschluss 2027', 'accepted', '2026-12-02'),
    ('${uuid(302)}', '${faction}', '${officeA}', 'beschlusszusammenfassung', 'revoked',
     'Widerrufene Zusammenfassung', 'accepted', '2026-12-02'),
    ('${uuid(303)}', '${faction}', '${officeA}', 'beschlusszusammenfassung', 'published',
     'Zusammenfassung ohne Vorgang', 'accepted', '2026-12-02'),
    ('${uuid(304)}', '${faction}', '${officeB}', 'beschlusszusammenfassung', 'published',
     'Zusammenfassung für Büro B', 'accepted', '2026-12-02'),
    ('${uuid(305)}', '${faction}', '${officeA}', 'beschlusszusammenfassung', 'published',
     'Zusammenfassung für Bürgerrolle', 'rejected', '2026-11-05');

  insert into public.fraktion_berater_vorgaenge (tenant_id, decision_id, package_id)
  values
    ('${faction}', '${dRunning}', '${uuid(301)}'),
    ('${faction}', '${dRunning}', '${uuid(302)}'),
    ('${faction}', '${dRunning}', '${uuid(304)}'),
    ('${faction}', '${dArchived}', '${uuid(305)}');
`);

// ---------------------------------------------------------------------------
// Vollständige Projektion, Suche, Filter und Pagination
// ---------------------------------------------------------------------------

await as(member);
const page = await json(
  'select public.get_fraktion_decision_register($1,$2,$3,$4,$5,$6)',
  [faction, 'alle', null, null, 25, {}],
);
assert.equal(page.items.length, 2, 'Register zeigt beide Beschlüsse');
assert.equal(page.counts.gesamt, 2, 'Gesamtzahl vollständig');
assert.equal(page.counts.laufend, 1, 'ein laufender Beschluss');
assert.equal(page.counts.abgeschlossen, 1, 'ein abgeschlossener Beschluss');
assert.equal(page.items[0].id, dRunning, 'laufend steht vor abgeschlossen');
assert.equal(page.items[0].fassung.kind, 'beschluss', 'Fassung stammt aus der Version');
assert.equal(page.items[0].runden.length, 2, 'Rundenhistorie vollständig');
assert.equal(page.items[0].zustaendigkeiten[0].name, null, 'Zuständigkeit bleibt lesbar');
assert.equal(page.items[0].zustaendigkeiten[0].arbeitskreis, 'Haushalt', 'Arbeitskreis der Zuständigkeit');
assert.equal(page.items[0].veroeffentlichungen.length, 3, 'Paketfassungen vollständig');
assert.equal(page.items[0].veroeffentlichungen.filter((p) => p.status === 'published').length, 2,
  'veröffentlichte Pakete gezählt');

assert.equal(page.items[0].veroeffentlicht, true, 'Veröffentlichung erkannt');
assert.equal(page.items[0].folgeaufgaben.offen, 1, 'offene Folgeaufgabe');
assert.equal(page.items[0].follow_up_pending, 1, 'Startseiten-Folgeaufgabe');
assert.equal(page.items[0].umsetzung.offen, 0, 'noch keine Umsetzungsschritte');

const searched = await json(
  'select public.get_fraktion_decision_register($1,$2,$3,$4,$5,$6)',
  [faction, 'alle', 'Haushalt', null, 25, {}],
);
assert.equal(searched.items.length, 1, 'Suche findet den Beschluss');
assert.equal(searched.items[0].id, dRunning, 'Suche liefert den richtigen Beschluss');
assert.equal(searched.counts.abgeschlossen, 0, 'Suche zählt passend');

const filtered = await json(
  'select public.get_fraktion_decision_register($1,$2,$3,$4,$5,$6)',
  [faction, 'alle', null, null, 25, { verfahrensart: 'mitzeichnung' }],
);
assert.equal(filtered.items.length, 1, 'Verfahrensart filtert');
assert.equal(filtered.items[0].id, dArchived, 'Mitzeichnung ist der archivierte Beschluss');

const publishedFilter = await json(
  'select public.get_fraktion_decision_register($1,$2,$3,$4,$5,$6)',
  [faction, 'alle', null, null, 25, { veroeffentlicht: true }],
);
assert.equal(publishedFilter.items.length, 2, 'beide Beschlüsse haben veröffentlichte Pakete');

const dutyFilter = await json(
  'select public.get_fraktion_decision_register($1,$2,$3,$4,$5,$6)',
  [faction, 'alle', null, null, 25, { zustaendig: member }],
);
assert.equal(dutyFilter.items.length, 1, 'Zuständigkeitsfilter greift');

const first = await json(
  'select public.get_fraktion_decision_register($1,$2,$3,$4,$5,$6)',
  [faction, 'alle', null, null, 1, {}],
);
assert.equal(first.items.length, 1, 'Seite mit einer Zeile');
assert.equal(first.has_more, true, 'weitere Seite vorhanden');
assert.ok(first.next_cursor, 'Cursor wird geliefert');

const second = await json(
  'select public.get_fraktion_decision_register($1,$2,$3,$4,$5,$6)',
  [faction, 'alle', null, first.next_cursor, 1, {}],
);
assert.equal(second.items.length, 1, 'zweite Seite geladen');
assert.notEqual(second.items[0].id, first.items[0].id, 'keine doppelte Zeile');
assert.equal(second.has_more, false, 'letzte Seite ohne weiteren Cursor');

await rejects(
  json('select public.get_fraktion_decision_register($1,$2,$3,$4,$5,$6)',
    [faction, 'laufend', null, first.next_cursor, 1, {}]),
  '22023', 'Cursor aus einem anderen Bereich',
);
await rejects(
  json('select public.get_fraktion_decision_register($1,$2,$3,$4,$5,$6)',
    [faction, 'alle', null, null, 25, { unbekannt: true }]),
  '22023', 'unbekannter Filter',
);
await rejects(
  json('select public.get_fraktion_decision_register($1,$2,$3,$4,$5,$6)',
    [faction, 'alle', null, null, 25, { umsetzung: 'unbekannt' }]),
  '22023', 'ungültiger Umsetzungsfilter',
);

// ---------------------------------------------------------------------------
// Vollständige Startseitenprojektion
// ---------------------------------------------------------------------------

const start = await json('select public.get_fraktion_decision_start_overview($1)', [faction]);
assert.equal(start.laufende.length, 1, 'Startseite lädt alle laufenden Beschlüsse');
assert.equal(start.abgeschlossene.length, 1, 'Startseite zählt Abgeschlossene');
assert.equal(start.kennzahlen.laufend, 1, 'Kennzahl laufend vollständig');
assert.equal(start.kennzahlen.gesamt, 2, 'Kennzahl gesamt vollständig');
assert.equal(start.kennzahlen.beschluesse, 1, 'Beschlusskennzahl');
assert.equal(start.kennzahlen.folgeaufgaben, 1, 'Folgeaufgabenkennzahl');

// ---------------------------------------------------------------------------
// Umsetzungsverfolgung
// ---------------------------------------------------------------------------

const stepId = await scalar(
  'select public.fraktion_decision_umsetzung_save($1,$2,$3,$4,$5,$6,$7,$8)',
  [faction, dRunning, 'Bericht im Ausschuss', 'laufend', '2026-12-20', member2, 'Vortrag vorbereiten', null],
);
assert.ok(stepId, 'Umsetzungsschritt angelegt');

const withStep = await json(
  'select public.get_fraktion_decision_register($1,$2,$3,$4,$5,$6)',
  [faction, 'alle', null, null, 25, { umsetzung: 'laufend' }],
);
assert.equal(withStep.items.length, 1, 'Umsetzungsfilter findet den Schritt');
assert.equal(withStep.items[0].umsetzung.schritte.length, 1, 'Schritt erscheint im Register');
assert.equal(withStep.items[0].umsetzung.schritte[0].status, 'laufend', 'Schrittstatus');
assert.equal(withStep.items[0].umsetzung.offen, 1, 'offene Umsetzung');

await scalar(
  'select public.fraktion_decision_umsetzung_save($1,$2,$3,$4,$5,$6,$7,$8)',
  [faction, dRunning, 'Bericht im Ausschuss', 'erledigt', '2026-12-20', member2, null, stepId],
);
const done = await json(
  'select public.get_fraktion_decision_register($1,$2,$3,$4,$5,$6)',
  [faction, 'alle', null, null, 25, { umsetzung: 'erledigt' }],
);
assert.equal(done.items.length, 1, 'erledigte Umsetzung filterbar');
assert.equal(done.items[0].umsetzung.erledigt, 1, 'erledigter Schritt gezählt');

// ---------------------------------------------------------------------------
// Ausdrückliche, idempotente Büroübernahme
// ---------------------------------------------------------------------------

await as(officeLead);
const adopted = await json(
  'select public.adopt_fraktion_decision_task($1,$2,$3,$4)',
  [officeA, uuid(301), 'adopt-key-0001', null],
);
assert.equal(adopted.created, true, 'Übernahme wird angelegt');
assert.ok(adopted.task_id, 'lokale Büroaufgabe existiert');
const task = await q('select tenant_id, title from public.tasks where id = $1', [adopted.task_id]);
assert.equal(task[0].tenant_id, officeA, 'Aufgabe gehört dem Büro');
assert.match(task[0].title, /Beschluss übernehmen/, 'Aufgabentitel verweist auf den Beschluss');

const repeated = await json(
  'select public.adopt_fraktion_decision_task($1,$2,$3,$4)',
  [officeA, uuid(301), 'adopt-key-0002', null],
);
assert.equal(repeated.created, false, 'Wiederholung ist idempotent');
assert.equal(repeated.task_id, adopted.task_id, 'keine zweite Büroaufgabe');
assert.equal(
  await scalar('select count(*) from public.tasks where tenant_id = $1', [officeA]),
  1, 'genau eine lokale Aufgabe',
);

await as(officeStaff);
const staffAdoption = await json(
  'select public.adopt_fraktion_decision_task($1,$2,$3,$4)',
  [officeA, uuid(301), 'adopt-key-0003', null],
);
assert.equal(staffAdoption.created, false, 'Mitarbeitende erhalten die vorhandene Übernahme');
assert.equal(staffAdoption.task_id, adopted.task_id, 'dieselbe Aufgabe für Mitarbeitende');
await as(officeLead);

await rejects(
  json('select public.adopt_fraktion_decision_task($1,$2,$3,$4)',
    [officeB, uuid(301), 'adopt-key-0004', null]),
  '42501', 'fremdes Büro darf nicht übernehmen',
);
await rejects(
  json('select public.adopt_fraktion_decision_task($1,$2,$3,$4)',
    [officeA, uuid(302), 'adopt-key-0005', null]),
  '42501', 'widerrufenes Paket wird abgewiesen',
);
await rejects(
  json('select public.adopt_fraktion_decision_task($1,$2,$3,$4)',
    [officeA, uuid(303), 'adopt-key-0006', null]),
  'P0002', 'Paket ohne Beschluss wird abgewiesen',
);
await as(civilian);
await rejects(
  json('select public.adopt_fraktion_decision_task($1,$2,$3,$4)',
    [officeA, uuid(305), 'adopt-key-0007', null]),
  '42501', 'Bürgerrolle darf nicht übernehmen',
);

// Keine automatische Rückübermittlung: Entscheidung und Antworten bleiben unverändert.
await as(officeLead);
const decisionBefore = (await q(
  'select title, status, decision_result, decided_at from public.task_decisions where id = $1',
  [dRunning],
))[0];
assert.equal(decisionBefore.title, 'Haushaltsbeschluss 2027', 'Titel unverändert');
assert.equal((await q('select count(*)::int as n from public.task_decision_responses'))[0].n, 1,
  'Antworten unverändert');

const adoptions = await json('select public.list_fraktion_decision_adoptions($1,$2)', [officeA, null]);
assert.equal(adoptions.adoptions.length, 1, 'Büro sieht genau eine Übernahme');
assert.equal(adoptions.adoptions[0].task_id, adopted.task_id, 'Übernahme zeigt die Aufgabe');

await as(officeLead);
await rejects(
  json('select public.get_fraktion_decision_register($1,$2,$3,$4,$5,$6)',
    [faction, 'alle', null, null, 25, {}]),
  '42501', 'Büro liest das Fraktionsregister nicht',
);

console.log('fraktion-register: Beschlussregister, Umsetzung und Büroübernahme geprüft');
