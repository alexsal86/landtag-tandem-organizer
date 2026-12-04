# Disaster Recovery & Backup Runbook

> Stand: Mai 2026 — gilt für Supabase-Projekt `wawofclbehbkebjivdte`.

## 1. Backup-Quellen

| Quelle | Häufigkeit | Aufbewahrung | Verantwortlich |
|---|---|---|---|
| Supabase Auto-Backups (PITR) | täglich | 7 Tage (Pro Plan) | Supabase |
| Supabase Daily Snapshots | täglich | 7 Tage | Supabase |
| Storage Bucket `documents` | (kein Auto-Backup) | n/a | manuell |

Status der letzten Auto-Backups wird durch die Edge Function `selftest-backup-pointer` täglich um 04:30 UTC geprüft und in `system_health` (check_name=`backup_pointer`) abgelegt.

## 2. Restore-Reihenfolge

1. **Supabase Dashboard** → Project → Backups → gewünschten Snapshot wählen.
2. „Restore" auslösen — erzeugt einen neuen DB-Stand, Connection-String bleibt identisch.
3. **Migrationen**: nach Restore die registrierte Version und das Schema mit der im folgenden Abschnitt beschriebenen Basis vergleichen.
4. **Edge Functions**: per Lovable-Build automatisch redeployt (kein manueller Schritt).
5. **Cron Jobs** (`pg_cron`): kontrollieren mit `select * from cron.job;`. Bei Verlust aus den letzten Migrationen wiederherstellen.
6. **Storage `documents`-Bucket**: aus letztem manuellen Export wiederherstellen (siehe §4).

### Schemabasis und zukünftige Deploys

Die aktive Deployment-Kette liegt in `supabase/migrations/` und beginnt
mit `20261130110000_live_schema_baseline.sql`. Sie enthält den Schema-Dump der
laufenden Landtag-Instanz und die separat exportierten Storage-Policies. Neue
Migrationen in diesem Verzeichnis ablegen. Die alte Kette unter
`supabase/legacy/migrations/` bleibt als Referenz für historische Prüfungen erhalten.

**Neue Supabase-Datenbank.** Für den manuellen Workflow **Deploy Supabase
Migrations** zunächst ein separates, leeres Supabase-Projekt als Ziel
konfigurieren und `new_database` auswählen. Der Dry Run zeigt die Basis und
eventuelle Folgemigrationen. `apply_migrations` spielt sie ein. Auf dem
Testprojekt anschließend den Schema-Vergleich und die Smoke-Tests durchführen.
Ein Schema-Dump enthält keine Benutzer, Fachdaten, Storage-Buckets oder
Objekte, Cron-Jobs und Vault-Werte. Diese für die gewünschte Umgebung
gesondert bereitstellen. Die Basis setzt Supabase-Systemschemas,
Standardrollen und Erweiterungen voraus.

**Bestehende Supabase-Datenbank.** Zuerst auf einer Wiederherstellungskopie
prüfen, dass das Anwendungsschema und die Storage-Policies der Basis entsprechen.
Die registrierten historischen Versionen müssen mit
`supabase/legacy/versions.txt` übereinstimmen. Bei Abweichungen zuerst
den tatsächlichen Stand klären. Wenn beides geprüft ist, die Basis einmalig
in der Migrationshistorie registrieren:

```bash
deploy_dir=$(mktemp -d)
node scripts/prepare-supabase-deploy.mjs init "$deploy_dir"
supabase --workdir "$deploy_dir" link --project-ref PROJEKT_REFERENZ
supabase --workdir "$deploy_dir" migration repair --status applied 20261130110000
```

Dieser bewusst getrennte Schritt registriert die Basis, ohne ihr SQL auszuführen.
Die bisherigen Historieneinträge bleiben erhalten. Der Workflow überprüft sie
und stellt der CLI die bereits registrierten Nummern im temporären Verzeichnis
bereit. Sie werden bei einem Neuaufbau nicht verwendet. Danach den Workflow
zunächst ohne `apply_migrations` und ohne `new_database` starten.

Jeder Push auf `main` prüft die Zielhistorie, führt einen Dry Run aus und
spielt bei Erfolg alle ausstehenden Migrationen in das verknüpfte Projekt ein.
Die RPC-Wiederherstellung `20261203140000` darf nachträglich eingespielt werden,
wenn spätere Versionen bereits registriert sind. Für andere ältere Lücken bricht
die Prüfung ab.
Die Option `new_database` steht nur beim manuellen Start zur Verfügung.
Ein manueller Lauf bleibt standardmäßig ein Dry Run.

## 3. Smoke-Tests (Pflicht nach jedem Restore)

| Test | Erwartetes Ergebnis |
|---|---|
| Login eines Test-Tenants | erfolgreich |
| `select count(*) from contacts` | > 0, plausibel |
| Eine Termin-Detailseite öffnen | rendert ohne Fehler |
| Workflow-Engine 2.0: Test-Run starten | grün |
| Performance-Dashboard zeigt aktuelle Metriken | ja |
| `audit_log_entries` letzte 24h | hat Einträge |

## 4. Bucket `documents` — manuelles Backup

Empfohlen alle 7 Tage:

```bash
# CLI mit service_role
supabase storage download --bucket documents --recursive ./backup-$(date -u +%F)
tar czf backup-documents-$(date -u +%F).tgz ./backup-*
```

Aufbewahrung extern (z.B. S3 / Hetzner Storage Box) für mindestens 30 Tage.

## 5. RPO / RTO Ziele

- **RPO**: ≤ 24 h (Tages-Backup).
- **RTO**: ≤ 30 min für DB-Restore + 15 min Smoke-Tests.

## 6. Notfallkontakte

- Supabase Support: support@supabase.io
- Lovable Support: support@lovable.dev

## 7. Selftest

Edge Function `selftest-backup-pointer` ruft täglich die Supabase Management API ab und prüft:
- ist mindestens ein Backup ≤ 24 h vorhanden?
- ist es als „completed" markiert?

Status wird in `public.system_health` geschrieben (`check_name='backup_pointer'`). Bei `status='critical'` erzeugt der Selbsttest eine Notification an alle Superadmins.
