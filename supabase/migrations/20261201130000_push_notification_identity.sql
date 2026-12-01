-- Push und In-App-Toast ordnen dieselbe Meldung über ihre Zeilen-ID zu.
-- Ohne diese Kennung mussten beide Wege Typ, Objektbezug und Text vergleichen;
-- zwei eigenständige Meldungen mit gleichem Titel oder demselben Vorgang konnten
-- dabei verwechselt und eine davon unterdrückt werden. Die ID ändert nichts an
-- den bestehenden Feldern der Nutzlast und gewinnt gegen eine gleichnamige
-- Angabe aus data.
CREATE OR REPLACE FUNCTION "public"."notify_push_on_insert"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  PERFORM net.http_post(
    url := (SELECT decrypted_secret FROM vault.decrypted_secrets
            WHERE name = 'supabase_url') || '/functions/v1/send-push-notification',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (SELECT decrypted_secret
        FROM vault.decrypted_secrets WHERE name = 'service_role_key')
    ),
    body := jsonb_build_object(
      'user_id', NEW.user_id,
      'tenant_id', NEW.tenant_id,
      'title', NEW.title,
      'message', NEW.message,
      'priority', COALESCE(NEW.priority, 'medium'),
      'data', COALESCE(NEW.data, '{}'::jsonb) || jsonb_build_object('notification_id', NEW.id),
      'from_trigger', true
    )
  );
  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."notify_push_on_insert"() OWNER TO "postgres";
