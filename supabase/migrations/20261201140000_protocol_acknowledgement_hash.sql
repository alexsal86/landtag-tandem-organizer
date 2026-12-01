-- Die Bestätigung aus dem Toast muss dieselbe Prüfung bestehen wie im
-- Gesprächsbereich: Sie gilt nur für die tatsächlich freigegebene
-- Protokollfassung. Dafür trägt die Meldung die Prüfsumme mit; ohne sie bietet
-- der Toast keine Bestätigung an und verweist in den Arbeitsbereich.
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
    jsonb_build_object('meeting_id',m.id,'protocol_hash',public.employee_protocol_hash(m.id)),'medium');
END $$;

ALTER FUNCTION "public"."request_protocol_acknowledgement"("p_meeting_id" "uuid") OWNER TO "postgres";
