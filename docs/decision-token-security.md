# Antwortlinks der Entscheidungen: Laufzeit, Widerruf, Missbrauchsschutz

Der Token in `task_decision_participants` ist die Berechtigung für die
E-Mail- und Matrix-Antwort. Er wird ausschließlich serverseitig geprüft.

## Gültigkeit

- Beim Ausstellen setzt der Trigger `set_decision_participant_token` neben dem
  Token auch `token_expires_at` (Standard 30 Tage,
  `decision_participant_token_lifetime()`). Der Trigger läuft als `security
  definer` mit festem `search_path`; die Laufzeitfunktion bleibt für `public`,
  `anon` und `authenticated` gesperrt, und direkte Teilnehmer-Inserts aus der
  Oberfläche scheitern nicht an fehlenden Funktionsrechten.
- Beim Versand einer Einladung ruft `send-decision-email`
  `ensure_decision_participant_token` auf: Ein abgelaufener oder innerhalb eines
  Tages ablaufender Link bekommt eine frische Laufzeit. Ein widerrufener Link
  wird dabei nicht wiederbelebt und nicht versendet.
- `issue_decision_participant_token(participant, valid_for)` stellt einen neuen
  Token aus (maximal 90 Tage). Das ist der einzige Weg, einem widerrufenen Link
  wieder Gültigkeit zu geben.

## Widerruf

- `revoke_decision_participant_token(participant)` setzt `token_revoked_at`;
  danach ist der Link sofort ungültig, unabhängig von der Restlaufzeit.
- Erlaubt sind nur der Ersteller der Entscheidung und die Büroleitung
  (`is_tenant_config_admin`).
- Das Entfernen einer Teilnehmerzeile löscht den Token mit der Zeile.

## Missbrauchsschutz

- Jeder ungültige Zugriff auf einen bekannten Token erhöht
  `token_failed_attempts`. Ab 10 Fehlversuchen ist der Token 15 Minuten gesperrt
  (`token_locked_until`); die Sperre gilt auch bei sonst gültigem Link.
- Eine erfolgreiche Antwort setzt Zähler und Sperre zurück und schreibt
  `token_last_used_at`.
- Alle Fehlerfälle (unbekannt, abgelaufen, widerrufen, gesperrt, geschlossen,
  keine Büromitgliedschaft) liefern denselben Text: „Dieser Link ist ungültig
  oder abgelaufen." So lässt sich aus der Antwort nicht ablesen, ob ein Token
  existiert.
- `respond_to_decision_with_token` meldet Token-Fehler als Ergebnis
  (`ok: false`), nicht als Ausnahme, damit der Fehlversuch nicht mit der
  Transaktion zurückgerollt wird. Die Edge Functions antworten darauf mit 403
  bzw. einer Matrix-Fehlermeldung.

## Aktuelle Büromitgliedschaft

- `decision_participant_token_state` prüft bei jedem Zugriff Status und
  Archivierung der Entscheidung sowie
  `is_tenant_member(tenant_id, participant.user_id)`.
- Wer das Büro verlassen hat, kann den alten Link nicht mehr nutzen, auch wenn
  er technisch noch nicht abgelaufen ist.

## Lesepfad der Antwortseite

- `get_decision_response_invitation(token)` liefert Titel, Beschreibung,
  Antwortoptionen, Frist, Ablaufdatum und die bisherige Antwort – nur nach
  bestandener Prüfung. Die Seite `DecisionResponse` liest die Tabellen nicht
  mehr direkt.
- `anon` hat keine Tabellenrechte mehr auf `task_decisions` und
  `task_decision_participants`; der Token-RPC ist der einzige anonyme Zugriff.

## Lesende Matrix- und Token-Endpunkte

- Alle lesenden Token- und Matrix-Pfade nutzen dieselbe zentrale
  Berechtigungsprüfung wie die Schreibpfade:
  `can_access_decision(decision_id, participant.user_id)` verlangt eine aktive
  Mitgliedschaft im Mandanten der Entscheidung und Zugriff auf genau diese
  Entscheidung (Teilnahme, Ersteller, Aufgabeninhaber oder `visible_to_all`).
- `decision_participant_token_state` prüft den Zugriff über diesen Helfer statt
  über eine eigene Mitgliedschaftsabfrage. Damit gelten Antwortseite,
  Matrix-Antwort und Matrix-Status identisch.
- `get_decision_response_invitation(token)` liefert Titel, Optionen und die
  bisherige Antwort nur noch, wenn zusätzlich `can_access_decision` gilt.
- `get_decision_token_status(token)` ist der lesende Matrix-Endpunkt für den
  Abstimmungsstand (`/decision-status`). Er prüft Token, Laufzeit, Widerruf,
  Sperre und den zentralen Zugriff und liefert ausschließlich Summen (Ja, Nein,
  Fragen, beantwortet/gesamt) – keine einzelnen Antworten, Kommentare oder
  Teilnehmer-IDs. Ausführbar ist er nur für `service_role`; der Handler liest
  die Entscheidungstabellen nicht mehr direkt.
- `matrix-bot-handler` liest Titel und Beschreibung einer Entscheidung für den
  Matrix-Versand nur nach `can_access_decision`; der reine Ersteller-Vergleich
  entfällt.
- Der Selbsttest `decision_read_access_selftest` prüft gültigen Lesezugriff,
  verweigerte Fremd- und Ex-Mitglieder, die reine Summenausgabe und die
  Beschränkung des Status-RPC auf `service_role`.

## Selbsttest

`decision_token_security_selftest` prüft Ablauf, Widerruf, Neuaustellung,
Sperre nach Fehlversuchen, Mitgliedschaftsentzug und die Gleichheit der
Fehlertexte. Der Schritt `token-security` im Szenario `decision-lifecycle`
führt ihn aus.
