// Isolierter PGlite-Test der vorbereiteten Fraktionsentscheidungsengine.
//
// Geprüft werden die echten Migrationen 20261204001900,
// 20261202010000, 20261202040000, 20261204002301 und 20261204002302
// gegen ein minimales, aber echtes PostgreSQL-Schema:
//
//  * Rollenrechte der sechs Fraktionsaktionen (Default Deny, Freischaltsperre),
//  * unveränderliche Entwurfsfassung und aufbewahrte Löschsperre,
//  * Teilnehmerverwaltung und typgerechte Teilnahme,
//  * eingefrorene Antwortoptionen, Beschlussregel, Frist und Sichtbarkeit,
//  * persönliche Stimme über den vorhandenen respond_to_decision-Pfad,
//  * Mitzeichnung und fachliche Freigabe als getrennte Aktionspfade,
//  * politischer Beschluss nur für fraktionsmitglied mit persönlichem Stimmrecht,
//  * unveränderte Büroentscheidungen und alternative Schreibpfade,
//  * zwei getrennte Konten: parlamentarische Beratung erstellt, der aus dem
//    zugeordneten Büro abgeleitete Abgeordnete liest und antwortet.
//
// Die neue Migration ergänzt nur private.fraktion_decision_allowed; die
// vorhandenen Teilnehmer- und Stimmguards nutzen diese Prüfung bereits.
//
// Der Test ersetzt keine Sicherheitsabnahme gegen eine echte
// Supabase-/PostgreSQL-Instanz. Er belegt die Datenbankregeln der
// Migrationen in einer isolierten Instanz und nutzt für positive Antworten
// den tatsächlichen Schreibpfad der bestehenden Entscheidungsengine.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '../tests/database/node_modules/@electric-sql/pglite/dist/index.js';

const db = new PGlite();
const migration = file => readFile(new URL('../supabase/migrations/' + file, import.meta.url), 'utf8');
const q = async (text, values = []) => (await db.query(text, values)).rows;
const scalar = async (text, values = []) => Object.values((await q(text, values))[0] ?? {})[0];
const uuid = n => '02300000-1000-4000-8000-' + String(n).padStart(12, '0');

const office = uuid(1);
const faction = uuid(3);
const factionWithoutRelease = uuid(4);
const managing = uuid(10);
const advising = uuid(11);
const secretary = uuid(12);
const member = uuid(13);
const member2 = uuid(15);
const outsider = uuid(14);
const deputy = uuid(16);

async function as(user, role = 'authenticated') {
  await db.exec('reset role');
  await scalar("select set_config('request.jwt.claim.sub',$1,false)", [user ?? '']);
  await scalar("select set_config('request.jwt.claim.role',$1,false)", [role]);
  await scalar("select set_config('request.headers','{}',false)");
  await scalar("select set_config('request.method','',false)");
  await db.exec('set role ' + role);
}

