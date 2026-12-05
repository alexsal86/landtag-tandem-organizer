-- Quick Notes: restriktive Mandantengrenze für direkte Tabellenzugriffe (Audit QN-23).
--
-- Die RPCs prüfen die Mitgliedschaft über quick_note_member; die Tabellen-RLS der
-- Baseline (20261130110000_live_schema_baseline.sql) tat es nicht. Damit konnte
--   * ein ausgeschiedenes Mitglied seine eigenen Notizen weiter lesen und
--     Metadaten (Papierkorb, Anheften, Verknüpfungen) weiter ändern,
--   * ein Mitglied von Mandant A eine Notiz mit tenant_id = B anlegen und sie
--     einer Person in B freigeben oder an eine Besprechung in B hängen
--     (Inhaltseinschleusung über die Freigabe- und Besprechungsansicht).
-- Die Policy-Änderungen der Legacy-Migration 20261104220000 waren bei der
-- Konsolidierung nicht in die Baseline übernommen worden.
--
-- Reihenfolge: restriktive Grenze, dann die permissiven Policies, die auf sie
-- aufsetzen, dann Trigger und Grants.

-- (1) Restriktive Grenze: gilt zusätzlich zu jeder permissiven Policy und
--     ersetzt keine. Notizen ohne Mandanten (Quarantäne der Legacy-Migration)
--     bleiben dadurch für alle unsichtbar.
drop policy if exists quick_notes_tenant_boundary on public.quick_notes;
create policy quick_notes_tenant_boundary on public.quick_notes as restrictive for all to public
  using (auth.uid() is not null and public.quick_note_member(tenant_id, auth.uid()))
  with check (auth.uid() is not null and public.quick_note_member(tenant_id, auth.uid()));

comment on policy quick_notes_tenant_boundary on public.quick_notes is
  'Mandantengrenze für direkte Tabellenzugriffe: nur aktive Mitglieder des Notiz-Mandanten sehen oder schreiben die Zeile (Audit QN-23).';

-- (2) Freigaben laufen über den zentralen Zugriffscheck statt über die
--     Fan-out-Helfer, die jeden beliebigen _user_id beantworten.
drop policy if exists "Users can view shared notes" on public.quick_notes;
create policy "Users can view shared notes" on public.quick_notes for select to authenticated
  using (public.quick_note_access(id));

drop policy if exists "Shared users with edit permission can update notes" on public.quick_notes;
create policy "Shared users with edit permission can update notes" on public.quick_notes for update to authenticated
  using (public.quick_note_access(id, true))
  with check (public.quick_note_access(id, true));

-- (3) Besprechungs-Policies waren mandantenblind: sie verknüpften nur über
--     meeting_id und ließen is_public jedes Mandanten durch. Jetzt müssen
--     Besprechung und Notiz im selben Mandanten liegen, und der Aufrufer muss
--     dessen aktives Mitglied sein.
drop policy if exists "Meeting participants can view linked notes" on public.quick_notes;
create policy "Meeting participants can view linked notes" on public.quick_notes for select to authenticated
  using (
    meeting_id is not null
    and public.quick_note_member(tenant_id, auth.uid())
    and exists (
      select 1 from public.meetings m
      where m.id = quick_notes.meeting_id
        and m.tenant_id = quick_notes.tenant_id
        and (
          m.is_public
          or m.user_id = auth.uid()
          or exists (
            select 1 from public.meeting_participants mp
            where mp.meeting_id = m.id and mp.user_id = auth.uid()
          )
        )
    )
  );

drop policy if exists "Meeting participants can update note results" on public.quick_notes;
create policy "Meeting participants can update note results" on public.quick_notes for update to authenticated
  using (
    meeting_id is not null
    and public.quick_note_member(tenant_id, auth.uid())
    and exists (
      select 1 from public.meetings m
      where m.id = quick_notes.meeting_id
        and m.tenant_id = quick_notes.tenant_id
        and (
          m.user_id = auth.uid()
          or exists (
            select 1 from public.meeting_participants mp
            where mp.meeting_id = m.id and mp.user_id = auth.uid()
          )
        )
    )
  )
  with check (
    meeting_id is not null
    and public.quick_note_member(tenant_id, auth.uid())
    and exists (
      select 1 from public.meetings m
      where m.id = quick_notes.meeting_id
        and m.tenant_id = quick_notes.tenant_id
        and (
          m.user_id = auth.uid()
          or exists (
            select 1 from public.meeting_participants mp
            where mp.meeting_id = m.id and mp.user_id = auth.uid()
          )
        )
    )
  );

-- (4) Freigabe-, Global-Freigabe- und Versions-Policies: Eigentümer, Empfänger
--     und Zielperson müssen aktive Mitglieder des Notiz-Mandanten sein.
do $$ declare p record; begin
  for p in select tablename, policyname from pg_policies
           where schemaname = 'public'
             and tablename in ('quick_note_shares', 'quick_note_global_shares', 'quick_note_versions')
  loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

