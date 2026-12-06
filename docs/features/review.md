# Prüfbericht des Funktionskatalogs

_Auto-generiert mit `npm run update:feature-catalog`. Nicht von Hand bearbeiten._

Dieser Bericht trennt **eindeutig nachweisbare Inkonsistenzen** von **heuristischen Prüfkandidaten**. Nur erstere lassen `check:feature-catalog` fehlschlagen; Kandidaten erzeugen Review-Hinweise.

## Ergebnis des letzten Katalogprüflaufs

Eindeutige Fehler werden im CI-Lauf ausgegeben und brechen die Prüfung ab; sie werden hier nicht dupliziert. Dieser Bericht listet die verbleibenden Review-Hinweise und Prüfkandidaten.

- Review-Hinweise: **0**
- Nicht zugeordnete Objekte: **11**, davon ohne Ausnahme: **0**

## Funktionen ohne zugeordneten Test (82)

- `mywork.tabs` — Meine Arbeit – Bereichsnavigation und Einstellungen
- `mywork.navigation-previews` — Vorschauen für Kalender, Aufgaben, Akten, Chat und Kontakte
- `profile.edit` — Eigenes Profil bearbeiten
- `mobile.app` — Mobile App (Expo)
- `tasks.batch-select` — Mehrfachauswahl für Sammelaktionen
- `tasks.search-filter` — Aufgaben suchen, filtern und sortieren
- `tasks.classic-view` — Klassische Aufgabenansicht (nicht mehr angeboten)
- `automation.conditions` — Regelbedingungen und Feldtypen
- `automation.rule-validation` — Regelvalidierung im Editor
- `automation.rule-versions` — Regelversionen und Import/Export
- `automation.runs` — Regelläufe und Fehlerdashboard
- `automation.routine-packages` — Dauerhafte Routineabläufe
- `automation.task-packages` — Aufgabenpakete
- `automation.scheduler` — Zeitgesteuerte Automatisierung
- `automation.webhooks` — Automatisierungs-Webhooks
- `automation.templates` — Automatisierungs-Vorlagen
- `documents.email` — Dokumente per E-Mail versenden
- `letters.templates` — Briefvorlagen und Anlässe
- `decisions.email` — Entscheidungs-E-Mails
- `redaktion.assets-campaigns` — Social-Assets und Kampagnen
- `redaktion.calendar-reminders` — Redaktionskalender und Erinnerungen
- `press.releases` — Pressemitteilungen erstellen und freigeben
- `press.ghost` — Pressemitteilung nach Ghost veröffentlichen
- `news.articles` — News-Artikel und Lesestatus
- `news.email` — News per E-Mail versenden
- `news.matrix` — News über Matrix verteilen
- `chat.matrix-bot` — Matrix-Bot und morgendliche Begrüßung
- `chat.team-announcements` — Team-Ankündigungen
- `widget.matrix-website` — Matrix-Website-Widget
- `employees.export-stats` — Gesprächs-PDF und Jahresstatistik
- `timetracking.admin` — Zeiterfassung administrieren
- `meetings.templates` — Sitzungsvorlagen
- `dossiers.manage` — Dossier anlegen und führen
- `dossiers.entries` — Dossier-Einträge und Timeline
- `dossiers.links-stakeholders` — Dossier-Verknüpfungen und Stakeholder
- `dossiers.talking-points` — Talking Points und Positionsversionen
- `dossiers.capture-radar` — Schnellerfassung und Mein Radar
- `dossiers.sources` — Dossier-Quellenbeobachtung
- `dossiers.search` — Globale Dossier-Suche
- `drucksachen.view` — Drucksachen anzeigen
- `facts.manage` — Fakten und Argumente pflegen
- `integration.calendar-sync` — Externe Kalender synchronisieren
- `integration.geocoding` — Adress-Geocoding
- `integration.ai-suggestions` — KI-Vorschläge für Vorbereitung und Eingang
- `integration.transcription` — Sprachaufnahme transkribieren
- `integration.unsplash` — Bildsuche für Beiträge
- `integration.egress-monitoring` — Egress-Überwachung
- `calendar.reminders` — Terminerinnerungen
- `appointments.feedback` — Termin-Feedback erfassen
- `calendar.categories-locations` — Terminkategorien und -orte pflegen
- `calendar.holidays` — Feiertage synchronisieren
- `events.invitations` — Veranstaltungseinladungen versenden
- `events.legacy-rsvp` — Legacy-Einladungslinks
- `admin.feature-flags` — Feature Flags
- `admin.bulk-audit` — Massenaktions-Audit
- `admin.edge-function-security` — Edge-Function-Sicherheitsklassifikation
- `admin.data-lint` — Datenqualitätsprüfung
- `admin.performance` — Performance- und Größen-Dashboard
- `admin.configuration` — Konfigurierbare Stammdaten pflegen
- `admin.onboarding-login` — Onboarding-Folien und Login-Anpassung
- `admin.templates-senders` — Administrative Vorlagen und Absenderdaten
- `admin.maintenance` — Wartungs- und Aufräumläufe
- `platform.notification-delivery-legacy-policy` — Frühere fachübergreifende Zustellrichtlinie (ersetzt)
- `cases.escalation` — Eskalationsvorschläge
- `cases.legacy-routes` — Legacy-Vorgangsrouten
- `election.analysis-map` — Analyse-Karten und Wahlkreiszuschnitt
- `election.turnout` — Wahlbeteiligung
- `election.seat-distribution` — Sitzverteilung und Hemizykel
- `election.research-workbench` — Analyse-Workbench und Kommunalpanel
- `election.districts-import` — Wahlkreise und Gebiete importieren
- `election.representatives` — Abgeordnete und Parteiassoziationen importieren
- `election.history.state-lists` — Landeslisten verwalten
- `election.history.factions` — Historische Fraktionen
- `election.history.audit` — Wahlhistorien-Audit
- `election.history.assembly` — Historien-Assemblierung
- `election.history.districts-geometry` — Historische Wahlkreise und Geometrie
- `election.parliament-protocols` — Plenarprotokolle auswerten
- `knowledge.sources` — Quellen und Belege
- `knowledge.attachments` — Anhänge an Wissensfragen
- `knowledge.versions` — Snapshots und Versionen
- `knowledge.collaboration` — Kollaborative Wissensbearbeitung
- `knowledge.management` — Wissensverwaltung

## Funktionen ohne Dokumentationsverweis (181)

- `mywork.tabs` — Meine Arbeit – Bereichsnavigation und Einstellungen
- `mywork.quick-access` — Schnellzugriff und zuletzt besuchte Seiten
- `mywork.personal-sidebar` — Persönliche Sidebar und Focus Mode
- `mywork.navigation-previews` — Vorschauen für Kalender, Aufgaben, Akten, Chat und Kontakte
- `notifications.preferences` — Benachrichtigungseinstellungen und Stummschaltung
- `search.global` — Globale Suche und Befehlspalette
- `quicknotes.checklists` — Checklisten in Schnellnotizen
- `quicknotes.drag-sort` — Notizen per Drag-and-drop sortieren
- `quicknotes.page` — Eigene Notizseite mit Deep Links
- `platform.self-registration` — Öffentliche Selbstregistrierung
- `profile.edit` — Eigenes Profil bearbeiten
- `tasks.quick-capture` — Aufgabe als Einzeiler erfassen (Token-Chips)
- `tasks.edit` — Aufgabe bearbeiten
- `tasks.assign` — Aufgabe zuweisen
- `tasks.ball-owner` — Wer ist am Zug? (Ball-Owner)
- `tasks.snooze` — Aufgabe zurückstellen (Wiedervorlage)
- `tasks.subtasks` — Unteraufgaben
- `tasks.link-case` — Aufgabe mit Vorgang verknüpfen
- `tasks.link-document` — Aufgabe mit Dokument verknüpfen
- `tasks.templates` — Aufgabenvorlagen anwenden und pflegen
- `tasks.batch-select` — Mehrfachauswahl für Sammelaktionen
- `tasks.search-filter` — Aufgaben suchen, filtern und sortieren
- `tasks.classic-view` — Klassische Aufgabenansicht (nicht mehr angeboten)
- `automation.rule-validation` — Regelvalidierung im Editor
- `automation.rule-versions` — Regelversionen und Import/Export
- `automation.runs` — Regelläufe und Fehlerdashboard
- `automation.annual-routines` — Jahresroutinen verwalten
- `automation.office-packages` — Saisonale Büropakete
- `automation.task-packages` — Aufgabenpakete
- `automation.templates` — Automatisierungs-Vorlagen
- `automation.calendar-schedule` — Kalenderbezogene Zeitberechnung
- `documents.details` — Dokumentdetails und Verknüpfungen
- `documents.upload-version` — Dokument hochladen und versionieren
- `documents.contacts` — Dokumente mit Kontakten verknüpfen
- `documents.email` — Dokumente per E-Mail versenden
- `annotations.history` — Annotationsverlauf
- `annotations.tasks` — Folgeaufgabe aus Annotation
- `annotations.ocr` — OCR für gescannte Dokumente
- `annotations.export` — Annotationen exportieren
- `annotations.relocate` — Annotationen bei neuer Dateiversion verschieben
- `letters.archive` — Brief archivieren und Folgeaufgabe anlegen
- `letters.templates` — Briefvorlagen und Anlässe
- `letters.export` — Brief als PDF oder DOCX exportieren
- `letters.collaboration` — Brief-Kommentare und Zusammenarbeit
- `letters.attachments` — Briefanlagen verwalten
- `decisions.withdraw-vote` — Votum zurücknehmen
- `decisions.change-vote` — Antwort ändern und Verlauf einsehen
- `decisions.attachments` — Anhänge an Entscheidungen
- `decisions.remind` — Offene Entscheidungen anmahnen
- `decisions.email` — Entscheidungs-E-Mails
- `redaktion.approval` — Social-Media-Freigabe
- `redaktion.assets-campaigns` — Social-Assets und Kampagnen
- `redaktion.themenspeicher` — Themenspeicher und Hashtags
- `redaktion.calendar-reminders` — Redaktionskalender und Erinnerungen
- `press.releases` — Pressemitteilungen erstellen und freigeben
- `news.articles` — News-Artikel und Lesestatus
- `news.email` — News per E-Mail versenden
- `chat.matrix-bot` — Matrix-Bot und morgendliche Begrüßung
- `chat.team-announcements` — Team-Ankündigungen
- `contacts.edit` — Kontakt bearbeiten
- `contacts.detail` — Kontaktprofil mit Aktivitäten
- `contacts.archive` — Kontakte archivieren und wiederherstellen
- `contacts.list-search` — Kontaktliste mit Suche und Filtern
- `contacts.duplicates` — Dubletten finden
- `contacts.distribution-lists` — Verteilerlisten verwalten
- `contacts.stakeholders` — Stakeholder-Netzwerk
- `contacts.tags-topics` — Kontakt-Themen
- `contacts.bulk` — Kontakte in Massen bearbeiten
- `contacts.activities` — Kontaktaktivitäten und Anrufe
- `contacts.briefing-memory` — Briefingwissen je Kontakt
- `contacts.fundings` — Finanzierungen und Beteiligungen
- `employees.action-tasks` — Maßnahmen als Aufgaben
- `employees.review` — Vorgesprächs-Review
- `employees.wellbeing` — Wohlbefinden und Trends
- `employees.requests` — Gesprächsanfragen der Mitarbeitenden
- `employees.export-stats` — Gesprächs-PDF und Jahresstatistik
- `hr.templates` — HR-Vorlagen und DSGVO-Erklärung
- `hr.offboarding` — Offboarding mit Übergaben
- `responsibilities.matrix` — Zuständigkeitsmatrix
- `responsibilities.suggest` — Zuständigkeitsvorschläge
- `responsibilities.coverage` — Abdeckungsprüfung
- `timetracking.entries` — Arbeitszeit erfassen
- `timetracking.vacation` — Urlaub und Resturlaub
- `timetracking.admin` — Zeiterfassung administrieren
- `timetracking.annual-tasks` — Jahresaufgaben im Zeitbereich
- `meetings.agenda` — Agenda führen
- `meetings.protocol` — Sitzungsprotokoll
- `meetings.decisions` — Sitzungsentscheidungen dokumentieren
- `meetings.archive` — Sitzung archivieren
- `meetings.templates` — Sitzungsvorlagen
- `meetings.zombie-points` — Liegengebliebene Agenda-Punkte
- `dossiers.entries` — Dossier-Einträge und Timeline
- `dossiers.links-stakeholders` — Dossier-Verknüpfungen und Stakeholder
- `dossiers.talking-points` — Talking Points und Positionsversionen
- `dossiers.capture-radar` — Schnellerfassung und Mein Radar
- `dossiers.sources` — Dossier-Quellenbeobachtung
- `dossiers.search` — Globale Dossier-Suche
- `drucksachen.view` — Drucksachen anzeigen
- `topics.manage` — Themen verwalten
- `topics.ministry-cloud` — Standarddaten für neue Büros
- `facts.manage` — Fakten und Argumente pflegen
- `integration.email` — Transaktions-E-Mail-Versand
- `integration.geocoding` — Adress-Geocoding
- `integration.ai-suggestions` — KI-Vorschläge für Vorbereitung und Eingang
- `integration.transcription` — Sprachaufnahme transkribieren
- `integration.unsplash` — Bildsuche für Beiträge
- `calendar.private-appointments` — Private Termine und Zeitblöcke
- `calendar.create-appointment` — Termin anlegen
- `calendar.edit-move` — Termin bearbeiten und verschieben
- `calendar.guests` — Gäste und Teilnehmende verwalten
- `calendar.invitations` — Termineinladungen und Kalendereinträge versenden
- `appointments.focus-templates` — Wiederverwendbare Terminvorlagen
- `appointments.feedback-drafts` — Private Rückmeldungsentwürfe und verzahnte Nachbereitung
- `appointments.travel-weather-suggestions` — Fahrtzeit-Schätzung und Wetterprognose
- `appointments.transit-connection` — Bahn-/ÖPNV-Verbindung und Fahrtzeit-Brücke
- `appointments.briefing-live` — Live-Briefing und Nachbereitung
- `appointments.debrief` — Nachbereitung und Büro-Feedback
- `appointments.feedback` — Termin-Feedback erfassen
- `appointments.preparation` — Terminvorbereitung mit Vorschlägen
- `calendar.categories-locations` — Terminkategorien und -orte pflegen
- `calendar.polls` — Terminumfrage erstellen
- `calendar.holidays` — Feiertage synchronisieren
- `events.checklist` — Veranstaltungs-Checkliste und Aufgaben
- `events.speakers-documents` — Redner und Dokumente zur Veranstaltung
- `events.legacy-rsvp` — Legacy-Einladungslinks
- `polls.respond` — An Umfrage teilnehmen
- `polls.manage` — Umfragen verwalten und auswerten
- `polls.availability` — Verfügbarkeit und Zeitfenster
- `platform.theme-selection` — Hell-/Dunkelmodus auswählen
- `admin.feature-flags` — Feature Flags
- `admin.action-permissions` — Aktionsberechtigungen
- `admin.bulk-audit` — Massenaktions-Audit
- `admin.data-lint` — Datenqualitätsprüfung
- `admin.configuration` — Konfigurierbare Stammdaten pflegen
- `admin.onboarding-login` — Onboarding-Folien und Login-Anpassung
- `settings.personal-tabs` — Persönliche Einstellungen
- `admin.templates-senders` — Administrative Vorlagen und Absenderdaten
- `admin.maintenance` — Wartungs- und Aufräumläufe
- `platform.notification-dispatch` — Benachrichtigungs- und Audit-Trigger
- `platform.notification-delivery-legacy-policy` — Frühere fachübergreifende Zustellrichtlinie (ersetzt)
- `cases.steps` — Vorgangsschritte und Aufgaben
- `cases.link-appointment` — Vorgang mit Termin verknüpfen
- `cases.link-letter` — Vorgang mit Brief verknüpfen
- `cases.link-decision` — Vorgang mit Entscheidung verknüpfen
- `cases.escalation` — Eskalationsvorschläge
- `cases.legacy-routes` — Legacy-Vorgangsrouten
- `casefiles.status-workflow` — Fallakten-Status und Bearbeitungsstatus
- `casefiles.links` — Fallakte verknüpfen (Dokumente, Kontakte, Themen, Notizen)
- `casefiles.document-upload` — Datei aus der Akte ablegen
- `casefiles.notes` — Fallakten-Notizen
- `parlis.ministry-topics` — Ministerien und zentrale Themen zuordnen
- `parlis.ministry-history` — Ministerien-Historie seit 1952 nachschlagen und pflegen
- `parlis.initiative-rankings` — Initiativenbilanz einer abgeschlossenen Wahlperiode anzeigen
- `parlis.proceedings` — Parlamentarische Vorgänge auswerten
- `election.analysis-navigation` — Analyse-Navigation und gespeicherte Szenarien
- `election.turnout` — Wahlbeteiligung
- `election.seat-distribution` — Sitzverteilung und Hemizykel
- `election.deputy-results` — Abgeordneten- und Kandidatenergebnisse
- `election.state-history` — Landesweite Zeitreihen
- `election.districts-import` — Wahlkreise und Gebiete importieren
- `election.representatives` — Abgeordnete und Parteiassoziationen importieren
- `election.history.mandates` — Historische Mandate pflegen
- `election.history.candidacies` — Kandidaturen und Ergebnisse pflegen
- `election.history.people` — Personenregister und Karrieren
- `election.history.state-lists` — Landeslisten verwalten
- `election.history.factions` — Historische Fraktionen
- `election.history.quality` — Wahlhistorien-Datenqualität
- `election.history.audit` — Wahlhistorien-Audit
- `election.history.assembly` — Historien-Assemblierung
- `knowledge.answer` — Frage beantworten
- `knowledge.short-answer` — Kurzantwort neben der Langantwort
- `knowledge.tags` — Themenzuordnung im Wissen
- `knowledge.sources` — Quellen und Belege
- `knowledge.attachments` — Anhänge an Wissensfragen
- `knowledge.comments-follow` — Kommentare und Folgen
- `knowledge.versions` — Snapshots und Versionen
- `knowledge.collaboration` — Kollaborative Wissensbearbeitung
- `knowledge.persons` — Wissenspersonen und Zuständigkeit
- `knowledge.management` — Wissensverwaltung
- `knowledge.law-topics` — Gesetzesthemen und Ministeriumsvorschläge
- `knowledge.legal-usage` — Aggregierte Nutzung des Rechtsbestands inklusive Suche und Normaufrufen

## Nicht nachweisbar eingebundene Funktionen (3)

- `mobile.app` — Mobile App (Expo) (ohne-einbindung)
- `drucksachen.view` — Drucksachen anzeigen (ohne-einbindung)
- `election.history.audit` — Wahlhistorien-Audit (ohne-einbindung)

## Potenziell verwaiste oder unklare Funktionen (0)

- Keine.

## Deaktivierte, veraltete und entfernte Funktionen (12)

- `platform.self-registration` — Öffentliche Selbstregistrierung (entfernt)
- `tasks.classic-view` — Klassische Aufgabenansicht (nicht mehr angeboten) (veraltet)
- `exchange.workspace` — Kontrollierter Austauschdienst (veraltet)
- `decisions.fraktion-procedures` — Fraktionsbeschluss, Mitzeichnung und fachliche Freigabe (deaktiviert)
- `fraktion.arbeitskreise` — Arbeitskreise und parlamentarische Zuständigkeiten (veraltet)
- `fraktion.fachvermerke` — Strukturierte parlamentarische Fachvermerke (veraltet)
- `fraktion.berater-werkbank` — Parlamentarische Berater-Werkbank (veraltet)
- `drucksachen.view` — Drucksachen anzeigen (entfernt)
- `events.legacy-rsvp` — Legacy-Einladungslinks (veraltet)
- `platform.notification-delivery-legacy-policy` — Frühere fachübergreifende Zustellrichtlinie (ersetzt) (entfernt)
- `cases.legacy-routes` — Legacy-Vorgangsrouten (veraltet)
- `election.history.audit` — Wahlhistorien-Audit (entfernt)

## Funktionen mit Einschränkungen oder offenen Punkten (190)

### `mywork.dashboard`

- Der Zugriffsschutz der Neu-Zähler prüft eigenes Konto und explizites Büro. Navigation und Neu-Zähler verwenden Besuchszeiten je Konto und Büro.

### `mywork.office-preparation-list`

- Die Liste zeigt nur Termine mit Briefingbedarf; bewusst briefingfreie Termine erscheinen nicht.

### `mywork.dashboard.today-priorities`

- Selbsttest und Unit-Tests prüfen fachliche Reihenfolge, Berechtigungsfilter, Verknüpfungen, Auswahl und Berliner Tagesgrenzen. Der Kartentest prüft Teilausfälle und das Aufklappen.
- Die Nachbereitungsliste ist im Büro gemeinsam bearbeitbar. Wo eine eindeutige Zuordnung oder Workflow-Verknüpfung fehlt, bleiben getrennte Handlungen erhalten.

### `mywork.tabs`

- Die Tab-Auswahl ist eine reine UI-Präferenz und hat keine eigene Geschäftsregel.

### `mywork.quick-access`

