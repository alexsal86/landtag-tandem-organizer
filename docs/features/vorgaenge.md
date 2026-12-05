# Vorgänge & Fallakten

_Auto-generiert mit `npm run update:feature-catalog` aus dem zentralen Funktionskatalog (`src/features/feature-catalog/inventory/vorgaenge.json`). Nicht von Hand bearbeiten._

**Zweck:** Bürgeranliegen erfassen, triagieren, über Schritte und Fristen führen, mit Terminen, Briefen und Entscheidungen verknüpfen und abschließen.

## Kennzahlen

- Funktionen: **23** in **7** Unterbereichen
- implementiert: **22**, teilweise: **0**, deaktiviert: **0**, potenziell verwaist: **0**
- ohne zugeordneten Test: **2**
- ohne Dokumentationsverweis: **14**

## Funktionen

| Funktion | Unterbereich | Kategorie | Implementierung | Einbindung | Abdeckung |
|---|---|---|---|---|---|
| `cases.close-archive` Vorgang abschließen und archivieren | Abschluss | fachlich | implementiert | rollenabhängig | Selbsttest |
| `cases.delete` Vorgang löschen | Abschluss | fachlich | implementiert | rollenabhängig | Unit-Test |
| `cases.escalation` Eskalationsvorschläge | Bearbeitung | automatisiert | implementiert | systemseitig | kein Test |
| `cases.interactions` Kontakte und Interaktionen am Vorgang | Bearbeitung | fachlich | implementiert | UI | Selbsttest |
| `cases.confidentiality` Vertraulichkeitsstufen und Schreibrechte am Vorgang | Bearbeitung | fachlich | implementiert | UI | Selbsttest |
| `cases.timeline` Vorgangs-Timeline und Änderungsprotokoll | Bearbeitung | fachlich | implementiert | UI | Selbsttest |
| `cases.steps` Vorgangsschritte und Aufgaben | Bearbeitung | fachlich | implementiert | systemseitig | Unit-Test |
| `cases.legacy-routes` Legacy-Vorgangsrouten | Erfassung | fachlich | veraltet | UI | kein Test |
| `cases.create` Vorgang erfassen | Erfassung | fachlich | implementiert | rollenabhängig | Selbsttest |
| `casefiles.document-upload` Datei aus der Akte ablegen | Fallakten | fachlich | implementiert | UI | Selbsttest |
| `casefiles.manage` Fallakte anlegen und führen | Fallakten | fachlich | implementiert | rollenabhängig | Selbsttest |
| `casefiles.links` Fallakte verknüpfen (Dokumente, Kontakte, Themen, Notizen) | Fallakten | fachlich | implementiert | UI | Selbsttest |
| `casefiles.notes` Fallakten-Notizen | Fallakten | fachlich | implementiert | UI | Selbsttest |
| `casefiles.status-workflow` Fallakten-Status und Bearbeitungsstatus | Fallakten | fachlich | implementiert | UI | Selbsttest |
| `parlis.initiative-rankings` Initiativenbilanz einer abgeschlossenen Wahlperiode anzeigen | Parlamentsdokumentation | fachlich | implementiert | UI | Selbsttest |
| `parlis.ministry-topics` Ministerien und zentrale Themen zuordnen | Parlamentsdokumentation | fachlich | implementiert | rollenabhängig | Selbsttest |
| `parlis.ministry-history` Ministerien-Historie seit 1952 nachschlagen und pflegen | Parlamentsdokumentation | fachlich | implementiert | UI | Selbsttest |
| `parlis.proceedings` Parlamentarische Vorgänge auswerten | Parlamentsdokumentation | fachlich | implementiert | UI | Selbsttest |
| `cases.triage` Vorgang triagieren (Wer ist am Zug?) | Triage | fachlich | implementiert | UI | Unit-Test |
| `cases.handover` Vorgang weitergeben | Triage | fachlich | implementiert | rollenabhängig | Selbsttest |
| `cases.link-letter` Vorgang mit Brief verknüpfen | Verknüpfung | fachlich | implementiert | UI | Unit-Test |
| `cases.link-decision` Vorgang mit Entscheidung verknüpfen | Verknüpfung | fachlich | implementiert | systemseitig | Selbsttest |
| `cases.link-appointment` Vorgang mit Termin verknüpfen | Verknüpfung | fachlich | implementiert | UI | Unit-Test |

## Unterbereiche

- Erfassung
- Triage
- Bearbeitung
- Verknüpfung
- Abschluss
- Fallakten
- Parlamentsdokumentation

## Rollen

`abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`, `system`, `superadmin`

## Datenbanktabellen

`appointments`, `audit_log_entries`, `case_file_appointments`, `case_file_contacts`, `case_file_documents`, `case_file_letters`, `case_file_notes`, `case_file_participants`, `case_file_processing_statuses`, `case_file_status_history`, `case_file_tasks`, `case_file_timeline`, `case_file_topics`, `case_file_types`, `case_files`, `case_item_categories`, `case_item_escalation_suggestions`, `case_item_handover_log`, `case_item_interactions`, `case_item_participants`, `case_item_timeline`, `case_item_topics`, `case_items`, `documents`, `election_history_mandates`, `law_proceedings`, `legal_acts`, `letters`, `ministry_history_changes`, `ministry_history_entries`, `ministry_history_lines`, `ministry_history_links`, `notification_types`, `notifications`, `parlis_deputy_mandates`, `parlis_ministry_assignments`, `parlis_ministry_lines`, `parlis_ministry_suggestions`, `parlis_ministry_topics`, `parlis_proceedings`, `task_decisions`, `tasks`, `topic_module_settings`, `topics`

## Selbsttest-Szenarien

| Szenario | Titel | deklarierte Tabellen | deklarierte Prüfungen | letzter Lauf |
|---|---|---:|---:|---|
| `case-file-lifecycle` | Fallakte mit Folgetabellen (Container) im Unterschied zum Vorgang | 17 | 10 | — |
| `case-item-lifecycle` | Vorgangs-Lifecycle (Am Zug → Schritt → Wiedervorlage → Entscheidung → Tageszettel → Abschluss) | 10 | 9 | — |
| `decision-lifecycle` | Entscheidungs-Lifecycle (active → open → archived) | 17 | 23 | — |
| `law-proceedings` | Vorgangszuordnungen zu Gesetzen | 7 | 24 | — |
| `parlis` | Parlamentarische Vorgänge | 0 | 15 | — |

## Selbsttest-Schritte

Diese Schritte führen die Szenarien aus; „letzter Lauf“ stammt aus `src/features/selftest/last-runs.json`, nicht aus dieser Doku.

