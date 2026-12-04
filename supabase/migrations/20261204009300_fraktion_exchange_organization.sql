-- Vereinfachtes Fraktion-Büro-Austauschmodell.
--
-- Die aktive organisatorische Zuordnung in `fraktion_buero_links` ist die
-- einzige organisatorische Beziehungsquelle des Austauschs. Eine zusätzliche,
-- beidseitig bestätigte `tenant_collaborations`-Zeile ist nicht mehr
-- erforderlich. Die Zuordnung wirkt ausschließlich für ihren Zeitraum
-- (`valid_from` bis `valid_until`) und verleiht weiterhin keine
-- Mitgliedschaft, kein Stimmrecht und keinen Zugriff auf interne
-- Mandantendaten. Alle lokalen Rollen-, Aktions-, Objekt- und
-- Request-Kontextprüfungen des Austauschdienstes bleiben unverändert.
--
-- Endet eine Zuordnung, werden ausstehende Zustellungen gesperrt; bereits
-- wahrgenommene Inhalte bleiben unangetastet. Eine erneute Zuordnung öffnet
-- den Austausch für ihren neuen Zeitraum wieder. Bürorückmeldungen bleiben
-- freiwillig und werden weiterhin nur mit `office.exchange.respond` und einer
-- ausdrücklichen Antwortbeziehung veröffentlicht.

-- ---------------------------------------------------------------------------
-- 1. Einzige organisatorische Beziehungsquelle
-- ---------------------------------------------------------------------------

create or replace function private.exchange_collaboration(p_source uuid, p_recipient uuid)
returns boolean language sql stable security definer set search_path = pg_catalog as $$
  select p_source is distinct from p_recipient
    and exists (
      select 1
      from public.fraktion_buero_links link
      join public.tenants fraktion on fraktion.id = link.fraktion_tenant_id
      join public.tenants buero on buero.id = link.buero_tenant_id
      where ((link.fraktion_tenant_id = p_source and link.buero_tenant_id = p_recipient)
          or (link.fraktion_tenant_id = p_recipient and link.buero_tenant_id = p_source))
        and tstzrange(link.valid_from, link.valid_until, '[)') @> statement_timestamp()
        and fraktion.is_active
        and buero.is_active
        and not buero.is_template
    )
$$;
revoke all on function private.exchange_collaboration(uuid, uuid)
  from public, anon, authenticated, service_role;

comment on function private.exchange_collaboration(uuid, uuid) is
  'Austauschbeziehung: ausschließlich die im aktuellen Zeitfenster wirksame organisatorische Fraktion-Büro-Zuordnung. Keine Mitgliedschaft, kein Stimmrecht, kein Zugriff auf interne Mandantendaten.';

comment on table public.tenant_collaborations is
  'Legacy-Mandantenbeziehungen anderer Fachbereiche. Für den Fraktion-Büro-Austausch nicht mehr erforderlich; dort gilt ausschließlich fraktion_buero_links.';

-- ---------------------------------------------------------------------------
-- 2. Empfängerauswahl ausschließlich aus der Zuordnung
-- ---------------------------------------------------------------------------

create or replace function public.list_fraktion_exchange_partners(_tenant_id uuid)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare
  actor uuid := auth.uid();
begin
  if actor is null or not private.exchange_request_matches(_tenant_id)
     or not private.exchange_member(_tenant_id, actor) then
    raise exception 'Kein Zugriff auf diesen Austauschbereich' using errcode = '42501';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', partner.id, 'name', partner.name, 'tenant_type', partner.tenant_type
    ) order by partner.name), '[]'::jsonb)
    from (
      select distinct t.id, t.name, t.tenant_type
      from public.fraktion_buero_links link
      join public.tenants t on t.id = case
        when link.fraktion_tenant_id = _tenant_id then link.buero_tenant_id
        else link.fraktion_tenant_id end
      where (link.fraktion_tenant_id = _tenant_id or link.buero_tenant_id = _tenant_id)
        and tstzrange(link.valid_from, link.valid_until, '[)') @> statement_timestamp()
        and t.is_active
    ) as partner
  );
end
$$;
revoke all on function public.list_fraktion_exchange_partners(uuid)
  from public, anon, authenticated;