- Bestehende Browser-Favoriten haben teilweise keine Konto- oder Mandantenmetadaten. Gespeicherte Fachobjekte sind im aktuellen Mandanten nur sichtbar, wenn sie dort gelesen werden dürfen.

### `mywork.personal-sidebar`

- Die Freigabeanzeige basiert auf der Unterschriftenmappe und ist in der Abgeordnetenansicht für tatsächlich Abgeordnete verfügbar. Matrix-Ungelesenstände zählen getrennt. Das Ansehen und Freigeben im Dialog ist durch den Sidebar-Integrationstest nicht abgedeckt.

### `mywork.navigation-previews`

- Die Vorschauen stehen über die Zeilenaktionen auf Desktop und Touch zur Verfügung. Die Liste im Kalender-Popover blickt fünf Tage voraus. Der nächste Termin in Mein Tag kann auch danach liegen.
- Matrix-Hervorhebungen priorisieren den Chat für die Vorschau. Ohne ungelesenen Raum wird der zuletzt geöffnete Chat der Sitzung angezeigt.
- Die Fallakten-Vorschau berücksichtigt eigene oder zugewiesene Akten. Ohne passenden Kontakt wird ein persönlicher Kontaktfavorit verwendet.

### `notifications.inbox`

- Erzeugen, Gelesen-Markieren und Zurücksetzen laufen über die Inbox-Tabelle; die Zustellung je Fach-Trigger (Aufgaben, Termine, Nachrichten, Freigaben) sowie Push und Oberfläche prüft das Szenario nicht. Die mandantenscharfe Begrenzung von Liste, Zähler und Realtime ist eine Client-Regel und wird dort nicht geprüft. Der Schritt notification-types prüft nur die Existenz der Typen im Büro, nicht ihre Auslösung; check:notification-types prüft Seed, Client-Aufrufe und Deep-Link-Ziele statisch. Blättern, Zähler und Suche prüft der Selbsttest nur als reine Rechnung (Seitenbereich, Seitenzahl, Suchausdruck); Abfrageergebnis, Zählwert und Oberfläche prüft er nicht. Kategorieregeln, Prioritätsregeln, Prioritätsschwelle für dauerhafte Anzeige und Kategorieton prüft der Selbsttest als reine Rechnung; hörbar sind die Töne dort nicht. Die bildschirmgerechten Maße (Breite, Abstand, Position, Tastatur- und Feldausweichen, Anzahl sichtbarer Toasts) prüft der Selbsttest als reine Rechnung; die tatsächliche Darstellung auf Telefon, Tablet und Desktop ist nicht visuell geprüft. Kontraste sind aus den Farbwerten berechnet, nicht mit einem Prüfwerkzeug gemessen; Screenreader-, Fokus- und Pausenverhalten ist nicht mit Hilfstechnik oder im Browser geprüft. Dringende Sonner-Hinweise laufen über die höfliche Live-Region; die Dringlichkeit steht im Vorlesetext. Der Altbestand toast({ title, description, variant }) wird als Information (destruktiv als Fehler) ohne eigene Aktion gerendert; echte Aktionsknöpfe bietet nur notify. Die früheren Radix-Renderer-Dateien sind entfernt. Die Kontexterkennung vergleicht nur die aktuelle Adresse (Pfad, Tab, Objektkennung) mit dem Deep-Link-Ziel; ob das Objekt im sichtbaren Ausschnitt oder hinter einem Filter liegt, prüft sie nicht. Der Schutz greift für Toasts; die Benachrichtigungszentrale und andere Ansichten zeigen weiterhin die vollen Inhalte. Bildschirmfreigaben ohne Vollbild und ohne fokussierten Tab erkennt nur der manuelle Präsentationsmodus, nicht automatisch. Die Bewegung ist nur rechnerisch geprüft (Selbsttest-Grenzen); ein visueller Abgleich im Browser fand nicht statt. Die Einmalanzeige stützt sich auf Sichtbarkeit und einen 20-Sekunden-Anspruch im Browser; ein echter Mehr-Tab-, Push- und Wiederverbindungstest im Browser fand nicht statt. Push-Nachrichten tragen keine Meldungs-ID, daher gruppiert der Systemhinweis über Vorgangs- oder Typkennung. Das Aufräumen des Selbsttests entfernt seine eigene, in `data.selftest` markierte Meldung über `delete_selftest_notification`; anderen Meldungen fehlt im Client weiterhin jedes Löschrecht. Ob die Funktion im Zielsystem eingespielt ist, zeigt erst ein Lauf gegen das Backend.
- Benachrichtigungen entstehen über viele Datenbank-Trigger; die Zuordnung ist bereichsübergreifend und nicht vollständig je Trigger geprüft.
- Seed-Typen ohne aktuellen Erzeuger (z. B. appointment_created, poll_invitation, letter_approved) haben Ziele, werden aber von keinem Trigger mehr erzeugt; bei Reaktivierung bleibt das Ziel zu prüfen.

### `notifications.preferences`

- Geprüft ist die Wiedervorlage je Person in task_snoozes (genau ein Ziel, Aufräumen) sowie der Vertraulichkeitsmodus an der Übergabe an die Kanäle. user_notification_settings und die Stummschaltung je Benachrichtigungstyp werden nur über die Oberfläche gesetzt; die Wirkung von Ruhezeit und Push-Schalter prüft der Schritt delivery-policy in notification-inbox an der Datenbank. Die Gerätebindung der Push-Zustellung ist als Regel geprüft (pushDeviceBinding.test.ts, Schritt push-device-binding): Freigabe nur mit Konto und Gerätekennung, Zeile mit `device_id` und `is_active`, Reihenfolge Deaktivieren/Abmelden/Schließen, Weiterlaufen bei gescheiterter Datenbankfreigabe und folgenlose Wiederholung. Nicht geprüft: ein echter Push an ein echtes Gerät, das tatsächlicher Schließen angezeigter Meldungen im Browser, das Deaktivieren durch den Trigger in der Datenbank und das Abmelden eines FCM-/APNs-Tokens auf dem Mobilgerät. Wie der Sperrbildschirm die gekürzte Meldung tatsächlich darstellt, prüft kein Test.

### `search.global`

- Die Suche bleibt ein PostgREST-Fan-out je Entität: kein serverseitiges Ranking, keine Tippfehler-Toleranz und keine Volltextsuche über Dokument- oder Briefinhalte.
- Fehlgeschlagene Quellen werden sichtbar gemeldet und können erneut geladen werden; die übrigen Bereiche bleiben nutzbar.
- Die Suche nutzt PostgREST-Abfragen je Entität; eine vollständige Liste der durchsuchten Tabellen ist nicht zentral deklariert.
- Sprungziele sind zentral in appTargets.ts hinterlegt; neue Trefferarten und Quick-Access-Ziele müssen dort ergänzt werden.
- Kategorie- und Statusfilter gelten nur im gewählten Bereich, weil die Wertelisten je Bereich unterschiedlich sind.

### `quicknotes.manage`

- Die Eigentümerprüfung quick_note_owned ist für authenticated ausführbar und nutzt SECURITY INVOKER: Eigentümer und aktive Mitgliedschaft bleiben erforderlich, anon bleibt gesperrt. 27 isolierte Datenbankprüfungen einschließlich reproduziertem Rechtefehler bestanden am 05.12.2026; die angemeldete Live-Oberfläche wurde mangels Testsitzung nicht geprüft.
- Inhalt und Titel sind für Clients nur über save_quick_note schreibbar (Spaltenrechte); jede Inhaltsänderung erzeugt eine Versionszeile. Metadaten laufen über update_quick_note mit Revisionsvergleich.
- authenticated und anon haben kein direktes INSERT-Recht auf quick_notes; Neuanlagen laufen ausschließlich über save_quick_note (Mandant, Mitgliedschaft, Quittung). Ein direkter INSERT scheitert mit 42501 und wird im Selbsttest sowie in beiden Datenbank-Harnesses geprüft (QN-14).
- Verknüpfungen zu Aufgabe, Beschluss, Vorgang und Sitzung sowie die Jour-fixe-Vormerkung laufen als Metadaten über update_quick_note (Ausgangskorb, Revisionsvergleich, Quittung) und können Inhalt, Eigentümer, Mandant und Revision nicht ändern. Das Erzeugen von Aufgabe oder Vorgang bleibt der atomare RPC create_note_work, der Notizen mit ungesendeten Änderungen ablehnt (QN-08).
- Wiederherstellen aus dem Archiv läuft über den zentralen Schreibpfad (update_quick_note, Ausgangskorb). Wiederherstellen aus dem Papierkorb und das Ändern der Löschfrist bleiben schmale Spaltenupdates, weil update_quick_note nur Notizen außerhalb des Papierkorbs annimmt; beide filtern auf Eigentümer und Mandant und melden nur Erfolg, wenn eine Zeile geändert wurde. Endgültig löscht nur purge_quick_note_with_links (eigene Notiz im Papierkorb, Verknüpfungen bleiben).
- Versionshistorie und Schreibquittungen sind für Clients nur lesbar; schreiben darf sie ausschließlich die SECURITY-DEFINER-Funktion save_quick_note.
- Pagination ist Keyset, kein Offset: Anheften verschiebt Zeilen über Seitengrenzen, der Cursor bleibt stabil, und bis zum Neuladen kann eine Notiz auf zwei Seiten auftauchen. Filter der aktiven Liste gelten nur für die geladenen Seiten; die Volltextsuche läuft seit Auftrag 23 serverseitig über alle berechtigt sichtbaren Notizen (quicknotes.search), die Zähler aus count_quick_notes zählen alle aktiven Notizen. Archiv und Papierkorb durchsuchen und filtern serverseitig, zeigen aber nur eigene Notizen und keine Gesamtzahl; die Teilstringsuche nutzt keinen Trigramm-Index (QN-19).
- Das Szenario prüft den Lebenszyklus, nicht jede Teilen-Variante.
- Die Meldungstypen note_follow_up und quick_note_shared werden je Mandant per Migration nachgezogen und für neue Mandanten per Tenant-Trigger angelegt; der Selbsttest prüft nur den aktuellen Mandanten.
- Freigabe-Meldungen entstehen per Trigger auf quick_note_shares im Mandanten der Notiz. Erwähnungen in Vorgangs-Interaktionen meldet der Trigger auf case_item_interactions ebenfalls dort, wo der Vorgang liegt.
- Die restriktive Policy quick_notes_tenant_boundary (Migration 20261204009400) verlangt für jeden direkten Tabellenzugriff eine aktive Mitgliedschaft im Notiz-Mandanten; anon hat keine Tabellenrechte mehr. Seit Migration 20261205090000 haben authenticated und anon auch kein INSERT-Recht mehr auf quick_notes: Neuanlagen laufen ausschließlich über save_quick_note, ein direkter INSERT scheitert mit 42501 (Audit QN-14). Deep-Links „?highlight=<id>“ lösen die Zielnotiz über list_quick_notes(p_note_id) gezielt auf, auch wenn sie auf keiner geladenen Seite liegt; der Highlight-Timeout beginnt erst mit dem gerenderten Ziel, und ein fehlendes oder im Filter unsichtbares Ziel entfernt den Parameter sofort (Audit QN-10). Filterzähler aus count_quick_notes werden nach bestätigter Übertragung, Metadatenänderungen und Realtime-Ereignissen gezielt neu geholt; offline angelegte Notizen ergänzt der Client einmalig je Vorgangskette, Änderungen an bereits übertragenen Notizen wirken im Zähler erst nach dem nächsten Abgleich (Audit QN-18).
- Der lokale Ausgangskorb nimmt während der Abmelde-Sperre keine Einträge an: noteStorage.putWrite wirft LocalWritesLockedError, statt still zu verwerfen (Audit QN-24). Ein Speicherversuch in dieser Zeit erscheint deshalb als Fehler, und der Editor-Entwurf bleibt nur im offenen Dialog bzw. im localStorage-Entwurf erhalten, nicht im Ausgangskorb.
- Abmeldung und Mandantenwechsel geben die Repository-Instanzen frei: Kanal, Zeitgeber und die beiden begrenzten Caches enden, eine freigegebene Instanz liefert keinen Cache mehr und schreibt keine Offline-Kopie. Ausstehende Offline-Vorgänge bleiben im lokalen Ausgangskorb und werden von der nächsten Instanz überlagert, bis die Abmeldebereinigung sie entfernt. Grenzen: 200 bekannte Notizen, 200 Revisionsketten à 20 Sprünge, 8 Arbeitsbereiche je Query-Client; der Speicherverbrauch im Browser über lange Sitzungen ist nicht gemessen (QN-13/QN-27).
- Wachstum: Die aktive Liste lädt 50er-Seiten über list_quick_notes_page, Archiv und Papierkorb je 50er-Seiten über list_quick_notes_archive/list_quick_notes_trash; alle drei nutzen einen Keyset-Cursor. list_quick_notes bleibt ohne Limit für Einzelnotiz-Aufrufe. Filterzähler kommen aus count_quick_notes; die Filter der aktiven Liste wirken weiterhin nur auf die geladenen Seiten, Archiv- und Papierkorb-Suche/-Filter dagegen serverseitig. Die Volltextsuche (Stufe 3) ist umgesetzt, die leichte Liste sowie Stufen 0 und 1.5 stehen in docs/quick-notes/scaling.md noch aus.

### `quicknotes.search`

- Die Suche nutzt die deutsche Textsuche von PostgreSQL; Komposita und Tippfehler treffen nur über ihre Wortstämme. Eine Ähnlichkeitssuche über pg_trgm ist bewusst nicht eingebaut.
- Offline durchsucht der Client nur den lokal gespeicherten Bestand (geladene Seiten und Ausgangskorb), nicht alle Server-Notizen; die vollständige Suche braucht eine Verbindung.
- Die Trefferzahl der ersten Seite zählt lokale Ergänzungen mit; weitere Seiten liefern die reine Servertrefferzahl.
- Der Ausführungsplan des GIN-Index ist nicht auf Produktionsgröße gemessen; der Harness prüft Existenz und Korrektheit, nicht die Laufzeit.

### `quicknotes.retention`

- Die Längengrenzen liegen als CHECK mit NOT VALID an: neue und geänderte Zeilen werden geprüft, der Altbestand erst nach Sichtung der Stufe-0-Zahlen über VALIDATE CONSTRAINT. Es wird nichts still gekürzt.
- Der Papierkorb-Lauf löscht nur die Notiz samt Versionen und Quittungen. Verknüpfte Aufgaben und Entscheidungen bleiben bestehen; ihre source_id zeigt danach ins Leere und wird nicht automatisch bereinigt.
- Der pg_cron-Lauf wird nur angelegt, wenn die Erweiterung vorhanden ist. Ob er in der Produktion läuft, prüft kein automatisierter Test; der Harness ruft die Funktionen direkt auf.
- Die Längenprüfung in der Oberfläche und die CHECK-Constraints nennen dieselben Werte, sind aber nicht automatisch gegeneinander geprüft; der Harness prüft die Datenbankgrenzen, der Unit-Test die Clientwerte.
- Die Stapelgrenze von 5.000 Zeilen je Lauf ist nicht gemessen; bei sehr großem Rückstand braucht es mehrere Läufe.
- Stufe 1.5 (kleinere Quittungsnutzlast) ist bewusst offen und braucht zuerst eine Client-Änderung.

### `quicknotes.quotas`

- Eine verdrängte alte Quittung macht eine sehr späte Wiederholung nicht still doppelt: Ein Textvergleich scheitert am fortgeschrittenen Stand, ein Create am eindeutigen Schlüssel. Die Idempotenz gilt praktisch für die neuesten 1.000 Vorgänge je Notiz.
- Die Quoten sind feste Fenster, keine gleitenden Raten; an der Grenze zwischen zwei Fenstern sind kurzzeitig bis zu zwei volle Kontingente möglich.
- Die Laufzeit der Zähl- und Löschabfragen auf Produktionsgröße ist nicht gemessen; der PGlite-Harness prüft Verhalten und Grenzen, nicht die Laufzeit.
- Wartezeit und Wiederholung sind über Unit-Tests belegt, nicht in einem echten Browser mit erschöpfter Quote.

### `quicknotes.offline`

- Offline-Verhalten ist nur über Unit-Tests belegt; ein echter Browser-Offline-Test existiert nicht.
- Metadaten (Priorität, Farbe, Wiedervorlage, Anheften, Archiv, Papierkorb) werden lokal vorgemerkt und mit Vorgangskennung übertragen; Verknüpfungs-, Jour-fixe- und Besprechungspfade brauchen weiterhin eine Verbindung.
- Ein Metadatenkonflikt wird einmalig auf den neuen Revisionsstand gehoben; ein Textkonflikt bleibt eine Entscheidung des Nutzers. „Meine Fassung als Kopie sichern“ legt sie als neue Notiz an, „Serverstand laden“ verwirft die lokale Konfliktfassung erst nach ausdrücklicher Aktion. Der Vergleich zeigt nur die Texte und übernimmt nichts automatisch.
- Die lokale Kopie ist nicht verschlüsselt. Schutz entsteht aus Datensparsamkeit, Fristen (Snapshot 14 Tage, Entwurf 30 Tage) und Bereinigung bei Abmeldung bzw. über „Lokale Kopie löschen“ (siehe privacy.local-data); ein Schlüssel, der ohne Eingabe im Browserprofil liegt, wäre keine echte Vertraulichkeitsgrenze.
- Ein Berechtigungsentzug erreicht die Offline-Kopie eines bereits gespeicherten Geräts nicht; sie verschwindet dort erst durch Abmeldung, manuelle Löschung oder Fristablauf. Einen Editor-Entwurf entfernt nur eine bestätigte Löschung oder eine ausdrückliche Serverablehnung dieser Notiz (42501); ein abgelaufenes JWT, die generische Mandanten-Ablehnung, eine unvollständige Seite und ein Offline-Stand löschen keinen Entwurf.
- Ein Entzug, der nur über eine geänderte Freigabeliste eintrifft und keinen Schreib- oder Leseversuch auslöst, bleibt bis zur nächsten Serverablehnung oder zum 30-Tage-Ablauf unbemerkt.
- Wartende Schreibvorgänge laufen ohne automatische Frist ab, weil das Löschen ungesendeter Arbeit Datenverlust wäre; sie werden beim Abmelden bestätigt und verworfen.
- Die Fehlerklasse der Outbox-Diagnose ist eine heuristische Einordnung des gespeicherten Fehlertexts, keine erneute Serverdiagnose; ein unbekannter Fehler bleibt als „Unbekannt“ sichtbar.
- Die Sync-Telemetrie nutzt den lokalen, opt-in geschalteten Debug-Kanal und überträgt nichts an einen zentralen Dienst. Sie enthält keine Inhalte, Titel, IDs, Mandanten, Konten, Zeitstempel oder rohen Fehlertexte; Netzwerkfehler ohne gespeicherten Vorgang erzeugt erst der 15-Minuten-Stauhinweis.
- Eine erschöpfte Serverquote (PT429) wird nicht als Fehler gespeichert: Der Vorgang bleibt wartend und wird beim nächsten Abgleich erneut übertragen; die Wiederholung mit vorhandener Quittung verbraucht kein Kontingent.
- Offline-Verhalten ist nur über Unit-Tests belegt; ein echter Browser-Offline-Test existiert nicht.
- Die Aufbewahrungsregeln (14/30 Tage, Bereinigung nur für den abgemeldeten Benutzer) und die gezielte Entwurfsentwertung sind als Logikschritte im Szenario quick-note-lifecycle sowie in localRetention.test.ts und repository.test.ts geprüft; das vollständige Löschen in IndexedDB prüft kein automatisierter Test.

### `privacy.local-data`

