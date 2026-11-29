DROP FUNCTION IF EXISTS private.save_quick_note(uuid, uuid, uuid, uuid, text, text, integer, boolean, text, boolean);
ALTER FUNCTION public.save_quick_note(uuid, uuid, uuid, uuid, text, text, integer, boolean, text, boolean) SET SCHEMA private;

CREATE FUNCTION public.save_quick_note(
  p_tenant_id uuid,
  p_note_id uuid,
  p_operation_id uuid,
  p_actor_id uuid,
  p_title text,
  p_content text,
  p_base_revision integer,
  p_create boolean,
  p_color text,
  p_is_pinned boolean
)
RETURNS jsonb
LANGUAGE sql
VOLATILE
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
  SELECT private.save_quick_note(
    p_tenant_id, p_note_id, p_operation_id, p_actor_id,
    p_title, p_content, p_base_revision, p_create, p_color, p_is_pinned
  );
$$;

REVOKE ALL ON FUNCTION private.save_quick_note(uuid, uuid, uuid, uuid, text, text, integer, boolean, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.save_quick_note(uuid, uuid, uuid, uuid, text, text, integer, boolean, text, boolean) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.save_quick_note(uuid, uuid, uuid, uuid, text, text, integer, boolean, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_quick_note(uuid, uuid, uuid, uuid, text, text, integer, boolean, text, boolean) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';