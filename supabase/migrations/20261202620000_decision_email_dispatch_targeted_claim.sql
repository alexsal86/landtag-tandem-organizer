-- Gezielte Beanspruchung einer Outbox-Zeile für Selbsttests.
--
-- Befund aus dem Selbsttest (Szenario decision-lifecycle, Schritt
-- "Entscheidungs-Meldungen per E-Mail aus der Outbox", und Szenario
-- notification-inbox, Schritt "Entscheidungs-E-Mail: verspäteter Versand wird
-- abgewiesen"):
--   Nicht erfüllt: immediate_mode_enqueues, marked_sent,
--   stale_token_after_reclaim_rejected
--
-- Ursache: Beide Selbsttests beanspruchten die Outbox mit
-- `claim_decision_notification_email_dispatches(100)`. Diese Funktion nimmt die
-- ältesten offenen Zeilen (created_at) und schließt dabei zuerst alles ab, was
-- älter als sieben Tage ist. In einem Büro mit Rückstand oder vielen offenen
-- Zeilen liegen die frisch angelegten Prüfzeilen deshalb außerhalb der ersten
-- 100; die Kennung bleibt leer und die Prüfungen scheitern, obwohl der
-- Datenbankweg stimmt. Ein künstliches Altern der Zeilen hilft nicht, weil
-- `skip_stale_decision_notification_email_dispatches` sie dann als
-- "nicht mehr versendet" schließt.
--
-- Diese Funktion beansprucht genau die Zeile einer bekannten Meldung unter
-- denselben Bedingungen wie der Worker (max. 3 Versuche, Rücksicht auf
-- defer_until, hängender Versuch erst nach 10 Minuten, SKIP LOCKED) und vergibt
-- eine frische Kennung. Sie ersetzt den Batch-Weg nur im Selbsttest; der
-- Versand-Worker nutzt weiterhin die Batch-Funktion.

create or replace function public.claim_decision_notification_email_dispatch_for(_notification_id uuid)
returns table ("dispatch_id" uuid, "claim_token" uuid)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_dispatch uuid;
  v_token uuid;
begin
  select d.id into v_dispatch
  from public.decision_notification_email_dispatches d
  where d.notification_id = _notification_id
    and d.attempts < 3
    and (d.defer_until is null or d.defer_until <= now())
    and (
      d.status = 'pending'
      or (d.status = 'processing' and d.claimed_at < now() - interval '10 minutes')
    )
    and exists (
      select 1 from public.notifications n where n.id = d.notification_id
    )
  for update of d skip locked;

  if v_dispatch is null then
    return;
  end if;

  update public.decision_notification_email_dispatches d
  set status = 'processing',
      attempts = d.attempts + 1,
      claimed_at = now(),
      claim_token = gen_random_uuid()
  where d.id = v_dispatch
  returning d.id, d.claim_token into v_dispatch, v_token;

  dispatch_id := v_dispatch;
  claim_token := v_token;
  return next;
end;
$$;

alter function public.claim_decision_notification_email_dispatch_for(uuid) owner to postgres;
revoke all on function public.claim_decision_notification_email_dispatch_for(uuid) from public, anon, authenticated;
grant execute on function public.claim_decision_notification_email_dispatch_for(uuid) to service_role;

comment on function public.claim_decision_notification_email_dispatch_for(uuid) is
  'Beansprucht gezielt die Outbox-Zeile einer Meldung (gleiche Bedingungen und Kennung wie der Batch-Claim) und dient den Selbsttests, die sonst von der Reihenfolge des Rückstands abhingen.';
