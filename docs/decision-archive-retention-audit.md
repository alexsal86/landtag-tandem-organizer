# Entscheidungen: Archivierung, Löschung, Aufbewahrung und Audit

Stand: 2026-12-02 · Migration `supabase/migrations/20261202340000_decision_archive_retention_audit.sql`

Diese Seite beschreibt die Regeln, die seit der Migration für den Lebenszyklus von
Entscheidungen gelten. Sie ergänzt die Status- und Phasenregeln aus
[decision-server-side-rules](../supabase/migrations/20261202040000_decision_server_side_rules.sql)
und [decision-phase-model](../supabase/migrations/20261202180000_decision_phase_model.sql).

## Archivieren

- Manuell archiviert weiterhin nur `set_decision_status` (Ersteller oder
  Büroleitung, erlaubte Übergänge).
- `check_and_archive_decision` archiviert nur noch, wenn die persönliche
  Einstellung `decision_archive_settings.auto_archive_on_completion` nicht
  ausdrücklich `false` ist. Fehlt die Zeile, gilt wie bisher `true`.
- Die verzögerte Archivierung des Edge-Jobs läuft über
  `archive_decision_system`; damit gelten Statusregeln und Audit auch für den
  Service-Role-Pfad. Der Job setzt keine Zeile mehr direkt auf `archived`.

## Endgültig löschen

`delete_decision(_decision_id, _tenant_id)` ist der einzige Löschpfad für
angemeldete Nutzer. Er prüft in dieser Reihenfolge:

1. aktive Mitgliedschaft im ausdrücklich gewählten Mandanten,
2. Ersteller oder Büroleitung,
3. `decision_delete_block_reason`.

Hart löschen darf nur, wer eine **archivierte** Entscheidung besitzt, die

- keine Antworten/Voten,
- keinen Beschluss (`decided_at`, `decision_result`,
  `implementation_started_at`),
- keine Folgeaktion (`decision_follow_up_effects`,
  `decision_follow_up_jobs`),
- keinen Brief- oder Terminbezug (`letter_id`, `appointment_id`,
  `appointments.task_decision_id`),
- keine Meeting- oder Jour-fixe-Verknüpfung,
- keine Kommentare und keine Anhänge

hat. Ein Verstoß wird mit `22023` und einer fachlichen Meldung abgewiesen; die
Entscheidung bleibt im Archiv. Eine Aufgaben- oder Vorgangszuordnung allein
blockiert nicht, weil sie den verknüpften Datensatz nicht löscht. Vor dem
`DELETE` schreibt der RPC
`decision.deleted` mit Mandant, Handelndem, Entscheidungs-ID, Ersteller, Status
und Archivzeitpunkt. Titel und Beschreibung werden nicht ins Audit übernommen.

Direkte `DELETE`-Rechte auf `task_decisions` sind für `anon` und
`authenticated` entzogen; die alte Lösch-Policy wurde entfernt. Service-Role und
Datenbankbesitzer behalten das Recht für Wartung. Für den generischen
Selbsttest-Cleanup existiert `delete_decision_selftest_record`, der ausschließlich
als `[SELFTEST]` gekennzeichnete Entscheidungen des eigenen Büros löscht. Die
zugehörigen Meldungen (`data.decision_id` derselben Entscheidung im selben Büro)
nimmt er mit, weil sie an keiner Fremdschlüsselbeziehung hängen und für Clients
nicht löschbar sind; andere Meldungen bleiben unberührt.

Ein fehlgeschlagener Anlegevorgang (z. B. wenn ein Anhang nicht gespeichert
werden kann) nimmt seine eben erzeugte Entscheidung über
`discard_decision_draft` zurück. Der Pfad ist auf 15 Minuten, den Ersteller bzw.
die Büroleitung, `active`/`open` und Entscheidungen ohne Antworten, Kommentare,
Anhänge oder Folgeaktionen begrenzt. Er schreibt `decision.deleted` mit
`reason = draft_rollback`. Verknüpfungen zu Aufgabe, Brief oder Termin, die beim
Anlegen gesetzt wurden, bleiben dabei unberührt; gelöscht wird nur die
Entscheidung.

