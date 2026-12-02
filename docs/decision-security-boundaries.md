# Entscheidungen: Mandantengrenzen, RLS, RPC-, Storage- und Endpunktrechte

Geprüft wurden alle Pfade, über die Entscheidungen, Teilnehmende, Antworten,
Kommentare, Themen, Reaktionen, Verlauf, Anhänge, Meldungen und Einladungen
erreichbar sind: Tabellen-Policies, Security-Definer-Helfer, RPC-Grants,
Storage-Policies und die öffentlichen Edge Functions.

Die Migration `20261202160000_decision_security_boundaries.sql` zieht die
gefundenen Lücken zu und prüft sie in `decision_security_boundaries_selftest`.

## Befunde und Behebung

### Mandantengrenze in den Zugriffshelfern

`can_access_decision` prüfte nur Ersteller, Teilnahme oder `visible_to_all`,
nie die Mitgliedschaft im Mandanten der Entscheidung. Da Kommentare, Themen,
Reaktionen, Verlauf und Nudges ausschließlich an diesem Helfer hängen, konnte
ein Mitglied eines **anderen** Mandanten die Kommentare einer
`visible_to_all`-Entscheidung lesen; ehemalige Mitglieder behielten den Zugriff
über ihre Teilnehmerzeile.

`user_can_access_task_decision` prüfte die Mitgliedschaft nur im
`visible_to_all`-Zweig. Eine Teilnehmerzeile – auch aus einem fremden Mandanten
– genügte für Anhänge, Teilnehmerliste und Antworten.

Beide Helfer verlangen jetzt zuerst eine aktive Mitgliedschaft im Mandanten der
Entscheidung. Erst danach zählen Ersteller, Teilnahme, Aufgabeninhaber und
`visible_to_all`.

### Fälschbarer Ersteller und fremde Teilnehmende

Die INSERT-Policy auf `task_decisions` verlangte nur einen Mandanten aus
`get_user_tenant_ids`, nicht `created_by = auth.uid()`. Wer eine Entscheidung
anlegte, konnte sie einem anderen Namen zuschreiben. Die Policy verlangt jetzt
beides.

Die Teilnehmer-Policies nahmen jede beliebige `user_id` an. Zusammen mit dem
fehlenden Mandantencheck der Helfer ließ sich so ein fremdes Konto in eine
Entscheidung ziehen und erhielt dadurch Zugriff. INSERT und UPDATE verlangen
jetzt, dass die eingetragene Person aktiv zum Mandanten der Entscheidung gehört.

### Antworten

Die Lese-, Anlege- und Änderungspolicies auf `task_decision_responses` prüften
nur die Teilnehmerzeile bzw. den Ersteller, nicht die Mitgliedschaft. Eine
Altzeile mit einem Konto aus einem anderen Mandanten erlaubte damit Lesen und
direktes Schreiben. Alle drei Policies verlangen jetzt zusätzlich eine aktive
Mitgliedschaft im Mandanten der Entscheidung; der zentrale Schreibpfad
(`respond_to_decision`, `respond_to_decision_with_token`) prüft sie ohnehin.

### Verlauf

Die SELECT-Policy auf `task_decision_response_history` prüfte nur Teilnahme
oder Ersteller, nicht die Mitgliedschaft; die INSERT-Policy erlaubte jedem
angemeldeten Konto, mit `changed_by = NULL` beliebige Verlaufszeilen
einzufügen. Lesen verlangt jetzt zusätzlich die aktive Mitgliedschaft, und
INSERT/UPDATE/DELETE sind für `authenticated` entzogen – geschrieben wird der
Verlauf nur noch vom Antwort-Trigger (Security Definer), sodass sich der
Audit-Verlauf nicht fälschen lässt.

### Storage

Die Lesepolicy für `decision-attachments` hatte eine abschließende Bedingung
„aktives Mitglied des Mandanten der Entscheidung“ und gab damit **jedem**
Büromitglied jedes Anhangsdokument – unabhängig von Teilnahme oder
Sichtbarkeit. Sie folgt jetzt denselben Regeln wie die Tabelle: Ersteller,
Teilnahme oder `visible_to_all`, jeweils innerhalb des Mandanten, plus der
eigene Upload-Ordner.

Nicht geändert: Die INSERT-Policy erlaubt weiterhin einem angemeldeten Konto,
eine Datei im eigenen Ordner abzulegen, auch ohne Bezug zu einer Entscheidung.
Das erzeugt höchstens verwaisten Speicher; lesen können ihn nur der Uploader
und – bei verknüpftem Anhang – die zur Entscheidung Berechtigten.

### RPC-Rechte und `anon`

- `get_my_work_decisions(uuid)` war für `anon` freigegeben und nahm eine
  beliebige `p_user_id` an: Mit dem öffentlichen anon-Schlüssel ließen sich
  fremde Entscheidungen abfragen. Die Funktion prüft jetzt
  `p_user_id = auth.uid()` (Service-Role ausgenommen) und ist für `anon`
  gesperrt.
