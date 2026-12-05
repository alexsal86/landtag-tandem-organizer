-- Gemeinsame Nutzung der vorhandenen Aufgaben- und Entscheidungsfunktionen.
--
-- Fraktion und Abgeordnetenbüro teilen sich die bestehenden Aufgaben,
-- Kommentare, Entscheidungen und Benachrichtigungen. Zugriff entsteht
-- ausschließlich durch eine ausdrückliche Zuordnung am Objekt (Zeile in
-- task_assignees) bzw. durch die Teilnahme an der Entscheidung. Es gibt keine
-- allgemeine Öffnung der Büro- oder Fraktionsdaten und keinen Wechsel des
-- aktiven Mandanten: Die Anfrage trägt den Mandanten des Objekts.
--
-- Fraktion und Büro verbindet ausschließlich eine aktive, zeitlich gültige
-- fraktion_buero_links-Zuordnung. Personen werden über ihre aktive
-- Mitgliedschaft im jeweiligen Mandanten benannt; Anzeigenamen stammen aus der
-- vorhandenen Profilprojektion. Nicht zugewiesene Aufgaben und Kommentare
-- bleiben im Quellmandanten geschützt.

create or replace function private.active_link_between(p_a uuid, p_b uuid)
returns boolean language sql stable security definer set search_path = pg_catalog as $$
  select p_a is not null and p_b is not null and p_a <> p_b and exists (
    select 1
    from public.fraktion_buero_links l
    join public.tenants f on f.id = l.fraktion_tenant_id
    join public.tenants b on b.id = l.buero_tenant_id
    where f.is_active and f.tenant_type = 'fraktion'
      and b.is_active and b.tenant_type = 'buero'
      and tstzrange(l.valid_from, l.valid_until, '[)') @> statement_timestamp()
      and ((l.fraktion_tenant_id = p_a and l.buero_tenant_id = p_b)
        or (l.fraktion_tenant_id = p_b and l.buero_tenant_id = p_a))
  )
$$;
revoke all on function private.active_link_between(uuid, uuid)
  from public, anon, authenticated, service_role;

comment on function private.active_link_between(uuid, uuid) is
  'Aktive, zeitlich gültige Fraktion-Büro-Zuordnung zwischen zwei Mandanten; beide Mandanten müssen aktiv sein.';

create or replace function private.linked_partner_member(p_tenant uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = pg_catalog as $$
  select p_user is not null and exists (
    select 1
    from public.user_tenant_memberships m
    join public.tenants t on t.id = m.tenant_id
    where m.user_id = p_user
      and m.is_active
      and t.is_active
      and private.active_link_between(p_tenant, m.tenant_id)
  )
$$;
revoke all on function private.linked_partner_member(uuid, uuid)
  from public, anon, authenticated, service_role;

comment on function private.linked_partner_member(uuid, uuid) is
  'Person ist aktives Mitglied eines mit dem Objektmandanten zugeordneten Partners.';

-- Objektbezogene Prüfung: nur die ausdrücklich zugewiesene Aufgabe, nicht das
-- übrige Büro- oder Fraktionsfach. Wiederholte Aufrufe in einer Policy bleiben
-- stabil, weil die Zuordnung selbst nicht Teil der Abfrage ist.
create or replace function public.task_linked_access(p_task uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = pg_catalog, public as $$
  select p_user is not null and exists (
    select 1
    from public.tasks t
    join public.task_assignees ta on ta.task_id = t.id and ta.user_id = p_user
    join public.tenants tnt on tnt.id = t.tenant_id
    where t.id = p_task
      and tnt.is_active
      and private.linked_partner_member(t.tenant_id, p_user)
  )
$$;
revoke all on function public.task_linked_access(uuid, uuid) from public, anon;
grant execute on function public.task_linked_access(uuid, uuid) to authenticated, service_role;

comment on function public.task_linked_access(uuid, uuid) is
  'Zugewiesene Aufgabe eines zugeordneten Partners; die Zuweisung ist die einzige Zugriffsquelle.';

-- Lesen und Bearbeiten der zugewiesenen Aufgabe. Die bestehenden
-- Mandantenpolicies bleiben unverändert gültig; diese Regeln ergänzen sie
-- ausschließlich für die ausdrücklich zugewiesene Zeile.
drop policy if exists "Linked partners can view assigned tasks" on public.tasks;
create policy "Linked partners can view assigned tasks"
  on public.tasks for select to authenticated
  using (public.task_linked_access(id, auth.uid()));

drop policy if exists "Linked partners can update assigned tasks" on public.tasks;
create policy "Linked partners can update assigned tasks"
  on public.tasks for update to authenticated
  using (public.task_linked_access(id, auth.uid()))
  with check (public.task_linked_access(id, auth.uid()));

-- Kommentare folgen derselben Objektzuordnung; die bestehenden
-- Kommentarpolicies bleiben unverändert.
drop policy if exists "Linked partners can view comments on assigned tasks" on public.task_comments;
create policy "Linked partners can view comments on assigned tasks"
  on public.task_comments for select to authenticated
  using (
    exists (
      select 1 from public.tasks t
      where t.id = task_comments.task_id
        and public.task_linked_access(t.id, auth.uid())
    )
  );

drop policy if exists "Linked partners can comment on assigned tasks" on public.task_comments;
create policy "Linked partners can comment on assigned tasks"
  on public.task_comments for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.tasks t
      where t.id = task_comments.task_id
        and public.task_linked_access(t.id, auth.uid())
    )
  );