| Szenario | Schritt | Bezeichnung | Art | letzter Lauf |
|---|---|---|---|---|
| `case-file-lifecycle` | `create` | Fallakte anlegen und Standardwerte prüfen | db | — |
| `case-file-lifecycle` | `scale-guard` | Ungültige Akten-Größe wird abgewiesen | db | — |
| `case-file-lifecycle` | `processing-status` | Bearbeitungsstatus setzen und Statusverlauf schreiben | db | — |
| `case-file-lifecycle` | `participants` | Beteiligte eintragen; Doppelung ist gesperrt | db | — |
| `case-file-lifecycle` | `notes-and-timeline` | Notiz und Verlaufseintrag zur Akte speichern | db | — |
| `case-file-lifecycle` | `links-contact-task` | Kontakt verknüpfen und Aufgabe über die Akten-RPC erzeugen | db | — |
| `case-file-lifecycle` | `links-appointment-letter` | Termin und Brief mit der Akte verknüpfen | db | — |
| `case-file-lifecycle` | `upload-document` | Datei in der Akte ablegen und über die Dokumentensuche finden | db | — |
| `case-file-lifecycle` | `document-contact-link` | Dokument mit Kontakt verknüpfen; Doppelung ist gesperrt | db | — |
| `case-file-lifecycle` | `counts` | Akten-RPC zählt die Verknüpfungen | db | — |
| `case-file-lifecycle` | `vorgang-vs-akte` | Unterschied zum Vorgang: eigener Ball, geerbte Sichtbarkeit | db | — |
| `case-file-lifecycle` | `delete-detaches` | Akte löschen: Folgetabellen weg, Vorgang bleibt | db | — |
| `case-item-lifecycle` | `rules` | Regeln prüfen: Schritt, Wiedervorlage, Fristen (ohne Datenbank) | logic | — |
| `case-item-lifecycle` | `today-priorities` | Heute zuerst: eigene Vorgänge am Zug, fälliges Nachfassen und Wartezeit erscheinen genau einmal | logic | — |
| `case-item-lifecycle` | `urgent-today` | Ausdrücklich dringende Aufgaben und Vorgänge bleiben unabhängig von der Frist „Heute relevant“ | logic | — |
| `case-item-lifecycle` | `older-action-first` | Gleichrangige Empfehlungen: länger bestehender Handlungsbedarf zuerst, Alphabet zuletzt | logic | — |
| `case-item-lifecycle` | `stalled-step-visible` | Heute zuerst: ein liegen gebliebener eigener Handlungsschritt behält einen sichtbaren Platz | logic | — |
| `case-item-lifecycle` | `waiting-start` | Wartezeit beginnt mit dem aktuellen Handlungsschritt bzw. der Zuständigkeit, nicht mit der Anlage oder einer Änderung | logic | — |
| `case-item-lifecycle` | `closed-reasons` | Verschwundene Empfehlungen: erledigt, übergeben, zurückgestellt, nicht mehr relevant – nur mit Beleg | logic | — |
| `case-item-lifecycle` | `impact-order` | Gleiche Frist: blockierende Abläufe vor Verpflichtungen gegenüber Dritten vor organisatorischen Korrekturen | logic | — |
| `case-item-lifecycle` | `hold-conflict` | Wiedervorlage bleibt respektiert, nahe Endfrist und heute fällige Schrittfrist werden als Konflikt sichtbar | logic | — |
| `case-item-lifecycle` | `priority-levels` | Prioritätsstufen sind benannt, eindeutig und tragen dieselbe Begründung wie ihre Einordnung | logic | — |
| `case-item-lifecycle` | `waiting-parties` | Andere Personen und Folgeschritte: wartende persönliche Handlungen stehen mindestens bei Rang 5 | logic | — |
| `case-item-lifecycle` | `clarification-visibility` | Zuständigkeitslücken: nur die Büroleitung sieht die Klärung, je Sachverhalt einmal | logic | — |
| `case-item-lifecycle` | `leave-actions` | Personal & Urlaub: Freigaben, Rückfragen und fehlende Angaben nur für administrierte Personen | logic | — |
| `case-item-lifecycle` | `vacation-day-counting` | Urlaubskonto, Statistik und Resturlaub nutzen dieselbe Tageszählung | logic | — |
| `case-item-lifecycle` | `leave-decisions` | Urlaubsentscheidung: zulässige Übergänge und feste Benachrichtigungsadressaten | logic | — |
| `case-item-lifecycle` | `leave-carry-over-expiry` | Resturlaub: am 31.03. noch gültig, ab 01.04. in Konto, Statistik und Übertrag 0 | logic | — |
| `case-item-lifecycle` | `leave-day-counting-parity` | Monats-Soll und Urlaubskonto zählen für Teilzeit dieselben Arbeitstage | logic | — |
| `case-item-lifecycle` | `leave-handover` | Urlaubsübergabe: Verantwortliche, Fristen und Rückkehr-Fristen sind eindeutig | logic | — |
| `case-item-lifecycle` | `time-issues` | Arbeitszeiten: nur tatsächliche Klärungsfälle, fehlende Tage gesammelt statt täglich | logic | — |
| `case-item-lifecycle` | `question-actions` | Rückfragen: nur unbeantwortete Fragen an mich, Erwähnungen ohne Frage zählen nicht | logic | — |
| `case-item-lifecycle` | `today-target-reachability` | Heute zuerst: jedes Ziel ist mit der empfangenden Rolle erreichbar | logic | — |
| `case-item-lifecycle` | `today-source-registry` | Heute zuerst: Quellen-Registry trägt Scope, Dedupe und Fehlerlabels | logic | — |
| `case-item-lifecycle` | `today-recently-completed` | Heute zuerst: verschwundene Empfehlungen nur nach Rückkehr neutral nachweisen | logic | — |
| `case-item-lifecycle` | `decision-follow-up` | Selbst initiierte Entscheidung: Nachfassen erst nach der üblichen Antwortzeit | logic | — |
| `case-item-lifecycle` | `completion-delete-rules` | Abschluss-, Lösch- und Anonymisierungsregeln (ohne Datenbank) | logic | — |
| `case-item-lifecycle` | `create` | Vorgang anlegen + Standardwerte (Büro am Zug, kein Schritt) | db | — |
| `case-item-lifecycle` | `interactions` | Interaktionen erfassen (Anruf, Mail, Treffen) | db | — |
| `case-item-lifecycle` | `gdpr-fields` | DSGVO-Feldliste zeigt auf vorhandene Spalten | db | — |
| `case-item-lifecycle` | `interaction-mention` | Erwähnung in Interaktion → Meldung im Mandanten des Vorgangs | db | — |
| `case-item-lifecycle` | `draft-no-resubmission` | Am Zug nur vorbereiten → keine Wiedervorlage | db | — |
| `case-item-lifecycle` | `set-step` | Schritt festlegen mit Frist → Wiedervorlage + Verlauf | db | — |
| `case-item-lifecycle` | `office-task` | Büroschritt erzeugt genau eine verknüpfte Aufgabe | workflow | — |
| `case-item-lifecycle` | `reverse-task` | Aufgabe erledigen schließt den zugehörigen Vorgangsschritt | workflow | — |
| `case-item-lifecycle` | `ministry` | Am Zug: Ministerium (21-Tage-Frist + Verlauf) | db | — |
| `case-item-lifecycle` | `handover` | Übergabe an zweite Person über Freigabe-Funktion | workflow | — |
| `case-item-lifecycle` | `decision` | Entscheidung anfordern + abstimmen | db | — |
| `case-item-lifecycle` | `dayslip` | Auf Tageszettel → Link übersteht erneutes Laden | db | — |
| `case-item-lifecycle` | `jour-fixe` | Auf Jour fixe setzen | db | — |
| `case-item-lifecycle` | `onsite` | Ortstermin anfragen (Eingang per: Vorgang) | db | — |
| `case-item-lifecycle` | `step-done` | Schritt erledigt → Schritt leer, „Schritt festlegen“ erscheint wieder | db | — |
| `case-item-lifecycle` | `timeline-append-only` | Verlauf ist append-only: Ändern und Löschen werden abgewiesen | workflow | — |
| `case-item-lifecycle` | `access-rules` | Vertraulichkeit: strenge Stufe bleibt außen vor, Teilnehmerrolle steuert Schreiben | workflow | — |
| `case-item-lifecycle` | `completion-constraint` | Abschluss ohne Abschlussnotiz wird abgewiesen, Fristenlisten-Patch schließt | db | — |
| `case-item-lifecycle` | `ball-since` | Wartezeit: Sachbearbeitung setzt sie nicht zurück, Zuständigkeitswechsel schon | db | — |
| `case-item-lifecycle` | `complete` | Vorgang abschließen | db | — |
| `case-item-lifecycle` | `tenant-boundary` | Vorgang lässt sich keinem fremden Büro zuordnen | workflow | — |
| `decision-lifecycle` | `dashboard-nudges` | Anstupsen: zehn Sekunden und 24-Stunden-Sperre | logic | — |
| `decision-lifecycle` | `dashboard-nudge-visibility` | Anstups-Hinweis mit relativen Tagen, Ausblenden und Ablauf | logic | — |
| `decision-lifecycle` | `dashboard-voting` | Dashboard: nur eigene ausstehende Abstimmungen, keine eigenen Anfragen | logic | — |
| `decision-lifecycle` | `create` | Entscheidung anlegen (active) | db | — |
| `decision-lifecycle` | `add-participant` | Teilnehmer (sich selbst) hinzufügen | db | — |
| `decision-lifecycle` | `withdraw-responses` | Ja, Nein und Rückfrage speichern und nachweisbar zurücknehmen | workflow | — |
| `decision-lifecycle` | `withdraw-task-vote` | Rücknahme eines Votums an einer verknüpften Aufgabe | workflow | — |
| `decision-lifecycle` | `check-options` | Default-Antwortoptionen prüfen | db | — |
| `decision-lifecycle` | `change-vote-history` | Antwort ändern und den bisherigen Stand im Verlauf behalten | workflow | — |
| `decision-lifecycle` | `decision-attachments` | Anhang-Metadaten an die Entscheidung hängen, lesen und entfernen | workflow | — |
| `decision-lifecycle` | `comments-and-reactions` | Kommentar, Antwort und Emoji-Reaktion speichern und entfernen | workflow | — |
| `decision-lifecycle` | `notifications` | Meldungen entstehen im Mandanten der Entscheidung | workflow | — |
| `decision-lifecycle` | `invitation-dispatch` | Einladungsversand wird serverseitig eingestellt und übernommen | workflow | — |
| `decision-lifecycle` | `lifecycle-notifications` | Frist, Rückzug, Ergebnis und direkte Antwort melden | workflow | — |
| `decision-lifecycle` | `delivery-preferences` | Persönliche Zustellfrequenz und Ruhezeiten respektieren | workflow | — |
| `decision-lifecycle` | `digest-items` | Digest zeigt Einzelmeldungen mit Person und Sprungziel | workflow | — |
| `decision-lifecycle` | `comment-mentions` | Direkte Erwähnungen sofort und außerhalb des Digests zustellen | workflow | — |
| `decision-lifecycle` | `deadline-reminders` | Frist-Erinnerungen 24 h/2 h einmalig und mit Ruhezeiten | workflow | — |
| `decision-lifecycle` | `deadline-rearm` | Verlängerte Frist erinnert Teilnehmende und Ersteller erneut | workflow | — |
| `decision-lifecycle` | `notification-effect-insights` | Wirkungsansicht priorisiert Abschaltungen, Push-Lücken und Trigger-Fehler | logic | — |
| `decision-lifecycle` | `notification-email` | Entscheidungs-Meldungen per E-Mail aus der Outbox | workflow | — |
| `decision-lifecycle` | `creator-deadline-warnings` | Ersteller-Warnung vor Ablauf, bei Überfälligkeit und zu offenen Rückfragen | workflow | — |
| `decision-lifecycle` | `inbox-hygiene` | Anfrage-Meldungen beim Öffnen lesen und beim Archivieren verfallen lassen | workflow | — |
| `decision-lifecycle` | `digest-result-person` | Digest-Ergebnis ohne Person, Kommentar und Reaktion mit Person | workflow | — |
| `decision-lifecycle` | `result-summary` | Ergebniszahlen in Meldung und Digest | workflow | — |
| `decision-lifecycle` | `quiet-push-catchup` | Ruhezeit-Pushes nach Ende der Ruhezeit einmalig nachholen | workflow | — |
| `decision-lifecycle` | `daily-digest` | Optionaler Tagesüberblick über mehrere Entscheidungen und eigene Rückfragen | workflow | — |
| `decision-lifecycle` | `notification-metrics` | Zustellungen, Abschaltquote, Antwortzeit, Anstupser und Trigger-Fehler messen | workflow | — |
| `decision-lifecycle` | `notification-actions` | Aus der Meldung abstimmen und Antwort aktualisieren | workflow | — |
| `decision-lifecycle` | `single-vote-path` | Detailansicht und Link/Matrix schreiben dieselbe Antwortzeile | workflow | — |
| `decision-lifecycle` | `discussion-write-path` | Ersteller-Antwort und Rückfragen laufen serverseitig | workflow | — |
| `decision-lifecycle` | `email-vote-confirmation` | E-Mail-Link stimmt nie ohne Bestätigung ab | logic | — |
| `decision-lifecycle` | `token-security` | Antwortlinks laufen ab, sind widerrufbar und prüfen die Büromitgliedschaft | workflow | — |
| `decision-lifecycle` | `read-access-guards` | Lesende Token- und Matrix-Pfade prüfen die zentrale Berechtigung | workflow | — |
| `decision-lifecycle` | `server-rules` | Frist, Statusübergänge und Antwortoptionen prüft die Datenbank | workflow | — |
| `decision-lifecycle` | `vote-idempotency` | Wiederholte Stimmen ändern nichts und erzeugen keine Duplikate | workflow | — |
| `decision-lifecycle` | `follow-ups` | Brief- und Terminfolgen wendet die Datenbank für jeden Kanal an | workflow | — |
| `decision-lifecycle` | `follow-up-retries` | Fehlgeschlagene Folgeaktionen werden persistent und idempotent wiederholt | workflow | — |
| `decision-lifecycle` | `outcome-rules` | Beschlussermittlung wertet alle Antwortoptionen und die Regel aus | workflow | — |
| `decision-lifecycle` | `digest` | Meldungen werden gebündelt und nur der Digest wird gepusht | workflow | — |
| `decision-lifecycle` | `set-open` | Status auf 'open' | db | — |
| `decision-lifecycle` | `archive` | Archivieren | db | — |
| `decision-lifecycle` | `verify` | Verifikation | db | — |
| `decision-lifecycle` | `search-cursor` | Volltextsuche und Cursor-Seiten für offen und archiviert | workflow | — |
| `decision-lifecycle` | `archive-retention-audit` | Löschsperren, Aufbewahrung und Audit für Entscheidungen | workflow | — |
| `decision-lifecycle` | `nudge-boundary` | Fremde oder unbekannte Entscheidung lässt sich nicht anstupsen | workflow | — |
| `decision-lifecycle` | `deputy-queue-tasks` | Beim Abgeordneten: offene Aufgaben mit Handlungsschritt, verknüpfte Entscheidung ohne Dopplung | workflow | — |
| `decision-lifecycle` | `deputy-queue-approvals` | Beim Abgeordneten: Briefe, Presse, Social und Protokolle aus der Unterschriftenmappe | workflow | — |
| `decision-lifecycle` | `deputy-queue-briefing` | Beim Abgeordneten: Terminbriefing zur Freigabe mit bevorstehendem Termin | workflow | — |
| `decision-lifecycle` | `deputy-queue-requests` | Beim Abgeordneten: entscheidungsreife Terminanfragen | workflow | — |
| `decision-lifecycle` | `deputy-queue-leave` | Beim Abgeordneten: eigene Urlaubs- und Stornierungsanträge | workflow | — |
| `decision-lifecycle` | `deputy-queue-nudges` | Beim Abgeordneten: Freigaben anstupsen, letzte Erinnerung und 24-Stunden-Sperre | workflow | — |
| `decision-lifecycle` | `deputy-queue-handovers` | Beim Abgeordneten: übergebene Vorgangsschritte und Gesprächsanfragen | workflow | — |
| `decision-lifecycle` | `outbox-hardening` | Outbox: Nachttrag, Doppelversand, Worker-Abbruch und Backoff | workflow | — |
| `decision-lifecycle` | `vote-revision` | Rücknahme und Änderung von Voten samt Folgeaktionen | workflow | — |
| `decision-lifecycle` | `phase-model` | Statusmodell: Abstimmung, Rückfragen, Beschluss, Umsetzung, Archiv | workflow | — |
| `decision-lifecycle` | `security-boundaries` | Sicherheit: Mandantengrenzen, RLS, RPC- und Storage-Rechte | workflow | — |
| `decision-lifecycle` | `notification-single-path` | Benachrichtigungen: ein E-Mail-Pfad je Ereignis | workflow | — |
| `decision-lifecycle` | `edit-transaction` | Bearbeiten als Transaktion: Teilnehmerwechsel und Votenschutz | workflow | — |
| `decision-lifecycle` | `typed-references` | Typisierte Verknüpfungen: Brief- und Terminbezug ohne Textmarker | workflow | — |
| `decision-lifecycle` | `nudge-open-decision` | Offene Entscheidung anmahnen: Eintrag, Meldung und 24-Stunden-Sperre | workflow | — |
| `law-proceedings` | `relation-rules` | Beziehungstypen, Eingabeprüfung und RPC-Nutzlast | logic | — |
| `law-proceedings` | `law-detail-tabs` | Reiter, URL-Filter und Zuordnungsrückmeldung | logic | — |
| `law-proceedings` | `parlis-law-assign` | Gebündelte Gesetzesbezüge, Pflege und Zuordnung aus PARLIS | logic | — |
| `law-proceedings` | `chronology-rules` | Chronik: Gruppierung, Datumsarten und Filterregeln | logic | — |
| `law-proceedings` | `chronology-read` | Chronik lesen, filtern und Mandantengrenze prüfen | db | — |
| `law-proceedings` | `proceedings-lifecycle` | Zuordnen, ändern, entfernen, archivieren und Verlauf prüfen | db | — |
| `law-proceedings` | `tenant-read-scope` | Lesen bleibt auf das eigene Büro begrenzt; direkte Schreibpfade sind gesperrt | db | — |
| `law-proceedings` | `proceeding-targets` | Gebündelte Gesetzesbezüge für PARLIS-Vorgänge lesen | db | — |
| `law-proceedings` | `proceeding-read` | Filterbare Vorgangsliste über law_proceeding_list lesen | db | — |
| `parlis` | `parlis-ministry-current-period` | Administration führt nur die Ministerien der laufenden Wahlperiode | logic | — |
| `parlis` | `parlis-ministry-history-timeline` | Zeitleiste trennt Umbenennung und Amtswechsel und meldet Datumsprobleme | logic | — |
| `parlis` | `parlis-ministry-history` | Namensgeschichte der Ministerien belegt und den Ressortlinien zugeordnet | logic | — |
| `parlis` | `parlis-groups` | Monate, Schlagwörter und fehlende Ressorts korrekt zuordnen | logic | — |
| `parlis` | `parlis-inline-authors` | Urhebernamen mit Titeln und Namensbestandteilen im Originaltext verlinken | logic | — |
| `parlis` | `parlis-author-presentation` | Parteien ohne Klammern und mehrere Urheber erkennen | logic | — |
| `parlis` | `parlis-document-details` | Detail-JSON liefert Unterzeichner und Texte, unbrauchbare Daten werden verworfen | logic | — |
| `parlis` | `parlis-import-readable` | Importe der 17. und 18. Wahlperiode sind lesbar | db | — |
| `parlis` | `parlis-pages` | Dokumente in getrennten Seiten von höchstens 20 Vorgängen abrufen | db | — |
| `parlis` | `parlis-topic-suggestions` | Schlagwörter erst auf Suche und höchstens 20 Vorschläge abrufen | db | — |
| `parlis` | `parlis-deputy-motions` | Profilvorschau auf fünf persönlich zugeordnete Anträge begrenzen | db | — |
| `parlis` | `parlis-wp17-activity` | Gespeicherte Typzahlen der 17. Wahlperiode entsprechen der PARLIS-Liste | db | — |
| `parlis` | `parlis-ministry-suggestions` | Ressortvorschläge verbinden ministerielle Quellen über Wahlperioden | db | — |
| `parlis` | `parlis-initiative-rankings` | Initiativenbilanz der 17. Wahlperiode vollständig und begrenzt abrufen | db | — |
| `parlis` | `parlis-reviewed-author-aliases` | Geprüfte Urhebernamen aus der 17. Wahlperiode verlinken | db | — |
| `parlis` | `parlis-deputy-profile` | Weirauchs Anfrage aus Drucksache 18/763 führt zum Abgeordnetenprofil | db | — |

