-- Restore the table definitions required by the next notification migration.
-- The tenant migration adds messages.tenant_id and its foreign key later.
CREATE TABLE IF NOT EXISTS public.messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid NOT NULL,
  title text NOT NULL,
  content text NOT NULL,
  is_for_all_users boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT messages_status_check CHECK (status IN ('active', 'archived'))
);

CREATE TABLE IF NOT EXISTS public.message_recipients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id uuid NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
  recipient_id uuid NOT NULL,
  has_read boolean NOT NULL DEFAULT false,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (message_id, recipient_id)
);

ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.message_recipients ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.auto_archive_message()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
BEGIN
  IF EXISTS (SELECT 1 FROM public.messages WHERE id = NEW.message_id AND is_for_all_users = false) THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.message_recipients
      WHERE message_id = NEW.message_id AND has_read = false
    ) THEN
      UPDATE public.messages
      SET status = 'archived', updated_at = now()
      WHERE id = NEW.message_id;
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.check_message_completion()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
BEGIN
  IF EXISTS (SELECT 1 FROM public.messages WHERE id = NEW.message_id AND is_for_all_users = false) THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.message_recipients
      WHERE message_id = NEW.message_id AND has_read = false
    ) THEN
      UPDATE public.messages
      SET status = 'archived', updated_at = now()
      WHERE id = NEW.message_id;
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.can_view_message_recipients(message_id_param uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.messages m
    WHERE m.id = message_id_param AND m.author_id = auth.uid()
  );
$function$;

CREATE OR REPLACE FUNCTION public.is_message_recipient(message_id_param uuid, user_id_param uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.message_recipients mr
    WHERE mr.message_id = message_id_param AND mr.recipient_id = user_id_param
  );
$function$;

REVOKE EXECUTE ON FUNCTION public.can_view_message_recipients(uuid),
  public.is_message_recipient(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_view_message_recipients(uuid),
  public.is_message_recipient(uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.auto_archive_message(),
  public.check_message_completion() TO PUBLIC, anon, authenticated, service_role;

-- Restore application policies only where the source policy is absent.
-- Recipient helper functions are available to authenticated sessions.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'messages' AND policyname = 'messages_insert') THEN
    CREATE POLICY messages_insert ON public.messages FOR INSERT TO authenticated WITH CHECK (author_id = auth.uid());
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'messages' AND policyname = 'messages_select_all_users') THEN
    CREATE POLICY messages_select_all_users ON public.messages FOR SELECT TO authenticated USING (is_for_all_users);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'messages' AND policyname = 'messages_select_author') THEN
    CREATE POLICY messages_select_author ON public.messages FOR SELECT TO authenticated USING (author_id = auth.uid());
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'messages' AND policyname = 'messages_select_recipient') THEN
    CREATE POLICY messages_select_recipient ON public.messages FOR SELECT TO authenticated
      USING (NOT is_for_all_users AND public.is_message_recipient(id, auth.uid()));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'messages' AND policyname = 'messages_update') THEN
    CREATE POLICY messages_update ON public.messages FOR UPDATE TO authenticated USING (author_id = auth.uid());
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'message_recipients' AND policyname = 'message_recipients_insert') THEN
    CREATE POLICY message_recipients_insert ON public.message_recipients FOR INSERT TO authenticated
      WITH CHECK (public.can_view_message_recipients(message_id));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'message_recipients' AND policyname = 'message_recipients_select_author') THEN
    CREATE POLICY message_recipients_select_author ON public.message_recipients FOR SELECT TO authenticated
      USING (public.can_view_message_recipients(message_id));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'message_recipients' AND policyname = 'message_recipients_select_own') THEN
    CREATE POLICY message_recipients_select_own ON public.message_recipients FOR SELECT TO authenticated USING (recipient_id = auth.uid());
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'message_recipients' AND policyname = 'message_recipients_update') THEN
    CREATE POLICY message_recipients_update ON public.message_recipients FOR UPDATE TO authenticated USING (recipient_id = auth.uid());
  END IF;
END $$;

CREATE OR REPLACE TRIGGER update_messages_updated_at
  BEFORE UPDATE ON public.messages
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
