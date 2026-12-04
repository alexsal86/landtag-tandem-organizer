-- Aufgaben aus einer Gesetzesmarkierung sind für Büro-Mandanten freigegeben.
--
-- Der Reader fragt bereits `tasks.create` über `useActionPermission` ab. Die
-- Aktion fehlte jedoch in der Liste der Büro-Aktionen und wurde deshalb von
-- der Default-Deny-Regel immer verweigert. Die vorhandene Aufgabenanlage und
-- ihre RLS bleiben unverändert; diese Migration ergänzt nur die Freigabe.

create or replace function private.office_actions()
returns text[] language sql immutable set search_path = pg_catalog as $$
  select array[
    'knowledge.write','knowledge.manage','knowledge.verify','letter.send','letter.delete',
    'decision.archive','case.close','workflow.execute_manual','contact.delete','tenant.invite_user',
    'tasks.create'
  ]
$$;
revoke all on function private.office_actions() from public, anon, authenticated;

-- Bestehende Büros erhalten die Aktion einmalig. Bereits vorhandene,
-- ausdrücklich eingeschränkte Regeln bleiben unangetastet.
insert into public.action_permissions (tenant_id, action_key, allowed_roles)
select
  t.id,
  'tasks.create',
  array['abgeordneter','bueroleitung','mitarbeiter','praktikant']::public.app_role[]
from public.tenants t
where t.tenant_type = 'buero'
on conflict (tenant_id, action_key) do nothing;

-- Neue Büros werden weiterhin über private.seed_office_actions() versorgt;
-- der Trigger liest die oben erweiterte Aktionsliste beim Anlegen.
