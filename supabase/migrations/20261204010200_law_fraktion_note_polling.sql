-- Fraktions-Fachvermerk: schlanker Sichtbarkeitskontext für den Reader.
--
-- Der Reader lädt den Vermerk nur noch, wenn für den aktiven Mandanten
-- tatsächlich eine Fraktion sichtbar ist. Ohne diesen Kontext darf ein
-- Büro weder eine Fraktion noch einen Vermerk erraten. Der Kontext liefert
-- deshalb ausschließlich Fraktions-ID, Anzeigenamen und die serverseitig
-- geprüfte Schreibfreigabe; Note, Revision und Autor bleiben dem
-- eigentlichen Lese-RPC vorbehalten.
--
-- Der Kontext ist bewusst von der Note getrennt: Ein unverknüpftes Büro
-- bezahlt genau einen leichten Kontextaufruf statt eines Note-Aufrufs je
-- Norm und Fassung. Der Client speichert ihn je Mandant und fragt ihn nur
-- bei tatsächlichem Bedarf erneut ab.

create or replace function public.law_fraktion_note_context(
  p_tenant uuid
) returns jsonb
language plpgsql stable security definer
set search_path to public, pg_temp as $$
declare
  v_context record;
begin
  if auth.uid() is null then
    raise exception 'Bitte anmelden.' using errcode = '42501';
  end if;

  select * into v_context
  from private.law_fraktion_note_context(p_tenant);

  return jsonb_build_object(
    'faction_id', v_context.fraktion_tenant_id,
    'faction_name', v_context.fraktion_name,
    'can_write', coalesce(v_context.can_write, false)
  );
end
$$;

alter function public.law_fraktion_note_context(uuid) owner to postgres;
revoke all on function public.law_fraktion_note_context(uuid) from public, anon;
grant execute on function public.law_fraktion_note_context(uuid)
  to authenticated, service_role;

comment on function public.law_fraktion_note_context(uuid) is
  'Liefert nur die sichtbare Fraktion und die Schreibfreigabe des Fraktions-Fachvermerks im aktiven Mandanten; Note und Revision bleiben dem Note-Lese-RPC vorbehalten.';