grant execute on function public.list_fraktion_exchange_partners(uuid)
  to authenticated, service_role;

comment on function public.list_fraktion_exchange_partners(uuid) is
  'Empfängerauswahl des Austauschs: nur aktuell wirksame Fraktion-Büro-Zuordnungen des eigenen Mandanten, ohne Mitgliedschafts- oder Stimmrecht.';

-- ---------------------------------------------------------------------------
-- 3. Zuordnungsende und ausstehende Zustellungen
-- ---------------------------------------------------------------------------

create or replace function private.expire_exchange_assignments(
  p_fraktion uuid, p_buero uuid
) returns void language plpgsql security definer set search_path = pg_catalog as $$
begin
  update public.fraktion_exchange_deliveries delivery
  set status = 'skipped'
  from public.fraktion_exchange_packages package
  where delivery.package_id = package.id
    and delivery.status = 'delivered'
    and package.status = 'published'
    and ((package.source_tenant_id = p_fraktion and package.recipient_tenant_id = p_buero)
      or (package.source_tenant_id = p_buero and package.recipient_tenant_id = p_fraktion));

  update public.notification_deliveries notification_delivery
  set status = 'skipped'
  from public.fraktion_exchange_deliveries delivery
  where delivery.package_id in (
      select package.id from public.fraktion_exchange_packages package
      where (package.source_tenant_id = p_fraktion and package.recipient_tenant_id = p_buero)
        or (package.source_tenant_id = p_buero and package.recipient_tenant_id = p_fraktion)
    )
    and delivery.notification_id = notification_delivery.notification_id
    and notification_delivery.status in ('pending','processing');

  update public.notifications notification
  set expires_at = now()
  from public.fraktion_exchange_deliveries delivery
  where delivery.package_id in (
      select package.id from public.fraktion_exchange_packages package
      where (package.source_tenant_id = p_fraktion and package.recipient_tenant_id = p_buero)
        or (package.source_tenant_id = p_buero and package.recipient_tenant_id = p_fraktion)
    )
    and delivery.notification_id = notification.id
    and notification.is_read = false;
end
$$;
revoke all on function private.expire_exchange_assignments(uuid, uuid)
  from public, anon, authenticated, service_role;

-- Das Ende der Zuordnung wirkt sofort: Lesen und Suche prüfen das Zeitfenster
-- live, ausstehende Zustellungen werden gesperrt. Der Beginn bleibt
-- unveränderlich, eine beendete Zuordnung wird nicht wieder geöffnet.
create or replace function private.expire_exchange_assignment_on_end()
returns trigger language plpgsql security definer set search_path = pg_catalog as $$
begin
  if new.valid_until is not null
     and (old.valid_until is null or new.valid_until is distinct from old.valid_until) then
    perform private.expire_exchange_assignments(new.fraktion_tenant_id, new.buero_tenant_id);
  end if;
  return new;
end
$$;
revoke all on function private.expire_exchange_assignment_on_end()
  from public, anon, authenticated, service_role;
create trigger expire_exchange_assignment_on_end
  after update of valid_until on public.fraktion_buero_links
  for each row execute function private.expire_exchange_assignment_on_end();

-- Deaktivierte Mandanten beenden den Austausch ebenfalls sofort, ohne die
-- Zuordnungshistorie zu verändern. Die Reaktivierung stellt keine alten
-- Zustellungen wieder her.
create or replace function private.expire_exchange_assignments_on_tenant()
returns trigger language plpgsql security definer set search_path = pg_catalog as $$
declare
  link record;
begin
  if new.is_active then return new; end if;
  for link in
    select fraktion_tenant_id, buero_tenant_id
    from public.fraktion_buero_links
    where fraktion_tenant_id = new.id or buero_tenant_id = new.id
  loop
    perform private.expire_exchange_assignments(link.fraktion_tenant_id, link.buero_tenant_id);
  end loop;
  return new;
end
$$;
revoke all on function private.expire_exchange_assignments_on_tenant()
  from public, anon, authenticated, service_role;
create trigger expire_exchange_assignments_on_tenant
  after update of is_active on public.tenants
  for each row when (old.is_active and not new.is_active)
  execute function private.expire_exchange_assignments_on_tenant();
