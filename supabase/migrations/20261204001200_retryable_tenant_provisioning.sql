-- Receipts cover only the database transaction. Credentials never enter the receipt.
create table private.tenant_provisioning_requests (
  id uuid primary key,
  actor_id uuid not null,
  input_hash bytea not null,
  tenant_id uuid references public.tenants(id) on delete set null,
  seed_counts jsonb not null
);
revoke all on table private.tenant_provisioning_requests from public, anon, authenticated, service_role;

create function public.provision_tenant_request(
  p_request_id uuid, p_actor_id uuid, p_input jsonb, p_batches jsonb default null
)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare
  receipt private.tenant_provisioning_requests;
  digest bytea := sha256(convert_to(p_input::text, 'UTF8'));
  tenant uuid;
  batch jsonb;
  table_name text;
  columns text;
  updates text;
  conflict_columns text;
  conflict_clause text;
  saved integer;
  seed_counts jsonb := '{}'::jsonb;
begin
  if p_request_id is null or not coalesce(public.is_superadmin(p_actor_id), false)
     or nullif(btrim(p_input ->> 'name'), '') is null
     or coalesce(p_input ->> 'tenant_type' not in ('buero', 'fraktion'), true) then
    raise exception 'Ungültiger Provisionierungsauftrag' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_request_id::text, 0));
  select * into receipt from private.tenant_provisioning_requests where id = p_request_id;
  if found then
    if receipt.actor_id <> p_actor_id or receipt.input_hash is distinct from digest or receipt.tenant_id is null then
      raise exception 'Der Provisionierungsauftrag ist nicht wiederverwendbar' using errcode = '22023';
    end if;
    return jsonb_build_object('tenant_id', receipt.tenant_id, 'seed_counts', receipt.seed_counts, 'replayed', true);
  end if;
  if p_batches is null then
    return null;
  end if;

  if p_input ->> 'tenant_type' = 'fraktion' then
    tenant := public.provision_fraktion_tenant(
      p_input ->> 'name', p_input ->> 'description', p_input -> 'settings', p_input -> 'app_settings'
    );
    seed_counts := jsonb_build_object('app_settings', jsonb_array_length(p_input -> 'app_settings'));
  else
    insert into public.tenants (id, name, description, settings, is_active, tenant_type)
    values (p_request_id, p_input ->> 'name', p_input ->> 'description',
      coalesce(p_input -> 'settings', '{}'::jsonb), true, 'buero')
    returning id into tenant;

    for batch in select value from jsonb_array_elements(p_batches) loop
      table_name := batch ->> 'table';
      if table_name is null or table_name not in (
        'app_settings','case_file_types','notification_types','letter_occasions','meeting_templates',
        'planning_templates','letter_templates','sender_information','appointment_preparation_templates',
        'event_email_templates','news_email_templates','vacation_checklist_templates'
      ) then
        raise exception 'Unzulässige Seed-Tabelle' using errcode = '22023';
      end if;
      if jsonb_array_length(batch -> 'rows') = 0 then continue; end if;

      select string_agg(format('%I', key), ', ' order by key),
        string_agg(format('%1$I = excluded.%1$I', key), ', ' order by key)
          filter (where key <> 'tenant_id' and key <> all(string_to_array(coalesce(batch ->> 'conflict', ''), ',')))
      into columns, updates
      from (
        select distinct keys.key
        from jsonb_array_elements(batch -> 'rows') item
        cross join lateral jsonb_object_keys(item || jsonb_build_object('tenant_id', tenant)) as keys(key)
        where keys.key not in ('id', 'created_at', 'updated_at')
      ) fields;

      conflict_clause := 'on conflict do nothing';
      if nullif(batch ->> 'conflict', '') is not null and updates is not null then
        select string_agg(format('%I', col), ', ') into conflict_columns
        from unnest(string_to_array(batch ->> 'conflict', ',')) as col;
        conflict_clause := format('on conflict (%s) do update set %s', conflict_columns, updates);
      end if;

      execute format(
        'insert into public.%1$I (%2$s)
         select %2$s from jsonb_populate_recordset(null::public.%1$I,
           (select jsonb_agg(item || jsonb_build_object(''tenant_id'', $2)) from jsonb_array_elements($1) item))
         %3$s', table_name, columns, conflict_clause)
        using batch -> 'rows', tenant;
      get diagnostics saved = row_count;
      seed_counts := seed_counts || jsonb_build_object(table_name, coalesce((seed_counts ->> table_name)::integer, 0) + saved);
    end loop;
  end if;

  insert into private.tenant_provisioning_requests (id, actor_id, input_hash, tenant_id, seed_counts)
  values (p_request_id, p_actor_id, digest, tenant, seed_counts);
  return jsonb_build_object('tenant_id', tenant, 'seed_counts', seed_counts, 'replayed', false);
end
$$;
revoke all on function public.provision_tenant_request(uuid, uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.provision_tenant_request(uuid, uuid, jsonb, jsonb) to service_role;
