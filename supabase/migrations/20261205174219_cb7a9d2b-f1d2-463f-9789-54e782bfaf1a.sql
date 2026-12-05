REVOKE ALL ON FUNCTION public.quick_note_owned(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.quick_note_owned(uuid) TO authenticated, service_role;
DO $$ BEGIN
  IF NOT has_function_privilege('authenticated', 'public.quick_note_owned(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Authenticated quick-note ownership check is unavailable';
  END IF;
  IF has_function_privilege('anon', 'public.quick_note_owned(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Anonymous quick-note ownership check must remain unavailable';
  END IF;
END $$;