- Das tatsächliche Löschen in localStorage und IndexedDB prüft kein automatisierter Test; geprüft sind Zuordnung, Auswahl, Fremdschutz, die Warnregel vor der Abmeldung und die Löschung der kleinen Schlüssel im Unit-Test.
- Ob der Warnhinweis in der Oberfläche erscheint, prüft kein automatisierter Test; geprüft ist die reine Regel planSignOutWarning (Logikschritt signout-warning) und die gemeinsame Nutzung in Desktop- und Mobilnavigation.
- Ob der Schlüssel-Dialog erscheint, das Kopieren gelingt und die Passphrase im echten Matrix-Client greift, prüft kein automatisierter Test; geprüft sind die Regeln (Logikschritt recovery-key-backup: Zustand none/unconfirmed/confirmed, Passphrase-Mindestlänge, Warnung nur ohne Bestätigung).
- Der Dialog erscheint nur, wenn der Secret Storage noch nicht eingerichtet ist. Ein bestehender Secret Storage ohne lokalen Schlüssel wird weiterhin über das Matrix-Formular eingetragen; das Speichern dort gilt als bestätigte Kopie.
- Die Bestätigung ist eine Angabe des Nutzers, keine Prüfung, ob die Kopie tatsächlich lesbar aufbewahrt wurde.
- Der Abdeckungswächter prüft den Quelltext unter src/ ohne Tests und löst Schlüssel über String-Konstanten und Template-Literale auf; Schlüssel, die eine Bibliothek selbst verwaltet (Theme, Supabase-Sitzung), sind deklariert, erscheinen aber nicht als Fundstelle. Ob ein Browser tatsächlich einen Schlüssel setzt, prüft er nicht.
- Für feste Schlüsselformen prüft der Selbsttest, dass die Form zur eigenen Regel gehört; bei Formen mit variablem Teil gilt die Zuordnung über `match` und die Fundstellen-Liste, nicht eine automatische Probe.
- Das awaited Trennen von Matrix stützt sich auf `crypto.stop()` und `stopClient()` der SDK, die synchron sind; gewartet wird auf das bestätigte Löschen des Schlüsselspeichers (`onsuccess`/`onblocked`, mit Zeitlimit). Blockiert eine offene Verbindung, meldet die Prüfung das als Problem.
- Ob der Ablauf in der Oberfläche sichtbar richtig läuft (Dialog nach dem Sync, Reihenfolge im Browser, Sitzungsende bei Fehlern), prüft kein automatisierter Test; geprüft sind Reihenfolge, Budget, Verifikation und „Sitzung endet immer“ mit injizierten Abhängigkeiten (Selbsttest-Schritt signout-sequence, Unit-Test signOutSequence.test.ts).
- Probleme beim Trennen, Löschen oder Prüfen landen im Debug-Log; die Oberfläche meldet weiterhin nur Erfolg oder Fehler der Abmeldung.
- Der echte Kanal-Handshake zwischen zwei Tabs ist nicht automatisiert geprüft; geprüft sind Meldungsformat, Peer-Alterung, Handshake, Zeitlimit, Nachholregel und Sperrflag. Ohne BroadcastChannel gibt es keine Bestätigungen, dann trägt allein der Merker die Nachbereinigung.
- Die Schreibsperre deckt die zentralen Pfade (Storage-Wrapper, Notiz-Offline-Kopie und Ausgangskorb, Tageszettel-Cache, Notiz-/Feedback-/Wahlkreis-Entwürfe, eigener Ton, Matrix-Zuordnung). Zähler-Marker für Benachrichtigungen und Navigation prüfen sie nicht; sie werden von der Nachbereinigung entfernt.
- Ein abgestürzter Tab kann nicht bestätigen; die Abmeldung wartet nur das Zeitlimit. Eine Sperre bleibt in einem nie wieder aktiven Tab bis zum Schließen bestehen.
- Der fremde Tab beendet die gemeinsame Sitzung nicht selbst und räumt nicht; er sperrt nur und übernimmt das Ergebnis des verantwortlichen Tabs. Der echte Kanal und das `storage`-Ereignis zwischen zwei Tabs sind nicht automatisiert geprüft; geprüft sind Meldungsformat, Sperrregel, Ergebnisübernahme als Regeln.
- Ohne BroadcastChannel gibt es keine Bestätigung und kein Warten: Merker und `storage`-Ereignis erreichen nur Tabs desselben Browserprofils, die nicht eingefroren sind; ein eingefrorener Tab holt die Abmeldung erst beim nächsten Sichtbarwerden nach.
- Das Aufräumen nach einem Sitzungsende hängt am `SIGNED_OUT`-Ereignis von Supabase; ein tatsächlich abgelaufenes Token oder eine serverseitig widerrufene Sitzung prüft kein automatisierter Test. Die Sitzung ist zu diesem Zeitpunkt schon weg, ein serverseitiger Sitzungsentzug lässt sich von hier aus nicht mehr auslösen.
- Die Richtlinie für ungesendete Änderungen ist als Regel geprüft (forcedSignOutPolicy.test.ts, Selbsttest-Schritt session-end-cleanup): kein Upload ohne Sitzung, Zählung vor dem Löschen, Grund und Verlust im Text, idempotente Wiederholung. Nicht geprüft ist, ob die Zählung im Browser beim echten Sitzungsende vollständig ist (etwa wenn IndexedDB beim Auslesen blockiert) – dann fehlt die Verlustmeldung, die Bereinigung läuft weiter.
- Die Meldung über zurückgebliebene Daten, verworfene ungesendete Änderungen und die Wiederholung sind als Regeln geprüft (cleanupNoticeKind, Selbsttest-Schritt signout-cleanup-notice, Unit-Tests); ob der Dialog im Browser nach der Abmeldung bzw. nach einem abgelaufenen Token erscheint und ein blockierter IndexedDB-Speicher beim zweiten Versuch frei wird, prüft kein automatisierter Test.
- Ein dauerhaft blockierter Speicher lässt sich von der App nicht lösen; die Meldung verweist dann auf das Löschen der Browserdaten für die Seite. Der Bericht lebt nur im Speicher und verschwindet beim Neuladen.
- Scheitert die Abmeldung nach der Bestätigung (etwa beim Beenden der Sitzung), gibt der abmeldende Tab Sperre und Merker wieder frei. Geprüft ist das als Regel (`shouldReleaseLocalWritesAfterSignOut`, Logikschritt multi-tab-signout) und am Sperrflag, nicht im Browser mit einem echten Fehler der Sitzung.
- Ein Abmelde-Ereignis wird nicht zurückgenommen: Haben andere Tabs bereits gesperrt, gibt ein `signout-result` mit `failed` ihre Sperre wieder frei; bleibt das Ergebnis aus, prüfen sie nach 30 s, ob die Sitzung noch lebt, und geben dann die Sperre frei.
- Die Zuordnung `matrix_owner:<matrixId>:<userId>` entsteht erst beim nächsten Laden oder Speichern der Matrix-Zugangsdaten. Matrix-Geheimnisse aus der Zeit davor bleiben liegen, bis diese Zuordnung existiert; sie werden bewusst nicht geraten, weil sie zu einer anderen Person im selben Browserprofil gehören könnten.
- Der geräteweite Rust-Crypto-Speicher wird nur gelöscht, wenn das Konto Matrix nutzt (Zuordnung vorhanden). Ein Speicher, der von einer offenen Verbindung blockiert wird, verschwindet erst, wenn der Browser die Verbindung schließt; die Bereinigung wartet nicht darauf und meldet dann eine geringere Anzahl.
- Nicht zuordenbare Altbestände (ältere Tageszettel) werden bei jeder Bereinigung mit entfernt; ein späterer Import ist nicht mehr möglich.
- Den Reset des Arbeitsspeichers prüft nur die reine Ablaufregel (sessionMemoryReset.test.ts, Selbsttest-Schritt session-memory-reset); ob nach einem echten Kontowechsel im Browser tatsächlich keine Daten des vorherigen Kontos mehr sichtbar sind, prüft kein automatisierter Test. Cache und Realtime-Kanäle werden über injizierte Schritte geprüft, nicht gegen einen laufenden Supabase-Client.
- Das Abbrechen der Synchronisation prüfen nur die Regeln (syncSessionState.test.ts, signOutSequence.test.ts, Selbsttest-Schritt abortable-sync): Signal erreicht den Flush, Gate blockiert nach Abbruch/Sperre/Kontowechsel, Status getrennt. Ob eine echte Supabase-Anfrage im Browser mit dem AbortSignal tatsächlich abgebrochen wird, prüft kein automatisierter Test.
- Die erneute Prüfung nach der Bestätigung ist als Regel geprüft (signOutRecheck.test.ts, assessSignOutRisk im Unit-Test, Selbsttest-Schritt signout-recheck); den Dialogablauf im Browser mit zwei echten Tabs prüft kein automatisierter Test. Die Lücke zwischen zweiter Prüfung und der Sperre anderer Tabs ist wenige Millisekunden groß, aber nicht null, weil der Kanal kein reines Sperr-Signal sendet.
- Die Kontoprüfung, die Sitzungs- und Vorgangsbindung sind als Regeln und am Kanal geprüft (signOutCoordination.test.ts, Selbsttest-Schritt multi-tab-signout); den echten Kanal zwischen zwei Tabs mit unterschiedlichen Konten prüft kein automatisierter Test. Der Kanal ist same-origin und signiert keine Meldungen; ein kompromittierter Tab desselben Browserprofils könnte sie fälschen.
- Das Abarbeiten der Warteschlange beim Start ist als Regel geprüft (pendingCleanup.test.ts, Selbsttest-Schritt pending-cleanup); ob der Läufer im echten Browser vor der Anmeldung läuft und ein blockierter IndexedDB-Speicher beim nächsten Start frei ist, prüft kein automatisierter Test. Ohne Sitzung lässt sich ein Push-Abo nicht mehr serverseitig freigeben; der Auftrag führt diesen Schritt nicht nach.
- Der Service-Worker-Cache (öffentliche Anwendungshülle), Sitzungscookies und der Browser-Verlauf außerhalb der App sind nicht Teil der Bereinigung.
- Der Browser-Cache der Anwendung bleibt bewusst erhalten; er enthält nur die öffentliche Hülle, keine Notizinhalte oder Matrix-Schlüssel.
- Die Abmeldung läuft nur ohne Rückfrage, wenn weder ein unbestätigter Matrix-Wiederherstellungsschlüssel noch wartende Notiz- oder Tageszetteländerungen auf dem Gerät liegen. Neue Abmeldewege müssen useSignOutGuard verwenden, sonst verschwindet der Schlüssel wieder stillschweigend.
- Ein neuer lokaler Bestand gehört zuerst ins Register: `npm run check:local-data-registry` muss grün sein, sonst scheitert die Prüfung an jedem nicht deklarierten localStorage-Schlüssel und an jeder nicht deklarierten IndexedDB-Datenbank.
- Abmeldewege dürfen die Reihenfolge nicht umgehen: erst begrenzt synchronisieren, dann zählen und warnen, dann `performSignOut` (Matrix trennen, löschen, prüfen, Sitzung immer beenden). Wer direkt `supabase.auth.signOut` aufruft, verliert lokale Bestände ohne Prüfung.
- Ein neuer lokaler Schreibpfad prüft `localWritesAllowed()` aus `localWriteLock`; sonst kann ein Tab nach der Bereinigung Daten wiederherstellen. Die Sperre wird bei einer echten neuen Anmeldung (SIGNED_IN) oder nach einer gescheiterten Abmeldung aufgehoben (`shouldReleaseLocalWritesAfterSignOut`), nicht durch Zeitablauf.
- Ein neuer Weg, der eine Sitzung beendet, gehört auf den zentralen Ablauf: bestätigte Abmeldung über `performSignOut`, jedes andere Ende über `runSessionEndCleanup` mit `reason` und `countPending`. Wer selbst nur `supabase.auth.signOut` aufruft, lässt lokale Bestände liegen und verliert ungesendete Änderungen, ohne sie zu benennen.
- Ein neuer globaler Zustand außerhalb des Query-Caches (Provider-State mit Kontobezug) muss sich mit `registerSessionStateReset` für die Abmeldung anmelden; sonst überlebt er den Kontowechsel im selben Tab.
- Ein neuer Flush meldet sich mit `registerLocalFlush` an und muss das übergebene AbortSignal beachten: vor jedem Schreibvorgang `syncWriteAllowedNow(konto, signal)` prüfen und das Signal an die Anfrage weitergeben; sonst arbeitet er nach dem Zeitlimit weiter.
- Eine neue Warnung vor der Löschung muss nach der Bestätigung sperren und den Bestand erneut zählen (`lockAndRecheck`), statt die angezeigten Zahlen zu übernehmen; neue Schreibpfade, die vor der Sperre nicht prüfen, machen die zweite Warnung wertlos.
- Neue Abmeldemeldungen tragen immer `userId`, `sessionId` und eine je Vorgang eindeutige `operationId` und prüfen am Empfangsrand `foreignSignOutDecision`, bevor irgendein Schritt läuft; `signOutMessage` darf keine Meldung ohne diese Felder annehmen, sonst ist die Kontobindung wieder optional.
- Eine Nachbereinigung darf nicht am Merker oder an einer aktiven Anmeldung hängen: Jeder Abmelde- und Sitzungsende-Weg trägt sein Konto in `local_data_cleanup_pending` ein und entfernt den Auftrag erst nach sauberer Prüfung; der Startläufer muss das aktive Konto überspringen und den Matrix-Speicher nur ohne Anmeldung löschen.

### `quicknotes.page`

- Die Seite teilt Erfassung und Liste mit dem Reiter in Meine Arbeit; ein eigener Layout-Selbsttest existiert nicht.

### `platform.auth`

- Der Unique-Index `(user_id, session_id)`, der Löschzeitpunkt und der DELETE mit dem alten Token sind als Regeln geprüft (sessionRowRemoval.test.ts, Logikschritt session-row-after-signout); die Datenbankmigration und ein echter Lauf mit zwei Geräten sind nicht automatisiert getestet. Scheitert der DELETE nach dem Sitzungsende, bleibt die Zeile bis zur 30-Tage-Bereinigung stehen.
- Altbestände ohne `session_id` lassen sich keiner laufenden Sitzung mehr zuordnen; sie verschwinden erst mit der 30-Tage-Bereinigung der Sitzungsliste, nicht beim Abmelden.
- Trägt ein Zugriffstoken keine Sitzungskennung (sehr altes Token), wird keine Zeile angelegt; die Sitzungsliste zeigt diese Anmeldung dann nicht.
- Der Login ist in den Browser-Smokes öffentlich geprüft, aber ohne echtes Testkonto nicht erfolgreich durchlaufen.

### `platform.self-registration`

- Der automatisierte Test prüft den Web-Login. Die gehostete Supabase-Einstellung wird getrennt über /auth/v1/settings geprüft.

### `mobile.app`

- Der Funktionsumfang der Mobile-App wurde nicht zeilenweise inventarisiert; die Web-Plattform ist die Referenz.
- Mobile-Bildschirme und -Aktionen sind als eigener Bereich noch nicht im Detail katalogisiert.

### `tasks.create`

- Das Szenario deckt den Standardpfad ab, nicht jede Feldkombination.

### `tasks.quick-capture`

- Der Aufwand in Minuten hat kein eigenes Datenfeld und wird als Zeile „Aufwand: N Min.“ in der Beschreibung abgelegt.
- Die Erfassung ersetzt den Posteingang-Dialog nicht; Text, Foto und Sprachnotiz laufen weiterhin dort.
- Ein Kürzel ohne Treffer bleibt als Text im Titel und wird als offener Chip markiert; eine unbekannte Kategorie verhindert das Anlegen, bis sie korrigiert ist.
- tasks.category führt weiterhin die alte Prüfliste der sieben Bestandswerte; eine mandanteneigene Kategorie außerhalb dieser Liste wird von der Datenbank abgelehnt.
- Die Personenvorschläge filtern über Namensanfänge und sind auf sechs Einträge begrenzt; Tastaturauswahl nur bei mehrdeutiger oder unaufgelöster Eingabe, sonst legt Enter direkt an.
- Bei *Paket bestimmt die Vorlage Titel, Beschreibung und Unteraufgaben; ein mitgetippter Text ersetzt nur den Titel der Hauptaufgabe. Die Minutenangabe wird bei Paketen nicht übernommen.
- Die Chips werden nach dem Lauf über die Hauptaufgaben-ID aus dem Lauf-Protokoll gesetzt; ist sie nicht auffindbar, bleibt das Paket bestehen und die Oberfläche warnt sichtbar.

### `tasks.edit`

- Ein Statuswechsel ist nur auf einen Namen aus der konfigurierbaren Liste task_statuses möglich; der Trigger enforce_task_status lehnt andere Werte ab. Der frühere Bindestrich-Wert ist migriert und wird nicht mehr geschrieben. Die technischen Namen der Kernstatus (todo, in_progress, completed, cancelled, review) sind gegen Umbenennen und Löschen geschützt, weil Spalten-Default, Client und Datenbankfunktionen sie direkt schreiben; ändern lässt sich der Anzeigename. Fehlte ein Kernstatus, stellt die Migration 20261126130000 ihn wieder her.

### `tasks.assign`

- Die positive Vertretungsübergabe läuft nur, wenn die gewählte Vertretung keine eigenen offenen Aufgaben hat; sonst prüft der Selbsttest ausschließlich die Selbstübergabe-Sperre, damit keine fremden Bälle verschoben werden.
- Die Regel, wer wem zuweisen darf, liegt teils in RLS und teils im Code; sie ist hier nicht vollständig rekonstruiert.

### `tasks.ball-owner`

- Die Zonenregel ist im Selbsttest als Logic-Step und über die Stafette-RPCs geprüft; die Anzeige in allen Listen ist nicht durchgängig geprüft.

### `tasks.deadline`

- Der Step prüft Gruppierung und Verwerfen/Rückgängig; Widget-Darstellung und der stündliche Erinnerungsversand werden nicht ausgelöst.

### `tasks.snooze`

- Der Selbsttest prüft die task_snoozes-Zeile samt Zielregel und das Aufräumen beim Archivieren; das Verschieben der Frist im Dashboard deckt nur der Unit-Test ab.
- Ob Rückstellungen fachlich als Wiedervorlage oder nur als Anzeige-Unterdrückung gelten, ist im Code nicht abschließend dokumentiert.

### `tasks.subtasks`

- Der Step prüft die Aufgaben-basierten Unteraufgaben (parent_task_id); die ältere Tabelle subtasks wird von der Oberfläche nicht gelesen.
- Die Unteraufgaben-Oberfläche wurde nicht im Browser geprüft; der Nachweis stützt sich auf Komponenten und Tabelle.

### `tasks.link-document`

- Der Selbsttest prüft die Datenbank-Verknüpfung, nicht den Upload in den Storage-Bucket.

### `tasks.recurring`

- Der Selbsttest löst den Trigger über einen Statuswechsel aus und vergleicht die Folgeffrist mit der reinen Regel; die Anzeige im Browser ist nicht geprüft.

### `tasks.archive`

- Der Selbsttest archiviert eine Aufgabe samt Wiedervorlage, prüft die Fremdarchivierungssperre und stellt sie zurück; die Archivansicht selbst ist nicht im Browser geprüft.

### `tasks.batch-select`

- Der Auswahlmodus ist reiner Oberflächenzustand ohne eigene Regeldatei und hat deshalb keinen Selbsttest.
- Die Auswahl gilt nur für die gerade sichtbaren Zeilen; ein Wechsel des Filters verwirft sie nicht, die Sammelaktion wirkt aber weiterhin nur auf die ausgewählten Aufgaben.

### `tasks.search-filter`

- Kein Selbsttest: Filter- und Sortierlogik liegen in der Ansicht; eine eigene getestete Regeldatei fehlt.
- Die Filterlogik liegt in der Ansicht; eine eigene getestete Regeldatei existiert nicht.

### `tasks.nudge`

- Der Selbsttest prüft die 24-Stunden-Sperre, die Quittung mit Verlaufseintrag und die Zugriffssperre der RPCs; der stündliche Cron-Versand, escalate_task und task_approval_sla werden nicht ausgelöst.
- Der Cron-Versand ist nicht in dieser Umgebung ausgeführt worden.

### `tasks.classic-view`

- Die klassische Ansicht ist nur aus der Auswahl genommen, nicht gelöscht; ihre Komponenten bleiben im Baum, bis über das Entfernen entschieden ist.

### `exchange.workspace`

- Der PGlite-Lauf belegt die Datenbankregeln, aber nicht JWT, RLS und Realtime gegen eine echte Supabase-Instanz.
- Die Oberfläche wurde noch nicht mit zwei echten Mandanten und einer echten Outbox durchgeklickt.
- Der Modullauf prüft Aktionen, Seeds und die Einbindung im Fraktionsarbeitsplatz; er führt die Module nicht mit echten Mandantendaten im Browser aus.
- Die aktive organisatorische Zuordnung fraktion_buero_links ist die einzige Beziehungsquelle; eine zusätzliche beidseitig bestätigte tenant_collaborations-Zeile ist nicht erforderlich.
- Zuordnungsbeginn, Zuordnungsende, Deaktivierung und erneute Zuordnung werden live geprüft; das Ende sperrt ausstehende Zustellungen.
- Die Zuordnung erzeugt keine Mitgliedschaft, kein Stimmrecht und keinen Zugriff auf interne Mandantendaten; alle lokalen Rollen-, Aktions- und Request-Kontextprüfungen bleiben.
- Bürorückmeldungen bleiben freiwillig und werden weiterhin nur mit office.exchange.respond und ausdrücklicher Antwortbeziehung veröffentlicht.
- Der Widerruf löscht keine bereits wahrgenommenen Inhalte und keine Auditzeilen.

### `automation.routine-packages`

- Der Fortschrittsdienst ist als Datenbankfunktion nachgewiesen; ein Szenario dafür existiert nicht.

### `automation.scheduler`

- Cron-Zeitpläne und Service-Role-Prüfungen wurden nicht in dieser Umgebung ausgeführt.

### `automation.webhooks`

- Secret-Prüfung ist dokumentiert; ein eigener Webhook-Test existiert nicht.

### `automation.calendar-schedule`

- Reine Hilfsfunktion; fachlich den Kalender- und Automatisierungsfunktionen zugeordnet.

### `documents.details`

- Die Detailansicht selbst (Zählwerte, Vorschau, Sprungziele) hat keinen Schritt. Geprüft sind die Verknüpfungen dahinter: Akten-Dokument, Dokument-Kontakt und die Aufgabenanlage aus einer Anmerkung.

### `documents.upload-version`

- Hochladen samt Ablage, Suche und Aktenverknüpfung ist geprüft; eine zweite Dateiversion und die Versionskennzeichnung haben keinen Schritt.