## Deklarierter Prüfumfang

### `case-file-lifecycle`

1. Fallakte wird mit Typ, Größe, Status und Standard-Sichtbarkeit „private“ angelegt und zurückgelesen
2. Ungültige Größe (case_scale) wird von der Datenbank abgewiesen
3. Bearbeitungsstatus und Statusverlauf werden gespeichert; derselbe Beteiligte kann nicht doppelt eingetragen werden
4. Kontakt, Aufgabe, Termin und Brief werden über die jeweilige Folgetabelle verknüpft; doppelte Verknüpfungen sind gesperrt
5. Das Akten-Dokument lässt sich mit dem Akten-Kontakt verknüpfen; Beziehung und Notiz werden gespeichert, eine Doppelung ist gesperrt
6. Die Aufgabe entsteht über create_case_file_task als offene Aufgabe für die anlegende Person mit source_type 'case_file' und Quellbezug; eine Wiederholung liefert dieselbe Aufgabe und keine zweite Verknüpfung
7. Eine hochgeladene Datei ist mit der Akte verknüpft und über die serverseitige Dokumentensuche auffindbar
8. get_case_files_with_counts liefert die Verknüpfungen der Akte als Zählwerte
9. Ein Vorgang an einer privaten Akte ist für Büro-Kolleginnen unsichtbar, an einer öffentlichen Akte sichtbar (Sichtbarkeitsvererbung)
10. Das Löschen der Akte entfernt ihre Folgetabellen, lässt den Vorgang aber mit case_file_id = null bestehen

