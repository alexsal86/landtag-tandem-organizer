-- Wiedervorlage nach dem Versand richtet sich nach der gepflegten Antwortfrist.
--
-- Bisher rechnete create_letter_followup_task ausschließlich aus
-- letter_templates.response_time_days (Standard 21) und ignorierte
-- letters.expected_response_date, obwohl die Oberfläche dieses Datum pflegt.
-- Der Archiv-RPC bevorzugt das Datum bereits; der Trigger zieht jetzt nach:
-- expected_response_date, sonst Vorlage, sonst 21 Tage. Es wird keine neue
-- Frist erfunden, nur die vorhandene respektiert.

CREATE OR REPLACE FUNCTION public.create_letter_followup_task() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
    template_response_days INTEGER := 21;
    task_title TEXT;
    task_description TEXT;
    content_text TEXT;
    due_date_calc TIMESTAMPTZ;
    task_id UUID;
BEGIN
    -- Only proceed if status changed to 'sent'
    IF NEW.status = 'sent' AND (OLD.status IS NULL OR OLD.status != 'sent') THEN

        -- Stabile Verknüpfung: genau eine Folgeaufgabe je Brief, unabhängig vom Titel.
        IF EXISTS (
            SELECT 1 FROM tasks
            WHERE tenant_id = NEW.tenant_id
              AND source_type = 'letter_followup'
              AND source_id = NEW.id
        ) THEN
            RAISE NOTICE 'Follow-up task for letter % already exists', NEW.id;
            RETURN NEW;
        END IF;

        -- Log trigger execution (for debugging)
        RAISE NOTICE 'Creating follow-up task for letter: % (title: %)', NEW.id, NEW.title;

        -- Get response time from template if available
        IF NEW.template_id IS NOT NULL THEN
            SELECT response_time_days INTO template_response_days
            FROM letter_templates
            WHERE id = NEW.template_id AND tenant_id = NEW.tenant_id;

            IF template_response_days IS NULL THEN
                template_response_days := 21;
            END IF;
        END IF;

        -- Gepflegte Antwortfrist hat Vorrang; sonst Vorlage, sonst 21 Tage.
        due_date_calc := coalesce(
            NEW.expected_response_date::timestamptz,
            CURRENT_DATE + make_interval(days => template_response_days)
        );

        -- Create task title
        task_title := 'Abgeordnetenbrief "' || COALESCE(NEW.subject, NEW.title) || '" vom ' ||
                     TO_CHAR(COALESCE(NEW.sent_date::DATE, CURRENT_DATE), 'DD.MM.YYYY');

        -- Create task description from letter content (first 300 chars)
        content_text := COALESCE(NEW.content, '');
        IF LENGTH(content_text) > 300 THEN
            task_description := LEFT(content_text, 300) || '...';
        ELSE
            task_description := content_text;
        END IF;

        -- Insert the follow-up task, assigned to the letter creator
        INSERT INTO tasks (
            user_id,
            tenant_id,
            title,
            description,
            due_date,
            priority,
            status,
            category,
            assigned_to,
            source_type,
            source_id
        ) VALUES (
            NEW.created_by,
            NEW.tenant_id,
            task_title,
            task_description,
            due_date_calc,
            'medium',
            'todo',
            'abgeordnetenbrief',
            NEW.created_by::text,  -- Assign to letter creator
            'letter_followup',
            NEW.id
        ) RETURNING id INTO task_id;

        RAISE NOTICE 'Follow-up task created with ID: % and assigned to: %', task_id, NEW.created_by;

    END IF;

    RETURN NEW;
EXCEPTION
    WHEN OTHERS THEN
        -- Log the error but don't fail the letter update
        RAISE NOTICE 'Error creating follow-up task for letter %: %', NEW.id, SQLERRM;
        RETURN NEW;
END;
$$;

ALTER FUNCTION public.create_letter_followup_task() OWNER TO postgres;

COMMENT ON FUNCTION public.create_letter_followup_task() IS
  'Legt beim Wechsel auf sent genau eine Folgeaufgabe je Brief an. Die Frist folgt letters.expected_response_date, sonst letter_templates.response_time_days, sonst 21 Tagen; die Verknüpfung läuft über source_type letter_followup und die Brief-ID.';