### `annotations.ocr`

- Der Schritt prüft nur die Umrechnung der OCR-Bruchteile (Pixel → Seitenanteile), das Verwerfen leerer Wörter und die Textanker. Die lokale Tesseract-Erkennung mit Worker und Sprachpaketen läuft nicht; Trefferqualität und Textauswahl bleiben offen.
- OCR-Qualität hängt vom Scan ab; ein automatisierter Qualitätstest existiert nicht.

### `annotations.export`

- Die Exportkoordinaten sind als Regel geprüft; das erzeugte PDF und seine Darstellung nicht. Die Originaldatei bleibt unverändert, weil der Export eine eigene Kopie erzeugt.

### `annotations.relocate`

- Der eindeutige Textanker ist als Regel geprüft; das Anbieten und Bestätigen einer Verschiebung nach neuer Dateiversion hat keinen Datenbankschritt.

### `letters.create`

- Der Dirty-Guard vergleicht den geladenen Stand mit einem Snapshot der Editor-Felder; Änderungen außerhalb des Editors (z. B. Revisionsfelder) lösen keine Rückfrage aus.
- Nach dem Speichern wird der gespeicherte Stand zur neuen Vergleichsbasis, sonst würde jede Schließung nachfragen.

### `letters.workflow`

- Die Statusmenge ist geschlossen (draft, review, pending_approval, approved, revision_requested, sent, archived); der CHECK-Constraint letters_status_check und der Client lehnen andere Werte ab.
- Die erlaubten Wechsel prüft der Trigger enforce_letter_status_transition gegen letter_status_transitions; Quelle ist ALLOWED_TRANSITIONS, beide werden von check:state-artifact abgeglichen. Ein direkter Sprung wie draft → sent wird abgewiesen. Neuanlagen prüft weiterhin nur die Wertemenge.
- Rückgaben laufen ausschließlich über das RPC return_letter_for_revision (SECURITY DEFINER): Es prüft Anmeldung, aktive Mandantzugehörigkeit und die Prüferzuordnung in letter_collaborators, setzt Status und Revisionsfelder in einem Schritt und benachrichtigt den Ersteller. Der Guard-Trigger guard_letter_return_transition weist direkte Statuswechsel review → draft bzw. pending_approval → revision_requested ohne das transaktionslokale Merkmal ab.
- Freigaben laufen über record_letter_approval (SECURITY DEFINER): Es verlangt eine dokumentierte Zustimmung der anmeldenden Person, sperrt Entscheidung und Brief, prüft den Mandanten und erlaubt nur pending_approval → approved. Die Versandaufgabe ist über den Teilindex tasks_letter_send_unique gegen Doppelanlage gesichert; bei bereits freigegebenem Brief liefert ein erneuter Aufruf dieselbe Aufgabe ohne neue Benachrichtigung. Der Briefbezug wird aus task_decisions.letter_id gelesen; der bisherige Beschreibungsmarker dient nur dem nachgezogenen Altbestand.

### `letters.archive`

- Die Folgeaufgabe hat genau einen Erzeuger: den Trigger trigger_letter_followup_task beim Wechsel auf sent. Die Archivfunktion erzeugt keine zweite Aufgabe, sondern liefert die bestehende ID über create_letter_archive_follow_up_task; ein Fehler dabei wird als followUpTaskError gemeldet, ohne den abgeschlossenen Versand abzubrechen. Der Client zieht die Aufgabe nur nach, wenn die Funktion keine ID liefert. Trigger und RPC verknüpfen die Aufgabe über source_type letter_followup und source_id des Briefes; der zusammengebaute Titel dient nur noch dem Altbestand und wird dabei in die Verknüpfung überführt. Die Frist folgt der gepflegten Antwortfrist letters.expected_response_date, sonst letter_templates.response_time_days, sonst 21 Tagen; es wird keine zusätzliche Frist erfunden.

### `decisions.vote`

- Geprüft ist der gemeinsame Schreibweg über den Selbsttest (beide Eintrittspunkte, Options- und Kommentarpflicht, Ersteller-Sperre, geschlossene Entscheidung). Echte E-Mail- und Matrix-Zustellung sowie Klicks in der Oberfläche sind nicht ausgeführt.
- Der parallele Test scripts/test-decision-concurrency.mjs braucht eine echte PostgreSQL-Datenbank mit allen Migrationen; in dieser Umgebung ist keine Datenbank verfügbar, daher nicht ausgeführt.

### `decisions.follow-ups`

- Geprüft ist die Folge-Logik über die Selbsttests (Terminanlage, Brieffreigabe, Wiederholung, Antwortwechsel sowie Fehlerfesthaltung, Backoff, Endstatus und manueller Neustart). Die Migrationen liefen gegen keine Datenbank; der pg_cron-Lauf, echter Mail-/Matrix-Versand und Klicks in der Oberfläche sind nicht ausgeführt.
- Der parallele Test scripts/test-decision-concurrency.mjs prüft Antwort-Trigger und Processor mit echten Verbindungen, benötigt aber eine PostgreSQL-Datenbank mit allen Migrationen; in dieser Umgebung nicht ausgeführt.

### `decisions.server-rules`

- Geprüft ist die Regel-Logik über den Selbsttest (Frist über beide Eintrittspunkte, Fristverlängerung, Optionensperre, Statusübergänge, Berechtigung). Die Migration lief gegen keine Datenbank, und Klicks in der Oberfläche sind nicht ausgeführt.

### `decisions.withdraw-vote`

- Die Zustellung der Votum-Benachrichtigung lässt sich nicht zurückholen; die Rücknahme berührt sie nicht, weil sie zum Votum gehört hat.
- Die Rücknahme sperrt seit 20261202290000 Entscheidung, Teilnahme und Aufgabe vor dem internen Effektpfad. Der parallele Test gegen eine echte PostgreSQL-Datenbank ist in dieser Umgebung nicht ausgeführt.
- Ein Votum aus der Zeit vor dem Snapshot (Migration 20261128090000) hat keinen gespeicherten Vorher-Zustand; seine Rücknahme vermerkt das im Verlauf und lässt den Ball beim Büro.
- Bereits ausgelöste Brief- oder Terminfolgen werden nicht automatisch zurückgenommen; die Rücknahme wird dann abgewiesen. Der Selbsttest prüft das mit einem Effekt-Eintrag, nicht mit echten Briefen oder Terminen.

### `decisions.change-vote`

- Die Änderung ist im Szenario über den Schritt vote-revision als eigener Prüfschritt abgedeckt (Sperre nach Folgeaktion und nach Beschluss).

### `decisions.comments`

- Geprüft sind Anlegen, Antwort, Reaktion samt Emoji-Allowlist, Entfernen, die Fünf-Minuten-Sperre samt Ablauf, der Ausschluss von Nicht-Mitgliedern sowie Ersteller-Antwort und Rückfragen über den serverseitigen Antwortweg. Das Bearbeiten eigener Kommentare und die Sichtbarkeitsgrenze für Nicht-Beteiligte haben keinen Schritt; die Oberflächenklicks selbst sind nicht ausgeführt.

### `decisions.notification-digest`

- Nicht geprüft: echter Cron-Lauf, tatsächlicher Push-Versand, parallele Flush-Läufe und eine Oberfläche für die Mandanteneinstellung. Die Einstellung ist derzeit nur über set_decision_notification_timing erreichbar. Der Ersteller erhält kein Ergebnis-Digest; Frist und Rückzug werden bewusst nicht gebündelt.

### `decisions.daily-digest`

- Nicht geprüft: echter Cron-Lauf, Push-Versand, Browserdarstellung und Ruhezeiten über das gesamte Morgenfenster.

### `decisions.inbox-hygiene`

- Nicht geprüft: Browserdarstellung, Push-Versand und das Öffnen über andere Wege als die Detailansicht.

### `decisions.notification-email`

- Offene und fehlgeschlagene Zeilen erscheinen in der Kennzahlen-Sicht notification_delivery_health und damit in der Zustellkachel des System-Puls. Nicht geprüft: echter Resend-Versand, echter Cron-Lauf und die Browserdarstellung; die Zählung im Worker (abgelehnte Rückmeldungen) hat keinen eigenen Test und setzt auf der geprüften boolean-Rückgabe der Verbuchung auf. Andere Bereiche als Entscheidungen versenden weiterhin keine E-Mail; dort zeigt die Oberfläche bewusst keinen Schalter.

### `decisions.phase-model`

- Der Selbsttest läuft nur gegen die Datenbank und ist in dieser Umgebung ohne Supabase-Instanz nicht ausgeführt. Die Phasen-Badges und das Ersteller-Menü sind nicht im Browser geprüft.

### `decisions.outcome-rules`

- Migration und Datenbank-Selbsttest sind ohne Supabase-Instanz nicht ausgeführt; die Regel- und Optionsauswahl ist nicht im Browser geprüft.

### `decisions.security-boundaries`

- Der Selbsttest läuft nur gegen die Datenbank; in dieser Umgebung ohne Supabase-Instanz ist er nicht ausgeführt. Die Storage-Policy wird über ihren Katalogeintrag geprüft, nicht mit echten Uploads; der anon-Zugriff auf den Einladungslink wird über die Ausführungsrechte, nicht über einen echten Browseraufruf geprüft. Die lesenden Matrix-Pfade sind über den Status-RPC und den Versand-Guard abgedeckt, aber nicht gegen einen echten Matrix-Server ausgeführt.

### `decisions.deadline-reminders`

- Nicht geprüft: echter Cron-Lauf, Push-Versand, Browserdarstellung und die Wirkung auf die Antwortquote. Eine während der Ruhezeit bereits abgelaufene Stufe wird nicht nachgeholt.

### `decisions.creator-deadline-warnings`

- Nicht geprüft: echter Cron-Lauf, Push-Versand, Browserdarstellung und die Wirkung auf die Antwortquote. Die erneute Warnung nach einer Fristverlängerung hängt am gemeinsamen Reset aller Friststufen in decisions.deadline-reminders. Offene Rückfragen erscheinen nur in Entscheidungen mit gesetzter Antwortfrist.

### `decisions.digest-items`

- Nicht geprüft: Browserdarstellung, echter Push-Versand und ein Cron-Lauf. Ergebnisse haben keine Person und führen nur zur Entscheidung.

### `decisions.result-summary`

- Browserdarstellung, echter Push-Versand und Cron-Lauf sind nicht geprüft.

### `decisions.comment-mentions`

- Kein Mention-Autovervollständigen im Kommentarfeld; die Erwähnung wird als Text erkannt. Echter Push-Versand ist nicht geprüft.

### `decisions.delivery-preferences`

- Echter Push-Versand, Cron-Lauf, Mobile-Zustellung und die Darstellung der Karte im Browser sind nicht geprüft.

### `decisions.notification-metrics`

- Die Abschaltquote zeigt den aktuellen Stand der Einstellungen, nicht nur Abschaltungen im Zeitraum. Die RPC verlangt eine Mitgliedschaft im gewählten Arbeitsbereich; ist sie nicht vorhanden, zeigt das Panel einen Hinweis statt Zahlen. Echte Push-/E-Mail-Zustellung, Cron-Läufe und die Browserdarstellung sind nicht ausgeführt.

### `decisions.notification-actions`

- Das Ausblenden der Erinnerung ist pro Konto und Büro im jeweiligen Browser gespeichert; ein neuer Anstupser kann wieder erscheinen.
- Geprüft sind RPC-Verhalten mit eigenen Optionen, Kommentarpflicht und Ersteller-Sperre sowie die Formatierung; echte Klicks, Scrollen und Hervorhebung im Browser sowie Push sind nicht ausgeführt.

### `decisions.attachments`

- Der Schritt prüft die Metadatenzeile, ihre Zuordnung und das Entfernen, aber keinen echten Datei-Upload oder -Download. Bucket-Policies, Vorschau und Zugriff auf die gespeicherte Datei bleiben offen.

### `decisions.remind`

- Der echte Anstups-RPC läuft über decision_nudge_selftest und wird vollständig zurückgerollt: Eintrag mit Absender und Notiz sowie die 24-Stunden-Sperre sind belegt. Ohne zweites aktives Abgeordnetenkonto oder mit einer nicht anmahnenden Rolle prüft der Aufruf nur die Abweisung.
- Die Zustellung der Anstups-Benachrichtigung an den Abgeordneten wird nicht geprüft; sie entsteht im zurückgerollten Prüfpfad.
- Offene Aufgaben und Freigaben in der Wartekachel brauchen ein zweites aktives Abgeordnetenkonto, das nicht Ersteller ist; ohne dieses Konto weist der Selbsttest nur die eingeschränkte Prüfbarkeit aus. Die Kachel selbst wurde nicht gegen ein laufendes Backend oder im Browser geprüft.
- Freigaben, Briefings, Terminanfragen, Anträge, übergebene Vorgänge und Gesprächsanfragen werden über `nudge_deputy_dashboard_item` angestupst; die Sperre von 24 Stunden gilt je Vorgang und damit für alle Mitarbeiter, nicht je Absender. Die Benachrichtigung wird an alle aktiven Abgeordneten des Büros zugestellt; eine gelesene oder beantwortete Handlung sperrt die Erinnerung nicht vorab, maßgeblich ist der Vorgangszustand in der Kachel. Briefe erscheinen nur, wenn sie einem anderen aktiven Abgeordneten zugewiesen sind; Presse, Social und Protokolle gelten als beim Abgeordneten liegend, sobald das Büro ein anderes aktives Abgeordnetenkonto hat. Briefings erscheinen nur mit bevorstehendem Termin; vergangene Termine verlangen keine Freigabe mehr, und die zugehörige Aufgabe „Briefing freigeben“ wird dann nicht zusätzlich gelistet. Terminanfragen erscheinen erst, wenn das Büro eine Empfehlung (Zusage, Absage, Vertretung) vorbereitet hat; ohne Empfehlung oder mit „Rückfrage nötig“ sind sie noch nicht entscheidungsreif und bleiben in der Kachel außen vor. Anträge zeigt die Kachel nur als eigene offene Anträge der anfragenden Person; Anträge anderer Mitarbeiter sind vertraulich und erscheinen dort nicht, auch nicht für deren Personalverantwortliche – diese bleiben in der Mitarbeiterverwaltung und in „Heute zuerst“. Vorgänge erscheinen nur, soweit die Datenbankpolitik (`user_can_access_case_item`) sie der anfragenden Person zeigt; Wiedervorlagen mit Frist nach heute warten noch, und eine offene Aufgabe desselben Vorgangs mit Ball beim Abgeordneten übernimmt den Eintrag. Gesprächsanfragen erscheinen nur als eigene offene Anfrage ohne geplanten Termin.

### `decisions.archive`

- Die Migration ist syntaktisch mit PGlite geprüft, aber nicht gegen eine echte Supabase-/PostgreSQL-Instanz angewendet. Der Szenarioschritt archive-retention-audit wurde in dieser Umgebung nicht ausgeführt.
- Die Aufbewahrung löscht bewusst keine Entscheidungen mit Voten, Beschluss, Folgeaktionen, Kommentaren, Anhängen oder Brief-, Termin- und Meetingverknüpfungen; diese bleiben unabhängig von auto_delete_after_days im Archiv.
- Der Edge-Job wird durch den externen Scheduler ausgelöst; Laufzeit, Cron-Zeitplan und Zustellung der Löschmeldung wurden hier nicht geprüft.
- Der Cron-Lauf wurde hier nicht ausgeführt; der Nachweis ist die Funktion plus Einstellungsdialog.

### `decisions.lifecycle-audit`

- Der Audit-Trigger ist mit PGlite geprüft, aber nicht gegen eine echte Supabase-Instanz ausgeführt. Die Anzeige im Security-Cockpit wurde nicht im Browser geprüft.
- Audit-Einträge sind bewusst nicht Teil der Löschkaskade; eine allgemeine Aufbewahrungs- oder Anonymisierungsroutine für audit_log_entries besteht weiterhin nicht.

### `decisions.token-security`

- Geprüft ist die Token-Logik über den Selbsttest (Ablauf, Widerruf, Neuaustellung, Sperre, Mitgliedschaft, gleicher Fehlertext) sowie der lesende Status-RPC (zentrale Zugriffsprüfung, nur Summen, service-role-only). Ein echter Mailversand, ein Matrix-Server und Klicks in der Oberfläche sind nicht ausgeführt.

### `decisions.matrix`

- Der Handler verlangt ein angemeldetes Konto oder das Matrix-Webhook-Secret und liest Entscheidungen nur über die token-geprüften RPCs. Gegen einen echten Matrix-Server ist der Ablauf nicht ausgeführt; der Selbsttest deckt Status-Lesepfad und zentrale Zugriffsprüfung ab, nicht den Matrix-Transport.

### `decisions.tenant-scope`

- Die Migrationen sind in PGlite geprüft, aber nicht gegen eine echte Supabase-/PostgreSQL-Instanz angewendet. Der Selbsttest decision_tenant_scope_selftest sowie die bestehenden Entscheidungs-Selbsttests wurden in dieser Umgebung nicht ausgeführt. Der Transport-Test prüft explizite und rückwärtskompatible Client-Kontexte, aber keine echte JWT-, RLS- oder Server-Sitzung.
- Die Oberflächenintegration ist typgeprüft; ein echter Browserlauf mit zwei Fraktionsmitgliedschaften, Mitgliedschaftsentzug, Realtime und Deep Links wurde nicht ausgeführt. Fraktionsdaten werden bewusst nicht offline gespeichert.
- Kindtabellen ohne tenant_id (Antworten, Teilnehmende, Anhänge, Kommentare, Reaktionen) können nicht direkt per tenant_id gefiltert werden. Sie werden ausschließlich über die zugehörige, tenant-geprüfte Entscheidung oder deren IDs gelesen und abonniert; für breite Dashboards wird auf den Trigger aktualisierte task_decisions-Zeile zurückgegriffen.

### `decisions.search-pagination`

- Die Migration ist syntaktisch mit PGlite geprüft, aber nicht gegen eine echte Supabase-/PostgreSQL-Instanz angewendet. Der Szenarioschritt search-cursor wurde in dieser Umgebung nicht ausgeführt.
- Die Tab-Zähler zeigen weiterhin die geladenen Seiten; für Kategorien außerhalb der ersten offenen Seite kann ein Zähler daher vor dem Nachladen unvollständig sein.

### `decisions.fraktion-procedures`

- scripts/test-fraktion-decisions.mjs lief in PGlite, lädt zusätzlich die vorhandenen Schreibpfade 20261202010000 und 20261202040000 und antwortet über respond_to_decision. Er deckt Rollenrechte, Fassungsschutz, Teilnehmende, politische und administrative Antworten, die Profil-/Fassungsprojektion, alternative Schreibpfade und zwei getrennte Konten ab: parlamentarische Beratung erstellt, der aus der Büro-Zuordnung abgeleitete Abgeordnete liest und antwortet mit Ja, Nein und Enthaltung. Der Lauf ersetzt aber keine echte Supabase-/PostgreSQL-Instanz, keine realen JWT-Sitzungen, keinen Browserlauf und keine Sicherheitsabnahme.
- Politische Beschlüsse verlangen zusätzlich zur Aktion fraktion.decisions.vote die Rolle fraktionsmitglied oder die abgeleitete Rolle abgeordneter; Mitzeichnung nutzt cosign, fachliche Freigabe nutzt approve. Bestehende Mandanten erhalten die Rolle abgeordneter in den Entscheidungsaktionen erst durch 20261205130000; Echte Matrix-/E-Mail-Zustellung und ein vollständiger Browserlauf mit mehreren Fraktionskontexten sind nicht abgenommen.
- Freischaltsperre und Default Deny sind aktiv. Die Oberfläche lädt Fraktionsdaten nur online und nur bei read=true; Sicherheitsabnahme und Fraktions-Folgeaktionen stehen aus.
- Vor Freischaltung die Sicherheitsabnahme in docs/fraktion-decisions.md vollständig nachweisen.
- JWT-Isolation, Fassungsschutz, Stimmen und Folgeaktionen in einer echten isolierten Datenbank mit den späteren Migrationen ausführen.
- Produktive Fraktionsoberfläche und mandantenbezogene Identitätsprojektionen abnehmen.

### `fraktion.arbeitskreise`

- Der PGlite-Test belegt die Datenbankregeln, nicht JWT, RLS und Realtime gegen eine echte Supabase-Instanz.
- Die eingebundenen Ansichten für Aufgaben, Gesetzgebung und Wissen wurden nicht mit echten Fraktionsdaten im Browser durchgeklickt.
- PARLIS-Vorgänge und Gesetzesvorhaben sind zentrale Bestände; der Arbeitskreis speichert nur den Verweis, keine Kopie.
- Die Aufgaben-Stafette wird über die bestehenden Aufgabenfelder gelesen; der Arbeitskreis legt keine zweite Aufgabenlogik an.
- Arbeitskreise sind eigene Fraktionsstrukturen und erzeugen keine zusätzlichen Mandanten oder Bürorechte.
- Themenzuordnungen sind arbeitskreisintern; sie verknüpfen keine Bürothemen und leiten daraus keine Lesezugriffe ab.
- Eine Verknüpfung ist nur zulässig, wenn die handelnde Person das Ziel bereits lesen darf; die Übersicht filtert nicht mehr lesbare Ziele erneut.
- Persönliche Wiedervorlagen werden ausschließlich der eigenen Person geliefert; Fristen gehören dem Arbeitskreis.
- Jede schreibende Aktion prüft aktive Fraktionsmitgliedschaft, explizite action_permissions-Regel und den x-tenant-id-Kontext.

