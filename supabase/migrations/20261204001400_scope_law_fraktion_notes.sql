-- Bind the narrow Fraktions-Fachvermerk exception to the requesting workspace.
create or replace function private.law_fraktion_note_context(p_tenant uuid)
returns table (fraktion_tenant_id uuid, fraktion_name text, can_write boolean)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_type public.tenant_type;
  v_faction uuid;
  v_name text;
  v_can_write boolean := false;
begin
  if auth.uid() is null then
    raise exception 'Bitte anmelden.' using errcode = '42501';
  end if;

  select t.tenant_type into v_type
  from public.tenants t
  where t.id = p_tenant and t.is_active;

  if v_type is null or not private.matches_office_request(p_tenant) then
    raise exception 'Der aktive Mandant ist erforderlich.' using errcode = '42501';
  end if;

  if v_type = 'buero' then
    if not public.is_tenant_member(p_tenant, auth.uid()) then
      raise exception 'Keine aktive Mitgliedschaft in diesem Büro.' using errcode = '42501';
    end if;

    select link.fraktion_tenant_id into v_faction
    from public.fraktion_buero_aktive_links link
    where link.buero_tenant_id = p_tenant
    limit 1;
  elsif v_type = 'fraktion' then
    if public.active_tenant_role_internal(auth.uid(), p_tenant) is null then
      raise exception 'Keine aktive Mitgliedschaft in dieser Fraktion.' using errcode = '42501';
    end if;
    v_faction := p_tenant;
  else
    raise exception 'Unbekannter Mandantentyp.' using errcode = '42501';
  end if;

  if v_faction is not null then
    select t.name into v_name
    from public.tenants t
    where t.id = v_faction and t.is_active and t.tenant_type = 'fraktion';

    v_can_write := coalesce(
      (public.permission_action_decision(
        auth.uid(), v_faction, 'fraktion.law-note.write'
      ) ->> 'allowed')::boolean,
      false
    );
  end if;

  return query select v_faction, v_name, v_can_write;
end
$$;
revoke all on function private.law_fraktion_note_context(uuid) from public, anon, authenticated;

create or replace function public.law_fraktion_note_get(
  p_tenant uuid,
  p_act uuid,
  p_provision uuid
) returns jsonb
language plpgsql stable security definer
set search_path to public, pg_temp as $$
declare
  v_context record;
  v_note record;
  v_note_json jsonb;
begin
  if auth.uid() is null then
    raise exception 'Bitte anmelden.' using errcode = '42501';
  end if;

  select * into v_context
  from private.law_fraktion_note_context(p_tenant);

  if not exists (
    select 1 from public.legal_provisions
    where id = p_provision and act_id = p_act
  ) then
    raise exception 'Die Norm gehört nicht zur angegebenen Rechtsvorschrift.'
      using errcode = '22023';
  end if;

  if v_context.fraktion_tenant_id is null then
    return jsonb_build_object(
      'faction_id', null,
      'faction_name', null,
      'can_write', false,
      'note', null
    );
  end if;

  select
    n.id,
    n.fraktion_tenant_id,
    n.act_id,
    n.provision_id,
    n.body,
    n.revision,
    n.created_at,
    n.updated_at,
    coalesce(nullif(btrim(pr.display_name), ''), 'Unbekannt') as author_name
  into v_note
  from public.law_fraktion_notes n
  left join public.profiles pr on pr.user_id = n.created_by
  where n.fraktion_tenant_id = v_context.fraktion_tenant_id
    and n.act_id = p_act
    and n.provision_id = p_provision;

  if found then
    v_note_json := jsonb_build_object(
      'id', v_note.id,
      'faction_id', v_note.fraktion_tenant_id,
      'act_id', v_note.act_id,
      'provision_id', v_note.provision_id,
      'body', v_note.body,
      'revision', v_note.revision,
      'created_at', v_note.created_at,
      'updated_at', v_note.updated_at,
      'author_name', v_note.author_name
    );
  else
    v_note_json := null;
  end if;

  return jsonb_build_object(
    'faction_id', v_context.fraktion_tenant_id,
    'faction_name', v_context.fraktion_name,
    'can_write', v_context.can_write,
    'note', v_note_json
  );
end
$$;