### `case-item-lifecycle`

1. Verlauf ist append-only und erscheint im Anzeige-Cache
2. Vertraulichkeitsstufen und Schreibrechte gelten für eine zweite Person
3. Geschäftsregeln für Wiedervorlage und Fristen
4. Abschlussregel (Notiz + Zeitpunkt) und Löschregel (nur Ersteller)
5. DSGVO-Feldliste deckt vorhandene Spalten
6. Übergabe über die Anwendungs-RPC
7. Entscheidung und Abstimmung
8. Tageszettel-Link nach erneutem Laden
9. Vorgang bleibt im eigenen Büro

### `decision-lifecycle`

1. Ja, Nein und Rückfrage werden gespeichert und nachweisbar zurückgenommen
2. Die Rücknahme eines Votums an einer verknüpften Aufgabe gibt Ball und nächsten Schritt zurück und entfernt den Votum-Eintrag
3. Eine geänderte Antwort schreibt den bisherigen und den neuen Stand in task_decision_response_history
4. Anhang-Metadaten hängen an der Entscheidung, sind für Teilnehmende lesbar und wieder entfernbar (ohne Datei-Upload)
5. Kommentar und Antwort werden gespeichert; Emoji-Reaktionen folgen der Allowlist, sind je Person eindeutig und wieder entfernbar
6. Das Anmahnen speichert den Eintrag mit Absender und Notiz und weist die zweite Mahnung innerhalb von 24 Stunden ab
7. Anstupsen ist auf die eigene offene Entscheidung beschränkt; ohne wartenden Abgeordneten wird abgewiesen
8. Beim Abgeordneten erscheinen offene Aufgaben mit nächstem Schritt; eine verknüpfte Entscheidung ersetzt ihre Aufgabe statt sie zu doppeln
9. Beim Abgeordneten erscheinen Briefe, Pressemitteilungen, Social-Media-Beiträge und Sitzungsprotokolle, die in der Unterschriftenmappe beim Abgeordneten liegen; ein Brief mit Freigabe-Entscheidung erscheint nur einmal
10. Beim Abgeordneten erscheinen zur Freigabe vorgelegte Terminbriefings mit ihrem bevorstehenden Termin; vergangene Termine und die bloße Freigabe-Aufgabe erscheinen nicht zusätzlich
11. Beim Abgeordneten erscheinen entscheidungsreife Terminanfragen einmal mit der vorbereiteten Empfehlung und ihrem Termin; Anfragen ohne Empfehlung und solche mit „Rückfrage nötig“ erscheinen nicht
12. Beim Abgeordneten erscheinen eigene offene Urlaubs- und Abwesenheitsanträge sowie Stornierungswünsche mit ihrem Beginn; genehmigte Anträge und die Anträge anderer Personen erscheinen nicht
13. Freigaben, Briefings, Terminanfragen und Anträge in „Beim Abgeordneten“ lassen sich anstupsen; die Kachel zeigt die letzte Erinnerung mit Absender, und dieselbe Handlung ist für alle Mitarbeiter 24 Stunden gesperrt
14. Beim Abgeordneten erscheinen eigene Vorgänge mit einem an einen Abgeordneten übergebenen nächsten Schritt sowie die eigene offene Gesprächsanfrage; Wiedervorlagen und fremde vertrauliche Vorgänge erscheinen nicht
15. Die Entscheidungsübersicht sucht serverseitig in Titel und Beschreibung und liefert offene wie archivierte Treffer über getrennte, überschneidungsfreie Cursor-Seiten
16. Endgültig löschen ist nur für archivierte, nie verwendete Entscheidungen erlaubt; Voten, Beschlüsse, Folgeaktionen, Kommentare, Anhänge und Verknüpfungen bleiben geschützt, und Aufbewahrungslöschungen werden auditiert
17. Anfrage-, Kommentar-, Reaktions-, Ersteller-Antwort- und Abschlussmeldung entstehen im Mandanten der Entscheidung
18. Der Ersteller erhält vor Ablauf und einmalig bei Überfälligkeit eine Warnung mit der Zahl fehlender Antworten und offener Rückfragen samt Alter der ältesten
19. Eine verlängerte Frist setzt die gespeicherten Erinnerungsstufen zurück, sodass Teilnehmende und Ersteller erneut erinnert werden; beim Vorziehen entstehen keine Doppelungen
20. Der E-Mail-Schalter für Entscheidungs-Meldungen stellt eine Outbox-Zeile ein; Frequenz, Ruhezeiten und Verbuchung werden auf demselben Weg geprüft
21. Die Wirkungsansicht sortiert Abschaltungen nach Quote, erkennt Push-Lücken und stellt Trigger-Alarme nach oben
22. Der Tagesüberblick nennt offene Rückfragen einer eigenen Entscheidung samt Alter der ältesten
23. Teilnehmer-Insert stellt genau eine Einladungs-Versandzeile ein, die der Worker übernimmt und verbucht

### `law-proceedings`