### `fraktion.startseite`

- Die Startseite löst keine Schreibaktionen aus; Antworten, Fristen und Wiedervorlagen werden in den verlinkten Arbeitsbereichen bearbeitet.
- Sie wurde nicht mit echten Mandantendaten im Browser geprüft.
- Beschlüsse und Mitzeichnungen werden über das bestehende Beschlussregister geladen; die Startseite dupliziert keine Entscheidungslogik.
- Rollenlayout und Reichweite (alle/eigene) liegen als reine Regeln in startseiteModel.ts und sind durch das Szenario fraktion-startseite abgedeckt.
- Keine zweite Dashboard-Engine: die Startseite verwendet get_decision_page, get_fraktion_decision_versions, fraktion_berater_overview und fraktion_arbeitskreis_overview.
- Keine Überwachung interner Büroaktivitäten: es werden ausschließlich Fraktionsvorgänge, Beschlüsse und Arbeitskreisbezüge ausgewertet.
- Persönliche Wiedervorlagen bleiben personenbezogen; die Fraktion sieht sie nicht als Teamliste.

### `fraktion.fachvermerke`

- Der PGlite-Test belegt die Datenbankregeln, nicht JWT, RLS und Realtime gegen eine echte Supabase-Instanz.
- Die Oberfläche für Fraktion und Büro wurde nicht mit echten Mandantendaten im Browser durchgeklickt.
- Die Übernahme dokumentiert die Herkunft als Datensatz; sie fügt keinen Zitatblock in den Zielinhalt ein.
- Normkommentare verweisen auf Rechtsvorschrift und Norm; die Textpflege der Normen bleibt im bestehenden Rechtsbestand.
- Fachvermerke sind keine zweite Wissensablage: Quellen verweisen auf bestehende Normen, Dossiers, Wissen, Entscheidungen und Aufgaben.
- Fassungen sind unveränderlich; jede Korrektur erzeugt eine neue Fassung und setzt die Freigabe zurück.
- Die eigene Fassung kann nicht selbst geprüft werden; Freigaben sind an Fassung und Empfängerbüro gebunden und widerrufbar.
- Eine Übernahme ist nur aus einer aktiven Freigabe möglich und speichert die Herkunft als unveränderlichen Snapshot.
- Es gibt keinen direkten Tabellenzugriff; alle Lese- und Schreibpfade prüfen Fraktions- oder Büromitgliedschaft, action_permissions und den x-tenant-id-Kontext.

### `fraktion.berater-werkbank`

- Der PGlite-Test belegt die Datenbank- und Vertragsregeln, nicht JWT, RLS und Realtime gegen eine echte Supabase-Instanz.
- Die echte Zustellung an mehrere Büros über den Austauschdienst wurde im PGlite-Test durch den vorhandenen Vertragspunkt ersetzt; ein echter Zwei-Mandanten-Versand steht aus.
- Die eingebettete Gesetzes-, Dossier- und Entscheidungsansicht wurde nicht mit echten Fraktionsdaten im Browser durchgeklickt.
- Die produktive Fraktionsfreigabe bleibt gesperrt.
- Positionen, Talking Points, Norm-Notizen, Markierungen, Fachvermerke, Suche und Entscheidungsergebnisse werden wiederverwendet und nicht in der Werkbank dupliziert.
- Jede Runde ist unveränderlich an Fassungs-ID, Version und Inhalt gebunden; die Verknüpfung prüft die exakte Übereinstimmung mit der privaten Verfahrensfassung.
- Fachliche Freigaben sind administrativ, Mitzeichnung und Beschluss politisch; ein politischer Beschluss setzt eine angenommene fachliche Freigabe derselben Fassung voraus.
- Eine laufende Runde sperrt den Arbeitsstand; eine abgelehnte Runde eröffnet die Überarbeitung mit neuer Fassung und neuer Runde, ein angenommener politischer Beschluss schließt den Vorgang.
- Interne Entwürfe und veröffentlichte Pakete sind getrennt; die Werkbankprojektion enthält keinen Pakettext, und der Veröffentlichungstext wird nie automatisch aus dem Entwurf übernommen.
- Veröffentlicht wird nur das festgestellte Ergebnis der letzten politischen Runde, an bis zu 20 ausdrücklich ausgewählte Büros, über den bestehenden Austauschdienst.

### `redaktion.planner`

- Der Selbsttest prüft die Sichtbarkeit der Löschaktion als Regel. Bestätigungsdialog und Datenbank-Löschrichtlinie werden dabei nicht ausgeführt.
- Der Selbsttest prüft Anlegen von Thema und Beitrag, Kanalzuordnung und Kanalvariante über die echten Tabellen; Kalenderansicht, Board-Bedienung und Echtzeit-Aktualisierung werden nicht über die Oberfläche geprüft.
- Der Ladezustand mit Fehlermeldung und Wiederholen ist als reine Regel im Szenario Geschäftsregeln abgesichert; die Darstellung im Browser prüft kein Test.
- Statusbezeichnungen, Farben und das Datenbankpaar aus workflow_status und approval_state kommen aus src/features/redaktion/status.ts; ein Test der Darstellung im Browser fehlt.
- Dass Bearbeiten als Seitenpanel öffnet, ist als reine Regel (Öffnen nur für den gewählten, noch geladenen Beitrag) im Szenario Geschäftsregeln abgesichert; Fokusführung, Breite und Aktionsleiste im Browser prüft kein Test.
- Der URL-Zustand der Filter ist als reine Regel abgesichert (auch das Zurücksetzen und das Verwerfen ungültiger Werte); dass die Adresszeile beim Tippen im Browser mitläuft, prüft kein Test.
- Dass Anlegen und Notiz im Kalender nie hinter Hover liegen, mindestens 44 px hoch sind und Karten per Enter/Leertaste öffnen, ist als reine Regel (plannerA11y) im Szenario Geschäftsregeln abgesichert; die tatsächliche Darstellung, Fokusführung und Bedienung auf Touchgeräten prüft kein Browsertest.

### `redaktion.approval`

- Einreichen, Freigeben, Änderungswunsch mit Folgeaufgabe und das automatische Wiederöffnen nach geänderter Kanaltext-Zeile laufen im Selbsttest über die echten Trigger und RPCs samt Protokoll. Freie Kommentare ohne Änderungswunsch, Emoji-Reaktionen, die Push-Zustellung der Meldungen sowie Matrix-Chat und externe Veröffentlichung prüft das Szenario nicht. Den Fallback ohne hinterlegte verantwortliche Person (Aufgabe an die anlegende Person) prüft das Szenario nicht; es setzt von Anfang an eine verantwortliche Person und belegt die Auflösung über profiles.id zur Login-ID.
- Dass Abgeordnete den Reiter Redaktion in ihrer Ansicht sehen, prüft das Szenario Geschäftsregeln als reine Navigationsregel; ein Browsertest der Abgeordnetenansicht fehlt.
- Der Editor schreibt Freigabe und Board-Status nur noch gemeinsam über den gewählten Status. Eine Ablehnung ohne Änderungswunsch ist nicht mehr direkt wählbar; das Szenario prüft weiterhin den Weg über request_social_post_changes.
- Der Freigabeverlauf ist nur lesbar und wird beim Öffnen des Reiters sowie nach Kommentar und Änderungswunsch neu geladen; eine Echtzeit-Aktualisierung des Protokolls ist nicht abonniert. Die Anzeige selbst prüft kein Browsertest.

### `redaktion.themenspeicher`

- Das Szenario legt ein Thema im Themenspeicher an und verwendet es für den Beitrag. Hashtag-Sets und der Transfer-Dialog werden nicht geprüft.

### `redaktion.calendar-reminders`

- Anlegen und Notiz stehen im Kalender immer sichtbar und mindestens 44 px groß; die Bedienung auf Touchgeräten, die Tastaturführung und der Versand der Erinnerungen werden nicht über die Oberfläche geprüft.

### `chat.messages`

- Der Matrix-Zugangstoken liegt in `matrix_credentials`; ein schreibender Selbsttest würde echte Zugangsdaten überschreiben, deshalb prüft `own-matrix-token-only` nur die Lesetrennung, die Mitgliedschaft der gelesenen Büros und das Fehlen der alten Profilspalte.
- Ein büroweiter Lesezugriff auf fremde Zugangsdaten ist nicht per Testkonto geprüft, weil dafür zwei Konten im selben Büro nötig sind.
- Die Lesesperre für Ausgeschiedene (RLS mit `get_user_tenant_ids`) ist nicht mit einem echten ausgeschiedenen Konto geprüft; der Selbsttest prüft nur, dass jede gelesene Zeile in einem aktiven Büro liegt.
- Die Sperrung beim Ausscheiden ist als Regel geprüft (Selbsttest-Schritt matrix-offboarding-revocation, Unit-Test); ein echter Homeserver-Aufruf mit einem Access-Token läuft nicht automatisiert.
- Der Scheduler-Lauf für `matrix_revocation_outbox` startet nur, wenn `app.settings.supabase_url` und `app.settings.matrix_revocation_secret` gesetzt sind; ohne diese Einstellungen bleiben Anforderungen offen, bis der Lauf manuell mit Service-Role angestoßen wird. Ein Wiederholungslauf gegen einen echten, zeitweise nicht erreichbaren Homeserver ist nicht getestet.
- Der Altbestand (`legacy_exposed`) ist als Markierung und Regel geprüft (Logikschritt legacy-matrix-token-revocation); der Widerruf läuft nur auf Anforderung eines Plattform-Admins, nicht zeitgesteuert, und ein bereits kopierter Token bleibt bis zu dieser Abmeldung gültig.
- Ob ein belasteter Token tatsächlich abgerufen wurde, lässt sich nicht feststellen; die Markierung unterstellt die nicht ausschließbare Offenlegung für alle vor der Trennung gespeicherten Tokens.
- Die Sicherungsprüfung belegt den Serverzustand (Secret Storage, lesbare Geheimnisse, vertrauenswürdige Schlüsselsicherung), nicht den Aufbewahrungsort der Kopie: Ob der Nutzer den Schlüssel wirklich sicher abgelegt hat, bleibt seine Angabe.
- Ein echter Wiederherstellungstest auf einem zweiten Gerät läuft nicht automatisiert; geprüft sind die Regeln mit erfundenen CryptoApi-Antworten (Selbsttest-Schritt recovery-key-backup-verification, Unit-Test).
- Die serverseitige Entwertung beim Abmelden ist als Zeitlimit-, Erfolgs- und Fehlerregel geprüft (Selbsttest-Schritt matrix-server-revocation, matrixServerRevocation.test.ts); der echte Aufruf von revoke-matrix-session gegen einen Homeserver ist nicht automatisiert getestet. Ohne erreichbaren Homeserver bleibt die Zugangszeile liegen und der Schritt im Abmeldebericht offen.

### `chat.matrix-bot`

- Der Bot-Handler ist JWT-geschützt, aber der fachliche Befehlsraum ist nicht dokumentiert.

### `contacts.detail`

- Gerendert wird das Detail-Sheet nicht; geprüft werden die gesicherte Kontaktlesung und die verknüpften Datenpfade (Aktivitäten, Briefingwissen, Förderungen).

### `contacts.archive`

- Der Selbsttest prüft Status, Listenausschluss, Zähler und Wiederherstellung; das Bestätigungsdialogfeld selbst wird nicht gerendert.
- Archiv ist keine Löschung: DSGVO-Löschanfragen laufen unverändert über gdpr_requests.

### `contacts.list-search`

- Telefonnummern werden als Teilzeichenkette der gespeicherten Schreibweise gefunden; Vorwahl, Leerzeichen und Trennzeichen werden nicht normalisiert.
- Personen und Organisationen sind getrennte Tabs; ein Typfilter innerhalb eines Tabs entfällt, weil er dem Typ des Tabs widersprach.
- Die Kategorie-Chips zählen weiterhin nur die geladenen Zeilen, nicht den gesamten Bestand.
- Die Liste selbst wird im Selbsttest nicht gerendert; geprüft wird die reine Filterregel.

### `contacts.import`

- CSV-Text (Komma und Semikolon) und VCF-Text werden eingelesen, Spalten automatisch zugeordnet und Zeilen samt Namen, E-Mail-Prüfung und Verteiler-Spalte zu Kontaktwerten verarbeitet; eine daraus gebaute Zeile wird gespeichert und über denselben Verteilerpfad wie die Oberfläche zugeordnet.
- Der Datei-Dialog selbst, das Excel-/ODS-Einlesen und die Duplikatdialoge der Oberfläche laufen nicht im Selbsttest.
- Beispielkontakte werden nicht mehr automatisch eingefügt; die Datenbankfunktion insert_sample_contacts ist im Client nicht mehr angebunden.

### `contacts.duplicates`

- Der Trigramm-Scan wird mit zwei eigens angelegten Kontakten geprüft; die Trefferqualität für den Bestand bleibt ungemessen.
- Die Administrationsliste zeigt höchstens 200 Paare; bei gleicher Punktzahl entscheidet die Zeilenreihenfolge. Der Selbsttest fragt sein Paar deshalb kontaktbezogen ab (find_contact_duplicates_trgm mit _contact_id).
- Die Trefferheuristik ist nicht qualitätsgetestet; falsche Paare sind möglich.

### `contacts.distribution-lists`

- Geprüft werden Anlegen, Mitglieder, Duplikatsperre und Löschen; die Umwandlung im Stakeholder-Dialog nutzt denselben Schreibpfad, wird aber nicht gerendert.

### `contacts.stakeholders`

- Geprüft werden Stakeholder-Organisation, Personenzuordnung, Verteilerbildung sowie ein Kartenflag mit Flag-Typ und Koordinaten (anlegen, lesen, löschen); Kartenebenen (map_layers) und Flag-Themen (map_flag_topics) bleiben ausgeklammert.
- Die Trefferheuristik der Netzwerkansicht ist nicht qualitätsgetestet; geprüft wird die Datenbasis, nicht die Darstellung.

### `contacts.tags-topics`

- Das frühere Tag-Feld bleibt als historischer Bestand in contacts.tags erhalten.
- Geprüft wird contact_topics samt Zählung; die Themenauswahl im Dialog wird nicht gerendert.
- Die Zuordnung über die Oberfläche (TopicPicker) wird nur mittelbar über denselben contact_topics-Schreibpfad geprüft.

### `contacts.privacy`

- Rechtsgrundlage, Prüffrist und Fälligkeit werden als Regel und über den Datenbank-Trigger geprüft; eine konfigurierte Feldmaskierung (field_permissions) verändert der Selbsttest nicht.
- Löschanfragen werden angelegt und die Eigenfreigabe per Update und approve_gdpr_delete abgewiesen; der eigene ausstehende Antrag wird anschließend zurückgezogen (Löschrecht nur für eigene, ausstehende Zeilen). Die positive Freigabe durch eine zweite berechtigte Person verlangt deren persönliche Anmeldung und wird im Selbsttest nur als Regel geprüft.

### `contacts.bulk`

- Die Rücknahme verlangt Büroleitung oder Abgeordneten-Mandat; als Mitglied wird nur die Abweisung geprüft.

### `contacts.activities`

- Geprüft werden die Datenbank-Trigger für Anlegen, Bearbeiten und Anrufprotokolle; die Quick-Capture-Oberflächen werden nicht gerendert.

### `contacts.briefing-memory`

- Die Leserechte folgen der Profil-Mandantenzuordnung; bei mehreren Büros kann die Sichtbarkeit eingeschränkt sein.

### `contacts.fundings`

- Geprüft werden Förderung und Beteiligung samt eindeutiger Zuordnung; Budgetbezüge (expense_budgets) bleiben unberührt.

### `employees.meetings`

- Freigabe, Bestätigung, Wiedereröffnung und Einspruch prüft nur `selftest_employee_protocol`: Der Aufruf führt die echten RPCs aus und rollt alle Schreibzugriffe zurück, weil `guard_employee_protocol` ein Gespräch mit Auditzeilen absichtlich unlöschbar macht. Ein dauerhaft freigegebenes Gespräch hinterlässt der Selbsttest deshalb nicht.
- Das Szenario führt Mitarbeitende Person und Gesprächsleitung im selben Konto; die Rollentrennung deckt access-boundaries ab.

### `employees.protocol`

- Ein dauerhaft freigegebenes Gespräch bleibt absichtlich unlöschbar; `selftest_employee_protocol` prüft den positiven Pfad deshalb nur mit vollständigem Rollback. Nicht geprüft: die Zustellung der Freigabe-Benachrichtigung und Wirkungen nach dem Aufräumen.
- Der Konfliktvergleich zeigt Protokoll, Vorbereitung und private Notizen als JSON; er ist kein feldweises Diff. Die lokale Kopie wird als JSON-Datei gespeichert, nicht als neues Gesprächsprotokoll.
- Freigabe und Bestätigung sind nur im zurückgerollten Prüfpfad ausgeführt; einen persistenten Freigabelauf gibt es im Selbsttest bewusst nicht.

### `employees.action-tasks`

- Die Aufgabe entsteht im Selbsttest nur innerhalb des zurückgerollten Freigabepfads; ein persistierter Aufgabenlauf wird nicht erzeugt.

### `employees.preparation`

- Cron-Versand wurde nicht ausgeführt.

### `employees.wellbeing`

- Schwellenwerte liegen im reinen Modul; teamweite Auswertungen sind ausdrücklich ausgeschlossen.
- Kein Test für die Datenbankpolitik der Wohlbefindensdaten vorhanden.

### `employees.requests`

- Anfrage und offener Status sind geprüft; das Annehmen oder Ablehnen einer Anfrage durch die Gesprächsleitung hat keinen eigenen Schritt.

### `employees.export-stats`

- Kein Selbsttest: die PDF-Erzeugung des Gesprächs und die Jahresstatistik haben keinen Schritt; geprüft wird nur das Gespräch selbst.

### `timetracking.entries`

- Arbeitszeitregeln sind als reine Funktionen vorhanden, aber ohne dedizierten Test für arbzg.ts.

### `timetracking.vacation`

- Tageszählung App/SQL über das gemeinsame Fixture abgesichert (`npm run test:vacation-balance:db`); der DB-Test prüft zusätzlich zwei Mandanten mit unterschiedlichen Feiertagen.
- `leave_requests` trägt keine `tenant_id`: Die Zählung wählt zwar die Feiertage des übergebenen Mandanten, zählt aber weiterhin alle Urlaubsanträge der Person.

### `meetings.zombie-points`

- Für zombiePoints.ts ist keine Testdatei vorhanden.

### `drucksachen.view`

- Eine eigene Drucksachen-Tabelle existiert in den generierten Typen nicht; die Anzeige arbeitet auf Dokumenten.
- Drucksachen-/Protokoll-UI am 2026-12-04 entfernt, weil nie eingebunden; Parser für Protokoll-JSON verbleibt für Import und Selbsttests.
- Fachlicher Umfang der Drucksachenansicht ist unklar; nur die Ansicht ist nachgewiesen.

### `topics.manage`

- knowledge_question_topics hat nur eine Lesepolicy; Clients können Wissensfragen noch nicht selbst mit Themen verknüpfen, das Szenario prüft Lesbarkeit und die Abweisung des direkten Inserts.
- merge_topics und Änderungen an topic_module_settings setzen eine Büroleitung voraus; als Mitglied prüft das Szenario die Abweisung.

### `topics.convert-catalog`

- Der Erfolgspfad (Katalogziel anlegen, Zuständigkeiten umhängen, topic_catalog_links schreiben, Quelle deaktivieren, Wiederholung und Zusammenführen) läuft über topic_catalog_conversion_selftest und wird vollständig zurückgerollt, damit keine Stammdaten zurückbleiben.
- Ohne Leitungsrolle prüft der Schritt nur die Abweisung; die Bedienung des Konvertierungsdialogs wird nicht über die Oberfläche geprüft.
- Der Nachweis, dass eine zweite Primary-Person mitwandert, braucht ein zweites aktives Büromitglied. Fehlt es, meldet der Server-Selbsttest den Modus checked_without_second_member mit unverified second_primary_moved; die Anforderung „andere Primaries bleiben erhalten“ ist dann nur für unabhängige Zuständigkeiten belegt.

### `topics.ministry-cloud`

- Der Selbsttest legt ein Testbüro an und rollt es zurück; die Anzeige der Themen in der Administration wird dabei nicht über die Oberfläche geprüft.
- Der Erfolgsdialog des Anlage-Wizards zählt die Standarddaten nur; ob sie fachlich passen, prüft er nicht.

### `integration.calendar-sync`

- Ein echter Sync gegen einen externen Anbieter ist nicht ausgeführt worden; nur Code und Contract-Tests liegen vor.

### `integration.email`

- Ein echter Mailversand ist in dieser Umgebung nicht geprüft; Zustellbarkeit und Bounce-Verhalten sind offen.
- Zentrale Vorlagenpflege und Versand sind über mehrere Funktionen verteilt; eine vollständige Liste der Absender liegt nicht zentral vor.

