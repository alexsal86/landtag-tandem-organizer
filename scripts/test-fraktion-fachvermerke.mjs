// Isolierter PGlite-Test der strukturierten Fraktions-Fachvermerke.
//
// Der Test spielt die echten Migrationen gegen ein minimales PostgreSQL-Schema
// und prüft die Servergrenzen: Arten, Fassungsbindung, unveränderliche
// Fassungen, Quellenbezüge, personengetrennte fachliche Prüfung, ausdrückliche
// Empfängerfreigabe an verknüpfte Büros, Widerruf und die Herkunftssicherung
// bei der Übernahme in Brief, Rede und redaktionellen Inhalt.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '../tests/database/node_modules/@electric-sql/pglite/dist/index.js';

const db = new PGlite();
const migrationBase = await readFile(
  new URL('../supabase/migrations/20261204004000_fraktion_arbeitskreise.sql', import.meta.url),
  'utf8',
);
const migration = await readFile(
  new URL('../supabase/migrations/20261204008000_fraktion_fachvermerke.sql', import.meta.url),
  'utf8',
);
const q = async (text, values = []) => (await db.query(text, values)).rows;
const scalar = async (text, values = []) => Object.values((await q(text, values))[0] ?? {})[0];
const uuid = (n) => '08000000-1000-4000-8000-' + String(n).padStart(12, '0');

const faction = uuid(1);
const buero = uuid(2);
const foreignBuero = uuid(3);
const otherFaction = uuid(4);
const manager = uuid(10);
const advisor = uuid(11);
const member = uuid(12);
const officeLead = uuid(13);
const officeStaff = uuid(14);
const foreignLead = uuid(15);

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

const fachvermerke = async (tenantId = faction) => {
  const value = await scalar('select public.fraktion_fachvermerk_overview($1) as result', [tenantId]);
  return (typeof value === 'string' ? JSON.parse(value) : value).fachvermerke;
};