- Dieselbe Funktion lieferte im Zweig „öffentlich sichtbare“ **alle**
  `visible_to_all`-Entscheidungen ohne Mandantenfilter, und die Zweige
  „Teilnehmer“ und „Ersteller“ prüften die Mitgliedschaft nicht. Ein Konto sah
  damit öffentliche Entscheidungen fremder Mandanten und behielt als
  ehemaliges Mitglied seine Teilnehmer- und Erstellerentscheidungen. Alle drei
  Zweige verlangen jetzt eine aktive Mitgliedschaft im Mandanten der
  Entscheidung; Entscheidungen ohne Mandant bleiben nur für Ersteller und
  Teilnehmende erreichbar, öffentliche ohne Mandant erscheinen nicht mehr.
- Die Entscheidungstabellen (`task_decisions`, Teilnehmende, Antworten,
  Kommentare, Reaktionen, Anhänge, Themen, Verlauf, Vote-Effekte) verlieren
  ihre `anon`-Tabellenrechte. RLS hatte den Zugriff zwar bereits auf
  `authenticated`-Ausdrücke gestützt, die Rechte waren aber unnötig weit.
- `set_decision_participant_token()` (Triggerfunktion) verliert das
  `anon`-Recht und läuft als `security definer` mit festem `search_path`, weil
  die Laufzeit über die für Clients gesperrte
  `decision_participant_token_lifetime()` kommt. Ebenso läuft
  `guard_decision_status_transition()` als `security definer`, weil es
  `decision_status_transition_allowed()` aufruft. Beide Triggerfunktionen
  bleiben nur für `authenticated` und `service_role` ausführbar.
- `get_decision_response_invitation(text)` bleibt bewusst für `anon`
  erreichbar: Sie ist der öffentliche Einladungslink, liefert nur Daten zum
  vorgelegten Token und zählt Fehlversuche.
- `respond_to_decision_with_token(...)` bleibt ausschließlich der Service-Role
  vorbehalten. Der einzige Aufrufer ist die Edge Function
  `process-decision-response`.

### Öffentliche Endpunkte

- `process-decision-response` (`verify_jwt = false`) akzeptiert nur `POST` mit
  dem Kopf `x-decision-vote-confirmed: true`, verlangt einen Token und ruft
  ausschließlich die Service-Role-RPC auf. Ein Linkaufruf per GET – etwa durch
  einen Scanner – löst kein Votum aus.
- `auto-archive-decisions` (`verify_jwt = false`) prüft die Service-Role im
  Handler.
- `send-decision-email` und `dispatch-decision-notification-emails` verlangen
  ein JWT und prüfen intern Service-Role plus Dispatch-Secret; aus der
  Oberfläche sind sie nicht aufrufbar.

## Selbsttest

`decision_security_boundaries_selftest(p_tenant)` legt eine Entscheidung mit
Teilnehmerzeile und eine `visible_to_all`-Entscheidung an und prüft:

- Teilnehmende im Mandanten haben Zugriff, ein Konto ohne Mitgliedschaft nicht –
  weder über Teilnahme noch über `visible_to_all`.
- `get_my_work_decisions` weist eine fremde `p_user_id` ab; die
  Mandantenfilterung der drei Zweige ist statisch geprüft, nicht mit einem
  zweiten Mandanten.
- `anon` darf `get_my_work_decisions` und `respond_to_decision_with_token`
  nicht ausführen, aber `get_decision_response_invitation`.
- `anon` hat keine SELECT-Rechte auf Entscheidungs-, Teilnehmer- und
  Antworttabellen.
- Die alte Storage-Policy ist entfernt und die neue, entscheidungsgebundene
  Policy vorhanden.

Der Test räumt seine Entscheidungen wieder ab.

## Grenzen

- Nicht gegen eine Datenbank ausgeführt: In dieser Umgebung steht keine
  Supabase-Instanz bereit. Die Migration ist statisch geprüft (Dollar-Quotes,
  Abschlüsse, eindeutiger Zeitstempel).
- Die Storage-Policy wird über den Katalog geprüft, nicht mit echten Uploads.
- Die Tabellenrechte (`GRANT`) erlauben `authenticated` weiterhin direkte
  UPDATEs auf `task_decisions` (u. a. für die Sitzungsdokumentation). Die
  fachlichen Regeln (Statusübergänge, Optionen, Bearbeitung nach Voten) sichern
  Trigger und RPCs; ein direkter Tabellenzugriff umgeht jedoch die
  Transaktions-RPC `edit_decision`. Das ist bewusst nicht verschärft, weil
  mehrere bestehende Pfade die Tabelle direkt schreiben.
- Der öffentliche Einladungslink ist über seine Ausführungsrechte geprüft, nicht
  in einem Browser mit abgelaufenem oder widerrufenem Token.