### `integration.push`

- Ein echter Web-Push, Expo-Versand und Receipt-Abruf ist in dieser Umgebung nicht ausgeführt; der Selbsttest prüft Enqueue, Status, Backoff und Receipt-Verbuchung in der Datenbank.
- Der Altpfad ohne delivery_id bleibt für direkte Aufrufe bestehen; der reguläre Weg ist die Outbox.

### `integration.ai-suggestions`

- Der Vorschlag erzeugt keine Datenbankeinträge; die Übernahme bleibt eine bewusste Benutzeraktion.
- Kein Test für Prompt-Grenzen oder Ratenbegrenzung vorhanden.

### `integration.edge-contract-tests`

- Die Contract-Tests wurden hier nicht ausgeführt; der Nachweis ist die Datei.

### `calendar.private-appointments`

- Der Selbsttest prüft die Mandantengrenze. Er beobachtet die Darstellung unter zwei verschiedenen Konten nicht.

### `calendar.edit-move`

- Geprüft sind die Verschieberegel für Erinnerungen und das Lesen von Änderungshinweisen. Ein echter Termin wird nicht verschoben; die Hinweise entstehen im Client und nicht über einen Datenbanktrigger.

### `calendar.guests`

- Geprüft sind Gästeabgleich und RSVP-Regeln bei Einladungen sowie die Gästezeilen aus einer Terminabstimmung. default_appointment_guests und das nachträgliche Entfernen eines Gastes haben keinen Schritt.

### `appointments.requests`

- Ein direkter Statuswechsel wird durch einen Trigger blockiert; der Negativpfad ist im Szenario geprüft.

### `appointments.debrief`

- Die Messung liegt als Zähler-JSON in user_preferences (pro Nutzer und Tenant) und hat keine Auswertungsoberfläche; per RLS sind nur die eigenen Zähler sichtbar, eine Gesamtauswertung braucht SQL mit Service-Rolle.
- Ein Vorschlag zählt einmal pro Termin als erschienen, auch wenn mehrere Trigger (Diktat-Ende, Stopp, Weiter) denselben Vorschlag melden; erneutes Diktat zum selben Termin erhöht shown nicht.
- shown zählt auch ohne gesendete Rückmeldung; die Trefferquote ist gegen shown zu rechnen, nicht gegen die Summe der Ausgänge. Abgebrochene Sitzungen bleiben als wirkungslos stehen.
- Die Erhöhung läuft clientseitig und um 500 ms entprellt; ein sofort geschlossener Tab kann die letzte Erhöhung verlieren. Der Zähler wird nie vom Gesprächsinhalt abgeleitet, sondern nur aus Vorschlag und gesendeter Zusage.
- Externe Termine haben keinen Terminbezug im Kalender; dort bleibt die Übernahme aus der Textauswahl als Aufgabe, ein Kontaktgedächtnis-Eintrag entsteht nur für Termine mit Kalenderbezug.

### `appointments.preparation`

- Vorbereitungsstruktur, Checkliste und Notizen sind vollständig geprüft. Vorlagen, Themenverknüpfung und vorbereitete Dokumente haben keinen Schritt.

### `daily.briefing`

- Frühere Tage sind schreibgeschützt; abgeschlossen werden kann nur der aktuelle Tag.
- Wochentag-Vorlage, Wochenplan und wiederkehrende Punkte werden als eine Startentscheidung einmal pro Tag getroffen: Vorlage und Wochenplan kommen nur in noch unbegonnene Zettel und auch nach späterem Leeren nicht nachträglich; Routinen höchstens einmal, auch auf einem bereits begonnenen Zettel. Die Entscheidung wird auch dann festgehalten, wenn nichts eingefügt wurde. Manuell gewählte Vorlagen ersetzen sie für den Tag. Fehlende Wochenplan-Zeilen eines bereits begonnenen Zettels zeigt der Zettel mit Anzahl und manueller Übernahme an, statt sie stillschweigend zu übergehen.
- Ausschuss wird nur an der Kategorie des heutigen Kalendertermins erkannt, nicht am freien Titel; die Vorlagenentscheidung wartet auf diese Tagesdaten; dafür werden nur die heutigen Terminarten geladen, nicht die vollständigen Kalenderdaten und bleibt ohne Kalender bei der Wochentag-Zuordnung. Ein Ausschuss-Vortag ohne heutigen Termin wählt keine Ausschuss-Vorlage.
- Aufgabe, Notiz und Entscheidung belegen die Zuordnung nur vor; mehrdeutige Namen und unbekannte Fälligkeiten bleiben Text und werden in der Zuordnung geklärt. @Fr/@12.12. schieben eine Zeile nur auf künftige, nicht abgeschlossene Tage (frühere Tage bleiben Nachweis, ein zweites Schieben ändert nichts); 14:30 hängt sie als Terminzeile an den heutigen Zettel, ohne sie zu entscheiden; @Name erscheint auf dem Zettel der Person als zugewiesene Aufgabe.
- Die Zusammenführung arbeitet auf Zeilen-IDs: Bearbeiten zwei Geräte dieselbe Zeile unterschiedlich, bleiben beide Fassungen sichtbar, statt automatisch eine zu verwerfen; ein solcher Widerspruch wird nicht stillschweigend aufgelöst. Nach einem Offline-Neustart steht dafür die persistierte Basisrevision samt Ausgangsstand zur Verfügung; ohne bekannte Grundlage wird bewusst ein Serverkonflikt erzwungen, statt auf einer frisch geladenen Revision zu schreiben. Trennlinien tragen keine `data-line-id` und werden über ihren Inhalt identifiziert; eine beidseitig unterschiedlich geänderte Trennlinie bleibt deshalb als zweite Linie sichtbar.
- Tageszettel-Zeilen ohne Mandant (Benutzer ohne Profil und ohne Mitgliedschaft) bleiben nach der Migration unverändert bestehen, sind über die RLS aber für niemanden mehr lesbar; sie werden nicht automatisch gelöscht.
- Die Tastatur-Triage ist durch Komponententests abgesichert; eine visuelle Prüfung im Browser mit echten Mandantendaten steht aus.
- Die Volltextsuche durchsucht nur den gespeicherten Klartext des eigenen Kontos im gewählten Mandanten; ungespeicherte lokale Änderungen erscheinen erst nach dem Speichern. Gesucht werden Teilwörter, alle Suchwörter müssen in derselben Zeile vorkommen.
- Der Status einer gefundenen Zeile folgt der Zuordnung vor dem Häkchen: Eine Zeile mit Notiz-, Aufgaben-, Entscheidungs-, Wiedervorlagen- oder Archivziel erscheint als zugewiesen, Wiedervorlage oder archiviert, auch wenn sie zugleich abgehakt ist. „Erledigt“ meint ein Häkchen ohne Zuordnung.
- Status- und Entitätsfilter gelten je Zeile; weil sie im Dokument stehen, wendet der Client sie auf die geladenen Tage an und lädt bei vielen ausgeblendeten Tagen bis zu vier Datenseiten nach. Der Sprung zur Zeile lädt den Treffer-Tag bei Bedarf einzeln nach und markiert die Zeile nur kurz.
- Der Tagesabschluss ordnet Zuordnungsentwürfe den Gruppen Fristen/Zusagen/Aufgaben zu; die Bestätigung für Vortagspunkte wird im Browser gesetzt, der Selbsttest prüft die Regel dahinter. Übernommene Vortagspunkte werden zu heutigen Zeilen und müssen dort erneut zugeordnet werden.
- Offene Vortagspunkte und fällige Wiedervorlagen werden aus den geladenen Tagen (Arbeitsfenster 45 Tage) geprüft; ältere, nie abgeschlossene Tage erscheinen erst nach dem Nachladen im Archiv.
- Das lokale Rückgängig für Übernahmen, automatische Vorlagen und Verschiebungen wirkt nur, solange die betroffenen Zeilen unverändert sind; es gibt kein serverseitiges Rückgängig, und der Tagesabschluss bleibt beim vorhandenen Wiederöffnen.

### `calendar.holidays`

- Der Sync-Lauf wurde nicht ausgeführt; Datenquelle und Aktualisierungsintervall sind nicht dokumentiert.

### `events.speakers-documents`

- Redner samt Reihenfolge und Rückschreiben sind geprüft; event_planning_documents hat keinen Schritt.

### `events.rsvp-public`

- Ein vollständiger öffentlicher RSVP-Durchlauf gegen ein echtes Backend ist nicht in dieser Umgebung ausgeführt worden.

### `events.legacy-rsvp`

- Bewusst nur Kompatibilität; das Entfernungsdatum hängt vom Ende alter Mailings ab.
- Offen: Prüfen, ob noch Altlinks aktiv sind, bevor die Route entfernt wird.

### `platform.theme-selection`

- Der angemeldete Sidebar-Menüpfad wurde nicht mit einer echten Supabase-Sitzung geprüft.

### `admin.workspace`

- Der Zugriff ist über Hook-Tests abgedeckt, aber nicht in einem Selbsttest-Szenario.

### `admin.feature-flags`

- Die Menge der tatsächlich ausgewerteten Flags ist nicht zentral deklariert; UI-Flächen wurden nicht einzeln geprüft.

### `admin.audit-log`

- Der PGlite-Harness scripts/test-audit-writepath.mjs prüft nur die Schreiblogik; Vier-Augen-Trigger, RLS und die Wirkung der Grants sind dort nicht abgedeckt (siehe docs/audit-writepath.md).
- Eine im selben Statement verworfene Anfrage (42501) kann keinen eigenen Eintrag behalten; protokolliert wird die vom Client beobachtete Ablehnung über record_audit_entry.
- Fehlgeschlagene Anmeldungen haben keine tenant_id, weil ohne Sitzung keine verlässliche Bürozuordnung möglich ist; sichtbar sind sie für die Plattformadministration.
- Für audit_log_entries gibt es weiterhin keine Aufbewahrungs- oder Anonymisierungsroutine.

### `admin.gdpr`

- Der Löschlauf selbst ist nicht Teil des Selbsttests: die Edge Function läuft mit Service-Role. Geprüft werden die Feldlisten gegen das echte Schema und das Entfernen des Personenbezugs im Intake-Payload.
- Vorgänge ohne contact_id (reine Meldeangaben) werden über reporter_name/reporter_contact anonymisiert, aber nicht über den Kontaktbezug gefunden.
- Der Vier-Augen-Trigger selbst wird nicht in PGlite geprüft: scripts/test-audit-writepath.mjs deckt Statuswechsel, Freigabe-Ereignis und das Anlegen/Zurückziehen von Anträgen ab; die Regel prüfen scripts/test-gdpr-personal-approval.sql und scripts/test-gdpr-subject-rule.mjs.
- Das Audit-Ereignis eines Antrags enthält bewusst keine Personendaten (keine E-Mail, kein Name, kein Kontaktbezug).

### `admin.security-cockpit`

- Eine vorhandene RLS-Policy ist kein Nachweis für korrekte Mandantentrennung; das Cockpit liefert nur Befunde.
- Policy-Details stammen live aus pg_policies und bewerten weder die Funktion noch ihre Tests.
- Der Nachtest führt die Selbsttests aus, die die Tabelle laut Coverage-Übersicht abdecken; er beweist nicht, dass genau die beanstandete Policy korrekt ist.
- Für Tabellen ohne abdeckendes Selbsttest-Szenario bleibt die Nachtest-Zelle leer; diese Lücke schließt nur ein neues Szenario in src/features/selftest/scenarios.
- Der Audit-Filter ordnet Ereignisarten über eine feste Liste in src/components/administration/auditSecurityFilter.ts zu; eine neue Aktion erscheint erst nach Ergänzung dort unter Sicherheit.
- Funktionen ohne Tabellenbezug erhalten keinen RLS-Bezug; ob das fachlich korrekt ist, bleibt je Funktion zu prüfen.

### `admin.system-pulse`

- Die Testhistorie lädt über get_latest_selftest_runs und get_selftest_run_history; beide RPCs sowie die Qualitätsfelder app_version, keep_data und cleanup sind im Backend vorhanden (per PostgREST geprüft). Fehlen sie in einer Umgebung, zeigt die Karte „Testlage unbekannt“ statt serverseitiger Ergebnisse.
- Dynamisch erzeugte Schritte (z. B. die Plattformquellen im Jour fixe) stehen erst nach einem Lauf in der Kette; sie werden dann aus den gespeicherten Schritten ergänzt und als nicht deklariert gekennzeichnet.
- Verlauf und Dauertrend benötigen die separate RPC get_selftest_run_history; ohne sie bleibt die Ampel nutzbar, aber ohne Trend und Wiederholungszähler.
- Der Live-Teststart schreibt echte Testdaten und Dateien, ist bestätigungspflichtig und räumt anschließend auf; fehlende Rollen führen zu „Voraussetzung fehlt“.
- Die Bereichsampel bewertet ausschließlich funktionale Selbsttests; RLS-Lücken bleiben eine getrennte Kennzahl und ergeben keine Gesamtbewertung.
- Die Fehlertabelle über den Bereichskacheln zeigt nur den neuesten gespeicherten Lauf je Szenario; ältere Läufe ohne Schrittliste erscheinen dort als eine Zeile „gesamter Testlauf“.
- Die Übersicht der längsten Testabschnitte misst die gespeicherten Schritt-Dauern des neuesten Laufs je Szenario; Tests ohne Dauer bleiben ohne Abschnitte gelistet, und die Laufzeit der Schritte außerhalb des Tests (Aufräumen) zählt nicht dazu.
- Ausgeführt wurden Unit-, Generator- und Komponententests mit gemocktem RPC; RPC-Antwort, angewendete Migration und Darstellung im Browser wurden nicht gegen ein laufendes Backend geprüft.
- Die Ampel zeigt den neuesten Lauf je Szenario über alle Mitglieder des Mandanten, nicht nur den letzten Lauf des angemeldeten Nutzers.
- Die Zustellkachel liest die Kennzahlen-Sicht notification_delivery_health und zeigt nur Zahlen und eine Anzeige-Warnung; sie versendet selbst keine Meldung an einen Administrator. E-Mail-Zeilen erscheinen ohne eigene Resend-Rückmeldung: „fehlgeschlagen“ heißt, dass der Versand dreimal scheiterte, nicht dass der Empfänger die Mail nicht bekommen hat.
- Die Kachel bewertet Schwellen (15 Minuten offen, 5 Minuten Kulanz für kritische Meldungen) nach der Uhr des Browsers; eine verstellte Client-Uhr verschiebt das angezeigte Alter. Dieselben 15 Minuten gelten für offene E-Mail-Zeilen.
- Migration vor Inbetriebnahme anwenden; ohne sie bleibt die Testlage unbekannt.
- SVG-Flusspfeile und Live-Aktualisierung sind nicht im Browser geprüft.

### `admin.edge-function-security`

- Die Sicherheitsmatrix ist teilweise unvollständig formatiert; der Drift-Check ist als Prüfung vorhanden, wurde hier aber nicht ausgeführt.

### `admin.tenants`

- Neue Büros entstehen nur über provisionTenant im Wizard. Der frühere direkte Anlegezweig im Bearbeiten-Dialog samt initializeTenant-Action wurde entfernt, weil er Seeding und Admin-Benutzer umging.
- Das Anlegen ist nicht transaktional: schlägt das Seeding teilweise fehl, bleibt das Büro bestehen und die Lücken sind nur über Kennzahlen und Hinweise sichtbar.
- Ein fehlgeschlagener Admin-Benutzer erscheint als Hinweis; das Büro gilt dann nicht als startklar und es gibt kein Passwort.
- Standard-Setup legt einen neutralen Absender aus den Stammdaten an; Klonen kopiert bewusst keinen Absender und behält App-Name/Untertitel aus Schritt 1.
- Standard-Seed und Klon werden in scripts/test-tenant-provisioning.mjs gegen die generierten Typen geprüft (erfundene und fehlende Pflichtspalten). Briefanlässe entsprechen der App-Liste aus LetterOccasionManager.
- Logo und Kalender stehen in der Mandantenzeile nicht als Kennzahl bereit und werden dort nicht bewertet.
- Die Matrix-Sperrung beim Ausscheiden (manage-tenant-user → `_shared/matrixRevocation.ts`) ist als Regel im Selbsttest und Unit-Test geprüft, nicht gegen einen echten Homeserver. Schlägt die Abmeldung fehl, bleibt die Zugangszeile liegen und nur Audit-Protokoll und Antwort zeigen es; wiederholt wird sie erst beim nächsten Entfernen.
- Der Widerruf des Matrix-Altbestands läuft nur auf ausdrückliche Admin-Anforderung (Standard: Trockenlauf) und ist weder zeitgesteuert noch wiederholend; ein bereits kopierter Token bleibt bis zur Abmeldung am Homeserver gültig. Der Oberflächenablauf ist als Regel geprüft (legacyMatrixRevocation.test.ts, Selbsttest-Schritt legacy-matrix-revocation-flow), nicht im Browser gegen einen echten Homeserver; Fehlschläge bleiben für einen erneuten Lauf liegen, ein automatischer Wiederholungsversuch fehlt.

### `admin.tenant-topology`

- Zuordnungen werden über die Datenbankschnittstelle verwaltet. Deaktivierung suspendiert die Wirksamkeit, begonnene Perioden bleiben historisch erhalten.
- Im Wizard entstehen der Mandant und die Datenbank-Grundeinstellungen in einer Transaktion mit Auftrags-ID. Nach einem unterbrochenen Auth-Schritt wird das Konto über die Benutzerverwaltung geprüft.
- Die Legacy-Kollaboration ist auf unterschiedliche aktive Büros begrenzt und trägt keine Fraktionsfreigaben.

### `admin.fraktion-roles`

- Auth-Kontoanlage und Datenbanktransaktion sind getrennt. Bei Datenbankfehler wird das neue Auth-Konto entfernt; scheitert auch die Auth-Bereinigung, muss die Plattform das protokollierte Restkonto prüfen.
- Die reine Kontozuordnung gewährt keine automatischen action_permissions und schaltet Fraktionsverfahren nicht frei.

### `admin.users-sessions`

- Der Widerruf ist als Vertrag geprüft (Selbsttest-Schritt global-signout-contract, Unit-Test): Bearer-JWT statt Benutzer-ID, Fehler als 502, Sitzungstabelle erst nach Bestätigung. Ein echter Aufruf gegen GoTrue mit zwei Geräten läuft nicht automatisiert.
- Scheitert nur das Leeren von user_sessions, bleibt der Widerruf gültig; die Antwort meldet dann success mit sessionTableCleared: false statt eines Fehlers. Ein bereits ausgestelltes Access-Token eines anderen Geräts kann GoTrue nicht zurückrufen; es bleibt bis zu seinem Ablauf gültig, nur die Erneuerung ist gesperrt. Der lokale Abschluss nach dem Widerruf ist als Regel geprüft (globalSignOut.test.ts, Selbsttest-Schritt global-signout-local-completion), nicht im Browser mit zwei Geräten.

### `admin.configuration`

- Bei den Kernstatus der Aufgaben (todo, in_progress, completed, cancelled, review) ändert Umbenennen nur den Anzeigenamen; der technische Name bleibt stabil, weil Spalten-Default, Client und Datenbankfunktionen ihn schreiben. Löschen und direktes Umbenennen weist die Datenbank ab (22023). Der Aufgaben-Selbsttest prüft vor dem Anlegen einer Aufgabe, ob die fünf Kernstatus registriert sind, und meldet fehlende Einträge als eigenen Schritt.

### `admin.maintenance`

- Die Läufe sind nicht ausgeführt worden; Löschumfang und Aufbewahrungsfristen sind nicht geprüft.

### `admin.selftest-center`

- Ein grüner Lauf bestätigt nur den angezeigten Prüfumfang; die Läufe wurden hier nicht gegen ein Backend ausgeführt.
- Fehlercode, Details und Hinweis stammen aus der tatsächlich fehlgeschlagenen Operation; ein Befund ohne diese Zuordnung bleibt offen.

### `admin.test-data`