const freigaben = async (tenantId = buero) => {
  const value = await scalar('select public.buero_fachvermerk_freigaben($1) as result', [tenantId]);
  return (typeof value === 'string' ? JSON.parse(value) : value).freigaben;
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
      tenant_type public.tenant_type not null, is_active boolean not null default true,
      is_template boolean not null default false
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
    create function public.is_tenant_member(_tenant uuid, _user uuid)
    returns boolean language sql stable as $$
      select exists (select 1 from public.user_tenant_memberships
        where tenant_id = _tenant and user_id = _user and is_active)
    $$;
    create function public.update_updated_at_column() returns trigger language plpgsql as $$
    begin new.updated_at = now(); return new; end $$;
  `);
  await db.exec(migrationBase);

  await db.exec(`
    create table public.legal_acts (id uuid primary key, title text not null default 'Gesetz');
    create table public.legal_provisions (
      id uuid primary key, act_id uuid not null references public.legal_acts(id),
      label text not null default '§ 1', unique (act_id, id)
    );
    create table public.dossiers (
      id uuid primary key, tenant_id uuid not null references public.tenants(id), title text not null
    );
    create table public.dossier_entries (
      id uuid primary key, tenant_id uuid not null references public.tenants(id),
      dossier_id uuid not null references public.dossiers(id), title text not null default 'Eintrag'
    );
    create table public.knowledge_documents (
      id uuid primary key, tenant_id uuid not null references public.tenants(id), title text not null default 'Dokument'
    );
    create table public.knowledge_questions (
      id uuid primary key, tenant_id uuid not null references public.tenants(id), question text not null default 'Frage'
    );
    create table public.tasks (
      id uuid primary key, tenant_id uuid not null references public.tenants(id), title text not null
    );
    create table public.task_decisions (
      id uuid primary key, tenant_id uuid not null references public.tenants(id), title text not null
    );
    create table private.decision_access (decision_id uuid primary key, user_id uuid not null);
    create function public.can_access_decision(_decision uuid, _user uuid)
    returns boolean language sql stable as $$
      select exists (select 1 from private.decision_access
        where decision_id = _decision and user_id = _user)
    $$;
    create table public.letters (
      id uuid primary key, tenant_id uuid not null references public.tenants(id), title text not null
    );
    create table public.documents (
      id uuid primary key, tenant_id uuid not null references public.tenants(id), title text not null
    );
    create table public.social_content_items (
      id uuid primary key, tenant_id uuid not null references public.tenants(id),
      hook text, core_message text, draft_text text
    );
    create table public.profiles (
      id uuid primary key default gen_random_uuid(), user_id uuid not null,
      tenant_id uuid not null references public.tenants(id), display_name text
    );
    create table public.fraktion_buero_links (
      id uuid primary key default gen_random_uuid(),
      fraktion_tenant_id uuid not null references public.tenants(id),
      buero_tenant_id uuid not null references public.tenants(id),
      valid_from timestamptz not null default now(), valid_until timestamptz
    );
    create view public.fraktion_buero_aktive_links as
      select link.* from public.fraktion_buero_links link
      where tstzrange(link.valid_from, link.valid_until, '[)') @> now();
    grant select on public.fraktion_buero_aktive_links to authenticated, service_role;
    grant execute on function public.is_tenant_member(uuid, uuid) to authenticated;
    grant execute on function public.can_access_decision(uuid, uuid) to authenticated;
  `);
  await db.exec(migration);

  await db.exec(`
    insert into auth.users (id) values
      ('${manager}'),('${advisor}'),('${member}'),('${officeLead}'),
      ('${officeStaff}'),('${foreignLead}');
    insert into public.tenants (id,name,tenant_type) values
      ('${faction}','Fraktion Test','fraktion'),
      ('${buero}','Büro Eins','buero'),
      ('${foreignBuero}','Büro Fremd','buero'),
      ('${otherFaction}','Fraktion Andere','fraktion');
    insert into public.user_tenant_memberships (user_id,tenant_id,role) values
      ('${manager}','${faction}','fraktionsgeschaeftsfuehrer'),
      ('${advisor}','${faction}','parlamentarischer_berater'),
      ('${member}','${faction}','fraktionsmitglied'),
      ('${officeLead}','${buero}','bueroleitung'),
      ('${officeStaff}','${buero}','mitarbeiter'),
      ('${foreignLead}','${foreignBuero}','bueroleitung');
    insert into public.fraktion_buero_links (fraktion_tenant_id, buero_tenant_id)
      values ('${faction}','${buero}');
    insert into public.profiles (user_id, tenant_id, display_name) values
      ('${manager}','${faction}','Max Manager');
    insert into public.legal_acts (id, title) values ('${uuid(40)}','Haushaltsgesetz');
    insert into public.legal_provisions (id, act_id, label)
      values ('${uuid(41)}','${uuid(40)}','§ 7');
    insert into public.dossiers (id, tenant_id, title)
      values ('${uuid(42)}','${faction}','Dossier Haushalt');
    insert into public.dossier_entries (id, tenant_id, dossier_id, title)
      values ('${uuid(43)}','${faction}','${uuid(42)}','Eckpunkte');
    insert into public.knowledge_documents (id, tenant_id, title)
      values ('${uuid(44)}','${faction}','Wissensdokument Haushalt');
  `);

  await as(manager);
  await request(faction);
  assert.deepEqual(await fachvermerke(), [], 'frische Fraktion hat keine Fachvermerke');

  const vermerkId = await scalar(
    'select public.fraktion_fachvermerk_save($1,$2,$3,$4,$5,$6,$7,$8)',
    [faction, 'argumentation', 'Haushaltsargumente', 'Kurzfassung für Büros', uuid(42), null, null, null],
  );
  assert.ok(vermerkId, 'Argumentationsbaustein wird angelegt');

  const version = await scalar(
    'select public.fraktion_fachvermerk_version_save($1,$2,$3,$4,$5)',
    [faction, vermerkId, 'Der Haushalt konsolidiert und investiert zugleich.', 'Erstfassung', null],
  );
  assert.equal(version, 1, 'erste Fassung wird nummeriert');
  await rejects(
    q('select public.fraktion_fachvermerk_version_save($1,$2,$3,$4,$5)',
      [faction, vermerkId, '   ', null, null]),
    '22023',
    'leere Fassungen werden abgelehnt',
  );

  await q('select public.fraktion_fachvermerk_quelle_save($1,$2,$3,$4,$5,$6,$7,$8)',
    [faction, vermerkId, 'dossier', 'Dossier Haushalt', uuid(42), null, null, null]);
  await q('select public.fraktion_fachvermerk_quelle_save($1,$2,$3,$4,$5,$6,$7,$8)',
    [faction, vermerkId, 'norm', 'Haushaltsgesetz § 7', uuid(41), null, '§ 7', null]);
  await q('select public.fraktion_fachvermerk_quelle_save($1,$2,$3,$4,$5,$6,$7,$8)',
    [faction, vermerkId, 'extern', 'Studie', null, 'https://example.org/studie', 'S. 12', null]);
  await rejects(
    q('select public.fraktion_fachvermerk_quelle_save($1,$2,$3,$4,$5,$6,$7,$8)',
      [faction, vermerkId, 'extern', 'Unsichere Quelle', null, 'javascript:alert(1)', null, null]),
    '42501',
    'nicht-http-Quellen werden abgelehnt',
  );
  await rejects(
    q('select public.fraktion_fachvermerk_quelle_save($1,$2,$3,$4,$5,$6,$7,$8)',
      [faction, vermerkId, 'dossier', 'Fremdes Dossier', uuid(45), null, null, null]),
    '42501',
    'fremde Dossiers sind keine Quelle',
  );

  let liste = await fachvermerke();
  assert.equal(liste.length, 1);
  assert.equal(liste[0].quellen.length, 3, 'Quellen werden gespeichert');
  assert.equal(liste[0].versionen[0].version, 1);

  // Personengetrennte fachliche Prüfung.
  await rejects(
    q('select public.fraktion_fachvermerk_pruefen($1,$2,$3,$4)',
      [faction, vermerkId, 'freigegeben', null]),
    '42501',
    'die eigene Fassung kann nicht selbst geprüft werden',
  );
  await as(advisor);
  await request(faction);
  await rejects(
    q('select public.fraktion_fachvermerk_pruefen($1,$2,$3,$4)',
      [faction, vermerkId, 'aenderungen', null]),
    '22023',
    'Änderungswünsche brauchen eine Begründung',
  );
  await q('select public.fraktion_fachvermerk_pruefen($1,$2,$3,$4)',
    [faction, vermerkId, 'freigegeben', 'Fachlich geprüft']);
  liste = await fachvermerke();
  assert.equal(liste[0].status, 'freigegeben', 'Prüfung setzt den Status');
  assert.equal(liste[0].pruefungen[0].ergebnis, 'freigegeben');

  // Nur verknüpfte Büros erhalten eine Freigabe.
  await rejects(
    q('select public.fraktion_fachvermerk_freigeben($1,$2,$3,$4)',
      [faction, vermerkId, [foreignBuero], null]),
    '42501',
    'nicht verknüpfte Büros werden abgelehnt',
  );
  const release = await scalar(
    'select public.fraktion_fachvermerk_freigeben($1,$2,$3,$4)',
    [faction, vermerkId, [buero, buero], 'Zur Verwendung freigegeben'],
  );
  const releaseJson = typeof release === 'string' ? JSON.parse(release) : release;
  assert.equal(releaseJson.freigaben.length, 1, 'Empfänger werden dedupliziert und einmal freigegeben');
  await rejects(
    q('select public.fraktion_fachvermerk_save($1,$2,$3,$4,$5,$6,$7,$8)',
      [faction, 'argumentation', 'Nachträglich geändert', null, null, null, null, vermerkId]),
    '40001',
    'freigegebene Fachvermerke bleiben unverändert',
  );

  // Einfache Fraktionsmitglieder dürfen weder schreiben noch freigeben.
  await as(member);
  await request(faction);
  await rejects(
    q('select public.fraktion_fachvermerk_save($1,$2,$3,$4)',
      [faction, 'bewertung', 'Unbefugt', null]),
    '42501',
    'einfache Mitglieder legen keine Fachvermerke an',
  );
  await rejects(
    q('select public.fraktion_fachvermerk_freigeben($1,$2,$3,$4)',
      [faction, vermerkId, [buero], null]),
    '42501',
    'einfache Mitglieder geben nicht frei',
  );
  await as(officeLead);
  await request(buero);
  let bueroSicht = await freigaben();
  assert.equal(bueroSicht.length, 1, 'Büro sieht die Freigabe');
  assert.equal(bueroSicht[0].titel, 'Haushaltsargumente');
  assert.equal(bueroSicht[0].quellen.length, 3, 'Quellen erreichen das Büro');
  assert.equal(bueroSicht[0].fraktion_name, 'Fraktion Test');

  await as(foreignLead);
  await request(foreignBuero);
  assert.deepEqual(await freigaben(foreignBuero), [],
    'Büro ohne Freigabe sieht keine Bausteine');
  await request(buero);
  await rejects(freigaben(), '42501', 'falscher Request-Kontext wird abgelehnt');

  // Übernahme in Brief, Rede und redaktionellen Inhalt mit Herkunft.
  await db.exec('reset role');
  const letterId = uuid(50);
  const speechId = uuid(51);
  const postId = uuid(52);
  const foreignLetterId = uuid(53);
  await db.exec(`
    insert into public.letters (id, tenant_id, title) values
      ('${letterId}','${buero}','Brief an Ministerium'),
      ('${foreignLetterId}','${foreignBuero}','Fremder Brief');
    insert into public.documents (id, tenant_id, title) values
      ('${speechId}','${buero}','Rede Haushalt');
    insert into public.social_content_items (id, tenant_id, hook, core_message, draft_text) values
      ('${postId}','${buero}','Haushalt erklärt','Kernbotschaft','Entwurf');
  `);

  await as(officeStaff);
  await request(buero);
  const freigabeId = (await freigaben())[0].freigabe_id;
  const adoptionId = await scalar(
    'select public.buero_fachvermerk_uebernehmen($1,$2,$3,$4)',
    [buero, freigabeId, 'brief', letterId],
  );
  assert.ok(adoptionId, 'Übernahme in einen Brief wird gespeichert');
  await rejects(
    q('select public.buero_fachvermerk_uebernehmen($1,$2,$3,$4)',
      [buero, freigabeId, 'brief', letterId]),
    '40001',
    'doppelte Übernahme in dasselbe Ziel wird abgelehnt',
  );
  await rejects(
    q('select public.buero_fachvermerk_uebernehmen($1,$2,$3,$4)',
      [buero, freigabeId, 'brief', foreignLetterId]),
    '42501',
    'fremde Ziele werden abgelehnt',
  );
  await q('select public.buero_fachvermerk_uebernehmen($1,$2,$3,$4)',
    [buero, freigabeId, 'rede', speechId]);
  await q('select public.buero_fachvermerk_uebernehmen($1,$2,$3,$4)',
    [buero, freigabeId, 'redaktionell', postId]);

  const adoptions = await scalar('select public.buero_fachvermerk_uebernahmen($1) as result', [buero]);
  const adoptionList = typeof adoptions === 'string' ? JSON.parse(adoptions) : adoptions;
  assert.equal(adoptionList.length, 3, 'alle drei Zielarten werden dokumentiert');
  const herkunft = adoptionList.find((entry) => entry.ziel_art === 'brief').herkunft;
  assert.equal(herkunft.fraktion_name, 'Fraktion Test', 'Herkunft nennt die Fraktion');
  assert.equal(herkunft.fachvermerk_titel, 'Haushaltsargumente');
  assert.equal(herkunft.version, 1, 'Herkunft ist an die Fassung gebunden');
  assert.equal(herkunft.ziel_titel, 'Brief an Ministerium');
  assert.ok(herkunft.quellen.length === 3, 'Herkunft trägt die Quellen');
  assert.equal(herkunft.autor_name, 'Max Manager', 'Herkunft nennt die Autorin oder den Autor');

  await as(officeStaff);
  await request(faction);
  await rejects(
    q('select public.buero_fachvermerk_uebernehmen($1,$2,$3,$4)',
      [buero, freigabeId, 'brief', letterId]),
    '42501',
    'Übernahme verlangt den Bürokontext',
  );

  // Nach einer neuen Fassung ist die alte Freigabe nicht mehr freigabefähig.
  await as(manager);
  await request(faction);
  const nextVersion = await scalar(
    'select public.fraktion_fachvermerk_version_save($1,$2,$3,$4,$5)',
    [faction, vermerkId, 'Neue Fassung mit aktualisierten Zahlen.', 'Zahlen aktualisiert', null],
  );
  assert.equal(nextVersion, 2, 'neue Fassung wird angelegt');
  liste = await fachvermerke();
  assert.equal(liste[0].status, 'entwurf', 'neue Fassung setzt den Status zurück');
  await rejects(
    q('select public.fraktion_fachvermerk_freigeben($1,$2,$3,$4)',
      [faction, vermerkId, [buero], null]),
    '22023',
    'ohne Prüfung der aktuellen Fassung keine Freigabe',
  );

  // Fassungen sind unveränderlich, Freigaben werden widerrufen.
  await db.exec('reset role');
  await rejects(
    db.exec(`update public.fraktion_fachvermerk_versionen set body = 'manipuliert'
      where vermerk_id = '${vermerkId}' and version = 1`),
    '40001',
    'Fassungen können nicht überschrieben werden',
  );
  await as(manager);
  await request(faction);
  await q('select public.fraktion_fachvermerk_freigabe_widerrufen($1,$2,$3)',
    [faction, releaseJson.freigaben[0], 'Zurückgezogen']);
  await rejects(
    q('select public.fraktion_fachvermerk_freigabe_widerrufen($1,$2,$3)',
      [faction, releaseJson.freigaben[0], 'Nochmal']),
    '40001',
    'ein Widerruf ist endgültig',
  );
  await as(officeLead);
  await request(buero);
  assert.deepEqual(await freigaben(), [], 'widerrufene Freigaben verschwinden beim Büro');
  await rejects(
    q('select public.buero_fachvermerk_uebernehmen($1,$2,$3,$4)',
      [buero, freigabeId, 'brief', foreignLetterId]),
    '40001',
    'widerrufene Freigaben erlauben keine Übernahme',
  );

  // Normkommentare brauchen Rechtsvorschrift und Norm.
  await as(advisor);
  await request(faction);
  await rejects(
    q('select public.fraktion_fachvermerk_save($1,$2,$3,$4,$5,$6,$7,$8)',
      [faction, 'normkommentar', 'Kommentar', null, null, uuid(40), null, null]),
    '22023',
    'Normkommentare brauchen eine Norm',
  );
  const commentId = await scalar(
    'select public.fraktion_fachvermerk_save($1,$2,$3,$4,$5,$6,$7,$8)',
    [faction, 'normkommentar', 'Kommentar § 7', null, null, uuid(40), uuid(41), null],
  );
  assert.ok(commentId, 'Normkommentar wird angelegt');

  await as(manager);
  await rejects(
    db.exec('select * from public.fraktion_fachvermerke'),
    '42501',
    'direkter Tabellenzugriff bleibt gesperrt',
  );

  await as(manager);
  await request(otherFaction);
  await rejects(fachvermerke(faction), '42501', 'fremder Request-Kontext wird abgelehnt');
  await request(faction);
  await rejects(fachvermerke(otherFaction), '42501', 'fremde Fraktion wird nicht gelesen');

  console.log('fraktion-fachvermerke: alle Prüfungen bestanden');
} finally {
  await db.close();
}
