-- Zustelllage zeigt jetzt auch die Entscheidungs-E-Mails.
--
-- Die E-Mail-Outbox (`decision_notification_email_dispatches`) hatte bisher
-- keine Kennzahlen-Sicht: Fehlgeschlagene oder hängende E-Mail-Zeilen waren nur
-- über die Service-Role-Tabelle sichtbar. Die Sicht
-- `notification_delivery_health` liefert deshalb zusätzlich, je Mandant:
--
--   email_open_count            offene Zeilen (`pending` oder `processing`)
--   email_failed_count          endgültig fehlgeschlagene Zeilen
--   email_oldest_open_at        Zeitpunkt der ältesten offenen Zeile
--   email_oldest_open_age_seconds  deren Alter in Sekunden
--
-- „Überfällig“ ist kein eigener Zustand, sondern eine Bewertung: Die
-- Schwellen liegen wie bei Push in `src/features/notifications/deliveryHealth.ts`
-- (offen älter als 15 Minuten = prüfen). Die Sicht bleibt bei Zahlen.
--
-- Bestehende Spalten und ihre Reihenfolge bleiben unverändert; die neuen Spalten
-- stehen am Ende, damit `CREATE OR REPLACE VIEW` die Sicht ersetzen kann.
-- Mandanten ohne Push-Zustellungen, aber mit E-Mail-Zeilen, erscheinen jetzt
-- ebenfalls – vorher fehlte ihre Zeile ganz.

CREATE OR REPLACE VIEW public.notification_delivery_health AS
WITH push AS (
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
  GROUP BY d.tenant_id
), email AS (
  SELECT
    e.tenant_id,
    count(*) FILTER (WHERE e.status IN ('pending', 'processing'))::integer AS email_open_count,
    count(*) FILTER (WHERE e.status = 'failed')::integer AS email_failed_count,
    min(e.created_at) FILTER (WHERE e.status IN ('pending', 'processing')) AS email_oldest_open_at,
    (extract(epoch FROM (
      now() - min(e.created_at) FILTER (WHERE e.status IN ('pending', 'processing'))
    )))::integer AS email_oldest_open_age_seconds
  FROM public.decision_notification_email_dispatches e
  GROUP BY e.tenant_id
), combined AS (
  SELECT
    p.tenant_id,
    p.open_count,
    p.processing_count,
    p.failed_count,
    p.oldest_open_at,
    p.oldest_open_age_seconds,
    p.urgent_unconfirmed_count,
    p.urgent_unconfirmed_since,
    coalesce(e.email_open_count, 0) AS email_open_count,
    coalesce(e.email_failed_count, 0) AS email_failed_count,
    e.email_oldest_open_at,
    e.email_oldest_open_age_seconds
  FROM push p
  LEFT JOIN email e ON e.tenant_id = p.tenant_id

  UNION ALL

  -- Mandanten mit E-Mail-Zeilen, aber ohne Push-Zustellungen.
  SELECT
    e.tenant_id,
    0 AS open_count,
    0 AS processing_count,
    0 AS failed_count,
    NULL::timestamptz AS oldest_open_at,
    NULL::integer AS oldest_open_age_seconds,
    0 AS urgent_unconfirmed_count,
    NULL::timestamptz AS urgent_unconfirmed_since,
    e.email_open_count,
    e.email_failed_count,
    e.email_oldest_open_at,
    e.email_oldest_open_age_seconds
  FROM email e
  WHERE NOT EXISTS (SELECT 1 FROM push p WHERE p.tenant_id = e.tenant_id)
)
SELECT c.*
FROM combined c
WHERE public.is_tenant_member(c.tenant_id, auth.uid());

REVOKE ALL ON public.notification_delivery_health FROM PUBLIC, anon;
GRANT SELECT ON public.notification_delivery_health TO authenticated;

COMMENT ON VIEW public.notification_delivery_health IS
  'Zustelllage je Mandant: offene, in Zustellung befindliche und endgültig fehlgeschlagene Push-Zustellungen samt Alter der ältesten offenen Zustellung und unbestätigter kritischer Meldungen sowie offene und endgültig fehlgeschlagene Entscheidungs-E-Mails samt Alter der ältesten offenen E-Mail. Nur für Mitglieder des Mandanten lesbar; beide Outbox-Tabellen selbst bleiben service-role-only.';