create policy note_share_read on public.quick_note_shares for select to authenticated using (
  public.quick_note_member(tenant_id, auth.uid())
  and (public.quick_note_owned(note_id) or shared_with_user_id = auth.uid())
);
create policy note_share_manage on public.quick_note_shares for all to authenticated using (
  public.quick_note_owned(note_id)
) with check (
  public.quick_note_owned(note_id)
  and shared_by_user_id = auth.uid()
  and public.quick_note_member(tenant_id, shared_with_user_id)
);
create policy global_note_share_read on public.quick_note_global_shares for select to authenticated using (
  public.quick_note_member(tenant_id, auth.uid())
  and public.quick_note_member(tenant_id, user_id)
  and (user_id = auth.uid() or shared_with_user_id = auth.uid())
);
create policy global_note_share_manage on public.quick_note_global_shares for all to authenticated using (
  user_id = auth.uid() and public.quick_note_member(tenant_id, auth.uid())
) with check (
  user_id = auth.uid()
  and public.quick_note_member(tenant_id, auth.uid())
  and public.quick_note_member(tenant_id, shared_with_user_id)
);
create policy note_version_read on public.quick_note_versions for select to authenticated using (
  public.quick_note_member(tenant_id, auth.uid()) and public.quick_note_access(note_id, true)
);
create policy note_version_insert on public.quick_note_versions for insert to authenticated with check (
  user_id = auth.uid()
  and public.quick_note_member(tenant_id, auth.uid())
  and public.quick_note_access(note_id, true)
);

-- (5) Der Anlage-Trigger prüft die Mitgliedschaft selbst: die restriktive
--     Policy deckt den Client-Pfad ab, der Trigger hält die Regel auch für
--     Rollen ohne RLS (service_role in Skripten und Edge Functions).
create or replace function public.enforce_quick_note_scope() returns trigger
    language plpgsql security definer
    set search_path to 'public'
    as $$
declare note_tenant uuid; begin
  if tg_table_name = 'quick_notes' then
    if tg_op = 'INSERT' and new.tenant_id is null then
      select (array_agg(tenant_id))[1] into new.tenant_id from public.user_tenant_memberships where user_id = new.user_id and is_active having count(*) = 1;
    end if;
    if tg_op = 'INSERT' and auth.uid() is not null then
      if new.user_id <> auth.uid() then raise exception 'Notizen können nur im eigenen Namen angelegt werden' using errcode = '42501'; end if;
      if not public.quick_note_member(new.tenant_id, auth.uid()) then raise exception 'Kein Zugriff auf diesen Mandanten' using errcode = '42501'; end if;
    end if;
    if auth.uid() is not null and tg_op = 'UPDATE' then
      if new.user_id <> old.user_id or new.tenant_id is distinct from old.tenant_id then raise exception 'Notiz-Eigentümer und Mandant sind unveränderlich'; end if;
      if old.user_id <> auth.uid() then
        if new.meeting_result is distinct from old.meeting_result and not (
          exists (select 1 from public.meeting_participants mp join public.meetings m on m.id = mp.meeting_id where mp.meeting_id = old.meeting_id and mp.user_id = auth.uid() and m.tenant_id = old.tenant_id)
          or exists (select 1 from public.meetings m where m.id = old.meeting_id and m.user_id = auth.uid() and m.tenant_id = old.tenant_id)
        ) then raise exception 'Nur Besprechungsteilnehmer dürfen das Ergebnis ändern'; end if;
        if public.quick_note_access(old.id, true) then
          if (to_jsonb(new) - array['title','content','color','color_full_card','meeting_result','updated_at','revision']) is distinct from (to_jsonb(old) - array['title','content','color','color_full_card','meeting_result','updated_at','revision']) then
            raise exception 'Freigegebene Notizen erlauben nur Inhalts- und Farbänderungen';
          end if;
        elsif (to_jsonb(new) - array['meeting_result','updated_at','revision']) is distinct from (to_jsonb(old) - array['meeting_result','updated_at','revision']) then
          raise exception 'Nur das Besprechungsergebnis darf geändert werden';
        end if;
      end if;
    end if;
    if new.tenant_id is null then raise exception 'Mandant muss eindeutig angegeben werden'; end if;
    if tg_op = 'UPDATE' then
      if new.revision is distinct from old.revision and new.revision is distinct from old.revision + 1 then
        raise exception 'NOTE_CONFLICT: Der Notizstand wurde inzwischen geändert' using errcode = 'PT409';
      end if;
      new.revision := old.revision + 1;
    end if;
    if new.task_id is not null and not exists (select 1 from public.tasks where id = new.task_id and tenant_id = new.tenant_id) then raise exception 'Aufgabe gehört zu anderem Mandanten'; end if;
    if new.meeting_id is not null and not exists (select 1 from public.meetings where id = new.meeting_id and tenant_id = new.tenant_id) then raise exception 'Besprechung gehört zu anderem Mandanten'; end if;
    if new.case_item_id is not null and not exists (select 1 from public.case_items where id = new.case_item_id and tenant_id = new.tenant_id) then raise exception 'Vorgang gehört zu anderem Mandanten'; end if;
    if new.topic_backlog_id is not null and not exists (select 1 from public.topic_backlog where id = new.topic_backlog_id and tenant_id = new.tenant_id) then raise exception 'Thema gehört zu anderem Mandanten'; end if;
    if new.decision_id is not null and not exists (select 1 from public.task_decisions where id = new.decision_id and tenant_id = new.tenant_id) then raise exception 'Entscheidung gehört zu anderem Mandanten'; end if;
  elsif tg_table_name in ('quick_note_shares', 'quick_note_versions') then
    select tenant_id into note_tenant from public.quick_notes where id = new.note_id;
    if new.tenant_id is not null and new.tenant_id is distinct from note_tenant then raise exception 'Mandant stimmt nicht mit Notiz überein'; end if;
    new.tenant_id := note_tenant;
    if note_tenant is null then raise exception 'Notiz ohne gültigen Mandanten'; end if;
    if tg_op = 'UPDATE' and (new.note_id <> old.note_id or new.tenant_id is distinct from old.tenant_id) then raise exception 'Notiz-Zuordnung ist unveränderlich'; end if;
  else
    if new.tenant_id is null then raise exception 'Mandant muss angegeben werden'; end if;
    if tg_op = 'UPDATE' and (new.tenant_id is distinct from old.tenant_id or new.user_id <> old.user_id) then raise exception 'Freigabe-Zuordnung ist unveränderlich'; end if;
  end if;
  return new;