1. Die fachlichen Beziehungstypen Gesetzentwurf, Änderungsantrag, Parlamentarische Anfrage, Antrag, Stellungnahme, Umsetzung und Evaluation sowie Sonstiger Bezug sind vollständig und eindeutig
2. Unbekannte Beziehungstypen und ungetrimmte PARLIS-IDs werden abgewiesen; die Vorgangs-ID wird nie normalisiert
3. law_proceeding_link_create prüft knowledge.write, die Existenz des zentralen Rechtsakts und die Existenz des Vorgangs in der angegebenen Wahlperiode
4. Ein Vorgang wird je Rechtsakt und Beziehungstyp nur einmal zugeordnet; unterschiedliche Einordnungen bleiben möglich
5. Normbezug und Notiz werden getrimmt und serverseitig in der Länge begrenzt
6. law_proceeding_link_update und law_proceeding_link_remove prüfen die erwartete Revision und liefern bei Abweichung PT409
7. Anlegen, Ändern und Entfernen schreiben einen append-only-Verlauf mit Akteur, Revision und Snapshot
8. Zusammengesetzte Fremdschlüssel halten Mandant und Rechtsakt sowie Wahlperiode und Vorgang konsistent
9. Ein archivierter zentraler Rechtsakt behält alle Vorgangszuordnungen; neue Zuordnungen sind gesperrt
10. PARLIS-Originaldaten werden weder kopiert noch verändert und bleiben für authenticated schreibgeschützt
11. Direkte INSERT-, UPDATE- und DELETE-Rechte auf law_proceedings und law_proceeding_events sind für authenticated entzogen
12. law_proceeding_list liefert nur Einträge des eigenen Büros, filtert nach Wahlperiode und Beziehungstyp und begrenzt die Seitengröße auf 1 bis 50
13. Die Liste liefert unveränderte PARLIS-Kopfdaten, nur Landtag-Dokument-URLs und die Gesamtzahlen für Pagination und Filter
14. Reiter und Filter der Gesetzesakte werden aus der URL gelesen; ungültige Werte werden verworfen und die Vorgänge erst beim Öffnen des Reiters geladen
15. Die Zuordnung erfolgt ausschließlich durch eine ausdrückliche Auswahl im Dialog; es gibt keine automatische Zuordnung oder Übernahme von Regierungsantworten
16. law_proceeding_targets liefert die Bezüge aller sichtbaren Vorgänge eines Blocks in einem Aufruf, nur für den eigenen Mandanten, mit höchstens 200 Zielen
17. Die PARLIS-Liste zeigt vorhandene Rechtsaktbezüge kompakt, verlinkt in die gefilterte Akte und bietet Bearbeiten und Entfernen direkt am Bezug an; die Zuordnungsaktion ordnet einen oder mehrere zentrale Rechtsakte mit gemeinsamer Einordnung zu
18. Der Reiter Chronik führt öffentliche PARLIS-Vorgänge, interne Wissenseinträge und ausgewählte Wissensereignisse aus den bestehenden Daten zusammen, ohne eine eigene Timeline-Tabelle anzulegen
19. Chronikeinträge werden absteigend nach Ereignis- bzw. Dokumentationsdatum sortiert und nach Jahren gruppiert; Wahlperioden erscheinen nur aus expliziten PARLIS-Angaben und werden für internes Wissen nicht erfunden
20. Unbeantwortete Wissensfragen zählen in der Chronik mit dem Tag ihrer Frage, erscheinen damit in Zeitraumfiltern und werden in den Kennzahlen als offen geführt; ein Wissensstand wird ohne Antwort nicht erfunden
21. Archivierte Fragen erscheinen wie in Listen und Kennzahlen nicht als offenes Wissen in der Chronik
22. Ereignis-, Wissensstand-, Rechtsstand- und Erfassungsdatum bleiben getrennt; ein später erfasster historischer Sachverhalt wird nicht nach seinem Erfassungsdatum einsortiert
23. Die Chronik filtert serverseitig nach Informationsart, Zeitraum und Paragraphenbezug, begrenzt die Seitengröße auf 1 bis 50 und prüft die Leseberechtigung des Mandanten
24. Öffentliche Dokumente und internes Wissen sind in der Oberfläche über Badge, Farbe und Quellenlink eindeutig unterscheidbar; Originaldokumente und Wissenseinträge sind direkt verlinkt

### `parlis`

1. Zeitleiste der Ministerien trennt Umbenennung und Amtswechsel
2. Geprüfte Namensvarianten auf die richtigen Abgeordnetenprofile verlinken
3. Gespeicherte Initiativenbilanz mit begrenzten Ranglisten
4. Ressortvorschläge für mehrere Wahlperioden
5. Laufende Wahlperiode und ihre Ministerien in der Administration
6. Vorgangstypen der 17. Wahlperiode im Profil zusammenfassen
7. Fünf persönlich zugeordnete Anträge mit gefiltertem Link im Profil
8. Schlagwortvorschläge bei Eingabe begrenzen
9. Serverseitige Suche und begrenzte Dokumentenseiten
10. Schlagwörter, Fraktionsfilter und mehrere Urheber
11. Urhebertext mit Titeln und Namensbestandteilen bleibt vollständig
12. Monatsgruppierung, eindeutige Schlagwörter und leere Ressorts
13. Unterzeichner, Texte und Tabellenzeilen kommen aus dem Detail-JSON
14. Importierte Vorgänge sind lesbar
15. Verknüpfte Urheber führen zu einem Mandat derselben Wahlperiode

## Funktionsdetails

### `cases.create` — Vorgang erfassen
Legt einen Vorgang mit Kategorie, Priorität, Anliegen, Kontaktbezug, zentralen Themen und Zuständigkeit an und erzeugt den Timeline-Eintrag.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`, `praktikant`
- **Routen:** `/vorgaenge/:caseItemId`
- **Frontend-Komponenten:** `src/components/my-work/CaseItemCreateDialog.tsx`, `src/features/cases/items/pages/CaseItemDetail.tsx`, `src/components/my-work/MyWorkCasesWorkspace.tsx`
- **Services:** —
- **Hooks:** `src/features/cases/items/hooks/useCaseItems.tsx`, `src/features/topics/useTopicModuleSettings.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** —
- **Tabellen:** `case_items`, `case_item_categories`, `case_item_timeline`, `case_item_participants`, `case_item_topics`, `topic_module_settings`
- **Abhängigkeiten:** —
- **Selbsttests:** `case-item-lifecycle`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/case-items-intake-validation.md`, `docs/my-work-architecture.md`

**Nachweise im Quellcode**

- src/components/my-work/CaseItemCreateDialog.tsx
- src/features/cases/items/pages/CaseItemDetail.tsx
- src/features/selftest/scenarios/case-item-lifecycle.ts

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `cases.triage` — Vorgang triagieren (Wer ist am Zug?)
Bestimmt Ball-Owner, nächsten Schritt und Fälligkeit aus Kategorie, Status und Zuweisung; die Regeln liegen als reine Funktionen vor. Aus dem letzten Zuständigkeitswechsel (`case_items.ball_since`, gepflegt vom Trigger `set_case_item_ball_since`) leitet `caseWaitingSince` die tatsächliche Wartezeit ab; eine bloße Sachbearbeitung setzt sie nicht zurück.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Unit-Test
- **Letztes Testergebnis:** unbekannt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** `src/features/cases/items/ball.ts`
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `validate_case_item_ball`
- **Tabellen:** `case_items`, `case_item_timeline`
- **Abhängigkeiten:** `cases.create`
- **Selbsttests:** —
- **Unit-Tests:** `src/features/cases/items/ball.test.ts`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/case-items-intake-validation.md`

**Nachweise im Quellcode**

- src/features/cases/items/ball.ts
- src/features/cases/items/ball.test.ts

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `cases.handover` — Vorgang weitergeben
Übergibt einen Vorgang an eine andere aktive Person, protokolliert die Übergabe und erhält die Ball-Kategorie. Ist der nächste Schritt einem Abgeordneten zugewiesen, erscheint der eigene Vorgang in „Beim Abgeordneten“ – mit Schritt und Frist, Wiedervorlagen erst zu ihrer Frist und ohne Dopplung, wenn bereits eine Aufgabe mit Ball beim Abgeordneten existiert.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** `src/features/cases/items/timeline.ts`
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `handover_case_items`, `log_case_item_handover`, `assign_from_responsibility_matrix`
- **Tabellen:** `case_items`, `case_item_handover_log`, `case_item_timeline`
- **Abhängigkeiten:** `cases.triage`, `responsibilities.suggest`
- **Selbsttests:** `case-item-lifecycle`, `decision-lifecycle`
- **Unit-Tests:** `src/features/cases/items/timeline.test.ts`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/my-work-architecture.md`

**Nachweise im Quellcode**

- src/features/selftest/scenarios/case-item-lifecycle.ts
- src/features/cases/items/timeline.ts

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `cases.steps` — Vorgangsschritte und Aufgaben
Legt Schritte mit Frist und Zuständigkeit an und erzeugt daraus Büro-Aufgaben, deren Erledigung zurückgemeldet wird.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** systemseitig
- **Testabdeckung:** Unit-Test
- **Letztes Testergebnis:** unbekannt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`, `system`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** `src/features/cases/items/workflow.ts`
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `sync_case_office_step_task`, `sync_case_step_from_task`, `journal_case_step_task`
- **Tabellen:** `case_items`, `case_file_tasks`, `tasks`, `case_item_timeline`
- **Abhängigkeiten:** `tasks.link-case`, `cases.create`, `tasks.create`
- **Selbsttests:** —
- **Unit-Tests:** `src/features/cases/items/workflow.test.ts`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/features/cases/items/workflow.ts
- src/features/cases/items/workflow.test.ts

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `cases.interactions` — Kontakte und Interaktionen am Vorgang
Erfasst Gespräche, E-Mails und Notizen mit Sichtbarkeitsstufe und verlangt vor dem Abschluss eine dokumentierte Reaktion. Im Vorgangs-Workspace speichert Erfassen die Timeline sofort unabhängig von Kategorie und globalem Speichern; laufendes Erfassen ist gegen Doppelklick gesperrt. Erwähnungen im Detail-HTML meldet ein Trigger im Mandanten des Vorgangs.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** `src/features/cases/files/components/CaseItemInteractionsTimeline.tsx`, `src/components/my-work/CaseItemDetailPanel.tsx`, `src/components/my-work/MyWorkCasesWorkspace.tsx`
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `require_resolution_interaction_on_case_close`, `user_can_access_case_item_interaction`, `case_interaction_mention_selftest`
- **Tabellen:** `case_item_interactions`, `case_items`, `notifications`, `notification_types`
- **Abhängigkeiten:** `cases.create`, `contacts.create`
- **Selbsttests:** `case-item-lifecycle`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/case-items-intake-validation.md`

**Nachweise im Quellcode**

- src/features/cases/files/components/CaseItemInteractionsTimeline.tsx
- supabase/legacy/migrations/20261128180000_case_interaction_mention_notifications.sql

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `cases.timeline` — Vorgangs-Timeline und Änderungsprotokoll
Zeigt Statuswechsel, Übergaben, Aufgaben und Interaktionen chronologisch und protokolliert lebenszyklusrelevante Änderungen. Der Verlauf entsteht serverseitig append-only in case_item_timeline; der JSON-Verlauf im Intake-Payload ist nur noch ein vom Trigger gespiegelter Anzeige-Cache und lässt sich von Clients weder überschreiben noch kürzen. Löschen ist ausschließlich dem DSGVO-Pfad vorbehalten.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** `src/features/cases/items/timeline.ts`, `src/features/cases/items/timelineEvents.ts`
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `audit_case_item_lifecycle_changes`, `purge_case_item_timeline`
- **Tabellen:** `case_item_timeline`, `audit_log_entries`
- **Abhängigkeiten:** `cases.create`
- **Selbsttests:** `case-item-lifecycle`
- **Unit-Tests:** `src/features/cases/items/timeline.test.ts`, `src/features/cases/items/timelineEvents.test.ts`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/case-items-intake-validation.md`

