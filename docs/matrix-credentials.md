# Matrix-Zugangsdaten

Stand: 2026-11-29

Der Matrix-Zugangstoken des internen Chats liegt in `public.matrix_credentials`,
nicht mehr in `public.profiles`. Migration:
`supabase/legacy/migrations/20261129130000_matrix_credentials_table.sql`.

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

Zugriff: RLS mit `user_id = auth.uid()` **und** aktiver Mitgliedschaft im
Büro der Zeile (`get_user_tenant_ids`) für SELECT, INSERT, UPDATE und DELETE.
Die Mitgliedschaftsprüfung beim Lesen kam mit
`supabase/legacy/migrations/20261129140000_matrix_credentials_membership_read.sql`:
Vorher genügte `user_id = auth.uid()`, sodass ausgeschiedene Mitarbeitende ihre
Zugangsdaten eines früheren Arbeitsbereichs weiter abrufen konnten. `anon` hat
keine Rechte. Es gibt bewusst keine büroweite Policy – auch Kolleginnen und
Kollegen im selben Arbeitsbereich sehen fremde Zeilen nicht.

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

## Altbestand (mögliche Offenlegung)

Die Migration `20261129130000` hat die Tokens unverändert aus
`profiles.matrix_access_token` übernommen. Diese Spalte war für alle aktiven
Mitglieder eines Büros lesbar; ob ein Token damals abgerufen wurde, lässt sich
nicht feststellen. Eine Offenlegung ist damit **nicht ausschließbar**, deshalb
gelten alle zu diesem Zeitpunkt gespeicherten Tokens als belastet.

`supabase/legacy/migrations/20261129150000_matrix_credentials_legacy_exposure.sql`:

- `legacy_exposed` markiert jeden Token aus dieser Zeit; neue Zeilen starten mit
  `false`.
- Ein Trigger setzt die Markierung zurück, sobald sich `access_token` ändert –
  ein neuer Token ist eine neue Anmeldung.

Verhalten der Anwendung: `src/features/privacy/matrixCredentialTrust.ts` prüft
`matrixCredentialUsable`. Markierte Tokens werden von Chat-Verbindung und
Unread-Zähler nicht mehr benutzt; das Matrix-Formular füllt sie nicht vor und
zeigt den Hinweis, sich neu anzumelden. Beim Speichern eines neuen Tokens wird
`legacy_exposed: false` mitgeschrieben.

Serverseitiger Widerruf (Aktion `revokeLegacyMatrixCredentials` in
`manage-tenant-user`, nur Plattform-Admins):

```json
{ "action": "revokeLegacyMatrixCredentials", "dryRun": true }
```

Ohne `dryRun: false` wird nur gezählt (`candidates`), nichts abgemeldet und
nichts gelöscht. Im Lauf wird jeder belastete Token mit
`POST /_matrix/client/v3/logout/all` abgemeldet und die Zeile erst danach
entfernt; Fehlschläge bleiben für einen neuen Versuch liegen. Der Bericht steht
im Audit-Protokoll (`platform_admin.revoke_legacy_matrix_credentials`).

In der Oberfläche liegt die Aktion im Superadmin-Bereich unter
System-Verwaltung → Tab „Matrix-Altbestand“ (`LegacyMatrixRevocationCard`):
„Trockenlauf starten“ ruft die Aktion mit `dryRun: true` auf und zeigt nur die
Anzahl der belasteten Tokens. Erst danach erscheint „Jetzt widerrufen (n)“ mit
einer Bestätigung; der echte Lauf ist an mindestens einen Kandidaten gebunden.
Das Ergebnis nennt widerrufene, fehlgeschlagene und verbliebene Zeilen sowie
die fehlgeschlagenen Arbeitsbereiche mit Grund.