- Die Erkennung liest die Demo-Zeilen über den reservierten UUID-Bereich in jeder Bereichstabelle und ist damit unabhängig vom Browser-Speicher. Tabellen, die die Rolle nicht lesen darf, werden übersprungen; die Seite weist darauf hin und lässt bekannte Zeilen unangetastet.
- Chat/Matrix, Wissen, externe News, Karten, Wahldaten, Personal und Verwaltungsstammdaten werden bewusst nicht befüllt; diese Daten sind extern, auditgeschützt oder keine frei löschbaren Demo-Daten.
- Das Anlegen und Löschen wurde mit Unit-Tests und Typprüfung, nicht gegen ein laufendes Backend geprüft. RLS-Rechte und Trigger können einzelne Bereiche in einer Umgebung abweisen; die Seite zeigt den Fehler und behält bereits angelegte Zeilen zum Aufräumen.
- Die Sammelaktion legt nur fehlende Bereiche an. Ein bereits befüllter Bereich wird nicht dupliziert, sondern muss zuerst einzeln gelöscht werden.
- Datenbank-Trigger erzeugen beim Anlegen In-App-Benachrichtigungen und beim Löschen Audit-Einträge. Benachrichtigungen haben im Client kein DELETE-Recht; die Seite entfernt sie über `purge_demo_notifications_office` (alle Konten des angegebenen Büros, ausschließlich IDs des Laufs) mit Trockenlauf und Nachkontrolle. Audit-Einträge bleiben erhalten. Die Rollen-, Büro- und Kontogrenze ist im SQL-Test `supabase/tests/demo_notification_cleanup.sql` beschrieben, in dieser Sitzung aber nicht gegen ein laufendes Backend ausgeführt; die Unit-Tests prüfen Client-Aufruf, Stapelung und Abbruch bei zurückbleibenden Meldungen mit einer Attrappe. Die Zustellunterdrückung hängt an der reservierten Demo-ID-Domain; sie ist mit Unit-Tests und Typprüfung, nicht gegen ein laufendes Backend geprüft.
- Vor dem Einsatz in einem produktiven Büro die Testdaten in einem separaten Testbüro anlegen und die bereichsweisen Löschläufe prüfen.
- Die Erkennung ist keine serverseitige Laufakte: Sie zeigt alle Demo-Zeilen des Büros – auch die von Kolleginnen und Kollegen – und verlässt sich auf die reservierte ID-Domain; von Hand angelegte Demo-Zeilen mit normalen IDs werden nicht erkannt. Die Benachrichtigungs-RPC begrenzt den Aufräumweg auf das angemeldete Konto und das angegebene Büro, ersetzt aber keine serverseitige Laufakte. Die Zustellunterdrückung greift nur für Zeilen aus der Testdaten-Seite; von Hand angelegte Demo-Zeilen mit normalen IDs lösen weiterhin echte Zustellungen aus. Der büroweite Weg löscht Meldungen anderer Konten und sollte in einem Testbüro mit mindestens zwei Konten geprüft werden.

### `admin.test-data-collaboration`

- Braucht ein aktives Büromitglied mit Rolle „Mitarbeiter“ und einen Abgeordneten. Ist das anlegende Konto der einzige Abgeordnete, bleibt „Beim Abgeordneten“ leer und die Unterschriftenmappe zeigt eine Selbstfreigabe ohne Mappen-Aktionen; fehlt eine der beiden Rollen ganz, werden keine Daten angelegt.
- Das Briefing zur Freigabe wird als Zustand in_review samt Preparation-Inhalt angelegt; die Freigabe oder Rückgabe selbst führt das Szenario nicht aus.
- Das Szenario ist auf zwei Konten ausgelegt: anlegen als Abgeordneter oder Büroleitung, prüfen in der Mitarbeiter- und der Abgeordneten-Sicht; im Solomodus entfällt nur die Warte-Kachel.
- Nicht gegen ein laufendes Backend geprüft; RLS-Rechte, Trigger und die tatsächliche Benachrichtigungsunterdrückung sind nur über Unit-Tests und Typprüfung belegt.
- In einem Testbüro mit zwei Konten anlegen, die Kacheln beider Rollen prüfen und den Löschlauf inklusive Briefprüfer und Terminanfrage nachvollziehen. Dabei das Briefing zur Freigabe öffnen, den Inhalt gegenlesen und freigeben oder zurückgeben. Zusätzlich als einziger Abgeordneter anlegen und prüfen, dass Kachel und Erfolgsmeldung die Einschränkung nennen und alle übrigen Kacheln gefüllt sind.

### `admin.feature-catalog`

- Die Landkarte leitet Kanten ausschließlich aus deklarierten `dependsOn`-Bezügen ab und behauptet keine Laufzeitaufrufe.
- Das Zustandsartefakt leitet Übergänge nur aus belegten Schreibvorgängen, Defaults, INSERTs und validierten Funktionsparametern ab; ein vollständiger Automat wird nicht behauptet. Guards liefern geprüfte Werte und blockierte Zustände, aber keine Kontrollfluss-Auswertung.
- Der Abgleich mit TS-Regelmodulen und Client-Schreibvorgängen ist ein Prüfauftrag: Er vergleicht registrierte Quellen und Literale, keine Laufzeitaufrufe und keine dynamischen Statuswerte.
- Der Katalog ist so vollständig wie die manuelle Inventarisierung; heuristische Lücken werden im Review-Bericht ausgewiesen.

### `platform.notification-dispatch`

- Reine Querschnittsfunktion; den zugehörigen Fachfunktionen untergeordnet, kein eigenständiger Fachumfang.
- Die Liste der Trigger ist exemplarisch und nicht vollständig aus allen 881 Migrationen rekonstruiert.

### `platform.notification-delivery-legacy-policy`

- Nur historischer Nachweis: Die Funktionen sind im Live-Schema nicht vorhanden und dürfen nicht als verfügbar gelten.
- Eine Reaktivierung müsste bewusst per Migration erfolgen und gegen den aktuellen Zustellpfad abgeglichen werden; der Selbsttest delivery-policy prüft bereits den heutigen Pfad.

### `cases.link-decision`

- Die Verknüpfung wird nur über eine Validierungsfunktion und nicht über einen eigenen UI-Nachweis belegt.

### `cases.escalation`

- Der Vorschlagsalgorithmus ist nicht durch einen Test abgedeckt.

### `cases.close-archive`

- Der Abschluss aus der Fristenliste dokumentiert die Herkunft im Text der Abschlussnotiz; eine inhaltliche Würdigung des Falls ersetzt das nicht.

### `cases.delete`

- Harte Löschung: Interaktionen, Verlauf und Beteiligte folgen per ON DELETE CASCADE; für abgeschlossene Fälle ist Archivieren der vorgesehene Weg.

### `cases.legacy-routes`

- Reine Kompatibilitätsweiterleitung ohne eigenen Fachumfang.
- Offen: Altlinks zählen, bevor die Routen entfernt werden.

### `casefiles.manage`

- Die Akte bleibt der Container: kein Ball und kein nächster Schritt wie beim Vorgang, dafür Typ, Sichtbarkeit und Bearbeitungsstatus.

### `casefiles.links`

- Die Themenverknüpfung prüft kein Szenario, weil der Themenkatalog einem eigenen Szenario gehört.

### `casefiles.document-upload`

- Der Selbsttest deckt Upload, Verknüpfung, Verlauf und einen Suchtreffer ab. Die Bedienoberfläche ist nicht abgedeckt.

### `parlis.ministry-history`

- Korrekturen an Personennamen gelten für die ausgewählte Amtszeit. Die importierten Amtszeiten besitzen keine übergreifend geprüften Personen-IDs.
- Der Selbsttest deckt die Quelldaten und Zeitabschnitte ab. Die Speicherung und das Rollenverhalten der Arbeitsansicht wurden hier nicht ausgeführt.

### `parlis.proceedings`

- Interne Gesetzesbezüge und Anmerkungen sind nur für aktive Mitglieder des jeweiligen Büros sichtbar; öffentliche PARLIS-Daten und Originaldokumente bleiben unverändert.
- Die PARLIS-Ansicht legt Zuordnungen an und zeigt bestehende Bezüge; Bearbeiten und Entfernen sind direkt am Bezug möglich und nutzen dieselben revisionssicheren RPCs wie der Reiter „Parlamentarische Vorgänge“ der Gesetzesakte.
- Ein Browserpfad für Zuordnung, Bearbeiten und Entfernen aus PARLIS wird nicht automatisiert geprüft; die Komponenten- und Integrationstests decken die Dialoge, Berechtigung und den Revisionskonflikt ab.

### `election.seat-distribution`

- Für seatDistributionModel.ts ist keine dedizierte Testdatei vorhanden.

### `election.map`

- Schlägt das Vorabladen der nächsten Periode fehl, hält die Zeitreise an und nennt die betroffene Periode, statt sie zu überspringen.
- Sehr große Grenzstände über dem Punktbudget sowie aktivierte Bewegungseinschränkung wechseln ohne Morph.
- Wahlkreise mit neuem Namen und ohne gemeinsame Fläche (Reformen) blenden über, statt zu morphen.

### `election.history.audit`

- UI (ElectionHistoryAudit) am 2026-12-04 entfernt, weil nie eingebunden; Tabelle election_history_audit und RPC audit_election_history bleiben bestehen.

### `election.history.districts-geometry`

- Rekonstruierte Grenzstände sind ausdrücklich nicht als verifizierte historische Identität behandelt.

### `election.parliament-protocols`

- Die Analysefunktion ist nicht dokumentiert; Eingabeformat und Ausgabequalität sind ungeprüft.

### `election.history.portraits`

- Ein Upload gilt erst nach Veröffentlichung des Repository-Commits durch den Hosting-Anbieter als sichtbar.

### `knowledge.comments-follow`

- Geprüft ist die Zustellung von Wissensbenachrichtigungen samt Duplikatsperre. Kommentare und Folgen (knowledge_question_comments, knowledge_question_followers) haben keinen Schritt.

### `knowledge.search`

- Ein Gesetzesfilter zeigt nur Einträge, deren Gesetzesbezug für die Person sichtbar ist; private Fragen bleiben auch in den Kennzahlen verborgen.
- Der unscharfe Titelfallback wird im separaten PGlite-Datenbanktest geprüft; der Server-Selbsttest deckt die reguläre Suche ab.

### `knowledge.permissions`

- Der Client-Guard ersetzt keine RLS- oder RPC-Berechtigungsprüfung; der Server prüft Mandant, Rolle und Ziel weiterhin selbst.

### `knowledge.collaboration`

- Öffentlicher Kollaborationsendpunkt; ein zusätzlicher serverseitiger Guard ist laut Sicherheitsmatrix empfohlen.
- Sicherheitsklassifikation public-webhook; Schutzbedarf prüfen.

### `knowledge.global-question`

- Frageanlage und Validierung sind geprüft. Der Aufruf aus einem fremden Bereich heraus ist ein Oberflächenpfad und wird nicht automatisiert geprüft.

### `knowledge.legal-corpus`

- Es gibt keinen externen Datenabruf und keine Schreiboberfläche; der Bestand wird ausschließlich über die RPCs gepflegt. Der digitale Reader liest veröffentlichte Fassungen.
- Der Bestand ist global und enthält bewusst keine tenant_id; private Inhalte bleiben im bestehenden mandantenbezogenen Wissensmodell.
- Unvollständige Fassungen werden mit is_complete=false und einem Hinweis ausgeliefert; sie dürfen nicht als vollständige Gesetzesfassung dargestellt werden.
- Veröffentlichte Fassungen sind unveränderlich; Korrekturen erfordern eine neue Fassung. Veröffentlichte Fassungen können depubliziert und anschließend erneut bearbeitet oder veröffentlicht werden. Akten lassen sich auch mit veröffentlichten Fassungen archivieren und wiederherstellen; Verknüpfungen, Fragen, Anmerkungen, Fassungen und Protokolle bleiben dabei unverändert.
- PGlite prüft Datenbankregeln und den Importvertrag, aber keine echten parallelen Schreibvorgänge, keine Produktionsdaten und keinen realen Quellenabruf. Am 3. Dezember 2026 bestanden die PGlite-Prüfungen für Import, Re-Import, Intervalle, Zukunft, Staffelung, Aufhebung, Umnummerierung, unvollständige Fassungen und Schreibschutz.

### `knowledge.legal-import`

- Die Adapter und der serverseitige Abruf sind über die Verwaltungsoberfläche knowledge.legal-admin in den Import-Assistenten eingebunden.
- Die mitgelieferten Beispieldaten sind ausschließlich synthetisch. Reale Quellen dürfen erst verwendet werden, wenn ihre Nutzungsrechte geklärt sind.
- Die SHA-256-Prüfsumme des Dokuments wird vom Aufrufer berechnet; die Datenbank prüft Format und Eindeutigkeit, nicht die kryptografische Herkunft.
- Veröffentlichte Fassungen werden nie still überschrieben. Eine spätere Korrektur muss als neue Fassung erfasst werden; eine technische In-Place-Korrektur ist nur vor der Veröffentlichung möglich.
- Gleichzeitige Importläufe werden durch Transaktion und Eindeutigkeitsindizes geschützt; ein echter Mehrbenutzer-Lasttest ist nicht Teil dieses Schritts.
- Am 3. Dezember 2026 bestanden 46 Adaptertests, der PGlite-Test der universellen Migration, die Knowledge- und Selftest-Typechecks sowie die Selftest-Abdeckung. Ein realer Quellenimport (auch GII), ein PDF-/OCR-Lauf mit echtem Gesetzblatt, ein Produktionslauf und ein Browser-Klicktest wurden nicht ausgeführt.

### `knowledge.legal-admin`

- Die Oberfläche ist ausschließlich für Plattform-Superadmins; die RPCs prüfen legal_corpus_can_write() zusätzlich serverseitig.
- Der Datei-Assistent akzeptiert JSON und XML bis 15 MB. Weitere Adapterformate bleiben über die bestehende API erreichbar, sind aber nicht Teil dieses Assistenten.
- Die Importvorschau kann neue, geänderte und unveränderte Normen nur dann einzeln ausweisen, wenn die Dry-Run-RPC diese Änderungen liefert; sonst werden nur Zählwerte und Konflikte angezeigt.
- Eine Freigabe in der Oberfläche ersetzt keine Rechteklärung; gesperrte Quellen werden nicht automatisch abgerufen.
- Es gibt keine automatische Quellenüberwachung, Veröffentlichung oder Neubewertung von Wissenseinträgen.
- Das Archivieren einer gesamten Akte ist auch mit veröffentlichten Fassungen möglich und verlangt eine Begründung. Veröffentlichte Fassungen bleiben bis zur Depublikation unveränderlich. Verknüpfungen, Fragen, Anmerkungen, Fassungen und Protokolle bleiben unverändert; während der Archivierung sind neue oder geänderte Fassungen gesperrt. Der separate Purge ist nur für archivierte oder nie veröffentlichte Akten zulässig; eine Depublikation allein macht eine früher veröffentlichte Akte nicht purgebar. Er verlangt bei bestehenden Fragen, Anmerkungen, Notizen, Fraktionsvermerken oder Verknüpfungen eine ausdrückliche Bestätigung, archiviert die Verknüpfungsereignisse vor dem Entfernen und löscht private Norm-Notizen sowie Fraktionsvermerke mit der Akte.
- Am 5. Dezember 2026 bestanden 10 Unit-/Komponententests und der PGlite-Datenbanktest. Der Purge-/Soft-Delete-Datenbanktest prüft alle elf Nutzungszähler über den Nutzungs-RPC, die Bestätigungspflicht je einzelnem Bezug, die Purge-Meldung ohne den internen Mandantenzähler und das Entfernen aller Bezüge sowie Soft Delete, Aufhebung, Archivierung und Wiederherstellung mit Erhalt der Bezüge und 42501 für reguläre Nutzer. Ein echter Produktivimport, ein realer Quellenabruf und ein Browser-Klicktest wurden nicht ausgeführt.

### `knowledge.law-text-reader`

- Markierungen, private Notizen und gemeinsame Büronotizen speichern ihren exakten Absatz-Anker; ältere Zeilen ohne Anker werden weiterhin aus dem Label abgeleitet. Bei nachträglich geänderten Labels kann ein alter Anker ins Leere zeigen; vorhandene alte Anker bleiben, soweit sie eindeutig sind, als Kompatibilitätsziel erhalten.
- Der Reader zeigt ausschließlich veröffentlichte Fassungen. Unveröffentlichte Entwürfe und historische Stände ohne veröffentlichte Fassung werden nicht als geltender Text dargestellt. Zusätzlich zur RLS prüft legal_act_version_read den Publish-Status selbst; damit bleibt ein Entwurf auch aus einem Definer-Kontext ohne Adminrechte NULL.
- Ein Wissensbezug mit Rechtsstand wird nur angenommen, wenn der Tag im halboffenen Gültigkeitsintervall der gewählten Normfassung liegt. Der Austrittstag selbst ist ausgeschlossen; reine Freitextbezüge ohne Fassung bleiben ohne Intervallprüfung.
- Die Suche im Reader läuft im Browser über die bereits geladene Fassung. Die bestandsweite Volltextsuche über die heute geltende Fassung je Gesetz ist als eigene Funktion knowledge.law-fulltext-search umgesetzt.
- Die Darstellung ist eine digitale Lesefassung. Rechtsverbindlich bleibt ausschließlich die amtliche Verkündung; die Ansicht ersetzt keine Rechtsprüfung.
- Ein echter Browser-Klicktest und die Clipboard-API wurden nicht ausgeführt; URL-, Auswahl-, Vergleichs- und Darstellungsregeln sind über Komponenten- und Logiktests abgedeckt.
- Der Lesemodus speichert seine Einstellungen nicht und synchronisiert sie nicht zwischen Sitzungen; nach einem Neuladen gelten die Voreinstellungen. Die Textbreite begrenzt nur den Normtext, nicht Kopf, Hinweise oder Dialoge.
- Die Tastaturkürzel wurden nicht in einem echten Browser mit Betriebssystem- und Screenreader-Kontext geprüft; die Zuordnung ist über Unit- und Komponententests abgedeckt, und die klebende Leiste wurde nicht visuell auf Überlagerung mit dem globalen Kopf geprüft.
- Am 5. Dezember 2026 bestanden 26 Reader-, 6 Markierungs-, 10 Reader-Regel-, 4 Auswahl-, 4 Aufgabendialog-, 9 Vergleichs- und 4 Vergleichskomponenten-Tests sowie der synthetische SchG-Pilot. Die Absatz-Anker, ihre Kollisionsfreiheit, der alte Kompatibilitätsanker und die exakte Auswahlmarkierung sind im Komponenten- und Logiktest abgedeckt. Die Standardfreigabe von tasks.create für Büro-Mandanten, der Erhalt ausdrücklicher Einschränkungen und die Verweigerung für Fraktionsmandanten sind im PGlite-Test der Rollen- und Request-Grenzen abgedeckt. Ein angemeldeter Browser- und ein Live-Selbsttest-Lauf wurden nicht ausgeführt.
- Der Vergleich ist ein Text- und Strukturvergleich der veröffentlichten Fassungen. Er ersetzt keine juristische Bewertung und leitet keine Normidentität aus gleichen Nummern oder Überschriften ab.
- Bei unvollständigen Fassungen bleiben fehlende Normen ausdrücklich unklar; der Vergleich konstruiert keine vollständige historische Fassung aus anderen Ständen.
- Der Standardweg zum Anlegen ist die Seite /create-task mit Rich-Text, Mehrfachzuweisung, Themen und Verantwortungsmatrix; einen generischen Aufgabendialog gibt es nicht. Auch der Quick-Notes-Dialog für markierten Text ist eine eigene, kontextspezifische Variante. Der Markierungsdialog bleibt deshalb eine eigene Komponente und teilt sich mit dem Standardweg nur die Benachrichtigungsfunktion und die Aufgaben-RLS.
- Während eines offenen Fassungsvergleichs bleiben die Fassungsdetails geöffnet; der Umschalter ist dann deaktiviert und als "für den Vergleich geöffnet" beschriftet, weil der Vergleich seine Fassungswahl in diesem Bereich braucht.

### `knowledge.law-fulltext-search`

- Durchsucht ausschließlich die heute geltende, sonst die jüngste verfügbare Fassung (in_force, repealed oder unknown; bereits begonnen) je Gesetz. Historische Fassungen und unveröffentlichte Entwürfe sind nicht Teil des Suchraums.
- Tippfehler-Toleranz greift nur, wenn die exakte Suche keinen einzigen Treffer liefert. Sie prüft Wörter ab vier Zeichen über Wortähnlichkeit; ein exakter Treffer irgendwo im Bestand schaltet den Rückfall aus. Wortanfänge treffen Komposita, aber keine beliebigen Teilstücke mitten im Wort.
- Synonyme sind eine kleine redaktionelle Liste und keine juristische Vollständigkeit; ergänzt werden häufige Begriffe und alternative Abkürzungen, nicht jeder Fachbegriff.
- Die Suche liefert höchstens 50 Treffer pro RPC-Seite; der Katalog lädt 20, die globale Suche 5 pro Schritt. Folgeseiten laufen über einen opaken Cursor, nicht über einen Offset. Eine unbegrenzte Trefferliste wird bewusst nicht auf einmal geladen.
- Snippets stammen aus dem bereinigten Fließtext. Bei HTML-/XML-Normen werden Auszeichnungen entfernt, sodass die Hervorhebung keine Tags enthält.
- Eine aus der Suche initiierte Frage ist eine allgemeine Wissensfrage ohne automatischen Gesetzes- oder Normbezug, weil die Wortlautsuche bestandsweit ist. Ein Gesetzesbezug kann anschließend über die vorhandenen Zuordnungswege gesetzt werden. Titeltreffer erscheinen in der Katalogliste, nicht als Normtreffer im Wortlautbereich.
- Die Cursor-, RPC- und Komponententests wurden am 4. Dezember 2026 in dieser Umgebung ausgeführt und waren grün; ein importierter Laufnachweis, ein Browser-Klicktest und ein Lauf gegen Produktionsdaten fehlen.

### `knowledge.law-search-assist`