**Nachweise im Quellcode**

- src/features/cases/items/timeline.ts
- src/features/cases/items/timeline.test.ts
- src/features/cases/items/timelineEvents.ts
- src/features/cases/items/timelineEvents.test.ts
- supabase/legacy/migrations/20261128290000_case_timeline_append_only_and_confidentiality.sql

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `cases.confidentiality` — Vertraulichkeitsstufen und Schreibrechte am Vorgang
Setzt die Vertraulichkeitsstufe durch: public und internal folgen der bisherigen Sichtbarkeit, restricted sehen nur Ersteller, zuständige Person, Büroleitung und Teilnehmende mit Rolle owner/editor, strictly_confidential nur Ersteller, zuständige Person und Büroleitung. Schreiben und das Ändern von Sichtbarkeit oder Stufe sind an dieselben Rollen gebunden; die Oberfläche blendet den Sichtbarkeitsbefehl für fremde Vorgänge aus.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** `src/features/cases/items/visibility.ts`
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `user_can_access_case_item`, `can_manage_case_item_visibility`, `case_item_access_selftest`, `private.case_item_access_selftest`
- **Tabellen:** `case_items`, `case_item_participants`
- **Abhängigkeiten:** `cases.create`
- **Selbsttests:** `case-item-lifecycle`
- **Unit-Tests:** `src/features/cases/items/visibility.test.ts`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/case-items-intake-validation.md`

**Nachweise im Quellcode**

- src/features/cases/items/visibility.ts
- src/features/cases/items/visibility.test.ts
- supabase/legacy/migrations/20261128290000_case_timeline_append_only_and_confidentiality.sql

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `cases.link-appointment` — Vorgang mit Termin verknüpfen
Verknüpft Vorgänge mit Terminen und Fallakten und zeigt anstehende Gespräche am Vorgang.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Unit-Test
- **Letztes Testergebnis:** unbekannt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** `src/features/cases/items/appointmentLink.ts`
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** —
- **Tabellen:** `case_file_appointments`, `appointments`, `case_items`
- **Abhängigkeiten:** `cases.create`, `calendar.create-appointment`
- **Selbsttests:** —
- **Unit-Tests:** `src/features/cases/items/appointmentLink.test.ts`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/features/cases/items/appointmentLink.ts
- src/features/cases/items/appointmentLink.test.ts

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `cases.link-letter` — Vorgang mit Brief verknüpfen
Erzeugt aus einem Vorgang einen Briefentwurf mit Adress- und Bezugsdaten und verlinkt ihn zurück.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Unit-Test
- **Letztes Testergebnis:** unbekannt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** `src/features/cases/items/caseLetter.ts`
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** —
- **Tabellen:** `case_file_letters`, `letters`, `case_items`
- **Abhängigkeiten:** `letters.create`, `cases.create`
- **Selbsttests:** —
- **Unit-Tests:** `src/features/cases/items/caseLetter.test.ts`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/features/cases/items/caseLetter.ts
- src/features/cases/items/caseLetter.test.ts

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `cases.link-decision` — Vorgang mit Entscheidung verknüpfen
Verknüpft Entscheidungen mit einem Vorgang und prüft die Zulässigkeit der Verknüpfung in der Datenbank.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** systemseitig
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `validate_decision_case_file`
- **Tabellen:** `task_decisions`, `case_file_tasks`, `case_items`
- **Abhängigkeiten:** `cases.create`, `decisions.create`
- **Selbsttests:** `case-item-lifecycle`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/features/cases/items/pages/CaseItemDetail.tsx

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Die Verknüpfung wird nur über eine Validierungsfunktion und nicht über einen eigenen UI-Nachweis belegt.

### `cases.escalation` — Eskalationsvorschläge
Erkennt liegengebliebene Vorgänge und schlägt Eskalationen vor, ohne sie automatisch durchzuführen.

- **Kategorie:** automatisiert
- **Implementierung:** implementiert
- **Einbindung:** systemseitig
- **Testabdeckung:** kein Test
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `system`, `bueroleitung`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** —
- **Hooks:** —
- **Edge Functions:** `suggest-case-escalations`
- **Datenbankfunktionen:** —
- **Tabellen:** `case_item_escalation_suggestions`, `case_items`
- **Abhängigkeiten:** `cases.triage`
- **Selbsttests:** —
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- supabase/functions/suggest-case-escalations/index.ts

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Der Vorschlagsalgorithmus ist nicht durch einen Test abgedeckt.

### `cases.close-archive` — Vorgang abschließen und archivieren
Schließt Vorgänge nach dokumentierter Reaktion, erledigt offene Schritte und archiviert sie mit Verlauf. Abschlussnotiz und Abgeschlossen-am sind Pflicht (Datenbank-Constraint); die Fristenliste im Dashboard erzeugt denselben Patch mit dokumentierter Herkunft, statt den Vorgang ohne Notiz zu schließen.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** —
- **Services:** `src/features/cases/items/completion.ts`
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `complete_case_step_on_archive`, `require_resolution_interaction_on_case_close`
- **Tabellen:** `case_items`, `case_item_timeline`, `tasks`
- **Abhängigkeiten:** `cases.steps`, `cases.interactions`
- **Selbsttests:** `case-item-lifecycle`
- **Unit-Tests:** `src/features/cases/items/completion.test.ts`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/case-items-intake-validation.md`

**Nachweise im Quellcode**

- src/features/cases/items/pages/CaseItemDetail.tsx
- src/features/cases/items/completion.ts
- src/hooks/useDeadlineActions.ts

**Bekannte Einschränkungen**

- Der Abschluss aus der Fristenliste dokumentiert die Herkunft im Text der Abschlussnotiz; eine inhaltliche Würdigung des Falls ersetzt das nicht.

**Offene Prüfpunkte**

- Keine.

