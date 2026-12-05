ALTER FUNCTION public.quick_note_owned(uuid) SECURITY INVOKER;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_proc WHERE oid = 'public.quick_note_owned(uuid)'::regprocedure AND prosecdef) THEN
    RAISE EXCEPTION 'Quick-note ownership check must use caller permissions';
  END IF;
END $$;