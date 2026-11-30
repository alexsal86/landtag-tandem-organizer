-- Kennzahlen-Sicht auf die Zustell-Outbox.
--
-- Die Outbox (`notification_deliveries`) ist service-role-only: Clients dürfen
-- sie weder lesen noch schreiben. Für Betrieb und System-Puls braucht es
-- trotzdem eine Sicht auf den Zustand der Zustellungen. Diese Sicht
-- aggregiert je Mandant und filtert über `is_tenant_member(auth.uid(), …)`;
-- die Tabellenrechte bleiben unverändert.
--
-- Die Sicht ersetzt keine Zustellbestätigung: „offen“ heißt `pending`,
-- „in Zustellung“ heißt `processing` (vom Worker beansprucht), „fehlgeschlagen“
-- heißt `failed` (endgültig, nach fünf Versuchen oder 4xx/Receipt-Fehler).
-- Eine Meldung gilt erst als bestätigt, wenn der Kanal sie über `sent_at`
-- gemeldet hat – bei Mobile zusätzlich über `receipt_status = 'ok'`.
--
-- Bewusst ohne Zeilen für Mandanten ohne Zustellungen: Wer keine Zeile liest,
-- hat keine offenen Zustellungen (die Oberfläche zeigt dann Nullen).

CREATE OR REPLACE VIEW public.notification_delivery_health AS
SELECT
  d.tenant_id,
  count(*) FILTER (WHERE d.status = 'pending')::integer AS open_count,
  count(*) FILTER (WHERE d.status = 'processing')::integer AS processing_count,
  count(*) FILTER (WHERE d.status = 'failed')::integer AS failed_count,
  min(d.created_at) FILTER (WHERE d.status IN ('pending', 'processing')) AS oldest_open_at,
  (extract(epoch FROM (
    now() - min(d.created_at) FILTER (WHERE d.status IN ('pending', 'processing'))
  )))::integer AS oldest_open_age_seconds,
  count(*) FILTER (WHERE
    d.urgent
    AND (
      d.status IN ('pending', 'processing', 'failed')
      -- Mobile ist erst mit dem Receipt auf dem Gerät bestätigt.
      OR (d.channel = 'mobile_push' AND d.status = 'sent' AND d.receipt_status = 'pending')
    )
  )::integer AS urgent_unconfirmed_count,
  min(d.created_at) FILTER (WHERE
    d.urgent
    AND (
      d.status IN ('pending', 'processing', 'failed')
      OR (d.channel = 'mobile_push' AND d.status = 'sent' AND d.receipt_status = 'pending')
    )
  ) AS urgent_unconfirmed_since
FROM (
  SELECT
    dl.*,
    coalesce(public.notification_delivery_is_urgent(t.name), false) AS urgent
  FROM public.notification_deliveries dl
  LEFT JOIN public.notifications n ON n.id = dl.notification_id
  LEFT JOIN public.notification_types t ON t.id = n.notification_type_id
) d
WHERE public.is_tenant_member(d.tenant_id, auth.uid())
GROUP BY d.tenant_id;

REVOKE ALL ON public.notification_delivery_health FROM PUBLIC, anon;
GRANT SELECT ON public.notification_delivery_health TO authenticated;

COMMENT ON VIEW public.notification_delivery_health IS
  'Zustelllage je Mandant: offene, in Zustellung befindliche und endgültig fehlgeschlagene Zustellungen, Alter der ältesten offenen Zustellung sowie unbestätigte kritische Meldungen. Nur für Mitglieder des Mandanten lesbar; die Outbox-Tabelle selbst bleibt service-role-only.';