end $$;

-- (6) Grant-Hygiene: anon hat im Notizbereich keinen Weg (die App ist
--     angemeldet), und die Blanket-Grants trugen TRUNCATE/REFERENCES/TRIGGER/
--     MAINTAIN mit, die nie gebraucht werden. Das INSERT-Recht auf quick_notes
--     bleibt bewusst bestehen: Dayslip, Aufgaben, Verknüpfungen, Mobile und die
--     Testdaten legen Notizen noch direkt an (Audit QN-14/P1-2). Die restriktive
--     Grenze verhindert bereits mandantenfremde Zeilen.
revoke all on table public.quick_notes from anon;
revoke all on table public.quick_note_shares from anon;
revoke all on table public.quick_note_global_shares from anon;
revoke references, trigger, truncate, maintain on table public.quick_notes from authenticated;
revoke references, trigger, truncate, maintain on table public.quick_note_shares from authenticated;
revoke references, trigger, truncate, maintain on table public.quick_note_global_shares from authenticated;

-- Die beiden Fan-out-Helfer beantworten jeden beliebigen _user_id und dienten
-- nur der ersetzten Policy; sie sind für Clients nur noch eine
-- mandantenübergreifende Abfrage von Notiz- und Empfängerkennungen.
revoke all on function public.get_shared_note_ids(uuid) from public, anon, authenticated;
revoke all on function public.get_globally_shared_user_ids(uuid) from public, anon, authenticated;
grant execute on function public.get_shared_note_ids(uuid) to service_role;
grant execute on function public.get_globally_shared_user_ids(uuid) to service_role;
revoke all on function public.is_note_owner(uuid, uuid) from public, anon, authenticated;
grant execute on function public.is_note_owner(uuid, uuid) to service_role;

-- (7) Bestehende Freigaben an Nicht-Mitglieder werden nicht gelöscht, aber
--     gemeldet: die neuen Policies verbergen sie, und ein stilles Löschen wäre
--     eine Datenänderung, die eine Administratorin prüfen muss.
do $$ declare v_shares integer; v_global integer; begin
  select count(*) into v_shares from public.quick_note_shares s
   join public.quick_notes n on n.id = s.note_id
   where s.tenant_id is distinct from n.tenant_id
      or not public.quick_note_member(s.tenant_id, s.shared_with_user_id)
      or not public.quick_note_member(s.tenant_id, s.shared_by_user_id);
  select count(*) into v_global from public.quick_note_global_shares g
   where not public.quick_note_member(g.tenant_id, g.user_id)
      or not public.quick_note_member(g.tenant_id, g.shared_with_user_id);
  if v_shares > 0 or v_global > 0 then
    raise warning '% Notiz-Freigaben und % globale Freigaben zeigen auf Nicht-Mitglieder oder einen fremden Mandanten; sie sind ab jetzt unsichtbar und sollten administrativ geprüft werden.',
      v_shares, v_global;
  end if;
end $$;