## Aufbewahrung

`decision_archive_settings.auto_delete_after_days` bleibt eine persönliche
Einstellung je Büro (1–3650 Tage). Der Edge-Job `auto-archive-decisions` ruft
je Einstellung `purge_expired_decision_archive` auf; der RPC ist nur für
`service_role` ausführbar. Er:

- liest die Frist aus der Einstellung,
- betrachtet nur archivierte Entscheidungen des Einstellungsinhabers im Büro,
- löscht nur Kandidaten, für die `decision_delete_block_reason` `null` liefert,
- protokolliert jede Löschung als `decision.retention_purged` **vor** dem
  `DELETE`,
- meldet `deleted` und `skipped_protected` zurück.

Entscheidungen mit Voten, Beschluss, Folgeaktionen, Brief-/Terminbezug,
Meetingbezug, Kommentaren oder Anhängen bleiben damit unabhängig von der Frist
im Archiv. Die Einstellung ist keine allgemeine Aktenvernichtung; sie räumt nur
nie verwendete, archivierte Vorgänge auf.

## Audit

`trg_audit_decision_lifecycle` schreibt nach `audit_log_entries`:

| Aktion | Auslöser |
|---|---|
| `decision.created` | Insert in `task_decisions` |
| `decision.archived` | Statuswechsel nach `archived` |
| `decision.restored` | Statuswechsel von `archived` nach `open`/`active` |
| `decision.decided` | `decided_at` wird erstmals gesetzt |
| `decision.implemented` | `implementation_started_at` wird erstmals gesetzt |
| `decision.deleted` | `delete_decision` oder `discard_decision_draft` vor dem Löschen |
| `decision.retention_purged` | Aufbewahrungslöschung vor dem Löschen |

Payload-Felder sind `action`, `decision_id`, `created_by`, `status`,
`archived_at`, `decided_at`, `implementation_started_at` und `timestamp`.
Titel, Beschreibung, Kommentare und Antworttexte werden nicht dupliziert.
`audit_log_entries` hat keinen Fremdschlüssel auf `task_decisions`; die Einträge
überleben deshalb die Löschkaskade. Ein Fehler im Lifecycle-Trigger wird als
Warnung behandelt und blockiert den fachlichen Vorgang nicht. Der Löschpfad
schreibt sein Ereignis dagegen bewusst vor dem `DELETE`; scheitert das Audit,
wird nicht gelöscht.

Die Ereignisse erscheinen im Security-Cockpit unter „Alle“. Sie sind keine
Sicherheitsereignisse im Sinne der festen Filtergruppen in
`src/components/administration/auditSecurityFilter.ts` und werden deshalb nicht
in „Sicherheit“, „DSGVO“, „Rollen“, „Anmeldung“ oder „Zugriff“ einsortiert.

## Prüfung

```bash
npm run typecheck:baseline-global
npm run typecheck:selftest
npm run check:feature-catalog
npm run audit:feature-catalog
npm run test:feature-catalog
npm run check:tenant-scope
npm run check:security-doc-drift
node scripts/check-migration-history.mjs
```

Der Szenarioschritt `archive-retention-audit` ruft
`decision_archive_retention_selftest` auf. Er prüft die Löschsperren für
Kommentar, Votum und Folgeaktion, das Löschen einer leeren archivierten Entscheidung, die
Rücknahme eines frischen Entwurfs, die Aufbewahrungslöschung, die
Audit-Ereignisse und die Wirkung von `auto_archive_on_completion` (aus = bleibt
aktiv, an = archiviert).

Nicht geprüft: Anwendung gegen eine echte Supabase-/PostgreSQL-Instanz, der
externe Cron-Lauf, die Zustellung der Löschmeldung und die Anzeige im
Security-Cockpit im Browser.