### `cases.delete` — Vorgang löschen
Löscht einen Vorgang nach Bestätigung. Die Oberfläche prüft vorher dieselbe Regel wie die Datenbank (nur der Ersteller darf löschen) und meldet einen Fehlschlag als Fehlschlag, statt die Zeile optimistisch aus der Liste zu nehmen.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Unit-Test
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** `src/components/my-work/MyWorkCasesWorkspace.tsx`
- **Services:** `src/features/cases/items/deletion.ts`
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** —
- **Tabellen:** `case_items`, `case_item_interactions`, `case_item_timeline`, `case_item_participants`
- **Abhängigkeiten:** `cases.create`
- **Selbsttests:** —
- **Unit-Tests:** `src/features/cases/items/deletion.test.ts`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/case-items-intake-validation.md`

**Nachweise im Quellcode**

- src/components/my-work/MyWorkCasesWorkspace.tsx
- src/features/cases/items/deletion.ts
- src/features/cases/items/deletion.test.ts

**Bekannte Einschränkungen**

- Harte Löschung: Interaktionen, Verlauf und Beteiligte folgen per ON DELETE CASCADE; für abgeschlossene Fälle ist Archivieren der vorgesehene Weg.

**Offene Prüfpunkte**

- Keine.

### `cases.legacy-routes` — Legacy-Vorgangsrouten
Leitet alte Vorgangs- und Fallaktenrouten auf die aktuellen Arbeitsbereiche um.

- **Kategorie:** fachlich
- **Implementierung:** veraltet
- **Einbindung:** UI
- **Testabdeckung:** kein Test
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** `/cases`, `/cases/:caseItemId`, `/vorgaenge`
- **Frontend-Komponenten:** `src/router/routes.tsx`
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** —
- **Tabellen:** —
- **Abhängigkeiten:** —
- **Selbsttests:** —
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/router/routes.tsx

**Bekannte Einschränkungen**

- Reine Kompatibilitätsweiterleitung ohne eigenen Fachumfang.

**Offene Prüfpunkte**

- Offen: Altlinks zählen, bevor die Routen entfernt werden.

### `casefiles.manage` — Fallakte anlegen und führen
Führt Fallakten mit Typ, Status, Risiken, Chancen, nächsten Schritten, Beteiligten, Dokumenten und Themen; das Szenario prüft Anlage, Standardwerte, Sichtbarkeit, Folgetabellen und die Zählwerte der Akten-RPC.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** `/casefiles`
- **Frontend-Komponenten:** `src/features/casefiles/components/CaseFilesView.tsx`, `src/features/cases/files/components/CaseFileDetail.tsx`, `src/features/cases/files/components/CaseFileCreateDialog.tsx`, `src/components/topics/TopicPicker.tsx`
- **Services:** —
- **Hooks:** `src/features/cases/files/hooks/useCaseFiles.tsx`, `src/features/topics/useEntityTopics.ts`
- **Edge Functions:** —
- **Datenbankfunktionen:** `get_case_files_with_counts`
- **Tabellen:** `case_files`, `case_file_types`, `case_file_participants`, `case_file_status_history`, `case_file_timeline`, `case_file_topics`, `topics`
- **Abhängigkeiten:** —
- **Selbsttests:** `case-file-lifecycle`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** `docs/my-work-architecture.md`

**Nachweise im Quellcode**

- src/features/casefiles/components/CaseFilesView.tsx
- src/features/cases/files/components/CaseFileDetail.tsx
- src/features/selftest/scenarios/case-file-lifecycle.ts

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Die Akte bleibt der Container: kein Ball und kein nächster Schritt wie beim Vorgang, dafür Typ, Sichtbarkeit und Bearbeitungsstatus.

### `casefiles.status-workflow` — Fallakten-Status und Bearbeitungsstatus
Ändert den Bearbeitungsstatus einer Fallakte, protokolliert den Verlauf und zeigt offene Schritte; das Szenario prüft den Statuswechsel samt Verlaufseintrag.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** `src/features/cases/files/components/CaseFileCurrentStatus.tsx`, `src/features/cases/files/components/CaseFileNextSteps.tsx`
- **Services:** —
- **Hooks:** `src/hooks/useCaseFileProcessingStatuses.tsx`
- **Edge Functions:** —
- **Datenbankfunktionen:** —
- **Tabellen:** `case_files`, `case_file_processing_statuses`, `case_file_status_history`
- **Abhängigkeiten:** `casefiles.manage`
- **Selbsttests:** `case-file-lifecycle`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/features/cases/files/components/CaseFileCurrentStatus.tsx
- src/hooks/useCaseFileProcessingStatuses.tsx

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `casefiles.links` — Fallakte verknüpfen (Dokumente, Kontakte, Themen, Notizen)
Verknüpft vorhandene Dokumente, Kontakte, Themen und Notizen mit einer Fallakte und zeigt sie in der Akte. Die Dokumentenauswahl durchsucht alle Ordner serverseitig.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** `src/features/cases/files/components/CaseFileDocumentsCard.tsx`, `src/features/cases/files/components/CaseFileUnifiedTimeline.tsx`
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** —
- **Tabellen:** `case_file_documents`, `case_file_contacts`, `case_file_topics`, `case_file_notes`
- **Abhängigkeiten:** `casefiles.manage`, `documents.upload-version`, `contacts.create`
- **Selbsttests:** `case-file-lifecycle`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/features/cases/files/components/CaseFileDocumentsCard.tsx
- src/features/cases/files/components/CaseFileUnifiedTimeline.tsx

**Bekannte Einschränkungen**

- Die Themenverknüpfung prüft kein Szenario, weil der Themenkatalog einem eigenen Szenario gehört.

**Offene Prüfpunkte**

- Keine.

### `casefiles.document-upload` — Datei aus der Akte ablegen
Lädt eine Datei in einen privaten Speicherbereich und speichert Dokument, Aktenverknüpfung und Verlaufseintrag gemeinsam. Sichtbare Dateien lassen sich in der Dokumentenliste finden und aus der Akte öffnen.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** `src/features/cases/files/components/tabs/CaseFileDocumentsTab.tsx`, `src/features/cases/files/components/CaseFileDocumentsCard.tsx`
- **Services:** —
- **Hooks:** `src/features/cases/files/hooks/useCaseFileDetails.tsx`
- **Edge Functions:** —
- **Datenbankfunktionen:** `create_case_file_document`
- **Tabellen:** `documents`, `case_file_documents`, `case_file_timeline`
- **Abhängigkeiten:** `casefiles.links`, `documents.list`, `documents.details`
- **Selbsttests:** `case-file-lifecycle`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/features/cases/files/components/tabs/CaseFileDocumentsTab.tsx
- supabase/legacy/migrations/20261127130000_case_file_document_upload.sql

**Bekannte Einschränkungen**

- Der Selbsttest deckt Upload, Verknüpfung, Verlauf und einen Suchtreffer ab. Die Bedienoberfläche ist nicht abgedeckt.

**Offene Prüfpunkte**

- Keine.

### `casefiles.notes` — Fallakten-Notizen
Erfasst interne Notizen an einer Fallakte und zeigt sie im Verlauf; das Szenario prüft Notiz und Verlaufseintrag an der Akte.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`, `mitarbeiter`
- **Routen:** —
- **Frontend-Komponenten:** `src/features/cases/files/components/CaseFileRightSidebar.tsx`
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** —
- **Tabellen:** `case_file_notes`, `case_files`
- **Abhängigkeiten:** `casefiles.manage`
- **Selbsttests:** `case-file-lifecycle`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- src/features/cases/files/components/CaseFileRightSidebar.tsx

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `parlis.ministry-topics` — Ministerien und zentrale Themen zuordnen
Stellt die Ministerien der laufenden Wahlperiode in den Mittelpunkt, führt PARLIS-Ressorts mit den hinterlegten Vorschlägen zusammen, ordnet sie den Ressortlinien zu und speichert zentrale Themen pro Arbeitsbereich. Frühere Wahlperioden bleiben als Zuordnungsarchiv aufklappbar; die Namens- und Ministerhistorie zeigt der Super-Admin-Bereich.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** rollenabhängig
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `abgeordneter`, `bueroleitung`
- **Routen:** `/administration`, `/daten`
- **Frontend-Komponenten:** `src/features/parlis/MinistryAdmin.tsx`, `src/features/parlis/ParlisView.tsx`
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `get_parlis_ministry_sources`, `move_parlis_ministry_topics_after_merge`
- **Tabellen:** `parlis_ministry_lines`, `parlis_ministry_suggestions`, `parlis_ministry_assignments`, `parlis_ministry_topics`, `topics`
- **Abhängigkeiten:** —
- **Selbsttests:** `parlis`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- supabase/legacy/migrations/20261128000000_parlis_ministry_topics.sql
- src/features/parlis/ministryAdminModel.ts
- src/features/selftest/scenarios/parlis.ts

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `parlis.ministry-history` — Ministerien-Historie seit 1952 nachschlagen und pflegen
Zeigt Namensphasen und Amtszeiten je Ressortlinie auf einer gemeinsamen Zeitleiste und in einer Tabelle mit Quellen. Super-Admins bearbeiten Zeiträume, Namen und Quellen, prüfen und bestätigen Ressortzuordnungen einzeln oder gesammelt, ergänzen Einträge und verknüpfen Vorgänger und Nachfolger. Änderungen an Namensphasen und Amtszeiten werden versioniert. Wahlperioden dienen als zeitlicher Filter.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** `superadmin`
- **Routen:** `/administration?adminSection=superadmin&adminSubSection=ministry-history`
- **Frontend-Komponenten:** `src/features/ministries-history/MinistryHistoryView.tsx`, `src/features/ministries-history/HistoryEntryDialog.tsx`, `src/features/ministries-history/HistoryLineDialog.tsx`, `src/pages/Administration.tsx`, `src/components/administration/AdminSidebar.tsx`
- **Services:** `src/features/ministries-history/historyApi.ts`, `src/features/ministries-history/historyModel.ts`
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `confirm_ministry_history_assignments`
- **Tabellen:** `ministry_history_lines`, `ministry_history_entries`, `ministry_history_links`, `ministry_history_changes`
- **Abhängigkeiten:** —
- **Selbsttests:** `parlis`
- **Unit-Tests:** `src/features/ministries-history/data.test.ts`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- supabase/legacy/migrations/20261128130000_ministry_history_workspace.sql
- src/features/ministries-history/data.ts
- src/features/selftest/scenarios/parlis.ts

**Bekannte Einschränkungen**

- Korrekturen an Personennamen gelten für die ausgewählte Amtszeit. Die importierten Amtszeiten besitzen keine übergreifend geprüften Personen-IDs.
- Der Selbsttest deckt die Quelldaten und Zeitabschnitte ab. Die Speicherung und das Rollenverhalten der Arbeitsansicht wurden hier nicht ausgeführt.

