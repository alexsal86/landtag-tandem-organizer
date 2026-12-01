-- Die Bestätigung aus dem Toast darf nur angeboten werden, wenn die
-- freigegebene Protokollfassung für den Empfänger tatsächlich einsehbar ist.
-- Der Freigabe-Trigger kennt den Empfänger und den Status; er setzt deshalb ein
-- ausdrückliches Kennzeichen in die Meldung. Ältere Meldungen ohne dieses
-- Kennzeichen behalten den Weg in den Gesprächsbereich, bieten aber keine
-- Sofortaktion an.
CREATE OR REPLACE FUNCTION "public"."request_protocol_acknowledgement"("p_meeting_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE m public.employee_meetings;
BEGIN
  m:=public.require_employee_meeting_access(p_meeting_id,true);
  IF m.status='pending_acknowledgement' THEN RETURN; END IF;
  IF m.status<>'completed' THEN RAISE EXCEPTION 'Bitte das Gespräch zuerst abschließen' USING ERRCODE='22023'; END IF;
  UPDATE public.employee_meetings SET status='pending_acknowledgement',acknowledgement_requested_at=now(),acknowledged_at=NULL,acknowledged_by=NULL,
    acknowledgement_comment=NULL,protocol_hash=public.employee_protocol_hash(m.id) WHERE id=m.id;
  INSERT INTO public.employee_meeting_audit(meeting_id,actor,action,protocol_hash) SELECT m.id,auth.uid(),'requested',protocol_hash FROM public.employee_meetings WHERE id=m.id;
  PERFORM public.create_notification(m.employee_id,'employee_protocol_requested','Protokoll bitte bestätigen',
    'Bitte prüfen Sie das Mitarbeitergespräch innerhalb von 7 Tagen. Ein Einspruch ist möglich.',
    jsonb_build_object(
      'meeting_id',m.id,
      'protocol_hash',public.employee_protocol_hash(m.id),
      'protocol_viewable',true
    ),'medium');
END $$;

ALTER FUNCTION "public"."request_protocol_acknowledgement"("p_meeting_id" "uuid") OWNER TO "postgres";

-- Noch offene Freigaben aus der Zeit vor diesem Kennzeichen bleiben nutzbar,
-- aber nur wenn die Datenbank die Fassung weiterhin selbst bestätigt: gleiche
-- Prüfsumme, offener Freigabestatus und Empfänger ist die betroffene Person.
-- Alles andere bleibt ohne Sofortaktion und führt in den Gesprächsbereich.
UPDATE public.notifications n
SET data = coalesce(n.data, '{}'::jsonb) || jsonb_build_object('protocol_viewable', true)
FROM public.employee_meetings m
WHERE n.data->>'meeting_id' = m.id::text
  AND n.data->>'protocol_hash' = m.protocol_hash
  AND n.user_id = m.employee_id
  AND m.status = 'pending_acknowledgement'
  AND m.protocol_hash IS NOT NULL
  AND EXISTS (
    SELECT 1 FROM public.notification_types nt
    WHERE nt.id = n.notification_type_id
      AND nt.name = 'employee_protocol_requested'
  );