- Die Normensuche löst nur die heute geltende, sonst die jüngste verfügbare Fassung (in_force, repealed oder unknown; bereits begonnen) auf; historische Fassungen und Entwürfe sind nicht Teil der direkten Normtreffer.
- Der Absatz wird nur ausgewiesen, wenn er in den strukturierten Absätzen der Norm vorkommt; der Reader springt auf die Norm, nicht auf eine einzelne Absatzzeile.
- Synonyme sind eine kleine redaktionelle Liste. Sie erweitern die Suche, ersetzen aber keine juristische Prüfung und keine amtliche Bezeichnung.
- Die Suchhistorie ist persönlich und bürogebunden; sie wird nicht zwischen Personen geteilt und ist auf 20 Anfragen begrenzt.
- Ein Browser-Klicktest der Vorschlagsliste und ein Lasttest gegen einen großen Bestand wurden nicht ausgeführt; geprüft sind reine Regeln, Komponenten- und Datenbanktests.

### `knowledge.laws-catalog`

- Die Oberfläche bietet weder Anlage noch Bearbeitung oder Archivierung von Gesetzen; der Bestand wird ausschließlich vom Super-Admin bereitgestellt. Büros können nur lesen, anpinnen und Wissen zuordnen.
- Titeltreffer der gemeinsamen Suchzeile erscheinen in der Katalogliste, nicht als Normtreffer im Wortlautbereich; beide Ergebnisse werden getrennt dargestellt.
- Die Detailansicht erlaubt für veröffentlichte Rechtsakte das atomare Anlegen einer offenen Wissensfrage und die Sammelzuordnung bestehender aktiver Einträge. Antworten selbst werden nicht in der Akte erstellt.
- Die Kennzahl „Aktuell geprüft“ bewertet die fachliche Prüfung der Wissensantwort. Ein hinterlegter Rechtsstand ist keine Bestätigung, dass der Gesetzestext aktuell oder verifiziert ist.
- Die Akte zeigt den Gesetzestext im separaten Reiter; KI-Auswertungen sind nicht Teil der Ansicht, und der amtliche Link verlässt die Anwendung.
- Fragen, Antworten und Zuordnungen bleiben mandantenbezogen; der zentrale Rechtsakt selbst ist für alle Büros gleich und schreibgeschützt.
- Direkte Tabellenschreibzugriffe sind gesperrt; Wissensbezüge laufen ausschließlich über die RPCs.
- Die vier veränderlichen Listen blättern über Keyset-Cursor; ein Eintrag, der während der Blätterung hinter die gelieferte Position sortiert wird, erscheint erst nach einem neuen Ladevorgang wieder.
- Die alten Offset-Signaturen der vier Listen bleiben nur als Kompatibilitätsshims für historische Selbsttestfunktionen: Sie liefern die erste Seite und lehnen einen Offset ungleich 0 mit SQLSTATE 22023 ab.
- Ein angemeldeter Browser-Klicktest wurde für diese Umstellung nicht ausgeführt; die Datenbank- und Komponentenprüfungen ersetzen ihn nicht.
- Offene Wissensfragen werden in der Chronik bewusst auf den Tag der Frage datiert; eine später nachgetragene Antwort verschiebt den Eintrag auf den Antworttag, und das ursprüngliche Fragedatum bleibt nur in der Wissensliste sichtbar.
- Fassungsart, Status, Vollständigkeit und Verifizierung sind reine Anzeige-Labels aus src/features/knowledge/lawLabels.ts. „Fachlich verifiziert“ behauptet keine amtliche Gewährleistung; der Prüfstatus von Wissensfragen und die Änderungsarten des Textvergleichs bleiben getrennte Fachlichkeiten.

### `knowledge.law-topics`

- Die Vorschläge basieren auf der Themenüberschneidung und sind keine amtliche Zuständigkeitsauskunft.

### `knowledge.law-links`

- Ein Wissenseintrag trägt höchstens 100 aktive Gesetzesbezüge; die Anlage darüber hinaus bricht den gesamten Schreibpfad ab.
- Ein Fassungsbezug ist nur zu einer veröffentlichten Normfassung möglich und wird beim Wechsel des Rechtsakts nicht automatisch umgeschrieben.
- Die Sammelzuordnung verarbeitet höchstens 50 aktive Wissenseinträge pro Aufruf; archivierte, zusammengeführte und unsichtbare Einträge werden übersprungen.
- Die neue Wissensfrage wird als offene Frage mit Gesetzesbezug angelegt; eine Antwort entsteht weiterhin ausschließlich über die bestehende Wissenslogik.
- Beim Wiederherstellen einer zusammengeführten Frage bleiben bearbeitete Kopien und Kopien auf bereits archivierten Zwischenzielen erhalten; nur unveränderte, vom Zusammenführen erzeugte Kopien auf einer aktiven Zielfrage entfallen.
- Das Zuordnungslimit wird im Server-Selbsttest nicht ausgeschöpft; der atomare Abbruch über 100 Bezüge ist im PGlite-Datenbanktest belegt.
- Am 2. Dezember 2026 wurden die PGlite- und Vitest-Prüfungen bestanden. Ein angemeldeter Browser-Klicktest und ein echter Lauf im Selbsttest-Center wurden mangels Testkonto nicht ausgeführt; die Bedienung der Zuordnungsdialoge gilt daher nicht als im Browser bestanden.
- Ein übersprungener Server-Selbsttest wird seit dem 2. Dezember 2026 als `skipped` geführt und blockiert den Gesamtlauf; er zählt nicht als bestandener Schritt.
- Am 3. Dezember 2026 bestanden die Zwei-Büro-, Fassungs- und Privatfrageprüfungen in PGlite; historische Fassungsbezüge und offene Fragen blieben erhalten. Ein angemeldeter Browser- und ein Live-Selbsttest-Lauf wurden nicht ausgeführt.
- Die zentrale Detailansicht und die Markierungsaktion wurden mit Komponenten- und Datenbanktests geprüft, aber nicht in einem angemeldeten Browser visuell begutachtet.
- Es gibt keine lokalen Gesetzesakten mehr; strukturierte Normbezüge setzen einen veröffentlichten zentralen Rechtsakt voraus. Ohne veröffentlichte Fassung bleibt nur der Freitextweg.
- Ein archivierter zentraler Rechtsakt bleibt an bestehenden Zuordnungen lesbar, kann aber nicht neu zugeordnet werden.

### `knowledge.law-proceedings`

- Bearbeiten und Entfernen sind sowohl im Reiter „Parlamentarische Vorgänge“ der Gesetzesakte als auch direkt an jedem Gesetzesbezug der PARLIS-Ansicht verfügbar; beide Wege nutzen dieselben revisionssicheren RPCs.
- Das Bearbeiten ändert ausschließlich Beziehungstyp, Normbezug und interne Anmerkung; Gesetz, Vorgang und Wahlperiode bleiben als Identität unverändert.
- Das Entfernen löscht die Zuordnung, nicht die PARLIS-Originaldaten; der append-only-Verlauf bleibt erhalten.
- Der Beziehungstyp ist eine fachliche Einordnung und kein amtlicher Verfahrensstatus; PARLIS-Originaldaten bleiben unverändert und werden nicht dupliziert.
- Interne Anmerkungen und Bezüge liefert ausschließlich der mandantenbezogene RPC für aktive Mitgliedschaften; öffentliche PARLIS-Daten enthalten sie nicht.
- Mandantenübergreifende Schreibversuche, zusammengesetzte Fremdschlüssel und die PARLIS-Schreibsperre prüft der separate PGlite-Datenbanktest; ein Browserpfad wird nicht geprüft.
- Am 2. Dezember 2026 wurden die PGlite- und Vitest-Prüfungen bestanden. Die Zuordnung aus der Akte und aus PARLIS wurde nicht angemeldet im Browser durchgeklickt; ein Selbsttest-Center-Lauf fand nicht statt.
- Am 4. Dezember 2026 wurden Bearbeiten und Entfernen mit Komponententests abgesichert; ein angemeldeter Browser-Klicktest wurde nicht ausgeführt.
- Gesetzestexte und Rechtsakte werden ausschließlich zentral vom Super-Admin bereitgestellt; Büros ordnen nur PARLIS-Vorgänge zu.

### `knowledge.law-chronicle`

- Die Chronik ist eine Leseansicht; sie legt keine Ereignisse an und verändert keine Quellobjekte.
- Für internes Wissen existiert kein separates historisches Ereignisdatum. Die Chronik nutzt das Dokumentationsdatum der Antwort und weist Wissensstand, Rechtsstand und Erfassungsdatum getrennt aus; eine Wahlperiode wird daraus nicht abgeleitet.
- Wissensereignisse sind auf Prüfung, Prüfanforderung und die Änderung eines Gesetzesbezugs begrenzt; das Anlegen eines Gesetzesbezugs erscheint nicht in der Chronik. Jede weitere Metadatenänderung würde die Chronik überladen.
- Ein Browserpfad und die visuelle Darstellung werden nicht automatisiert geprüft; die Regeln, der Hook und die Komponente sind durch Vitest abgedeckt.
- Am 2. Dezember 2026 wurde die Chronik über zwei Wahlperioden (17 und 18) im PGlite-Test geprüft; die PGlite- und Vitest-Prüfungen bestanden. Ein angemeldeter Browserlauf und ein Lauf im Selbsttest-Center wurden nicht ausgeführt und gelten nicht als bestandener Geschäftsprozess.
- Die Chronik ist an den zentralen Rechtsakt gebunden; lokale Gesetzesakten mit eigenen PARLIS-Verknüpfungen gibt es nicht mehr.
- Bei mehreren Gesetzesbezügen derselben Frage zur selben Akte nennt ein law_link_updated-Ereignis bewusst keine Norm und keinen Rechtsstand. Das Ereignis ist auf die Frage bezogen und identifiziert keinen einzelnen Link, daher wäre jede Normangabe womöglich falsch. Eine eindeutige Zuordnung bräuchte einen Linkbezug im Ereignis.

### `knowledge.law-faction-notes`

- Der PGlite-Test prüft Rollen, Büro-Verknüpfung, Revisionsschutz, den leichten Sichtbarkeitskontext und direkte Tabellensperren; der Vitest-Lauf prüft, dass ohne Fraktion keine Note geladen und im Fraktionsmandanten kein zusätzlicher Kontext-RPC ausgelöst wird. Ein angemeldeter Browser-Klicktest der Reader-Karte und ein echter Zwei-Tab-Aktualisierungstest wurden nicht ausgeführt.
- Der Vermerk wird bewusst nicht in die Wissenssuche aufgenommen und nicht als Wissensbeitrag gezählt.
- Es gibt genau einen offiziellen Vermerk je Fraktion und dauerhafter Norm; mehrere parallele Fraktionsvermerke sind nicht vorgesehen.
- Beim endgültigen Purge einer Akte werden die Fraktionsvermerke über den Fremdschlüssel kaskadierend gelöscht; der Purge-Hinweis zählt sie und verlangt eine ausdrückliche Bestätigung. Geprüft in scripts/test-legal-security-hardening.mjs (Tabelle im Harness simuliert, echte RPCs in scripts/test-fraktion-roles.mjs).

### `knowledge.law-provision-notes`

- RLS und RPCs werden im PGlite-Datenbanktest mit zwei Büros geprüft; ein Browser-Klicktest der Notizoberfläche wurde nicht ausgeführt.
- Notizen werden bewusst nicht in die Wissenssuche aufgenommen und nicht als Wissensbeitrag gezählt.
- Beim endgültigen Purge einer Akte werden die Notizen über den Fremdschlüssel kaskadierend gelöscht; der Purge-Hinweis zählt sie und verlangt eine ausdrückliche Bestätigung. Geprüft in scripts/test-legal-security-hardening.mjs.

### `knowledge.legal-usage`

- Die Auswertung zählt Wissensverknüpfungen, Notizen, Suchanfragen und gezielt geöffnete Normen; Scroll-Lesen ohne Normbezug und Verweildauer werden nicht gemessen.
- Suchbegriffe und erfolglose Suchen erscheinen erst ab zwei beteiligten Büros, Normaufrufe ab drei Aufrufen; kleinere Gruppen bleiben bewusst unsichtbar.
- Normaufrufe werden je 30-Sekunden-Fenster dedupliziert und bei 500 Aufrufen pro Norm und Tag begrenzt; es werden keine Konten-, Büro-, Sitzungs- oder IP-Kennungen für die Deduplizierung gespeichert.
- Suchzahlen vor dem Ausrollen stammen aus der einmaligen Altbestandsübernahme und sind auf den letzten Nutzungstag datiert; neue Aufrufe zählen tagesgenau.
- Ein Browser-Klicktest der Registerkarte wurde nicht ausgeführt; RPC-Vertrag, Aggregation und Mindestgruppengrößen sind im PGlite-Test geprüft.

### `knowledge.legal-quality`

- Der Prüflauf leitet Fälle nur aus dem gespeicherten Bestand ab; ein fachliches Urteil über die Richtigkeit einer Fassung ersetzt er nicht.
- Doppelte Fassungen werden über Fassungsart und Gültigkeitsbeginn erkannt, Widersprüche über überlappende veröffentlichte Gültigkeit; rein inhaltliche Abweichungen ohne Datumsbezug bleiben der fachlichen Prüfung vorbehalten.
- Der Browser-Klicktest von Qualitäts- und Konflikteseite wurde nicht ausgeführt; RPC-Vertrag, Statuswechsel, Revisionsschutz und Verlauf sind im PGlite-Test geprüft.
- Die farbige Darstellung wurde nicht in einem echten Browser visuell geprüft; Offsets, Kontext, Fassungs- und Absatzgrenzen sind über Unit-, Komponenten- und Reader-Tests abgedeckt.
- Alte Markierungen ohne Offsets und ohne eindeutigen Kontext bleiben ungefärbt, statt eine falsche Textstelle zu markieren; sie bleiben in der persönlichen Liste sichtbar und löschbar.

### `knowledge.law-annotations`

- Zitat-, Kontext- und Absatzgrenzen werden auch bei direkt aufgerufenen RPCs geprüft; ein bestehender Grenzverstoß lässt die Constraint-Validierung sichtbar fehlschlagen, statt Daten zu bereinigen.
- Markierungen werden als eigenständige Liste unter dem Normtext geführt und nicht als farbige Inline-Hervorhebung in den Fließtext gerendert.
- Die Übernahme auf eine andere Fassung prüft nur, ob der markierte Wortlaut dort noch vorkommt; eine inhaltliche Bewertung der Änderung findet nicht statt.
- Erwähnungen werden als @[Name](Konto-ID) eingefügt und serverseitig ausgewertet; eine Vorschlagsliste beim Tippen von @ gibt es nicht.
- Die Benachrichtigung wird nur an aktive Büromitglieder zugestellt; Push- und E-Mail-Zustellung folgen den bestehenden Benachrichtigungseinstellungen.
- Aufgabenbezüge listen nur Aufgaben, die die normalen Aufgabenrichtlinien sichtbar machen; der Reader ist keine zweite Aufgabenpflege.
- Ein Browser-Klicktest von Clipboard, Auswahlmenü und Verlaufsdarstellung wurde nicht ausgeführt; geprüft sind Regeln, Komponenten- und Datenbankpfade.
- Identische Markierungen derselben Person in zwei Büros werden im PGlite-Test geprüft; der Selbsttest legt nur das aktive Büro an, und ein Browserpfad für den Bürowechsel wird nicht ausgeführt.

### `knowledge.legal-watchlist`

- Beobachtet werden nur Akten und Themen; Suchbegriffe, Normen und einzelne Fassungen sind bewusst kein Ziel, um keine Personendaten oder Interessenprofile abzuleiten.
- Themen melden nur neue Fassungen bereits zugeordneter Akten; eine spätere Themenzuordnung löst keine Meldung aus.
- Ein Rückzug nennt keinen Fassungslink, weil die zurückgezogene Fassung nicht mehr öffentlich lesbar ist.
- Die Meldungen verwenden die bestehenden Benachrichtigungseinstellungen; ein eigener Zustellweg oder Push-Kanal wurde nicht ergänzt.
- Ein Browser-Klicktest von Schalter und Beobachtungsseite wurde nicht ausgeführt; RPC-Vertrag, RLS, Meldungsinhalte, Deduplizierung und Themen-Merge sind im PGlite-Test geprüft.

### `knowledge.law-change-impacts`

- Die Auswertung ist rein lesend: Sie verändert weder Wissenseinträge noch Fraktions-Fachvermerke und legt keine Zeilen an. Wiederholte Aufrufe liefern dasselbe Ergebnis; der PGlite-Test prüft das.
- Ohne ausdrückliche Fassung wird die jüngste veröffentlichte Fassung verglichen. Ein historischer Stand wird nur ausgewertet, wenn er veröffentlicht ist; der Vergleich bleibt auf Fassungen beschränkt, die nicht jünger als die gewählte Fassung sind.
- Ohne vorherige veröffentlichte Fassung gibt es keinen Vergleich; die erste Veröffentlichung ist keine Normänderung und liefert keine betroffenen Einträge.
- Fraktions-Fachvermerke haben keinen eigenen Fassungsbezug und hängen an der dauerhaften Norm; sie erscheinen auch dann als Prüfhinweis, wenn nur der Wortlaut einer Fassung geändert wurde.
- Der Hinweis ersetzt keine juristische Prüfung und bestätigt nicht, dass der Gesetzestext heute unverändert gilt.
- Ein echter Browser-Klicktest der Oberfläche und ein Lasttest gegen einen großen Bestand wurden nicht ausgeführt; abgedeckt sind PGlite-, Regel-, Hook- und Selbsttest-Schritt-Prüfungen.

## Nicht zugeordnete Prüfkandidaten

### Routen (0)

- Keine.

### Edge Functions (0)

- Keine.

### Datenbankfunktionen ohne Zuordnung (0)

Diese Liste ist heuristisch gefiltert (technische Präfixe gelten als Hilfsfunktionen). Sie ist ein Prüfauftrag, keine automatische Aussage über Verwaistheit.

- Keine.

### Registrierte Selbsttests ohne Funktionszuordnung (0)

- Keine.

### Seitenmodule ohne Funktionszuordnung (0)

Heuristik: Seiten unter `src/pages` ohne Verweis in `evidence` oder `components` einer Funktion. Der Befund ist ein Prüfauftrag, keine Löschfreigabe.

- Keine.

## Dokumentierte Ausnahmen

Ausnahmen liegen versioniert in `src/features/feature-catalog/exceptions.json`; jede benötigt `kind`, `key` und `reason`.

| Art | Objekt | Begründung |
|---|---|---|
| page | `src/pages/NotFound.tsx` | Technische Fallback-Seite für unbekannte Routen ohne eigenständigen fachlichen Funktionsumfang; Verhalten wird durch den Router bestimmt. |
| rpc | `case_timeline_event_json` | Reine Abbildungsfunktion für den gespiegelten Verlauf; wird ausschließlich von den Triggern case_item_timeline_append_only/mirror_case_item_timeline_event und im Migrationsbackfill aufgerufen, nie direkt von der Oberfläche. |
| rpc | `mirror_case_item_timeline_event` | Triggerfunktion auf case_item_timeline; fachlich gehört sie zu cases.timeline, ist aber kein aufrufbarer Endpunkt. |
| rpc | `case_item_timeline_append_only` | Triggerfunktion, die Änderungen und Löschungen am Verlauf abweist; kein aufrufbarer Endpunkt, geprüft über den Selbsttestschritt timeline-append-only. |
| rpc | `storage_folder_uuid` | Technische UUID-Hilfsfunktion aus dem generierten Schema. Im Repository ist kein fachlicher Client-Aufruf belegt. |
| rpc | `law_provision_notes_guard_published_version` | Triggerfunktion auf law_provision_notes; sie verhindert Notizen an unveröffentlichten Fassungen und ist kein aufrufbarer Endpunkt. Geprüft in scripts/test-legal-security-hardening.mjs. |
| rpc | `private.law_fraktion_note_context` | Interner Resolver für den Fraktions-Fachvermerk; löst Fraktion, verknüpftes Büro und Schreibrolle serverseitig auf. Kein öffentlicher Endpunkt, sondern ausschließlich von den drei Fach-RPCs aufgerufen. |
| rpc | `private.beschlussregister_allowed` | Interner Freigabehelfer des Beschlussregisters; prüft Freischaltung, Mitgliedschaft und Mandantenkontext serverseitig. Kein aufrufbarer Endpunkt, sondern von den Register-RPCs verwendet. |
| rpc | `private.beschlussregister_filter` | Interner Filtervalidator des Beschlussregisters; normalisiert und prüft die Filter-Whitelist. Wird ausschließlich von get_fraktion_decision_register aufgerufen. |
| rpc | `private.beschlussregister_item` | Interne Projektion eines Registereintrags; setzt Fassung, Runden, Zuständigkeiten, Veröffentlichungen, Folgeaufgaben und Umsetzung zusammen. Kein öffentlicher Endpunkt. |
| rpc | `private.beschlussregister_rows` | Interne Zeilenquelle für Zählungen und Keyset-Pagination des Registers; wendet Suche, Filter und Zugriffsprüfung an. Wird nur von get_fraktion_decision_register aufgerufen. |
| rpc | `private.beschlussveroeffentlichungen` | Interne Projektion der veröffentlichten Beschlusszusammenfassungen über Beratungsvorgang und Austauschpaket. Wird ausschließlich von den Registerfunktionen aufgerufen; das Paket besitzt keine decision_id. |
