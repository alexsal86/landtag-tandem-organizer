# Matrix-Zugangsdaten

Stand: 2026-11-29

Der Matrix-Zugangstoken des internen Chats liegt in `public.matrix_credentials`,
nicht mehr in `public.profiles`. Migration:
`supabase/migrations/20261129130000_matrix_credentials_table.sql`.

## Warum nicht in `profiles`

`profiles` ist über die Policy „Users can view profiles in their tenant“ für
alle aktiven Mitglieder eines Büros lesbar – nötig für Namen, Avatar und
Anzeige-Einstellungen. Der Zugangstoken ist dagegen ein vollwertiges
Matrix-Login: Wer ihn liest, kann im Namen der Person schreiben. Eine Spalte in
`profiles` machte ihn damit für das ganze Büro abrufbar.

**Warum kein Spalten-REVOKE:** Die Rolle `authenticated` hält Tabellen-SELECT
auf `public.profiles`. In PostgreSQL hebt ein Tabellenprivileg fehlende
Spaltenrechte auf; ein `REVOKE SELECT (matrix_access_token)` bliebe wirkungslos.
Die restriktive Variante – Tabellen-SELECT entziehen und alle Spalten einzeln
gewähren – bricht jedes bestehende `select('*')` auf `profiles`. Deshalb wandert
der Wert in eine eigene Tabelle und die Spalte entfällt.

## Aufbau

| Spalte | Inhalt |
| --- | --- |
| `user_id`, `tenant_id` | Primärschlüssel; ein Zugang je Person und Arbeitsbereich. |
| `matrix_user_id` | Matrix-ID (`@name:server`) zum Zeitpunkt des Speicherns. |
| `access_token` | Matrix-Zugangstoken (Geheimnis). |
| `homeserver_url` | Homeserver des Zugangs. |

Zugriff: RLS mit `user_id = auth.uid()` für SELECT, INSERT, UPDATE und DELETE;
Schreiben zusätzlich nur in ein Büro, in dem die Person Mitglied ist
(`get_user_tenant_ids`). `anon` hat keine Rechte. Es gibt bewusst keine
büroweite Policy – auch Kolleginnen und Kollegen im selben Arbeitsbereich sehen
fremde Zeilen nicht.

## Lesestellen im Client

- `src/contexts/matrix/MatrixClientProvider.tsx` – Verbindungsaufbau (Token und
  Homeserver), Matrix-ID weiterhin aus `profiles`.
- `src/contexts/MatrixUnreadContext.tsx` – Ungelesen-Zähler über `/sync`.
- `src/components/chat/MatrixLoginForm.tsx` – Anzeige und Speichern des Zugangs
  (Upsert auf `(user_id, tenant_id)`).

Die Matrix-ID und der Homeserver bleiben zusätzlich in `profiles`, weil sie
keine Geheimnisse sind und die Oberfläche sie ohne Zugangsdaten anzeigen darf.
Der lokale Wiederherstellungsschlüssel liegt weiterhin nur im Browser; seine
Zuordnung zum Konto regelt `docs/quick-notes/offline-and-security.md` (R5).

## Absicherung

- Selbsttest `access-boundaries`, Schritt `own-matrix-token-only`: prüft mit der
  aktuellen Anmeldung, dass keine fremde Zeile lesbar ist und dass `profiles`
  die Spalte `matrix_access_token` nicht mehr liefert.
- Die Tabelle ist in `COVERAGE_EXCEPTIONS` eingeordnet, weil ein schreibender
  Selbsttest echte Zugangsdaten überschreiben würde.
- Ein erneutes Hinzufügen der Spalte zu `profiles` lässt den Selbsttest
  fehlschlagen.