Grenzen: Der Lauf braucht einen erreichbaren Homeserver und wird nicht
automatisch wiederholt oder zeitgesteuert gestartet. Ein bereits kopierter
Token ist bis zur Abmeldung weiterhin gültig – die Markierung verhindert nur
seine weitere Verwendung in der Anwendung. Wer den Altbestand tatsächlich
abgerufen hat, lässt sich nicht ermitteln.

## Ausscheiden

Beim Entfernen aus einem Arbeitsbereich (`removeTenantMembership`) und beim
Löschen eines Benutzers (`deleteUser`) läuft in `manage-tenant-user` ein
serverseitiger Sperrprozess aus `supabase/functions/_shared/matrixRevocation.ts`:

1. Alle Zugangszeilen des Kontos (bzw. nur die des Arbeitsbereichs) werden
geladen.
2. Jede Sitzung wird mit dem gespeicherten Token am Homeserver abgemeldet
(`POST /_matrix/client/v3/logout/all`). Damit werden alle Geräte und Tokens
dieses Zugangs ungültig, auch ein bereits kopierter Token.
3. Erst danach wird die Zeile gelöscht. Antwortet der Homeserver mit
`M_UNKNOWN_TOKEN`, gilt der Zugang als schon gesperrt und die Zeile ebenfalls
weg. Schlägt die Abmeldung fehl (Homeserver nicht erreichbar, HTTP-Fehler),
bleibt die Zeile für einen neuen Versuch liegen.

Der Bericht (`revoked`, `alreadyInvalid`, `failed`, `keptRows`) steht im
Audit-Protokoll und in der Antwort der Edge Function; ein nicht erreichbarer
Homeserver verhindert das Ausscheiden nicht. Beim Löschen eines Benutzers läuft
die Sperrung **vor** dem Löschen, weil die Zeilen sonst per Cascade
verschwänden und der Token am Homeserver gültig bliebe.

## Abmelden

`revoke-matrix-session` entwertet den eigenen Zugang auch bei einer normalen
Abmeldung, solange die Supabase-Sitzung noch gilt. Die Edge Function liest die
eigenen Zeilen (RLS), ruft für jede `/logout/all` auf und löscht die Zeile erst
nach Bestätigung oder `M_UNKNOWN_TOKEN`. Der Client wartet höchstens 4 s;
Fehler und Zeitlimit verhindern die Abmeldung nicht, sondern stehen als Schritt
„Matrix-Server-Zugang“ im Abmeldebericht.

Grenzen: Das Sperren braucht einen erreichbaren Homeserver und gilt nur für
Zugänge, die in `matrix_credentials` liegen. Ein Zugang, den jemand außerhalb
der App angelegt hat, ist der Anwendung unbekannt. Fehlgeschlagene Abmeldungen
werden protokolliert, aber nicht automatisch wiederholt; ein erneutes Entfernen
aus dem Arbeitsbereich startet den Versuch erneut.

## Absicherung

- Selbsttest `access-boundaries`, Schritt `own-matrix-token-only`: prüft mit der
  aktuellen Anmeldung, dass keine fremde Zeile lesbar ist, dass jede gelesene
  Zeile in einem Büro mit aktiver Mitgliedschaft liegt und dass `profiles` die
  Spalte `matrix_access_token` nicht mehr liefert.
- Selbsttest `access-boundaries`, Schritt `matrix-offboarding-revocation`:
  prüft die reinen Regeln der Sperrung (URL, Antwortklassifizierung,
  Löschfreigabe, Begrenzung auf den verlassenen Arbeitsbereich, liegen
  bleibende Zeile bei Fehlschlag) mit erfundenen Zeilen und ohne Netzwerk.
  Unit-Test: `src/features/privacy/matrix-credentials-revocation.test.ts`.
- Die Tabelle ist in `COVERAGE_EXCEPTIONS` eingeordnet, weil ein schreibender
  Selbsttest echte Zugangsdaten überschreiben würde.
- Ein erneutes Hinzufügen der Spalte zu `profiles` lässt den Selbsttest
  fehlschlagen.
