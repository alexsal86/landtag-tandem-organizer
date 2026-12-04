import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "../tests/database/node_modules/@electric-sql/pglite/dist/index.js";

// A disposable schema fixture loads the actual migration and role-scope guard.
const db = new PGlite();
const sql = (file) =>
  readFile(new URL("../supabase/migrations/" + file, import.meta.url), "utf8");
const id = (n) => "06100000-1000-4000-8000-" + String(n).padStart(12, "0");
const [actor, faction, office, person] = [1, 2, 3, 4].map(id);
const extract = (source, marker) => {
  const start = source.indexOf(marker);
  assert.ok(start >= 0, marker);
  return source.slice(start, source.indexOf("$$;", start) + 3);
};
const owner = () => db.exec("reset role");
const scalar = async (statement, args = []) => {
  await owner();
  return Object.values((await db.query(statement, args)).rows[0])[0];
};
const invoke = async (
  user = person,
  role = "fraktionsverwaltung",
  tenant = faction,
  admin = actor,
  name = "Fraktion Test",
) => {
  await db.exec("set role service_role");
  return db.query("select public.provision_fraktion_user($1,$2,$3,$4,$5)", [
    admin,
    user,
    tenant,
    role,
    name,
  ]);
};
const denied = (promise, code) =>
  assert.rejects(promise, (error) => error.code === code);
try {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth;
    create table auth.users(id uuid primary key);
    create table public.superadmin_users(user_id uuid primary key);
    create type public.tenant_type as enum ('buero','fraktion');
    create table public.tenants(id uuid primary key,tenant_type public.tenant_type,is_active boolean not null default true);
    create table public.user_tenant_memberships(user_id uuid references auth.users(id),tenant_id uuid references public.tenants(id),role text not null,is_active boolean not null,primary key(user_id,tenant_id));
    create table public.profiles(user_id uuid primary key references auth.users(id),tenant_id uuid not null references public.tenants(id),display_name text);
    create table public.user_status(user_id uuid primary key references auth.users(id),tenant_id uuid references public.tenants(id),status_type text,notifications_enabled boolean);
    create table public.user_roles(user_id uuid,role text);
    create table public.audit_log_entries(tenant_id uuid,user_id uuid,action text,payload jsonb);
  `);
  const baseline = await sql("20261130110000_live_schema_baseline.sql");
  const roles = await sql("20261204000200_scoped_tenant_roles.sql");
  await db.exec(
    extract(baseline, 'CREATE OR REPLACE FUNCTION "public"."is_superadmin"('),
  );
  await db.exec(
    extract(roles, "create function public.tenant_role_matches_type("),
  );
  await db.exec(
    extract(roles, "create function public.guard_membership_role_scope("),
  );
  await db.exec(
    "create trigger guard_membership_role_scope before insert or update on public.user_tenant_memberships for each row execute function public.guard_membership_role_scope()",
  );
  await db.exec(await sql("20261204006100_fraktion_user_provisioning.sql"));
  await db.query("insert into public.tenants values($1,$3,true),($2,$4,true)", [
    faction,
    office,
    "fraktion",
    "buero",
  ]);
  await db.query("insert into public.superadmin_users values($1)", [actor]);
  for (const n of [4, 5, 6, 7, 8, 9, 99])
    await db.query("insert into auth.users values($1)", [id(n)]);
  for (const role of ["anon", "authenticated"]) {
    await db.exec("set role " + role);
    await denied(
      db.query("select public.provision_fraktion_user($1,$2,$3,$4,$5)", [
        actor,
        person,
        faction,
        "fraktionsverwaltung",
        "Test",
      ]),
      "42501",
    );
  }
  await denied(invoke(person, "mitarbeiter"), "22023");
  await denied(invoke(person, null), "22023");
  await denied(invoke(person, "fraktionsverwaltung", office), "42501");
  await denied(invoke(person, "fraktionsverwaltung", faction, id(9)), "42501");
  await denied(
    invoke(person, "fraktionsverwaltung", faction, actor, " "),
    "22023",
  );
  await owner();
  await db.query("update public.tenants set is_active=false where id=$1", [
    faction,
  ]);
  await denied(invoke(), "42501");
  await owner();
  await db.query("update public.tenants set is_active=true where id=$1", [
    faction,
  ]);
  assert.equal(
    await scalar("select count(*)::int from public.user_tenant_memberships"),
    0,
  );
  for (const [offset, role] of [
    "fraktionsverwaltung",
    "fraktionsgeschaeftsfuehrer",
    "parlamentarischer_berater",
    "fraktionsmitglied",
  ].entries()) {
    await invoke(id(4 + offset), role);
    await invoke(id(4 + offset), role); // Exact retry neither duplicates nor upgrades.
  }
  assert.equal(
    await scalar("select count(*)::int from public.user_tenant_memberships"),
    4,
  );
  assert.equal(await scalar("select count(*)::int from public.profiles"), 4);
  assert.equal(await scalar("select count(*)::int from public.user_status"), 4);
  assert.equal(
    await scalar("select count(*)::int from public.audit_log_entries"),
    4,
  );
  assert.equal(await scalar("select count(*)::int from public.user_roles"), 0);
  await denied(invoke(person, "fraktionsgeschaeftsfuehrer"), "42501");
  await denied(
    invoke(person, "fraktionsverwaltung", faction, actor, "Anderer Auftrag"),
    "42501",
  );
  await owner();
  await db.query(
    "update public.user_tenant_memberships set is_active=false where user_id=$1",
    [person],
  );
  await denied(invoke(), "42501"); // Replay must not reactivate revoked membership.
  await owner();
  await db.query("insert into public.profiles values($1,$2,$3)", [
    id(8),
    office,
    "Büroprofil",
  ]);
  await denied(invoke(id(8)), "42501");
  assert.equal(
    await scalar("select tenant_id from public.profiles where user_id=$1", [
      id(8),
    ]),
    office,
  );
  await owner();
  await db.exec(`
    create function public.fixture_status_failure() returns trigger language plpgsql as $$ begin
      if new.user_id='${id(99)}' then raise exception 'synthetic status failure' using errcode='23514'; end if; return new;
    end $$;
    create trigger fixture_status_failure before insert on public.user_status for each row execute function public.fixture_status_failure();
  `);
  await denied(invoke(id(99)), "23514");
  assert.equal(
    await scalar(
      "select count(*)::int from public.user_tenant_memberships where user_id=$1",
      [id(99)],
    ),
    0,
  );
  assert.equal(
    await scalar("select count(*)::int from public.profiles where user_id=$1", [
      id(99),
    ]),
    0,
  );
  await owner();
  await db.exec("drop trigger fixture_status_failure on public.user_status");
  await invoke(id(99));
  assert.equal(
    await scalar("select count(*)::int from public.audit_log_entries"),
    5,
  );
  console.log(
    "Fraktions-Benutzerprovisionierung bestanden: vier lokale Rollen, Dienstrecht und Plattformprüfung, Typgrenzen, Deaktivierung, exakter Wiederanlauf und atomarer Rollback ohne globale Bürorollen.",
  );
} finally {
  await db.close();
}