**Offene Prüfpunkte**

- Keine.

### `parlis.initiative-rankings` — Initiativenbilanz einer abgeschlossenen Wahlperiode anzeigen
Zeigt für die 17. Wahlperiode vorab berechnete Ranglisten für Abgeordnete, Fraktionen und Ministerien sowie Fraktionsanteile an Kleinen Anfragen, Großen Anfragen und Anträgen.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** Keine besondere Rolle deklariert
- **Routen:** `/daten`
- **Frontend-Komponenten:** `src/features/parlis/InitiativeRankings.tsx`, `src/features/parlis/ParlisView.tsx`
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `get_parlis_initiative_rankings`
- **Tabellen:** `parlis_proceedings`, `parlis_deputy_mandates`
- **Abhängigkeiten:** —
- **Selbsttests:** `parlis`
- **Unit-Tests:** —
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- supabase/legacy/migrations/20261128010000_snapshot_parlis_initiative_rankings.sql
- src/features/selftest/scenarios/parlis.ts

**Bekannte Einschränkungen**

- Keine.

**Offene Prüfpunkte**

- Keine.

### `parlis.proceedings` — Parlamentarische Vorgänge auswerten
Lädt die Vorgänge der Wahlperioden 9 bis 18 des Landtags Baden-Württemberg aus der Datenbank, gruppiert sie nach Datum und Merkmalen, verlinkt die Originaldokumente und verbindet namentlich zugeordnete Urheber über Mandate mit ihren Abgeordnetenprofilen. Lädt Dokumentenkarten beim Scrollen seitenweise mit serverseitiger Suche und Filterung, Schlagwortvorschläge bei Eingabe. Zeigt das Datum direkt auf der Dokumentkarte und bietet Suche, Sortierung und Filter nach Typ, Fraktion, Zeitraum und Schlagwort. Abgeordnetenprofile zeigen bis zu fünf persönlich zugeordnete Anträge der ausgewählten Wahlperiode und für die 17. Wahlperiode gespeicherte Zähler je Vorgangstyp mit gefilterten Links. Geprüfte PARLIS-Namensvarianten lösen auf bestehende Mandate auf; Urheberlinks verwenden den vollständigen Namen aus der Quelle und Parteikürzel werden farblich markiert. Für Kleine und Große Anfragen sowie Anträge ergänzt der Batch-Extraktor die Unterzeichner aus dem Originaldokument (semikolongetrennt in signers, ohne Haupteinbringer), aufgelöst nur gegen Abgeordnete der laufenden Wahlperiode; mehrdeutige Nachnamen bleiben unverknüpft, gedrehte Seiten werden ausgewiesen. Frage, Begründung, Antwort und Unterzeichner liegen nicht in der Datenbank, sondern als JSON je Vorgang unter public/parlis und werden erst beim Öffnen eines Vorgangs nachgeladen. Tabellen werden als Zeilen und Zellen übernommen und an ihrer Stelle im Text als Tabelle dargestellt, statt als Zahlenfluss zu erscheinen. An jeder Dokumentkarte werden die internen Gesetzesbezüge des eigenen Büros kompakt angezeigt; berechtigte Nutzer können ein oder mehrere Gesetze aus dem eigenen Katalog mit fachlicher Einordnung, optionaler Paragraphenreferenz und Anmerkung zuordnen und in die gefilterte Gesetzesakte wechseln. Bestehende Bezüge lassen sich direkt an der Karte über „Bearbeiten“ und „Entfernen“ pflegen; die vorhandenen revisionssicheren Dialoge übernehmen Vorgangstitel und Drucksache aus der PARLIS-Karte. Die Bezüge werden für alle sichtbaren Vorgänge gebündelt geladen, nicht je Karte; die öffentlichen PARLIS-Daten bleiben unverändert.

- **Kategorie:** fachlich
- **Implementierung:** implementiert
- **Einbindung:** UI
- **Testabdeckung:** Selbsttest
- **Letztes Testergebnis:** nicht-ausgefuehrt (kein Laufnachweis importiert; nicht aus der Existenz einer Testdatei abgeleitet)
- **Rollen:** Keine besondere Rolle deklariert
- **Routen:** `/daten`
- **Frontend-Komponenten:** `src/components/admin/DataView.tsx`, `src/features/parlis/ParlisView.tsx`, `src/features/parlis/DocumentCard.tsx`, `src/features/parlis/TopicFilter.tsx`, `src/features/parlis/DeputyMotions.tsx`, `src/features/parlis/DeputyActivity.tsx`, `src/features/parlis/ProceedingDetails.tsx`, `src/features/parlis/details.ts`, `src/features/election-analysis/DeputyDirectory.tsx`, `src/features/knowledge/laws/components/LawProceedingLinks.tsx`, `src/features/knowledge/laws/components/LawProceedingEditDialog.tsx`, `src/features/knowledge/laws/components/LawProceedingRemoveDialog.tsx`, `src/features/knowledge/laws/components/LawProceedingLawAssignDialog.tsx`
- **Services:** —
- **Hooks:** —
- **Edge Functions:** —
- **Datenbankfunktionen:** `parlis_page`, `parlis_filter_options`, `parlis_topic_suggestions`, `get_parlis_deputy_motions`, `get_parlis_wp17_deputy_activity`, `law_proceeding_targets`, `law_proceeding_link_create`, `law_proceeding_link_update`, `law_proceeding_link_remove`
- **Tabellen:** `parlis_proceedings`, `parlis_deputy_mandates`, `election_history_mandates`, `law_proceedings`, `legal_acts`
- **Abhängigkeiten:** —
- **Selbsttests:** `parlis`, `law-proceedings`
- **Unit-Tests:** `src/features/parlis/ParlisView.test.tsx`, `src/features/knowledge/laws/components/LawProceedingLinks.test.tsx`, `src/features/knowledge/laws/components/LawProceedingEditDialog.test.tsx`, `src/features/knowledge/laws/components/LawProceedingRemoveDialog.test.tsx`, `src/features/knowledge/laws/components/LawProceedingLawAssignDialog.test.tsx`
- **Integrationstests:** —
- **Browser-Tests:** —
- **Dokumentation:** —

**Nachweise im Quellcode**

- supabase/legacy/migrations/20261127140000_create_parlis_proceedings.sql
- supabase/legacy/migrations/20261127141000_import_parlis_wp18.sql
- supabase/legacy/migrations/20261127143000_link_parlis_deputy_mandates.sql
- supabase/legacy/migrations/20261127144000_import_parlis_wp17.sql
- supabase/legacy/migrations/20261127151000_page_parlis_proceedings.sql
- supabase/legacy/migrations/20261127161000_search_parlis_topics.sql
- supabase/legacy/migrations/20261128031000_import_parlis_wp9.sql
- supabase/legacy/migrations/20261128031100_import_parlis_wp10.sql
- supabase/legacy/migrations/20261128031500_import_parlis_wp14.sql
- supabase/legacy/migrations/20261128031900_import_parlis_wp18.sql
- scripts/fetch_parlis_vorgaenge.py
- scripts/generate_parlis_import_sql.py
- supabase/legacy/migrations/20261128021000_link_reviewed_parlis_wp17_author_aliases.sql
- supabase/legacy/migrations/20261127211000_get_parlis_deputy_motions.sql
- supabase/legacy/migrations/20261127212000_snapshot_parlis_wp17_activity.sql
- supabase/legacy/migrations/20261127160001_add_parlis_signers.sql
- scripts/parlis/extract_drucksachen.py
- src/features/parlis/page.ts
- src/features/parlis/grouping.ts
- src/features/parlis/authors.ts
- src/features/parlis/documents.ts
- src/features/parlis/details.ts
- public/parlis/V-246384.json
- src/features/selftest/scenarios/parlis.ts
- supabase/migrations/20261202480000_law_proceeding_targets.sql
- src/features/knowledge/laws/proceedingsHooks.ts
- src/features/knowledge/laws/proceedings.ts
- src/features/parlis/ParlisView.tsx

**Bekannte Einschränkungen**

- Interne Gesetzesbezüge und Anmerkungen sind nur für aktive Mitglieder des jeweiligen Büros sichtbar; öffentliche PARLIS-Daten und Originaldokumente bleiben unverändert.
- Die PARLIS-Ansicht legt Zuordnungen an und zeigt bestehende Bezüge; Bearbeiten und Entfernen sind direkt am Bezug möglich und nutzen dieselben revisionssicheren RPCs wie der Reiter „Parlamentarische Vorgänge“ der Gesetzesakte.
- Ein Browserpfad für Zuordnung, Bearbeiten und Entfernen aus PARLIS wird nicht automatisiert geprüft; die Komponenten- und Integrationstests decken die Dialoge, Berechtigung und den Revisionskonflikt ab.

**Offene Prüfpunkte**

- Keine.

## Regeln

Fachliche Invarianten stehen in [AGENTS.md](../../AGENTS.md); Rollen und Rechte in [rollenrechte-matrix.md](../rollenrechte-matrix.md).
