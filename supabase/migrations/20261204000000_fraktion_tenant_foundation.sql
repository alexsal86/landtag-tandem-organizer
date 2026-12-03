-- Bestehende Mandanten und bisherige INSERTs ohne Typ bleiben Büros.
create type public.tenant_type as enum ('buero', 'fraktion');

alter table public.tenants
  add column tenant_type public.tenant_type not null default 'buero',
  add constraint tenants_fraktion_not_template
    check (tenant_type <> 'fraktion' or not is_template);

create unique index tenants_one_fraktion
  on public.tenants (tenant_type) where tenant_type = 'fraktion';

create function public.guard_tenant_type_change() returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  if new.tenant_type is distinct from old.tenant_type then
    raise exception 'Mandantentyp kann nur durch eine geprüfte Datenmigration geändert werden'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function public.guard_tenant_type_change() from public, anon, authenticated;

create trigger guard_tenant_type_change
  before update of tenant_type on public.tenants
  for each row execute function public.guard_tenant_type_change();

create extension if not exists btree_gist with schema extensions;

create table public.fraktion_buero_links (
  id uuid primary key default gen_random_uuid(),
  fraktion_tenant_id uuid not null references public.tenants(id) on delete restrict,
  buero_tenant_id uuid not null references public.tenants(id) on delete restrict,
  valid_from timestamptz not null default statement_timestamp(),
  valid_until timestamptz,
  created_at timestamptz not null default statement_timestamp(),
  constraint fraktion_buero_links_distinct_endpoints
    check (fraktion_tenant_id <> buero_tenant_id),
  constraint fraktion_buero_links_valid_period
    check (isfinite(valid_from) and
      (valid_until is null or (isfinite(valid_until) and valid_from < valid_until))),
  constraint fraktion_buero_links_no_overlap
    exclude using gist (buero_tenant_id with =, tstzrange(valid_from, valid_until, '[)') with &&)
);

create index fraktion_buero_links_fraktion_idx on public.fraktion_buero_links (fraktion_tenant_id);

create function public.guard_fraktion_buero_link() returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  if tg_op = 'UPDATE' then
    if row(new.id, new.fraktion_tenant_id, new.buero_tenant_id, new.valid_from, new.created_at)
       is distinct from
       row(old.id, old.fraktion_tenant_id, old.buero_tenant_id, old.valid_from, old.created_at) then
      raise exception 'Zuordnung und Beginn sind unveränderlich' using errcode = '23514';
    end if;
    if new.valid_until is distinct from old.valid_until and
       (new.valid_until is null
        or new.valid_until < statement_timestamp()
        or (old.valid_until is not null and new.valid_until > old.valid_until)) then
      raise exception 'Eine Zuordnung kann nur für die Gegenwart oder Zukunft beendet werden'
        using errcode = '23514';
    end if;
    return new;
  end if;

  -- BEFORE INSERT läuft vor RLS WITH CHECK. Unbefugte sollen auch über
  -- die Validierungsfehler nichts über einen fremden Mandanten erfahren.
  if current_user = 'authenticated' and not coalesce(public.is_superadmin(auth.uid()), false) then
    raise exception 'Nur die Plattformverwaltung darf Zuordnungen anlegen' using errcode = '42501';
  end if;

  -- FOR SHARE serialisiert die Anlage mit Statusänderungen und der Löschung
  -- der beiden Mandanten. Alle Anlagen sperren zuerst die Fraktion.
  perform 1 from public.tenants
    where id = new.fraktion_tenant_id and tenant_type = 'fraktion' and is_active and not is_template
    for share;
  if not found then
    raise exception 'Fraktionsseite muss ein aktiver Fraktionsmandant sein' using errcode = '23514';
  end if;
  perform 1 from public.tenants
    where id = new.buero_tenant_id and tenant_type = 'buero' and is_active and not is_template
    for share;
  if not found then
    raise exception 'Büroseite muss ein aktives Abgeordnetenbüro sein' using errcode = '23514';
  end if;

  new.created_at := statement_timestamp();
  return new;
end;
$$;

revoke all on function public.guard_fraktion_buero_link() from public, anon, authenticated;

create trigger guard_fraktion_buero_link
  before insert or update on public.fraktion_buero_links
  for each row execute function public.guard_fraktion_buero_link();

-- Organisationsdaten ausschließlich für die Plattformverwaltung.
-- Keine Fachpolicy und kein Mitgliedschafts- oder Rollenresolver nutzt diese Tabelle.
alter table public.fraktion_buero_links enable row level security;
revoke all on table public.fraktion_buero_links from public, anon, authenticated, service_role;
grant select, delete on table public.fraktion_buero_links to authenticated;
grant insert (fraktion_tenant_id, buero_tenant_id, valid_from, valid_until),
  update (valid_until) on table public.fraktion_buero_links to authenticated;
grant select, insert, update, delete on table public.fraktion_buero_links to service_role;

create policy fraktion_buero_links_platform_read on public.fraktion_buero_links
  for select to authenticated using ((select public.is_superadmin(auth.uid())));
create policy fraktion_buero_links_platform_insert on public.fraktion_buero_links
  for insert to authenticated with check ((select public.is_superadmin(auth.uid())));
create policy fraktion_buero_links_platform_update on public.fraktion_buero_links
  for update to authenticated using ((select public.is_superadmin(auth.uid())))
  with check ((select public.is_superadmin(auth.uid())));
create policy fraktion_buero_links_platform_cancel_future on public.fraktion_buero_links
  for delete to authenticated
  using ((select public.is_superadmin(auth.uid())) and valid_from > statement_timestamp());

-- Deaktivierung suspendiert die Wirksamkeit, ohne die Zuordnungshistorie
-- zu ändern. Eine beendete Periode wird nach Reaktivierung nicht wieder gültig.
create view public.fraktion_buero_aktive_links with (security_invoker = true) as
select link.id, link.fraktion_tenant_id, link.buero_tenant_id,
       link.valid_from, link.valid_until, link.created_at
from public.fraktion_buero_links as link
join public.tenants as fraktion on fraktion.id = link.fraktion_tenant_id
join public.tenants as buero on buero.id = link.buero_tenant_id
where fraktion.is_active and buero.is_active and not buero.is_template
  and tstzrange(link.valid_from, link.valid_until, '[)') @> statement_timestamp();

revoke all on table public.fraktion_buero_aktive_links from public, anon, authenticated, service_role;
grant select on table public.fraktion_buero_aktive_links to authenticated, service_role;

comment on table public.fraktion_buero_links is
  'Zeitliche Organisationszuordnung. Begründet keine Mitgliedschaft, fachliche Freigabe oder Zugriffsberechtigung.';
comment on view public.fraktion_buero_aktive_links is
  'Derzeit wirksame Organisationszuordnungen im Aufruferkontext. Nur für die Plattformverwaltung.';