async function request(tenantId, path = '/rpc/create_fraktion_decision') {
  await scalar("select set_config('request.method','POST',false)");
  await scalar("select set_config('request.path',$1,false)", [path]);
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

const member_ = 'insert into public.user_tenant_memberships (user_id,tenant_id,role) values ($1,$2,$3)';
const actions = [
  'fraktion.decisions.read', 'fraktion.decisions.manage', 'fraktion.decisions.vote',
  'fraktion.decisions.cosign', 'fraktion.decisions.approve', 'fraktion.decisions.finalize',
];
const allFactionRoles = "array['fraktionsgeschaeftsfuehrer','parlamentarischer_berater','fraktionsverwaltung','fraktionsmitglied']::public.app_role[]";

const create = (id, tenantId, kind, data, participants, header = tenantId) => async () => {
  await request(header);
  return q(
    'select public.create_fraktion_decision($1,$2,$3,$4::jsonb,$5::jsonb,$6::uuid[]) as decision',
    [id, tenantId, kind, JSON.stringify({ version: 'v1', body: 'Beschlussvorschlag der Fraktion' }),
      JSON.stringify(data), participants],
  );
};
const draftData = (title = 'Fraktionsbeschluss Haushalt') => ({
  title,
  description: 'Beschluss über die Fraktionslinie zum Haushalt.',
  response_options: [
    { key: 'ja', label: 'Ja', outcome: 'accept' },
    { key: 'nein', label: 'Nein', outcome: 'reject' },
  ],
  decision_rule: { type: 'majority' },
  response_deadline: null,
});

try {
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create role service_role nologin bypassrls;
    create schema auth;
    create schema private;
    grant usage on schema public, auth, private to authenticated, service_role;
    grant usage on schema public to anon;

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
      id uuid primary key, tenant_type public.tenant_type not null,
      is_active boolean not null default true
    );
    create table public.user_tenant_memberships (
      user_id uuid not null, tenant_id uuid not null references public.tenants(id),
      role text not null, is_active boolean not null default true,
      primary key (user_id, tenant_id)
    );
    create table public.profiles (
      user_id uuid primary key, display_name text, avatar_url text, badge_color text
    );
    create table public.action_permissions (
      tenant_id uuid not null, action_key text not null,
      allowed_roles public.app_role[] not null, primary key (tenant_id, action_key)
    );
    create table public.superadmin_users (user_id uuid primary key);
  create table auth.users (id uuid primary key);
  create table public.audit_log_entries (
    id bigserial primary key, tenant_id uuid, user_id uuid, action text, payload jsonb
  );
  create table public.user_status (
    user_id uuid primary key, tenant_id uuid not null, status_type text, notifications_enabled boolean
  );
  create table public.user_roles (user_id uuid not null, role public.app_role not null);
  create table public.fraktion_buero_links (
    id uuid primary key default gen_random_uuid(),
    fraktion_tenant_id uuid not null references public.tenants(id),
    buero_tenant_id uuid not null references public.tenants(id),
    valid_from timestamptz not null default statement_timestamp(),
    valid_until timestamptz,
    created_at timestamptz not null default statement_timestamp()
  );
  create function public.is_superadmin(_user_id uuid) returns boolean
  language sql stable security definer set search_path = pg_catalog as $$
    select exists (select 1 from public.superadmin_users s where s.user_id = _user_id)
  $$;
  create function public.is_tenant_action_allowed(_user_id uuid, _tenant_id uuid, _action_key text)
  returns boolean language sql stable security definer set search_path = pg_catalog as $$
    select exists (
      select 1 from public.user_tenant_memberships m
      join public.action_permissions p on p.tenant_id = m.tenant_id and p.action_key = _action_key
      where m.user_id = _user_id and m.tenant_id = _tenant_id and m.is_active
        and m.role::text = any(p.allowed_roles::text[])
    )
  $$;

    create function public.tenant_role_matches_type(_role text, _type public.tenant_type)
    returns boolean language sql immutable as $$
      select case
        when _type = 'buero' then _role in ('abgeordneter','bueroleitung','mitarbeiter','praktikant')
        when _type = 'fraktion' then _role in
          ('fraktionsgeschaeftsfuehrer','parlamentarischer_berater','fraktionsverwaltung','fraktionsmitglied')
        else false end
    $$;
    create function public.active_tenant_role_internal(_user uuid, _tenant uuid)
    returns text language sql stable security definer set search_path = pg_catalog as $$
      select m.role from public.user_tenant_memberships m
      join public.tenants t on t.id = m.tenant_id
      where m.user_id = _user and m.tenant_id = _tenant and m.is_active and t.is_active
    $$;
    create function public.is_tenant_config_admin(_tenant uuid)
    returns boolean language sql stable security definer set search_path = pg_catalog as $$
      select coalesce(public.active_tenant_role_internal(auth.uid(), _tenant) = 'fraktionsgeschaeftsfuehrer', false)
    $$;
    create function public.decision_response_label(_key text)
    returns text language sql immutable as $$
      select case _key
        when 'yes' then 'Ja'
        when 'no' then 'Nein'
        when 'question' then 'Rückfrage'
        when 'comment' then 'Rückmeldung'
        else _key
      end
    $$;
    create function private.unambiguous_office(_user uuid)
    returns uuid language sql stable as $$ select null::uuid $$;
    create function private.matches_office_request(_tenant uuid)
    returns boolean language sql stable security definer set search_path = pg_catalog as $$
      select case
        when auth.role() = 'service_role'
          or nullif(current_setting('request.method', true), '') is null then true
        when _tenant is null or auth.uid() is null then false
        else coalesce(
          lower(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-tenant-id') = _tenant::text,
          private.unambiguous_office(auth.uid()) = _tenant,
          false)
      end
    $$;
    create function public.is_tenant_member(_tenant uuid, _user uuid)
    returns boolean language sql stable security definer set search_path = pg_catalog as $$
      select exists (
        select 1 from public.user_tenant_memberships m
        join public.tenants t on t.id = m.tenant_id
        where m.user_id = _user and m.tenant_id = _tenant and m.is_active and t.is_active
          and t.tenant_type = 'buero' and public.tenant_role_matches_type(m.role, t.tenant_type)
      )
    $$;
    create function private.office_actions()
    returns text[] language sql immutable as $$
      select array['knowledge.write','letter.send','decision.archive','tenant.invite_user']
    $$;
    create function public.permission_action_decision(
      _user uuid, _tenant uuid, _action text, _simulate_role text default null
    ) returns jsonb language plpgsql stable security definer set search_path = pg_catalog as $$
    declare
      target public.tenant_type;
      member_role text;
      allowed public.app_role[];
      is_allowed boolean := false;
      source text := 'membership';
    begin
      select t.tenant_type into target from public.tenants t where t.id = _tenant and t.is_active;
      member_role := coalesce(_simulate_role, public.active_tenant_role_internal(_user, _tenant));
      if target is null or nullif(btrim(_action), '') is null then
        is_allowed := false;
      elsif (target = 'buero' and _action <> all(private.office_actions()))
         or (target = 'fraktion' and cardinality(public.fraktion_action_roles(_action)) = 0) then
        is_allowed := false;
        source := 'default';
      elsif target = 'buero' and _simulate_role is null
         and not private.matches_office_request(_tenant) then
        is_allowed := false;
      elsif not public.tenant_role_matches_type(member_role, target) then
        is_allowed := false;
      else
        select p.allowed_roles into allowed from public.action_permissions p
        where p.tenant_id = _tenant and p.action_key = _action;
        if allowed is null then
          is_allowed := false;
          source := 'default';
        else
          if target = 'fraktion' then
            select array(select r from unnest(allowed) r where r = any(public.fraktion_action_roles(_action)))
            into allowed;
          end if;
          is_allowed := coalesce(member_role = any(allowed::text[]), false);
          source := 'rule';
        end if;
      end if;
      return jsonb_build_object('allowed', is_allowed, 'source', source, 'role', member_role);
    end $$;

    create table public.task_decisions (
      id uuid primary key, tenant_id uuid not null references public.tenants(id),
      task_id uuid, case_item_id uuid, case_file_id uuid, meeting_id uuid,
      title text, description text, response_options jsonb, decision_rule jsonb,
      response_deadline timestamptz, created_by uuid, visible_to_all boolean not null default false,
      status text not null default 'open', phase text, priority integer,
      decided_at timestamptz, implementation_started_at timestamptz,
      archived_at timestamptz, archived_by uuid, decision_result jsonb,
      created_at timestamptz not null default now(), updated_at timestamptz
    );
    create table public.task_decision_participants (
      id uuid primary key default gen_random_uuid(),
      decision_id uuid not null references public.task_decisions(id),
      user_id uuid not null, invited_at timestamptz not null default now()
    );
    create table public.task_decision_responses (
      id uuid primary key default gen_random_uuid(),
      decision_id uuid not null references public.task_decisions(id),
      participant_id uuid not null references public.task_decision_participants(id),
      response_type text, comment text, parent_response_id uuid, creator_response text,
      created_at timestamptz not null default now(), updated_at timestamptz
    );
    create table public.quick_notes (
      id uuid primary key, user_id uuid, tenant_id uuid, decision_id uuid,
      deleted_at timestamptz
    );

    create function public.can_access_decision(p_decision_id uuid, p_user_id uuid)
    returns boolean language sql stable security definer set search_path = pg_catalog as $$
      select exists (
        select 1 from public.task_decisions td
        where td.id = p_decision_id and p_user_id is not null
          and public.is_tenant_member(td.tenant_id, p_user_id)
          and (td.created_by = p_user_id or td.visible_to_all
            or exists (select 1 from public.task_decision_participants p
              where p.decision_id = td.id and p.user_id = p_user_id))
      )
    $$;
    create function public.user_can_access_task_decision(p_decision_id uuid, p_user_id uuid)
    returns boolean language sql stable security definer set search_path = pg_catalog as $$
      select public.can_access_decision(p_decision_id, p_user_id)
    $$;

    create function public.create_work_decision(
      p_id uuid, p_data jsonb, p_participants uuid[], p_note_id uuid default null
    ) returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
    declare inserted public.task_decisions;
    begin
      insert into public.task_decisions (
        id, tenant_id, title, description, response_options, decision_rule,
        response_deadline, created_by, visible_to_all, status
      ) values (
        p_id, (p_data->>'tenant_id')::uuid, p_data->>'title', p_data->>'description',
        p_data->'response_options', p_data->'decision_rule',
        (p_data->>'response_deadline')::timestamptz, auth.uid(),
        coalesce((p_data->>'visible_to_all')::boolean, false), 'open'
      ) returning * into inserted;
      insert into public.task_decision_participants (decision_id, user_id)
      select distinct p_id, participant from unnest(p_participants) participant;
      return to_jsonb(inserted);
    end $$;
    create function public.create_work_decision(
      p_id uuid, p_data jsonb, p_participants uuid[], p_tenant_id uuid, p_note_id uuid default null
    ) returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
    begin
      if auth.uid() is null then
        raise exception 'Anmeldung erforderlich' using errcode = '42501';
      end if;
      if p_tenant_id is null or not public.is_tenant_member(p_tenant_id, auth.uid()) then
        raise exception 'Keine Mitgliedschaft im gewählten Mandanten.' using errcode = '42501';
      end if;
      if coalesce((p_data->>'tenant_id')::uuid, '00000000-0000-0000-0000-000000000000'::uuid) <> p_tenant_id then
        raise exception 'Die Entscheidung muss im gewählten Mandanten angelegt werden.' using errcode = '42501';
      end if;
      return public.create_work_decision(
        p_id => p_id, p_data => p_data, p_participants => p_participants, p_note_id => p_note_id);
    end $$;

    create function public.decision_tenant_guard(_decision_id uuid, _tenant_id uuid)
    returns void language plpgsql stable security definer set search_path = pg_catalog as $$
    begin
      if auth.uid() is null then
        raise exception 'Bitte anmelden.' using errcode = '42501';
      end if;
      if _tenant_id is null or not public.is_tenant_member(_tenant_id, auth.uid()) then
        raise exception 'Keine Mitgliedschaft im gewählten Mandanten.' using errcode = '42501';
      end if;
      if _decision_id is null or not exists (
        select 1 from public.task_decisions d
        where d.id = _decision_id and d.tenant_id = _tenant_id
      ) then
        raise exception 'Die Entscheidung gehört nicht zum gewählten Mandanten.' using errcode = '42501';
      end if;
    end $$;

    create function private.legacy_office_tenant(_tenant uuid)
    returns boolean language sql stable as $$
      select exists (select 1 from public.tenants t where t.id = _tenant and t.tenant_type = 'buero')
    $$;
    create policy legacy_office_tenant_only on public.task_decisions
      using (private.legacy_office_tenant(tenant_id))
      with check (private.legacy_office_tenant(tenant_id));

    grant all on all tables in schema public to authenticated, service_role;
  `);

  // Reihenfolge wie in der Produktion: Die allgemeine Beschlussermittlung
  // entsteht vor der Fraktionserweiterung; letztere ersetzt die Freigabeprüfung.
  await db.exec(await migration('20261202300000_decision_outcome_rules.sql'));
  await db.exec(await migration('20261204001900_fraktion_decision_procedures.sql'));
  await db.exec(await migration('20261202010000_decision_single_vote_write_path.sql'));
  await db.exec(await migration('20261202040000_decision_server_side_rules.sql'));
  await db.exec(await migration('20261204002301_fraktion_decision_completion.sql'));
  await db.exec(await migration('20261204002302_fraktion_decision_vote_rights.sql'));
  await db.exec(await migration('20261204002900_fraktion_decision_personal_projection.sql'));
  await db.exec(await migration('20261204010201_fraktion_abgeordnete_teilnahme.sql'));
  await db.exec(await migration('20261205130000_fraktion_abgeordnete_stimmrecht.sql'));

  // Ausgangsdaten: zwei Fraktionen, ein Büro und persönliche Mitgliedschaften.
  await q("insert into public.tenants (id,tenant_type) values ($1,'buero'),($2,'fraktion'),($3,'fraktion')",
    [office, faction, factionWithoutRelease]);
  await q(member_, [managing, faction, 'fraktionsgeschaeftsfuehrer']);
  await q(member_, [advising, faction, 'parlamentarischer_berater']);
  await q(member_, [secretary, faction, 'fraktionsverwaltung']);
  await q(member_, [member, faction, 'fraktionsmitglied']);
  await q(member_, [member2, faction, 'fraktionsmitglied']);
  await q(member_, [managing, factionWithoutRelease, 'fraktionsgeschaeftsfuehrer']);
  await q(member_, [managing, office, 'bueroleitung']);
  await q(member_, [advising, office, 'mitarbeiter']);
  // Der Abgeordnete des zugeordneten Büros nimmt über die Zuordnung teil.
  await q(member_, [deputy, office, 'abgeordneter']);
  await q('insert into auth.users (id) values ($1)', [deputy]);
  await q("insert into public.profiles (user_id,display_name) values ($1,'Abgeordneter')", [deputy]);

  // 1. Default Deny: ohne Freischaltung sind alle sechs Aktionen gesperrt.
  await as(managing);
  await request(faction);
  assert.deepEqual(
    await scalar('select public.fraktion_decision_capabilities($1)', [faction]),
    { read: false, manage: false, vote: false, cosign: false, approve: false, finalize: false },
    'Ohne Freischaltung bleiben alle Fraktionsaktionen gesperrt',
  );
  await rejects(
    create(uuid(100), faction, 'beschluss', draftData(), [advising, member])(),
    '42501', 'Anlegen ohne Freischaltsperre',
  );

  // 2. Ausdrücklich konfigurierte Aktionen und Freischaltung (nur im Test).
  await db.exec('reset role');
  for (const action of actions) {
    await q('insert into public.action_permissions (tenant_id,action_key,allowed_roles) values ($1,$2,' + allFactionRoles + ')',
      [faction, action]);
  }
  await q('insert into private.fraktion_decision_release (tenant_id,approved_at,evidence) values ($1,now(),$2)',
    [faction, 'isolierter PGlite-Test, keine Sicherheitsabnahme']);

  // Die aktive Zuordnung nimmt die Abgeordneten des Büros in die Fraktion auf.
  await q('insert into public.fraktion_buero_links (fraktion_tenant_id,buero_tenant_id) values ($1,$2)',
    [faction, office]);
  assert.equal(
    await scalar(
      "select count(*)::int from public.user_tenant_memberships where user_id=$1 and tenant_id=$2 and role='abgeordneter' and is_active",
      [deputy, faction],
    ),
    1,
    'Die Büro-Zuordnung nimmt den Abgeordneten in die Fraktion auf',
  );
  // Bestehende Mandanten tragen die Aktionsregeln aus der Zeit vor der
  // Ableitung; die Upgrade-Migration gleicht sie an die Obergrenze an.
  await db.exec(await migration('20261205130000_fraktion_abgeordnete_stimmrecht.sql'));

  // 3. Rollenrechte werden je Aktion und Rolle ausgewertet.
  const capabilities = async user => {
    await as(user);
    await request(faction);
    return scalar('select public.fraktion_decision_capabilities($1)', [faction]);
  };
  assert.deepEqual(await capabilities(managing), {
    read: true, manage: true, vote: false, cosign: true, approve: false, finalize: true,
  }, 'Geschäftsführung stimmt nicht persönlich ab');
  assert.deepEqual(await capabilities(advising), {
    read: true, manage: true, vote: false, cosign: true, approve: true, finalize: false,
  }, 'Parlamentarische Beratung stimmt nicht persönlich ab');
  assert.deepEqual(await capabilities(secretary), {
    read: true, manage: false, vote: false, cosign: false, approve: false, finalize: false,
  }, 'Fraktionsverwaltung stimmt nicht persönlich ab');
  assert.deepEqual(await capabilities(member), {
    read: true, manage: false, vote: true, cosign: true, approve: false, finalize: false,
  }, 'Fraktionsmitglied trägt die persönliche Stimme');

  // 4. Positiver Beschluss: Entwurfsfassung, Hash, Teilnehmende, Entscheidung.
  await as(managing);
  await request(faction);
  const decisionId = uuid(101);
  const created = (await create(decisionId, faction, 'beschluss', draftData(), [member, member2])())[0].decision;
  assert.equal(created.id, decisionId);
  assert.equal(created.tenant_id, faction);
  assert.equal(created.created_by, managing);
  assert.equal(created.title, 'Fraktionsbeschluss Haushalt');
  await db.exec('reset role');
  assert.equal(await scalar('select count(*) from private.fraktion_decision_versions'), 1);
  assert.equal(
    await scalar('select length(content_hash) from private.fraktion_decision_versions where decision_id=$1', [decisionId]),
    64, 'Die Fassung speichert den SHA-256-Wert',
  );
  assert.equal(
    await scalar('select count(*) from public.task_decision_participants where decision_id=$1', [decisionId]),
    2, 'Genau die übergebenen Teilnehmenden werden angelegt',
  );

  // Wiederholter identischer Aufruf ist idempotent.
  await as(managing);
  await request(faction);
  const replayed = (await create(decisionId, faction, 'beschluss', draftData(), [member2, member])())[0].decision;
  assert.equal(replayed.id, decisionId);
  await db.exec('reset role');
  assert.equal(await scalar('select count(*) from private.fraktion_decision_versions'), 1);
  assert.equal(await scalar('select count(*) from public.task_decision_participants where decision_id=$1', [decisionId]), 2);
  await as(managing);
  await request(faction);
  await rejects(
    create(decisionId, faction, 'beschluss', draftData('Anderer Titel'), [member2, member])(),
    '40001', 'Abweichender Wiederholungsauftrag',
  );

  // 5. Der zentrale Lesepfad folgt der Fraktionsmitgliedschaft (Vervollständigung).
  await db.exec('reset role');
  const contentHash = await scalar(
    'select content_hash from private.fraktion_decision_versions where decision_id=$1', [decisionId]);
  await as(member);
  await request(faction);
  assert.deepEqual(
    await scalar('select public.get_fraktion_decision_version($1,$2)', [decisionId, faction]),
    {
      kind: 'beschluss',
      draft: { version: 'v1', body: 'Beschlussvorschlag der Fraktion' },
      hash: contentHash,
    },
  );
  assert.equal(await scalar('select public.can_access_decision($1,$2)', [decisionId, member]), true);
  assert.equal(await scalar('select public.can_access_decision($1,$2)', [decisionId, advising]), false);
  assert.equal(await scalar('select public.user_can_access_task_decision($1,$2)', [decisionId, member2]), true);
  assert.equal(await scalar('select public.can_access_decision($1,$2)', [decisionId, outsider]), false);
  assert.equal(
    await scalar('select count(*) from public.list_decision_profiles($1,$2::uuid[])', [faction, [member, member2]]),
    2,
    'Die Fraktionsprojektion liefert nur die angefragten persönlichen Mitglieder',
  );
  assert.equal(
    await scalar('select count(*) from public.list_decision_profiles($1,$2::uuid[])', [faction, [outsider]]),
    0,
    'Die Fraktionsprojektion liefert keine Personen ohne Mitgliedschaft',
  );
  const versionProjection = await scalar(
    'select jsonb_agg(to_jsonb(v)) from public.get_fraktion_decision_versions($1,$2::uuid[]) v',
    [faction, [decisionId]],
  );
  assert.equal(versionProjection[0].procedure_kind, 'beschluss');
  assert.equal(versionProjection[0].draft_version.version, 'v1');
  assert.equal(versionProjection[0].content_hash, contentHash);
  await as(outsider);
  await request(faction);
  await rejects(
    q('select * from public.list_decision_profiles($1,$2::uuid[])', [faction, [member]]),
    '42501', 'Fremde sehen keine Fraktionsprofile',
  );
  await as(member);
  await request(faction);
  await request(office);
  await rejects(
    q('select public.get_fraktion_decision_version($1,$2)', [decisionId, faction]),
    '42501', 'Fremder Anfragekontext beim Lesen der Fassung',
  );
  await request(faction);

  // Büro-Entscheidungen bleiben unverändert lesbar (Regression).
  await as(managing);
  await request(faction);
  const officeDecision = uuid(102);
  await q("insert into public.task_decisions (id,tenant_id,title,created_by,status,response_options) values ($1,$2,$3,$4,$5,'[{\"key\":\"ja\"},{\"key\":\"nein\"}]'::jsonb)",
    [officeDecision, office, 'Büroentscheidung', advising, 'open']);
  await q('insert into public.task_decision_participants (decision_id,user_id) values ($1,$2)',
    [officeDecision, managing]);
  assert.equal(await scalar('select public.can_access_decision($1,$2)', [officeDecision, advising]), true);
  assert.equal(await scalar('select public.can_access_decision($1,$2)', [officeDecision, outsider]), false);
  await as(managing);
  await request(office);
  const officeVote = (await q('select public.respond_to_decision($1,$2) as result', [officeDecision, 'ja']))[0].result;
  assert.equal(officeVote.response_type, 'ja', 'Büroentscheidungen antworten unverändert über den vorhandenen Schreibpfad');

  // 6. Negativfälle: Rollen, Mandant, Teilnehmende und Entwurf.
  await as(secretary);
  await request(faction);
  await rejects(
    create(uuid(103), faction, 'beschluss', draftData(), [advising])(),
    '42501', 'Fraktionsverwaltung darf kein Verfahren vorbereiten',
  );
  await as(managing);
  await rejects(
    create(uuid(104), faction, 'beschluss', draftData(), [advising], office)(),
    '42501', 'Fremder Anfragekontext (x-tenant-id)',
  );
  await request(factionWithoutRelease);
  await rejects(
    create(uuid(105), factionWithoutRelease, 'beschluss', draftData(), [advising])(),
    '42501', 'Anlegen ohne Freischaltung im zweiten Mandanten',
  );
  await request(faction);
  await rejects(
    create(uuid(106), faction, 'beschluss', draftData(), [managing, advising])(),
    '22023', 'Ersteller darf nicht Teilnehmender sein',
  );
  await rejects(
    create(uuid(107), faction, 'beschluss', draftData(), [])(),
    '22023', 'Ohne Teilnehmende kein Verfahren',
  );
  await rejects(
    create(uuid(108), faction, 'sammelbeschluss', draftData(), [advising])(),
    '22023', 'Unbekannte Verfahrensart',
  );
  await rejects(
    create(uuid(109), faction, 'beschluss', draftData(), [advising, member])(),
    '42501', 'Politischer Beschluss mit nicht stimmberechtigter Beratung',
  );


  // 7. Mitzeichnung und fachliche Freigabe verlangen die passenden Rollen.
  await rejects(
    create(uuid(110), faction, 'mitzeichnung', draftData(), [advising, secretary])(),
    '42501', 'Fraktionsverwaltung darf nicht mitzeichnen',
  );
  const cosignId = uuid(111);
  (await create(cosignId, faction, 'mitzeichnung', draftData(), [advising, member])())[0].decision;
  await rejects(
    create(uuid(112), faction, 'fachliche_freigabe', draftData(), [advising, member])(),
    '42501', 'Fraktionsmitglied darf nicht fachlich freigeben',
  );
  const approvalId = uuid(113);
  (await create(approvalId, faction, 'fachliche_freigabe', draftData(), [advising])())[0].decision;

  // 8. Unveränderliche Fassung: Titel, Optionen, Regel, Frist, Sichtbarkeit.
  await as(managing);
  await request(faction);
  for (const [column, value] of [
    ['title', "'Geänderter Titel'"],
    ['response_options', "'[{\"key\":\"enthalten\"}]'::jsonb"],
    ['decision_rule', "'{\"type\":\"unanimous\"}'::jsonb"],
    ['response_deadline', "'2026-12-31T23:59:59Z'::timestamptz"],
    ['visible_to_all', 'true'],
    ['created_by', `'${advising}'::uuid`],
  ]) {
    await rejects(
      q(`update public.task_decisions set ${column}=${value} where id=$1`, [decisionId]),
      '40001', `Unveränderliche Fassung: ${column}`,
    );
  }
  assert.equal(
    await scalar('select title from public.task_decisions where id=$1', [decisionId]),
    'Fraktionsbeschluss Haushalt',
    'Die verbindliche Entwurfsfassung bleibt unverändert',
  );

  // 9. Persönliche Stimme über den vorhandenen Schreibpfad der Engine.
  const participant = async (decision, user) => scalar(
    'select id from public.task_decision_participants where decision_id=$1 and user_id=$2', [decision, user]);
  await as(member);
  await request(faction);
  const politicalVote = (await q('select public.respond_to_decision($1,$2) as result', [decisionId, 'ja']))[0].result;
  assert.equal(politicalVote.response_type, 'ja', 'Die persönliche Stimme speichert die gewählte Option');
  await as(member2);
  await request(faction);
  const secondVote = (await q('select public.respond_to_decision($1,$2) as result', [decisionId, 'ja']))[0].result;
  assert.equal(secondVote.response_type, 'ja', 'Auch die zweite persönliche Stimme kommt aus Meine Arbeit');
  assert.equal(politicalVote.source, 'app', 'Die Stimme kommt aus dem angemeldeten Weg');
  assert.equal(politicalVote.created, true, 'Die erste persönliche Stimme legt die Antwort an');
  assert.equal(
    await scalar('select response_type from public.task_decision_responses where decision_id=$1 and participant_id=$2',
      [decisionId, await participant(decisionId, member)]),
    'ja',
    'Der vorhandene Schreibpfad schreibt die Teilnehmerzeile der stimmenden Person',
  );
  await as(advising);
  await request(faction);
  await rejects(
    q('select public.respond_to_decision($1,$2)', [decisionId, 'ja']),
    '42501', 'Politische Stimme ohne Teilnehmerzeile',
  );

  // Mitzeichnung und fachliche Freigabe bleiben administrative Aktionspfade
  // und laufen über denselben vorhandenen Schreibpfad.
  await as(member);
  await request(faction);
  const cosignVote = (await q('select public.respond_to_decision($1,$2) as result', [cosignId, 'ja']))[0].result;
  assert.equal(cosignVote.response_type, 'ja', 'Mitzeichnung nutzt denselben vorhandenen Schreibpfad');
  await as(advising);
  await request(faction);
  const approvalVote = (await q('select public.respond_to_decision($1,$2) as result', [approvalId, 'ja']))[0].result;
  assert.equal(approvalVote.response_type, 'ja', 'Fachliche Freigabe nutzt denselben vorhandenen Schreibpfad');

  // 10. Beschlussermittlung bleibt der Freigabe der Geschäftsführung vorbehalten.
  await as(advising);
  await request(faction);
  await rejects(
    q('select public.decide_decision($1)', [decisionId]),
    '42501', 'Parlamentarische Beratung darf den Beschluss nicht feststellen',
  );
  await as(managing);
  await request(faction);
  const finalized = (await q('select public.decide_decision($1) as result', [decisionId]))[0].result;
  assert.equal(finalized.changed, true, 'Die Geschäftsführung stellt den Beschluss über den echten Pfad fest');
  assert.equal(finalized.result.outcome, 'accepted', 'Die Auswertung folgt den persönlichen Stimmen');
  assert.notEqual(await scalar('select decided_at from public.task_decisions where id=$1', [decisionId]), null);
  assert.equal(await scalar("select decision_result->>'outcome' from public.task_decisions where id=$1", [decisionId]), 'accepted');

  // 11. Erstellerantwort nur durch den Ersteller, Threads nur durch Teilnehmende.
  const memberResponse = await scalar(
    "select id from public.task_decision_responses where decision_id=$1 and participant_id=$2", [decisionId, await participant(decisionId, member)]);
  await as(member);
  await request(faction);
  await rejects(
    q("update public.task_decision_responses set creator_response='ja' where id=$1", [memberResponse]),
    '42501', 'Nicht-Ersteller darf die Erstellerantwort nicht setzen',
  );
  await as(managing);
  await request(faction);
  await q("update public.task_decision_responses set creator_response='ja' where id=$1", [memberResponse]);

  // 11b. Zwei getrennte Konten: Die parlamentarische Beratung erstellt die
  // Entscheidung und nimmt den aus dem zugeordneten Büro abgeleiteten
  // Abgeordneten als Teilnehmer auf; dieser liest die Fassung und antwortet
  // mit Ja, Nein oder Enthaltung über den vorhandenen Schreibpfad.
  await as(advising);
  await request(faction);
  const twoAccountId = uuid(114);
  const threeOptions = {
    ...draftData('Beschluss zur Fraktionslinie'),
    response_options: [
      { key: 'ja', label: 'Ja', outcome: 'accept' },
      { key: 'nein', label: 'Nein', outcome: 'reject' },
      { key: 'enthalten', label: 'Enthaltung', outcome: 'neutral' },
    ],
  };
  (await create(twoAccountId, faction, 'beschluss', threeOptions, [deputy])())[0].decision;
  await as(deputy);
  await request(faction);
  assert.deepEqual(
    await scalar('select public.fraktion_decision_capabilities($1)', [faction]),
    { read: true, manage: false, vote: true, cosign: false, approve: false, finalize: false },
    'Der abgeleitete Abgeordnete liest und stimmt persönlich ab',
  );
  assert.equal(await scalar('select public.can_access_decision($1,$2)', [twoAccountId, deputy]), true);
  const deputyVote = (await q('select public.respond_to_decision($1,$2) as result', [twoAccountId, 'ja']))[0].result;
  assert.equal(deputyVote.response_type, 'ja', 'Der Abgeordnete antwortet mit Ja');
  for (const option of ['nein', 'enthalten']) {
    const changed = (await q('select public.respond_to_decision($1,$2) as result', [twoAccountId, option]))[0].result;
    assert.equal(changed.response_type, option, `Der Abgeordnete ändert seine Antwort auf ${option}`);
  }
  // Die erstellende Beratung ist keine Teilnehmerin und stimmt nicht ab.
  await as(advising);
  await request(faction);
  await rejects(
    q('select public.respond_to_decision($1,$2)', [twoAccountId, 'ja']),
    '42501', 'Erstellung ohne Teilnehmerzeile stimmt nicht ab',
  );

  // 12. Teilnehmerverwaltung: nur Geschäftsführung/Beratung, nie Übertragung.
  await as(secretary);
  await request(faction);
  await rejects(
    q('insert into public.task_decision_participants (decision_id,user_id) values ($1,$2)', [decisionId, member]),
    '42501', 'Keine Teilnehmerverwaltung für die Fraktionsverwaltung',
  );
  await as(managing);
  await request(faction);
  await rejects(
    q('update public.task_decision_participants set user_id=$1 where decision_id=$2 and user_id=$3',
      [member, decisionId, member2]),
    '42501', 'Teilnahmen sind nicht übertragbar',
  );

  // 12b. Mitgliedschaftsentzug: Lesen, Stimme und Fassung sind sofort gesperrt.
  await db.exec('reset role');
  await q('update public.user_tenant_memberships set is_active=false where user_id=$1 and tenant_id=$2',
    [member, faction]);
  await as(member);
  await request(faction);
  await rejects(
    q('select public.fraktion_decision_capabilities($1)', [faction]),
    '42501', 'Mitgliedschaftsentzug sperrt alle Fraktionsaktionen',
  );
  assert.equal(await scalar('select public.can_access_decision($1,$2)', [decisionId, member]), false,
    'Mitgliedschaftsentzug verbirgt die Entscheidung');
  await rejects(
    q('select public.get_fraktion_decision_version($1,$2)', [decisionId, faction]),
    '42501', 'Mitgliedschaftsentzug sperrt die verbindliche Fassung',
  );
  await rejects(
    q('select public.respond_to_decision($1,$2)', [decisionId, 'ja']),
    '42501', 'Mitgliedschaftsentzug sperrt die persönliche Stimme',
  );
  // 13. Alternative Schreibpfade: direkte INSERTs ohne Fassung, Löschen der Fassung.
  await rejects(
    q("insert into public.task_decisions (id,tenant_id,title,created_by,status) values ($1,$2,'Direkt',$3,'open')",
      [uuid(120), faction, managing]),
    '42501', 'Direkter INSERT ohne aufbewahrte Fassung',
  );
  await as(null, 'service_role');
  await rejects(
    q("insert into public.task_decisions (id,tenant_id,title,created_by,status) values ($1,$2,'Dienstkonto',$3,'open')",
      [uuid(121), faction, managing]),
    '42501', 'Dienstkonto darf kein Fraktionsverfahren anlegen',
  );
  await rejects(
    q('delete from private.fraktion_decision_versions where decision_id=$1', [decisionId]),
    '42501', 'Aufbewahrte Fassung darf nicht gelöscht werden',
  );
  await db.exec('reset role');
  await rejects(
    q('delete from private.fraktion_decision_versions where decision_id=$1', [decisionId]),
    '42501', 'Auch der Tabelleneigentümer löscht die aufbewahrte Fassung nicht',
  );

  // 14. Aufbewahrte Fassung blockiert das endgültige Löschen der Entscheidung.
  await as(managing);
  await request(faction);
  await rejects(
    q('delete from public.task_decisions where id=$1', [decisionId]),
    '42501', 'Endgültiges Löschen trotz aufbewahrter Fassung',
  );
  await as(null, 'service_role');
  await rejects(
    q('delete from public.task_decisions where id=$1', [decisionId]),
    '42501', 'Dienstkonto umgeht die Löschsperre nicht',
  );
  assert.equal(await scalar('select count(*) from public.task_decisions where id=$1', [decisionId]), 1);

  // 15. Nach Entzug der Freischaltung bleibt alles gesperrt.
  await db.exec('reset role');
  await q('delete from private.fraktion_decision_release where tenant_id=$1', [faction]);
  await as(advising);
  await request(faction);
  assert.deepEqual(
    await scalar('select public.fraktion_decision_capabilities($1)', [faction]),
    { read: false, manage: false, vote: false, cosign: false, approve: false, finalize: false },
  );
  assert.equal(await scalar('select public.can_access_decision($1,$2)', [decisionId, advising]), false);
  await rejects(
    q('select public.get_fraktion_decision_version($1,$2)', [decisionId, faction]),
    '42501', 'Fassung ohne Freischaltung',
  );

  // 16. Die Freischaltsperre bleibt leer; es gibt keinen Standardeintrag.
  await db.exec('reset role');
  assert.equal(await scalar('select count(*) from private.fraktion_decision_release'), 0);

  console.log('Fraktionsentscheidungen: Rollenrechte, Fassungsschutz, Teilnehmende, Antworten, Fristen und Schreibpfade geprüft.');
} catch (error) {
  console.error(error.stack, error.code);
  process.exitCode = 1;
} finally {
  await db.close();
}
