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
const migrationLinks = await readFile(
  new URL('../supabase/migrations/20261204007000_fraktion_arbeitskreis_verknuepfungen.sql', import.meta.url),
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

  // Zentrale Fachobjekte und ihre Zugriffsregeln existieren im echten Schema.
  // Der Test bildet nur die Spalten nach, die die Arbeitskreis-RPCs lesen.
  await db.exec(`
    create table public.legal_acts (id uuid primary key, title text not null default 'Gesetz');
    create table public.parlis_proceedings (
      legislature integer not null, vorgangs_id text not null, titel text not null default 'Vorgang',
      primary key (legislature, vorgangs_id)
    );
    create table public.dossiers (
      id uuid primary key, tenant_id uuid not null references public.tenants(id),
      title text not null
    );
    create table public.fraktion_berater_vorgaenge (
      id uuid primary key, tenant_id uuid not null references public.tenants(id),
      titel text not null default 'Beratungsvorgang'
    );
    create table public.law_fraktion_notes (
      id uuid primary key default gen_random_uuid(),
      fraktion_tenant_id uuid not null references public.tenants(id),
      act_id uuid not null references public.legal_acts(id),
      body text
    );
    create table public.tasks (
      id uuid primary key, tenant_id uuid not null references public.tenants(id),
      title text not null, ball_owner text, status text not null default 'todo'
    );
    create table public.task_decisions (
      id uuid primary key, tenant_id uuid not null references public.tenants(id),
      title text not null
    );
    create function public.is_tenant_member(_tenant uuid, _user uuid)
    returns boolean language sql stable as $$
      select exists (select 1 from public.user_tenant_memberships
        where tenant_id = _tenant and user_id = _user and is_active)
    $$;
    create table private.decision_access (decision_id uuid primary key, user_id uuid not null);
    create function public.can_access_decision(_decision uuid, _user uuid)
    returns boolean language sql stable as $$
      select exists (select 1 from private.decision_access
        where decision_id = _decision and user_id = _user)
    $$;
    grant execute on function public.is_tenant_member(uuid, uuid) to authenticated;
    grant execute on function public.can_access_decision(uuid, uuid) to authenticated;
  `);
  await db.exec(migrationLinks);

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

  // -------------------------------------------------------------------------
  // Fachliche Verknüpfungen, Zuständigkeiten, Fristen, Wiedervorlagen
  // -------------------------------------------------------------------------

  const actId = uuid(30);
  const dossierId = uuid(31);
  const foreignDossierId = uuid(32);
  const beraterId = uuid(33);
  const taskId = uuid(34);
  const accessibleDecisionId = uuid(35);
  const hiddenDecisionId = uuid(36);
  const fachvermerkActId = uuid(37);

  await db.exec('reset role');
  await db.exec(`
    insert into public.legal_acts (id, title) values
      ('${actId}', 'Haushaltsgesetz'), ('${fachvermerkActId}', 'Kommunalabgabengesetz');
    insert into public.parlis_proceedings (legislature, vorgangs_id, titel)
      values (21, '123456', 'Gesetzentwurf Haushalt');
    insert into public.dossiers (id, tenant_id, title) values
      ('${dossierId}', '${faction}', 'Dossier Haushalt'),
      ('${foreignDossierId}', '${otherFaction}', 'Dossier andere Fraktion');
    insert into public.fraktion_berater_vorgaenge (id, tenant_id, titel)
      values ('${beraterId}', '${faction}', 'Beratungsvorgang Haushalt');
    insert into public.law_fraktion_notes (fraktion_tenant_id, act_id, body)
      values ('${faction}', '${fachvermerkActId}', 'Fachvermerk der Fraktion');
    insert into public.tasks (id, tenant_id, title, ball_owner)
      values ('${taskId}', '${faction}', 'Aufgabe Haushalt', 'office');
    insert into public.task_decisions (id, tenant_id, title) values
      ('${accessibleDecisionId}', '${faction}', 'Beschluss Haushalt'),
      ('${hiddenDecisionId}', '${faction}', 'Interner Beschluss');
    insert into private.decision_access (decision_id, user_id)
      values ('${accessibleDecisionId}', '${advisor}');
  `);

  await as(manager);
  await request(faction);
  const linkAct = await scalar(
    'select public.fraktion_arbeitskreis_link_save($1,$2,$3,$4,$5,$6,$7,$8)',
    [faction, circleId, 'gesetzesvorhaben', 'Haushaltsgesetz', actId, null, 'Eckpunkte', null],
  );
  assert.ok(linkAct, 'Gesetzesvorhaben wird verknüpft');
  const linkDossier = await scalar(
    'select public.fraktion_arbeitskreis_link_save($1,$2,$3,$4,$5,$6,$7,$8)',
    [faction, circleId, 'dossier', 'Dossier Haushalt', dossierId, null, null, null],
  );
  const linkParlis = await scalar(
    'select public.fraktion_arbeitskreis_link_save($1,$2,$3,$4,$5,$6,$7,$8)',
    [faction, circleId, 'parlis_vorgang', 'Gesetzentwurf Haushalt', null, '21:123456', null, null],
  );
  const linkTask = await scalar(
    'select public.fraktion_arbeitskreis_link_save($1,$2,$3,$4,$5,$6,$7,$8)',
    [faction, circleId, 'aufgabe', 'Aufgabe Haushalt', taskId, null, null, null],
  );
  const linkBerater = await scalar(
    'select public.fraktion_arbeitskreis_link_save($1,$2,$3,$4,$5,$6,$7,$8)',
    [faction, circleId, 'beratungsvorgang', 'Beratungsvorgang Haushalt', beraterId, null, null, null],
  );
  const linkFachvermerk = await scalar(
    'select public.fraktion_arbeitskreis_link_save($1,$2,$3,$4,$5,$6,$7,$8)',
    [faction, circleId, 'fachvermerk', 'Fachvermerk Haushalt', fachvermerkActId, null, null, null],
  );
  for (const id of [linkDossier, linkParlis, linkTask, linkBerater, linkFachvermerk]) {
    assert.ok(id, 'jede Zielart wird verknüpft');
  }

  await rejects(
    q('select public.fraktion_arbeitskreis_link_save($1,$2,$3,$4,$5,$6)',
      [faction, circleId, 'dossier', 'Fremdes Dossier', foreignDossierId, null]),
    '42501',
    'fremde Dossiers werden nicht verknüpft',
  );
  await rejects(
    q('select public.fraktion_arbeitskreis_link_save($1,$2,$3,$4,$5,$6)',
      [faction, circleId, 'gesetzesvorhaben', 'Unbekannter Rechtsakt', uuid(99), null]),
    '42501',
    'unbekannte Ziele werden abgelehnt',
  );

  data = await overview();
  assert.equal(data.arbeitskreise[0].verknuepfungen.length, 6,
    'nur lesbare Ziele erscheinen in der Übersicht');
  assert.ok(data.arbeitskreise[0].verknuepfungen.some((ziel) => ziel.ziel_art === 'parlis_vorgang'
    && ziel.ziel_key === '21:123456'), 'PARLIS-Vorgang trägt den Schlüssel');

  await q('select public.fraktion_arbeitskreis_zustaendigkeit_set($1,$2,$3,$4,$5,$6,$7)',
    [faction, circleId, member, 'mitwirkung', linkAct, null, true]);
  await q('select public.fraktion_arbeitskreis_zustaendigkeit_set($1,$2,$3,$4,$5,$6,$7)',
    [faction, circleId, advisor, 'federfuehrung', null, topicId, true]);
  data = await overview();
  assert.equal(data.arbeitskreise[0].zustaendigkeiten.length, 2, 'Zuständigkeiten erscheinen');
  await rejects(
    q('select public.fraktion_arbeitskreis_zustaendigkeit_set($1,$2,$3,$4,$5,$6,$7)',
      [faction, circleId, outsider, 'mitwirkung', linkAct, null, true]),
    '42501',
    'Nicht-Fraktionsmitglieder können nicht zuständig sein',
  );
  await q('select public.fraktion_arbeitskreis_zustaendigkeit_set($1,$2,$3,$4,$5,$6,$7)',
    [faction, circleId, member, 'mitwirkung', linkAct, null, false]);
  data = await overview();
  assert.equal(data.arbeitskreise[0].zustaendigkeiten.length, 1, 'Zuständigkeit wird entfernt');

  const fristId = await scalar(
    'select public.fraktion_arbeitskreis_frist_save($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
    [faction, circleId, 'Stellungnahme Haushalt', 'stellungnahme', '2020-01-01', advisor,
      'Frist im Ausschuss', linkAct, null, null],
  );
  data = await overview();
  const frist = data.arbeitskreise[0].fristen.find((entry) => entry.id === fristId);
  assert.ok(frist, 'Frist erscheint im Arbeitskreis');
  assert.equal(frist.ueberfaellig, true, 'Frist wird als überfällig markiert');
  assert.equal(frist.verantwortlich_user_id, advisor, 'Verantwortliche Person wird gespeichert');
  await rejects(
    q('select public.fraktion_arbeitskreis_frist_save($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
      [faction, circleId, 'Frist ohne Ziel', 'ausschuss', '2030-01-01', null, null, null, null, null]),
    '22023',
    'Fristen brauchen eine Verknüpfung oder ein Thema',
  );
  await q('select public.fraktion_arbeitskreis_frist_erledigen($1,$2,$3,$4)',
    [faction, circleId, fristId, '2026-12-04']);
  data = await overview();
  assert.equal(data.arbeitskreise[0].fristen.find((entry) => entry.id === fristId).erledigt_am,
    '2026-12-04', 'Frist wird als erledigt geführt');

  await as(member);
  await request(faction);
  const wiedervorlageId = await scalar(
    'select public.fraktion_arbeitskreis_wiedervorlage_set($1,$2,$3,$4,$5,$6,$7)',
    [faction, circleId, '2020-01-05', 'Rücksprache', linkAct, null, null],
  );
  data = await overview();
  assert.equal(data.arbeitskreise[0].wiedervorlagen.length, 1, 'eigene Wiedervorlage erscheint');
  assert.equal(data.meine_wiedervorlagen.length, 1, 'persönliche Übersicht führt die Wiedervorlage');
  assert.equal(data.meine_wiedervorlagen[0].arbeitskreis_name, 'Arbeitskreis Haushalt');
  assert.equal(data.arbeitskreise[0].wiedervorlagen[0].ueberfaellig, true);

  await as(member2);
  await request(faction);
  data = await overview();
  assert.equal(data.arbeitskreise[0].wiedervorlagen.length, 0,
    'fremde Wiedervorlagen bleiben unsichtbar');
  assert.equal(data.meine_wiedervorlagen.length, 0);
  await rejects(
    q('select public.fraktion_arbeitskreis_wiedervorlage_erledigen($1,$2,$3,true)',
      [faction, circleId, wiedervorlageId]),
    'P0002',
    'fremde Wiedervorlagen können nicht erledigt werden',
  );

  await as(member);
  await request(faction);
  await q('select public.fraktion_arbeitskreis_wiedervorlage_erledigen($1,$2,$3,true)',
    [faction, circleId, wiedervorlageId]);
  data = await overview();
  assert.ok(data.arbeitskreise[0].wiedervorlagen[0].erledigt_am, 'eigene Wiedervorlage wird erledigt');

  // Entscheidungen tragen ihre eigene Zugriffsregel: ohne Leserecht entsteht
  // keine sichtbare Verknüpfung, obwohl die Zeile gespeichert ist.
  await as(advisor);
  await request(faction);
  await scalar(
    'select public.fraktion_arbeitskreis_link_save($1,$2,$3,$4,$5,$6,$7,$8)',
    [faction, circleId, 'entscheidung', 'Beschluss Haushalt', accessibleDecisionId, null, null, null],
  );
  data = await overview();
  assert.equal(data.arbeitskreise[0].verknuepfungen.length, 7,
    'Entscheidung mit Leserecht erscheint');
  assert.ok(data.arbeitskreise[0].verknuepfungen.some((ziel) => ziel.ziel_id === accessibleDecisionId));

  await as(member);
  await request(faction);
  data = await overview();
  assert.equal(data.arbeitskreise[0].verknuepfungen.length, 6,
    'Entscheidung ohne Leserecht bleibt in der Übersicht unsichtbar');
  assert.ok(!data.arbeitskreise[0].verknuepfungen.some((ziel) => ziel.ziel_id === hiddenDecisionId));

  await rejects(
    q('select public.fraktion_arbeitskreis_link_save($1,$2,$3,$4,$5,$6)',
      [faction, circleId, 'entscheidung', 'Interner Beschluss', hiddenDecisionId, null]),
    '42501',
    'Entscheidungen ohne Leserecht werden nicht verknüpft',
  );
  await rejects(
    q('select public.fraktion_arbeitskreis_link_save($1,$2,$3,$4,$5,$6)',
      [faction, circleId, 'dossier', 'Dossier ohne Fraktionsfreigabe', dossierId, null]),
    '42501',
    'einfaches Mitglied darf keine Verknüpfungen anlegen',
  );

  await as(manager);
  await request(faction);
  await q('select public.fraktion_arbeitskreis_link_delete($1,$2,$3)',
    [faction, circleId, linkParlis]);
  data = await overview();
  assert.ok(!data.arbeitskreise[0].verknuepfungen.some((ziel) => ziel.id === linkParlis),
    'Verknüpfung wird entfernt');

  console.log('fraktion-arbeitskreise: alle Prüfungen bestanden');
} finally {
  await db.close();
}
