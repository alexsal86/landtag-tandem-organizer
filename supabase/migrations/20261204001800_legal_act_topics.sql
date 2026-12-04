create table public.legal_act_topics (
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  legal_act_id uuid not null references public.legal_acts(id) on delete cascade,
  topic_id uuid not null,
  primary key (tenant_id, legal_act_id, topic_id),
  foreign key (tenant_id, topic_id) references public.topics(tenant_id, id) on delete cascade
);

create index legal_act_topics_by_topic on public.legal_act_topics (tenant_id, topic_id, legal_act_id);
create index legal_act_topics_by_act on public.legal_act_topics (legal_act_id);

alter table public.legal_act_topics enable row level security;
revoke all on public.legal_act_topics from public, anon, authenticated;
grant select, insert, delete on public.legal_act_topics to authenticated;
grant all on public.legal_act_topics to service_role;

create policy legal_act_topics_read on public.legal_act_topics
for select to authenticated using (
  public.knowledge_qa_can_access(tenant_id)
  and exists (
    select 1 from public.legal_act_versions v
    where v.act_id = legal_act_id and v.is_published
  )
);

create policy legal_act_topics_add on public.legal_act_topics
for insert to authenticated with check (
  public.knowledge_qa_can_access(tenant_id, 'knowledge.write')
  and exists (
    select 1 from public.legal_acts a
    join public.legal_act_versions v on v.act_id = a.id and v.is_published
    where a.id = legal_act_id and a.archived_at is null
  )
  and exists (
    select 1 from public.topics t
    where t.id = legal_act_topics.topic_id and t.tenant_id = legal_act_topics.tenant_id
      and t.is_active and t.merged_into is null
  )
);

create policy legal_act_topics_remove on public.legal_act_topics
for delete to authenticated using (
  public.knowledge_qa_can_access(tenant_id, 'knowledge.write')
  and exists (
    select 1 from public.legal_acts a
    where a.id = legal_act_id and a.archived_at is null
  )
);

create function public.move_legal_act_topics_after_merge()
returns trigger language plpgsql security definer set search_path = pg_catalog as $$
begin
  insert into public.legal_act_topics (tenant_id, legal_act_id, topic_id)
  select tenant_id, legal_act_id, new.merged_into
  from public.legal_act_topics
  where tenant_id = new.tenant_id and topic_id = new.id
  on conflict do nothing;

  delete from public.legal_act_topics
  where tenant_id = new.tenant_id and topic_id = new.id;

  return new;
end;
$$;

revoke all on function public.move_legal_act_topics_after_merge() from public, anon, authenticated;

create trigger move_legal_act_topics_after_merge
after update of merged_into on public.topics
for each row when (new.merged_into is not null and new.merged_into is distinct from old.merged_into)
execute function public.move_legal_act_topics_after_merge();