-- Empfängerauswahl für die vorhandene Aufgabenanlage: eigene aktive
-- Mitglieder und aktive Mitglieder der zugeordneten Partner, jeweils mit
-- Mandant und Rolle. Die Abfrage verlangt die aktive Mitgliedschaft im
-- gewählten Mandanten und denselben Request-Kontext wie die übrigen Fachdaten.
create or replace function public.list_task_assignees(p_tenant_id uuid)
returns table (
  user_id uuid,
  display_name text,
  role text,
  tenant_id uuid,
  tenant_name text,
  is_linked boolean
)
language plpgsql stable security definer set search_path = pg_catalog, public as $$
begin
  if auth.uid() is null then
    raise exception 'Bitte anmelden.' using errcode = '42501';
  end if;
  if not public.is_tenant_member(p_tenant_id, auth.uid()) then
    raise exception 'Keine Mitgliedschaft im gewählten Mandanten.' using errcode = '42501';
  end if;
  if coalesce(auth.role(), '') <> 'service_role'
     and nullif(current_setting('request.method', true), '') is not null
     and not private.matches_office_request(p_tenant_id) then
    raise exception 'Anfrage gehört zu einem anderen Mandanten.' using errcode = '42501';
  end if;

  return query
    select m.user_id,
           p.display_name,
           m.role,
           t.id,
           t.name,
           t.id <> p_tenant_id
    from public.user_tenant_memberships m
    join public.tenants t on t.id = m.tenant_id
    left join public.profiles p on p.user_id = m.user_id
    where m.is_active
      and t.is_active
      and (m.tenant_id = p_tenant_id or private.active_link_between(p_tenant_id, m.tenant_id))
      and public.tenant_role_matches_type(m.role, t.tenant_type)
      -- Aus der Fraktion sind nur die parlamentarischen Berater Ansprechperson,
      -- aus einem Büro nur die Abgeordneten. Die eigenen Mitglieder bleiben
      -- vollständig wählbar.
      and (
        m.tenant_id = p_tenant_id
        or (t.tenant_type = 'fraktion' and m.role = 'parlamentarischer_berater')
        or (t.tenant_type = 'buero' and m.role = 'abgeordneter')
      )
    order by (t.id <> p_tenant_id), t.name, p.display_name;
end
$$;
revoke all on function public.list_task_assignees(uuid) from public, anon;
grant execute on function public.list_task_assignees(uuid) to authenticated;

comment on function public.list_task_assignees(uuid) is
  'Empfängerauswahl der Aufgabenanlage: aktive Mitglieder des Mandanten und seiner zugeordneten Partner, ohne Zugriff auf deren übrige Fachdaten.';
