# Architektur für Fraktion und Abgeordnetenbüros

**Stand** 5. Dezember 2026 · **Repository-Basis** eda4b57d295f08e9ed0c6a6b4945205f293be63b

## Vereinfachtes Integrationsmodell (verbindlich ab 5. Dezember 2026)

Dieser Abschnitt ersetzt den bisherigen Zielvertrag für die Fraktion-Büro-Zusammenarbeit.
Ziel ist keine eigenständige parlamentarische Managementsoftware, sondern die
unkomplizierte gemeinsame Nutzung der vorhandenen Aufgaben-, Entscheidungs-,
Kommentar-, Benachrichtigungs- und Meine-Arbeit-Funktionen. Es gelten genau zwei
Arbeitsabläufe:

1. **Entscheidung mit Abgeordneten.** Ein parlamentarischer Berater erstellt eine
   normale Entscheidung im Fraktionsmandanten, wählt Abgeordnete als Teilnehmer und
   fügt bei Bedarf einen Entwurf bei. Die Abgeordneten sehen die Entscheidung unter
   *Meine Arbeit*, antworten mit Ja, Nein oder Enthaltung, und der Berater sieht
   Antworten und Ergebnis in der bestehenden Entscheidungsübersicht.
2. **Aufgabe vom Büro an den Berater.** Ein Abgeordnetenbüro erstellt eine normale
   Aufgabe und weist sie einem parlamentarischen Berater der zugeordneten Fraktion zu.
   Der Berater sieht die Aufgabe unter *Meine Arbeit*, bearbeitet sie, ergänzt seine
   Antwort und gibt sie an das Büro zurück. Das Büro sieht jederzeit den normalen
   Bearbeitungsstatus.

Grundlagen und Grenzen:

- Verwendet werden ausschließlich die vorhandenen Fachfunktionen. Die
  Aufgaben-Stafette wird nur für die Rückgabe der Aufgabe genutzt.
- Zugriff entsteht ausschließlich durch die ausdrückliche Zuordnung am Objekt:
  Teilnahme an der Entscheidung bzw. Zeile in `task_assignees`. Nicht zugewiesene
  interne Büro- und Fraktionsdaten bleiben geschützt.
- Fraktion und Büro verbindet allein eine aktive, zeitlich gültige
  `fraktion_buero_links`-Zuordnung (`private.active_link_between`).
- Der aktive Mandant wird nicht gewechselt: Jede Anfrage trägt den Mandanten des
  Objekts (`x-tenant-id`, `DecisionRequestContext`); die Fraktionsteilnahme der
  Abgeordneten folgt aus der abgeleiteten Mitgliedschaft, die Aufgabenfreigabe aus
  `public.task_linked_access` und `list_task_assignees`.
- Empfängerauswahl: eigene aktive Mitglieder sowie – aus einem Büro – die
  parlamentarischen Berater der zugeordneten Fraktion bzw. – aus der Fraktion – die
  Abgeordneten der zugeordneten Büros.
- Nicht mehr benötigt und deshalb nicht weiter ausgebaut (Bestand und Daten bleiben
  erhalten): Austauschpakete (`fraktion_exchange_*`), die Berater-Werkbank als
  eigener Fraktionsvorgang, Kollaborationsbestätigungen (`tenant_collaborations`),
  Fraktions-Fachvermerke, Arbeitskreise, Beschlussregister und zusätzliche
  Freigabeketten. Die Abschnitte 2–7 dieses Dokuments bleiben als Bestandsaufnahme
  und Sicherheitsinventar gültig; ihre Zielaussagen zu diesen Modulen sind nicht mehr
  verbindlich.
- Abnahme der beiden Arbeitsabläufe: getrennte Konten, ein Büro mit Abgeordnetem und
  ein Fraktionsberater, gemeinsame Zuordnung; Prüfung von Anlage, Empfängerauswahl,
  Antwort, Rückgabe, Sichtbarkeit des Status und Sperre nach Zuordnungsende.
  Datenbanktest: `npm run test:fraktion-shared-workflows:db`.

Das Zielmodell ist verbindlich für die Umsetzung. Eine Installation betreibt null oder eine Fraktion und beliebig viele eigenständige Abgeordnetenbüros. Fraktion und Büros sind gleichrangige Mandanten mit eigenen Daten, Mitgliedschaften und Berechtigungen. Eine Person kann mit demselben Konto in mehreren Mandanten mitarbeiten. Jede fachliche Berechtigung auf Mandantendaten entsteht durch eine ausdrückliche Mitgliedschaft im betreffenden Mandanten und eine dort erlaubte Aktion. Mandantenübergreifend werden ausschließlich freigegebene, versionierte Datenpakete ausgetauscht.

Die Bestandsanalyse stützt sich auf den Checkout, die aktive Migrationskette ab der Schema-Baseline und die Anwendungspfade im Quellcode. Historische Migrationen dienen der Einordnung. Die tatsächlich ausgerollten Policies, Grants und Edge Functions wurden auf keiner laufenden Supabase-Instanz geprüft. [Deployment-Grundlage][deploy]

Der [Prüfbericht zur Umsetzung](fraktion-audit.md) dokumentiert den bestätigten Deploymentstand, die nachgelagerten Korrekturen und die verbleibenden Abnahmepunkte A1–A3.

## Mandantenfundament im Repository

Die Migration `20261204000000_fraktion_tenant_foundation.sql` ergänzt `tenants.tenant_type`. Bestehende Mandanten und bisherige Aufrufe ohne Typ bleiben `buero`, einschließlich Vorlagen und deaktivierter Datensätze. Namen und Einstellungen werden bei der Zuordnung nicht ausgewertet. Eine bestehende Fraktion, die im Bestand bereits als Büro geführt wurde, erfordert eine geprüfte Umklassifizierung. Die Neuanlage im vorhandenen Assistenten akzeptiert `fraktion` mit Grundeinstellungen und ohne Bürokonto. Der eindeutige Index zählt auch die deaktivierte Fraktion.

`fraktion_buero_links` speichert die organisatorische Zuordnung. Plattformadministratoren verwalten sie per Datenbankschnittstelle. `tenant_collaborations` bleibt für eine spätere fachliche Zusammenarbeit vorgesehen. Eine Organisationszuordnung übernimmt keine vorhandene Kollaborationsfreigabe und ändert keine Fach-RLS. Sie leitet ausschließlich die Fraktionsmitgliedschaft der Abgeordneten des Büros ab (`abgeordneter`, Migration `20261204010200`): Lesen und persönliche Stimme in Fraktionsverfahren, kein Fraktionsarbeitsbereich, keine Berater-Werkbank, keine Arbeitskreise und keine Mitgliederverwaltung. Mit dem Ende der Zuordnung endet diese abgeleitete Mitgliedschaft; Fassungs-, Runden- und Stimmhistorie bleiben erhalten.

- Eine Zuordnung hat eine aktive Fraktion und ein aktives Büro, das keine Vorlage ist. Das Intervall beginnt einschließlich `valid_from` und endet ausschließlich `valid_until`. Ein leeres Enddatum steht für ein offenes Intervall. Pro Büro sind Überschneidungen gesperrt. Mehrere Büros können parallel derselben Fraktion angehören.
- Bei einem geplanten Wechsel wird die bisherige Periode gekürzt und die folgende ab demselben Zeitpunkt angelegt. Beide Schritte gehören in dieselbe Transaktion. Endpunkte und Beginn eines vorhandenen Eintrags sind unveränderlich. Noch nicht begonnene Perioden können in der Plattformverwaltung storniert werden. Begonnene Perioden bleiben erhalten und lassen sich nur beenden bzw. kürzen.
- Deaktivierung suspendiert die Zuordnung in `fraktion_buero_aktive_links`. Reaktivierung stellt eine zeitlich noch gültige, nicht beendete Zuordnung wieder her. Für eine dauerhafte Trennung muss die Periode ausdrücklich beendet werden. Fremdschlüssel sperren die physische Löschung verknüpfter Mandanten, auch bei historischen Perioden.
- `npm run test:tenant-foundation:db` führt nach `npm ci --prefix tests/database` die SQL- und RLS-Prüfungen aus. `npm run test:tenant-provisioning` prüft Altaufrufe und Fraktionsanlage im Edge-Handler. Der Selbsttest „Zugriffsschutz“ prüft die für die aktuelle Rolle sichtbaren Zuordnungen lesend.

[Migration](../supabase/migrations/20261204000000_fraktion_tenant_foundation.sql) · [Datenbanktest](../scripts/test-tenant-foundation.mjs) · [Provisionierungstest](../scripts/test-tenant-provisioning.mjs)

## 1. Bestand und Handlungsbedarf

| Bereich | Befund im Repository | Konsequenz für das Zielmodell |
| --- | --- | --- |
| Mandanten und Provisionierung | `tenants` trägt Stammdaten, Settings, Aktiv- und Vorlagenstatus. Ein fachlicher Mandantentyp und eine Datenbankregel für höchstens eine Fraktion fehlen. `user_tenant_memberships` ist je Person und Mandant eindeutig und enthält `role` und `is_active`. Der vorhandene Assistent und `manage-tenant-user` provisionieren Büros, Standarddaten und optional Konten. | Mandantentyp, Eindeutigkeit und Lebenszyklus im Schema verankern. Provisionierung, Standarddaten und Wiederanlauf im vorhandenen Pfad erweitern. [Baseline – Mandanten][db-tenants] · [Provisionierung][seed] · [Benutzerverwaltung][manage] |
| Browser-Scope | `TenantProvider` lädt aktive Mitgliedschaften, speichert die Auswahl pro Nutzer, nimmt ersatzweise den ersten verfügbaren Eintrag und unterstützt `switchTenant`. Offline liest er einen gespeicherten Mitgliedschaftsstand. Scope-Wechsel bricht Queries ab und leert den Query-Cache. `createTenantScopeFetch` begrenzt registrierte PostgREST-Relationen, prüft unterstützte RPC-Argumente, setzt für ausgewählte Edge Functions `x-tenant-id` und verwirft veraltete Antworten. Storage und Realtime laufen außerhalb dieses Filters. | Vorhandene Scope- und Revisionslogik für explizite Request-Kontexte verwenden. Erster-Treffer-Fallback und veränderliche globale Auswahl aus dem fachlichen Ablauf entfernen. [`TenantProvider`][tenant-provider] · [Fetch-Guard][fetch] · [Relationsregister][registry] |
| Edge-Guards | `requireTenantAccess` authentifiziert den Bearer-Token, prüft die Konsistenz von Header und Parameter und sucht eine aktive Mitgliedschaft. Ohne Mandantenangabe lässt der Helper genau eine Mitgliedschaft als Rückfall zu. Nicht jeder Endpunkt verwendet diesen Pfad. | Für Fachendpunkte expliziten Kontext, Mandantenaktivität, Objektzugehörigkeit und Aktionsrecht verlangen. Technische und öffentliche Endpunkte über ihre jeweils eng begrenzten Verträge prüfen. [Edge-Guard][edge] · [Mandantenauflösung][edge-policy] · [Funktionsmatrix][function-matrix] |
| RLS und Referenzen | `get_user_tenant_ids` und `is_tenant_member` lesen aktive Mitgliedschaften. Aufgaben und Kontakte verwenden in der Baseline die Menge der zugänglichen Mandanten. Fallvorgänge verwenden zusätzliche Objektprüfungen. Diese Policies kennen die im Browser gewählte Ansicht nicht. `guard_tenant_references` schützt auf angebundenen Tabellen vor Umhängung und prüft passende einspaltige Fach-FKs. Identitätstabellen sowie indirekte oder untypisierte Referenzen brauchen eigene Prüfungen. Die genannten Mitgliedschaftshelfer prüfen `tenants.is_active` derzeit nicht. | RLS nach tatsächlich wirksamer Policy-Kombination prüfen. Mandantenstatus und Aktions- bzw. Objektprüfung ergänzen. Fach-FKs innerhalb eines Mandanten per zusammengesetztem FK oder vorhandenem Guard absichern. [Baseline – Helfer][db-members] · [Referenz-Guard][db-guard] · [Baseline – Aufgaben-RLS][db-task-rls] |
| Rollen und Plattformrechte | `useResolvedUserRole` fragt zuerst die Mitgliedschaft ab, fällt auf `user_roles` zurück und kombiniert das Ergebnis mit globalen Admin-Flags aus `is_admin` und `has_role`. Benutzerverwaltung schreibt teilweise beide Rollenquellen. `is_tenant_action_allowed` verwendet bereits einen zentralen Evaluator, der bei fehlender Regel standardmäßig erlaubt und Superadmins privilegiert. Die Audit-RLS kombiniert beispielsweise Mitgliedschaft im Zielmandanten mit dem globalen `is_admin`. Für Plattformrechte bestehen zudem verschiedene Pfade über `superadmin_users` und Edge-Claims bzw. `platform_roles`. | Mitgliedschaft als einzige Quelle fachlicher Rollen verwenden. Plattformrechte auf eigene Aktionen begrenzen und auf eine serverseitige Quelle konsolidieren. Verbleibende globale Aufrufer, Rückfälle und implizite Erlaubnisse inventarisieren und ablösen. [Rollen-Hook][role] · [Action-Hook][action] · [Evaluator][db-action] · [Audit-RLS][db-audit] · [Benutzerverwaltung][manage] |
| Mandantenkollaboration | `tenant_collaborations` bildet ein geordnetes Paar ab und besitzt Freigabespalten, Typ und Aktivstatus. Die RLS erlaubt aktiven Abgeordneten einer der Seiten direkte Änderungen. Sie erzwingt weder die Zuständigkeit für den jeweiligen Freigabeschritt noch die serverseitige Herkunft der eingetragenen Freigaben. `TenantCollaboration` setzt diese Felder clientseitig. Im geprüften Code ist keine produktiv eingebundene Route für diese Komponente und kein fachlicher Zugriff erkennbar, den eine solche Zeile vermittelt. Der Selbsttest-Katalog führt die Tabelle als ausstehend. | Tabelle als Beziehung wiederverwenden, direkte Client-Mutationen abstellen und Freigaben per RPC durchsetzen. Der Bestand gilt bei der Migration als ungeprüft. [Schema][db-collab] · [Kollaborations-RLS][db-collab-rls] · [Komponente][collab] · [Selbsttest-Abdeckung][coverage] |
| Entscheidungen | `model.ts` und `api.ts` bündeln Frontend-Modell und Aufrufe. Datenbank-RPCs, Trigger und Guards regeln Abstimmung, Phasen, Quorum, Ergebnis, typisierte Bezüge und Folgeaktionen. Stimmen werden über `decision_response_record` geschrieben. Lesehelfer verlangen aktive Mitgliedschaft und fachliche Sichtbarkeit. Die expliziten RPC-Overloads prüfen Mandant und Objekt, Kindtabellen prüfen den Geltungsbereich über die jeweilige Entscheidung. Token, Storage, Realtime und Zustellung haben eigene Zugriffspfade. | Engine, Abstimmung und Zustellung für beide Mandantentypen wiederverwenden. Rollenprüfungen und Nebenpfade prüfen. Fraktionsbeschlüsse und Bürovoten bleiben jeweils im eigenen Mandanten. [Modell][decision-model] · [API][decision-api] · [RPC-Scope][decision-scope] · [RLS und Storage][decision-security] · [Schreibpfad][decision-write] |
| Entscheidungs-RLS im Detail | Die aktive Kette ersetzt die mandantengebundene INSERT-Policy, enthält aus der Baseline aber zusätzlich `task_decisions_insert_policy` als permissive Policy mit Erstellerprüfung. Permissive Policies werden per ODER verknüpft. Die zentrale API enthält außerdem ein direktes UPDATE für Metadaten. Die Storage-Lesepolicy enthält einen separaten Zweig für den eigenen Upload-Ordner. | Direkte INSERT-/UPDATE-Grants, alle wirksamen Policies und Trigger sowie Storage-Zugriff nach Widerruf in einer migrierten Testinstanz prüfen. Fachliche Erstellung in einen mandantengeprüften Pfad konsolidieren und pauschale Nebenpfade schließen. [Baseline – zusätzliche INSERT-Policy][db-decision-insert] · [Aktive Härtung][decision-security] · [API][decision-api] |

Der ausgeführte Befehl `npm run check:tenant-scope` meldet `law_catalog_pins` als fehlenden Eintrag im Scope-Register. Das ist eine belegte Abweichung im Browser-Guard. Die RLS der Tabelle wird separat in der Migration definiert. Der Check ersetzt keine Prüfung aktiver Serverberechtigungen. [Scope-Check][scope-check] · [Katalogmigration][law-pins]

## 2. Verbindliche Mandantengrenzen

1. **Eine Installation, zwei Mandantentypen.** `tenants` erhält einen serverseitig kontrollierten Typ `buero` oder `fraktion`. Ein partieller Unique-Index über den Typ erzwingt maximal eine Zeile vom Typ `fraktion`, auch bei paralleler Provisionierung und im deaktivierten Zustand. Eine deaktivierte Fraktion wird reaktiviert oder kontrolliert stillgelegt. Vorlagen bleiben ohne Fachzugriff und sind keine Fraktionen. Eine Umklassifizierung ist eine geprüfte Migration.
2. **Ein Eigentümer je Fachobjekt.** Aufgaben, Vorgänge, Kontakte, Briefe, Dokumente, Termine, HR-Daten, Notizen, Entscheidungen sowie mandantenspezifische Konfiguration besitzen genau einen Mandanten. Bei Kinddaten ohne eigene `tenant_id` steht der Eigentümer über einen eindeutigen Elternpfad fest. Reguläre Schreibpfade ändern den Eigentümer nicht. Referenzen auf Nutzeridentitäten ersetzen keine Prüfung ihrer Mitgliedschaft im Objektmandanten.
3. **Direkte Mitgliedschaft und explizite Rechte.** Zugriff setzt einen aktiven Mandanten, eine aktive Mitgliedschaft, eine für Rolle und Mandantentyp ausdrücklich erlaubte Aktion und gegebenenfalls Objektberechtigung voraus. Jede Prüfung gilt pro Operation. Mehrere Mitgliedschaften, gemeinsame Anmeldedaten, Freigaben, Vorlagen und organisatorische Zugehörigkeit erzeugen keine zusätzlichen Rechte. Unbekannte Rollen oder Aktionen und fehlende Regeln führen zur Ablehnung. UI-Sichtbarkeit und Modul-Flags können Rechte einschränken.
4. **Identität und Fachprofil getrennt.** Eine Person verwendet dieselbe Auth-Identität. Gemeinsame Identitätsfelder bleiben auf das erforderliche Minimum begrenzt. Bürobezeichnung, lokale Zuständigkeiten und vertrauliche Personaldaten bleiben in der zuständigen Mitgliedschaft bzw. dem lokalen Fachprofil. Der heutige Eintrag `profiles` pro `user_id` mit `tenant_id` braucht eine ausdrückliche Feldzuordnung und restriktive Mitgliederprojektionen. [Baseline – Profile und RLS][db-profiles]
5. **Gemeinsame Referenzdaten sind eine Positivliste.** Bereits öffentliche oder lizenzrechtlich freigegebene Referenzdaten wie der zentrale Rechtskorpus können gemeinsam gelesen werden. Persönliche Pins, interne Verknüpfungen und Zähler bleiben im Quellmandanten. Der gemeinsame Bestand verwendet nur explizit registrierte Quellen und Schreibaktionen. `NULL` in `tenant_id` schaltet keine Fachdaten frei. [Zentraler Rechtskatalog][law-pins]

### Zero-Switch

Zero-Switch bedeutet, dass Büroarbeit, fraktionsbezogene Freigaben und eigene Fraktionsaufgaben ohne manuellen Wechsel eines globalen Mandantenkontexts erreichbar sind. Die Anwendung zeigt den Kontext einer Ansicht bzw. Aktion an. Der Ausgangspunkt ist ein serverseitig aufgelöster Arbeitsplatz aus aktueller Mitgliedschaft und explizitem Einstieg. Eine hinterlegte Startpräferenz wird gegen die Mitgliedschaft geprüft. Bei Mehrdeutigkeit ohne gültigen Einstieg zeigt die Anwendung die zulässigen Arbeitsbereiche als Links an. Bei keiner gültigen Mitgliedschaft bleiben Fachansichten geschlossen.

- Eine Büro-Startseite lädt Büroobjekte im Kontext dieses Büros. Freigegebene Eingänge der Fraktion erscheinen im selben Arbeitsfluss über die Austauschprojektion. Bei eigener Fraktionsmitgliedschaft kann dieselbe Oberfläche separat autorisierte Fraktionsaufgaben anzeigen und direkt in die Fraktionsansicht führen. Die Fraktionsansicht liefert eigene Fachobjekte und ausdrücklich adressierte Eingänge. Eine Installation ohne Fraktion zeigt den normalen Büro-Arbeitsbereich.
- Jeder Fachrequest trägt genau einen Zielmandanten, gebunden an Route oder den geprüften Kontext der Aktion. Zwei autorisierte Arbeitsbereiche können unabhängig in Tabs geöffnet werden. Ein Deep Link bindet Mandant und Objekt und wird serverseitig autorisiert. IDs, Cache-Inhalte und Request-Header sind Eingaben zur Prüfung. Objekt-IDs, letzter Browserzustand und Reihenfolge der Mitgliedschaften wählen keinen Mandanten.
- Queries, Cursor, Realtime-Abonnements, Entwürfe und Offline-Queues sind mindestens nach Identität und Mandant getrennt. Bei Logout oder Widerruf werden die betroffenen Ansichten, Daten, Subscriptions und ausstehenden Änderungen gesperrt bzw. verworfen. Asynchrone Antworten eines veralteten Kontexts werden verworfen. Bereits versandte Schreibrequests bleiben an ihren ursprünglichen Request-Kontext gebunden.
- Fraktions- und Austauschdaten bleiben in der ersten Ausbaustufe online-only. Bestehende Büro-Offline-Funktionen speichern mandantengebunden, setzen einen überprüften, zeitlich begrenzten Berechtigungsstand voraus und revalidieren jede Mutation vor der Wiedergabe. Ein auf dem Server erfolgter Entzug wirkt dort sofort. Ein getrenntes Endgerät kann ihn erst bei Wiederverbindung oder Ablauf seines lokalen Zugriffsfensters feststellen.

### Fachliche Rollen

Die folgenden Rollen sind Soll-Rollen. Aktionen werden je Mandantentyp explizit im vorhandenen Berechtigungsmodell zugeordnet. Rollen bilden keine Hierarchie. Objektregeln gelten auch für Leitungsrollen.

| Geltung | Rolle | Ausdrücklicher Auftrag |
| --- | --- | --- |
| Büro | `abgeordneter` | Leitung des eigenen Büros, lokale Mitgliedschaftsverwaltung und Freigabe ausgehender Büromeldungen. Teilnahme und Entscheidung nach den jeweiligen Objektregeln. |
| Fraktion (abgeleitet) | `abgeordneter` | Ausschließlich aus einer aktiven `fraktion_buero_links`-Zuordnung des eigenen Büros. Lesen und persönliche Stimme in Fraktionsverfahren; kein Fraktionsarbeitsbereich, keine Berater-Werkbank, keine Arbeitskreise, keine Fachvermerke und keine Mitgliederverwaltung. Nicht von Hand vergebbar. |
| Büro | `bueroleitung` | Büroabläufe und erlaubte Verwaltungsaktionen im eigenen Büro. Freigabe eines Austauschs nur über ein ausdrücklich erlaubtes lokales Aktionsrecht. |
| Büro | `mitarbeiter` | Operative Arbeit im eigenen Büro, Entwürfe für einen erlaubten Austausch und Teilnahme an zugewiesenen Entscheidungen. |
| Büro | `praktikant` | Definierte lokale Leserechte und zugewiesene Aufgaben. Austauschfreigabe, Rollenverwaltung und HR-Daten bleiben gesperrt. |
| Fraktion | `fraktionsgeschaeftsfuehrer` | Bestehende untergeordnete Fraktionsmitgliedschaften verwalten. Weitere Freigaben erfordern ausdrücklich registrierte Aktionen. |
| Fraktion | `fraktionsmitglied` | Eigene Fraktionsarbeit und Teilnahme an ausdrücklich zugewiesenen Abstimmungen. Eine Büro-Rolle oder ein Mandat trägt diese Mitgliedschaft nicht automatisch ein. |
| Fraktion | `parlamentarischer_berater` | Fraktionsarbeitsbereich öffnen und Fraktions-Fachvermerke an Normen pflegen. Vorbereitung von Entscheidungen und Veröffentlichungen erfordert jeweils eine weitere Fachaktion. |
| Fraktion | `fraktionsverwaltung` | Fraktionsarbeitsbereich und Fraktionsmitgliedschaften einsehen. |
| Plattform | Plattformadministration | Mandanten und Plattformkonfiguration verwalten, Betrieb und Wiederherstellung durchführen. Fachlicher Inhalt setzt eine separat zugewiesene Fachmitgliedschaft voraus. Identitäts- und Inhaltsverwaltung bleiben getrennte Aktionen. |
| System | Dienstidentität | Zweckgebundene technische Aktionen wie Zustellung, Folgejob und Aufbewahrung. Jeder Lauf ist auf Mandant, Zielobjekt und erforderliche Aktion beschränkt. |

Die [verbindliche Rollen- und Aktionsmatrix](fraktion-permissions.md) dokumentiert die umgesetzten Fraktionsrechte.

## 3. Erlaubte Datenflüsse

Ein Austausch überträgt einen freigegebenen, minimierten Datenstand mit festem Empfänger und fachlichem Zweck. Der Ursprung behält das Original. Der Empfang erhält eine serverseitige Leseprojektion des freigegebenen Pakets. Zugriffe auf Quelldatensätze, Stimmzettel, Verzeichnisse und Quell-Datei-URLs sind ausgeschlossen.

| Richtung | Erlaubtes Paket | Freigabe und Wirkung |
| --- | --- | --- |
| Innerhalb eines Mandanten | Aufgaben, Akten, Personen- und Entscheidungsdaten im Rahmen der lokalen Rechte | Die bestehende Fach-API und die lokalen Objektregeln gelten. |
| Fraktion → konkret adressiertes Büro | Freigegebene Mitteilung, Handlungsempfehlung oder freigegebene Beschlusszusammenfassung. Zulässige Felder sind Titel, freigegebener Text, Datum, Ergebnis in freigegebener Form und gegebenenfalls Frist. | Freigabeberechtigte Person der Fraktion bestimmt pro Paket die Empfänger. Leserecht im Büro setzt aktive lokale Mitgliedschaft und die passende Empfängeraktion voraus. |
| Büro → Fraktion | Freiwillige, zweckgebundene Rückmeldung mit Betreff, Kategorie und freigegebenem Text. Auf ein empfangenes Paket kann über eine Austauschreferenz geantwortet werden. | Zuständige Person im Büro gibt jedes Paket frei. Die Fraktion erhält den freigegebenen Inhalt im lokalen Eingang. Keine automatischen Rückmeldungen über Annahme, interne Bearbeitung oder Erledigung. |
| Büro → Büro | Kein direkter Fluss im Zielmodell. | Die Fraktion kann ein neues eigenes Paket mit zulässigem Inhalt erstellen. Eingehende Büromeldungen können nicht weitergeleitet oder als Quelle für eine automatisierte Weitergabe eingebunden werden. |
| Freigegebener Referenzbestand → Fachmandant | Öffentliche oder freigegebene Referenzdaten aus definierten Katalogen. | Zugriff auf den Katalog gibt keine Auskunft über Nutzung oder Daten anderer Mandanten. |

### Ausnahme für Fraktions-Fachvermerke

`law_fraktion_notes` stellt pro Fraktion und dauerhafter Norm genau einen offiziellen Vermerk über `law_fraktion_note_get` bereit. Das RPC lässt aktive Fraktionsmitglieder und aktive Mitglieder eines zum Anfragezeitpunkt zugeordneten Büros zu. Es bindet den Mandantenparameter an den PostgREST-Anfragekontext. Die serverseitige Zuordnungsauflösung gilt ausschließlich für diesen Vermerk. Sie begründet weder Fraktionsmitgliedschaft noch Zugriff auf interne Aufgaben, Entscheidungen, Einzelstimmen, Archive, Anhänge oder Personenverzeichnisse.

Die Projektion enthält den Vermerktext, seine Revision, die Zeitpunkte, die Referenz auf die Norm und den Anzeigenamen der ursprünglich anlegenden Person. Die Profilzeile und ihre Kontokennung bleiben in der Datenbank. Das Ende der Zuordnung sperrt den nächsten Serverabruf aus dem Büro. Die Oberfläche prüft erneut beim Öffnen, bei Fensterfokus und alle 15 Sekunden im sichtbaren Fenster. Ihr Cache ist an Konto, Mandant und Norm gebunden. Schreibrecht braucht zusätzlich die aktive Fraktionsrolle `parlamentarischer_berater` und die Aktion `fraktion.law-note.write`.

- **Beziehung.** `tenant_collaborations` erhält eine eindeutige Fraktion–Büro-Paarung mit fester Zuordnung der Seiten. Beide aktiven Mandanten stimmen über getrennte, rollen- und seitengeprüfte RPC-Aktionen zu. Die Datenbank setzt die Identität der handelnden Person und den Zeitpunkt, erzwingt Zustandsübergänge und lässt jede Seite widerrufen. Der Empfänger eines Pakets muss beim Freigeben und Lesen zugelassen sein. Die Beziehung selbst gewährt keinen Zugriff auf Fachobjekte. Die Auswahl der Gegenstelle verwendet nur gezielt bereitgestellte Organisationsdaten.
- **Paket.** Ein gemeinsamer Austauschdienst speichert typisierte, größenbegrenzte Pakete mit Quellmandant, Zielmandant, Zweck, Version und Zustand. Freigeben und Widerrufen laufen transaktional über dieselbe Servergrenze. Freigegebene Fassungen sind unveränderlich. Korrekturen erzeugen eine neue freizugebende Version. Jeder Empfänger erhält eine eigene adressierte Zustellung. Eindeutige Idempotenzschlüssel und Sperren auf Beziehung und Paket verhindern doppelte Freigaben oder Zustellungen bei konkurrierendem Widerruf.
- **Inhalt und Widerruf.** Die erste Ausbaustufe erlaubt Text und definierte Metadaten. Kontakte, Bürgeranliegen, HR-Daten, Einzelstimmen, interne Kommentare, Rohprotokolle, Anhänge, Secrets, Kalender- und Mail-Rohdaten sind ausgeschlossen. Strukturierte Felder werden serverseitig validiert. Sachlich verantwortliche Personen prüfen Freitext vor Freigabe. Widerruf entzieht den Zugriff auf die freigegebene Ansicht und stoppt ausstehende Zustellung. Bereits wahrgenommene Inhalte sind nicht zurückholbar. Übernommene lokale Aufgaben sind eigenständige lokale Datensätze mit eigener Aufbewahrung und werden durch Widerruf nicht automatisch gelöscht. Bei Übernahme werden standardmäßig nur Austausch-ID und eine lokal bestätigte, auf das Nötigste beschränkte Aufgabenbeschreibung gespeichert.
- **Benachrichtigung.** Zustellung verwendet die vorhandenen Benachrichtigungs- und Outbox-Pfade. Meldungen außerhalb der App tragen einen neutralen Hinweis und einen authentifizierungspflichtigen Link. Der Worker prüft Beziehung, Paketstatus und aktuelle Empfängerrechte vor Übergabe an den Zielkanal. Zustellversuche verwenden einen stabilen Idempotenzschlüssel. Bereits an externe Anbieter übergebene Meldungen lassen sich nicht zurückziehen. IDs und Ereignisse aus fremden Mandanten erscheinen weder in unbeabsichtigten Benachrichtigungen noch in Suchtreffern, Zählern oder Vorschauen.

### Berater-Werkbank als Orchestrierung

Die Berater-Werkbank ist ein Fraktionsvorgang, kein neues Fachmodul. Sie speichert nur den internen Arbeitsstand und verweist auf die bestehenden Fachobjekte: Dossier, zentraler Rechtsakt, PARLIS-Referenz, Fassungshistorie, Runden mit der bestehenden Entscheidungsengine und Austauschpakete. Positionen, Talking Points, Norm-Notizen, persönliche Markierungen, Fraktions-Fachvermerke, Suche, Wissensansicht und Dossiers werden unverändert eingebettet. Jede Runde ist unveränderlich an die festgestellte Fassung gebunden; fachliche Freigaben sind administrativ, Mitzeichnung und Beschluss politisch, und ein politischer Beschluss setzt eine angenommene fachliche Freigabe derselben Fassung voraus. Eine abgelehnte Runde eröffnet die Überarbeitung, ein angenommener politischer Beschluss schließt den Vorgang. Die bestehende Entscheidungsengine bleibt für Teilnehmende, Mitzeichnung, Quorum, Ergebnis und Beschluss allein maßgeblich; die Werkbank übernimmt nur deren festgestelltes Ergebnis. Die Veröffentlichung nutzt ausschließlich `publish_fraktion_exchange_package`, erzeugt je ausdrücklich gewähltem Büro ein getrenntes, unveränderliches `beschlusszusammenfassung`-Paket und übernimmt den internen Entwurf nie automatisch als Text. [Berater-Werkbank](fraktion-berater-werkbank.md)

### Eine Entscheidungsarchitektur

Büroentscheidungen gehören dem Büro, Fraktionsentscheidungen der Fraktion. Dieselben Tabellen, UI-Modelle, API, Phasen-, Ergebnis- und Abstimmungsregeln, Folgeaktionen, Archivierung, Aufbewahrung und Zustellpfade gelten für beide Typen. Die bestehenden Entscheidungs-RPCs bleiben maßgeblich für Abstimmen, Rücknahme, Beschluss und Folgeaktionen. Stimmabgabe setzt fachliche Berechtigung und aktive Teilnahme im Mandanten der Entscheidung voraus. Der bestehende Ausschluss der erstellenden Person und die serverseitige Quorum- und Ergebnisberechnung gelten weiterhin. `visible_to_all` gilt ausschließlich innerhalb des Objektmandanten. Aufgaben-, Brief-, Termin- und weitere typisierte Referenzen bleiben im Mandanten der Entscheidung. [Domänenmodell][decision-domain] · [Phasen][decision-phase] · [Ergebnisregeln][decision-outcome] · [Typisierte Bezüge][decision-references]

Ein Büro kann aus einem freigegebenen Fraktionsbeschluss eine eigene Aufgabe oder Entscheidung ausdrücklich anlegen. Die Übernahme nutzt den vorhandenen lokalen Schreibpfad und eine eindeutige Referenz auf das empfangene Paket. Sie erzeugt weder eine gemeinsame Abstimmung noch eine automatische Statuskopplung. Bestehende E-Mail- und Matrix-Wege rufen weiterhin den zentralen Abstimmungspfad auf. Tokens bleiben auf Teilnehmer, Entscheidung und Mandant beschränkt und werden bei Verwendung gegen Berechtigung, Ablauf und Widerruf geprüft. Austauschpakete vergeben keine Stimm-Tokens. [Token-Regeln][decision-token] · [Entscheidungs-Outbox][decision-outbox]

## 4. Sicherheitsanforderungen

| Grenze | Verbindliche Umsetzung |
| --- | --- |
| Datenbank und API | Den expliziten Request-Mandanten gemeinsam mit der authentifizierten Identität auflösen. RLS für fachliche Tabellen und Storage aktivieren. Zugriff auf Alt- und Neuzeilen separat über `USING` und `WITH CHECK` absichern. Effektive Policies einschließlich permissivem ODER, restriktiver Policies und Grants prüfen. Fachzugriffe über PostgREST, Views und RPCs müssen serverseitig auf den angegebenen, autorisierten Mandanten begrenzt sein. Direkten Tabellenzugriff nur belassen, wenn die Datenbank denselben Scope auch ohne den App-Client erzwingt. Andernfalls über die vorhandenen, mandantengeprüften RPCs bedienen und unnötige Grants entziehen. Views im Aufruferkontext betreiben oder hinter eng begrenzten geprüften RPCs veröffentlichen. |
| Privilegierte Pfade | Die handelnde Person aus der verifizierten Identität ableiten und Freigabe- sowie Auditfelder serverseitig schreiben. `SECURITY DEFINER` mit festem, vertrauenswürdigem `search_path`, qualifizierten Referenzen und minimalen `EXECUTE`-Grants betreiben. `service_role` und Workers bleiben serverseitig. Auch sie erhalten für Fachoperationen einen expliziten fachlichen Mandanten und prüfen Objekt, Empfänger und Lebenszyklus. Plattformadmin-Zugriff über die serverseitige Plattformzuordnung konsolidieren. Verweigerung darf Existenz oder Inhalt eines fremden Objekts nicht offenlegen. |
| Dateien und externe Dienste | Private Buckets und objektbezogene Storage-Policies verwenden, Datei- und Metadatenzugriff gemeinsam prüfen. Zeitlich begrenzte Links nur nach aktueller Prüfung ausstellen. Für sofort widerrufbare Inhalte autorisierte Downloads pro Abruf verwenden, da bereits ausgestellte signierte URLs bis zum Ablauf gültig sein können. In der ersten Ausbaustufe bleiben Austauschdateien gesperrt. Secrets, Integrationskonten, Webhooks und Zielkanäle je Mandant binden. Öffentliche Endpunkte zweckgebunden absichern, Eingaben limitiert validieren und Rate Limits durchsetzen. [Funktionsmatrix][function-matrix] |
| Suche, Cache und Realtime | Mandanten- und Objektprüfung vor Suche, Aggregation und Pagination anwenden. Treffer, Autocomplete, Vorschauen, Nulltreffer, Counts, Fehlermeldungen, Cursor und Push-Inhalte dürfen keine andere Berechtigungsmenge offenbaren. Kindzeilen und Realtime-Kanäle an sichtbare Eltern oder geprüfte Projektionen binden. Freigabewiderruf und Mitgliedschaftsentzug entwerten Projektionen, Abonnements und Caches. [Entscheidungs-Realtime][decision-realtime] · [Entscheidungssuche][decision-search] |
| Audit und Betrieb | Bestehendes Audit für Mandantentyp, Mitgliedschaften, Beziehungen, Freigaben, Zustellfehler, Widerrufe und fachliche Übernahmen nutzen. Protokolliert werden Identität der handelnden Person oder des Dienstes, Zeitpunkt, Aktion, betroffene Mandanten, Objekt- oder Paket-ID und Ergebnis. Inhalte, Tokens und unnötige personenbezogene Angaben bleiben aus Logs und Metriken. Plattform und Mandant erhalten getrennte, berechtigungsgeprüfte Auditansichten. Export und Löschung berücksichtigen Quellpaket, Empfängerprojektion, Zustellaufträge und lokale Kopien mit dokumentierter Verantwortlichkeit und Aufbewahrung. Restore in isolierter Umgebung muss den aktuell gültigen Entzug vor erneuter Betriebsfreigabe berücksichtigen. [Audit][audit] · [Wiederherstellung][deploy] |

## 5. Komponenten und Verantwortlichkeit

| Entscheidung | Komponenten und geplante Arbeit |
| --- | --- |
| **Wiederverwenden** | Supabase Auth und bestehende Mandanten- und Mitgliedschaftstabellen. Bestehende Scope-, RLS- und Referenzmechanismen, den Edge-Guard und das Aktionsregister als technische Basis. Provisionierungsassistent, Seed-Funktionen und fachliche Module. Entscheidungsmodell, Response- und Lifecycle-RPCs, Follow-up-Jobs, Benachrichtigungen, Outbox, Audit und Selbsttest-Center. |
| **Erweitern und konsolidieren** | Mandantentyp und Singleton-Regel in `tenants`, typgültige Rollen in `user_tenant_memberships` und den vorhandenen Rollen-/Aktionskatalogen. Den bestehenden zentralen Resolver für fachliche Aktionen und Mitgliedschaft aus RLS, RPCs und Edge Functions verwenden. Im Browser liefert die Auflösung ausschließlich UI-Informationen. Office-/Fraktionsnavigation und expliziter Request-Kontext im bestehenden TenantProvider/Supabase-Zugriffspfad. Die aktive organisatorische Zuordnung `fraktion_buero_links` als einzige Beziehungsquelle des Austauschs; eine zusätzliche beidseitig bestätigte `tenant_collaborations`-Zeile ist nicht erforderlich. Entscheidungsguards und Modulfreigaben für beide Typen. Globale Legacy-Rollenpfade und zweite Plattformquelle nach Umstellung der Verbraucher stilllegen. |
| **Neu** | Ein typisiertes, serverseitig autorisiertes Austauschmodell für Pakete, Empfänger, Versionen und Lebenszyklus der Freigabe. Eine Leseprojektion für den adressierten Eingang und ein Übernahmevertrag für vorhandene Fachschreibpfade. Je Typ und Richtung werden Felder, Empfängeraktion und Freigabe im selben Austauschdienst ausgewertet. |

Es gibt pro Anliegen genau eine fachliche Implementierung. Fraktion und Büro verwenden dieselben Fachmodule, Identitäten, Entscheidungsengine, Aufgabenverwaltung und Zustellinfrastruktur. Sowohl Büro- als auch Fraktionsansichten stammen aus derselben Anwendung. Erweiterungen für einen Mandantentyp erfolgen über dessen explizite Aktionen, Modulkonfiguration oder Darstellungsvarianten.

## 6. Abnahmekriterien

Die Abnahme erfolgt auf einer vollständig migrierten isolierten Supabase-Instanz mit Fraktion F, Büros A und B, einem deaktivierten Mandanten, aktiven und widerrufenen Mitgliedschaften, einer Person mit verschiedenen Rollen in F/A/B, einer Person ohne Fachmitgliedschaft mit Plattformrolle sowie anonymem Zugriff und Dienstidentität. Zusätzlich wird eine Installation ohne Fraktion geprüft. Positiv- und Negativfälle müssen mit echten RLS-, API-, Storage- und Realtime-Rechten laufen.

| ID | Bestanden, wenn |
| --- | --- |
| A1 · Topologie | Eine Büroinstallation arbeitet ohne Fraktion. Mehrere Büros funktionieren unabhängig. Auch zwei parallele Provisionierungen erzeugen höchstens eine Fraktion. Deaktivierte Fraktionen geben keinen zusätzlichen Platz frei. Ein abgebrochener Provisionierungsschritt ist sicher wiederaufnehmbar. |
| A2 · Rollen | Eine Leitungsrolle in A gewährt in B und F nur das jeweils direkt Zugewiesene. Keine Rechte aus `user_roles`, aus einer unbekannten oder fehlenden Regel, aus einem abgelaufenen Claim, aus einer Beziehung oder aus einer anderen Mitgliedschaft. Plattformadministration kann den Betrieb verwalten. Fachzugriff ohne aktive Fachmitgliedschaft wird abgelehnt. Entzug wirkt bei nachfolgenden Serverzugriffen auch mit einem noch gültigen Login-Token. |
| A3 · Isolation | Mit Büro-A-Kontext bleiben Daten von B/F auch bei valider zusätzlicher Mitgliedschaft in separaten Arbeitsbereichen außerhalb dieses Requests. Fehlender Scope, widersprüchlicher Header/Payload, fremde Objekt-ID, Mandantenumhängung und Fremdverknüpfung werden abgewiesen. Deaktivierte Mandanten sind fachlich gesperrt. REST-Direktzugriffe, Kindtabellen, RLS-Policies, Views, Funktionen, Diagnosepfade, Storage, Realtime, Exporte und Such-/Zählresultate werden mitgeprüft. |
| A4 · Zero-Switch | Büroarbeit und autorisierte Fraktionsaktionen sind in einer Sitzung ohne Tenant-Switcher erreichbar. Zwei parallele Tabs mit verschiedenen Kontexten, direkte Links und Neuanmeldung behalten jeweils die richtige Mandantenzuordnung. Antworten werden ausschließlich im gültigen Ursprungskontext verarbeitet und nach Entzug oder Schließen des Kontexts verworfen. Offline-Replay wird bei falscher Identität, abgelaufenem Berechtigungsstand oder entzogener Mitgliedschaft blockiert. |
| A5 · Austausch | Die aktive organisatorische Zuordnung `fraktion_buero_links` ist die einzige Beziehungsquelle; eine zusätzliche beidseitig bestätigte `tenant_collaborations`-Zeile ist nicht erforderlich. Vor dem Zuordnungsbeginn, nach dem Zuordnungsende und bei deaktivierten Mandanten wird der Austausch abgelehnt; eine erneute Zuordnung beginnt ein neues Zeitfenster. Falsche Zielmandanten, verbotene Felder, unbefugte Empfänger, fehlende lokale Aktionen und Büro-zu-Büro-Austausch werden abgelehnt. Freigabe, Versionierung, Widerruf, wiederholte Übernahme und gleichzeitiger Retry hinterlassen höchstens den vorgesehenen Datensatz und keine doppelte Zustellung. Nach Zuordnungsende und Widerruf sind auch Suche, Vorschau, Realtime und ausstehende Lieferung gesperrt. Audit weist erlaubte und abgewiesene Übergänge ohne vertraulichen Inhalt nach. Die eingebetteten Aufgaben-, Dossier-, Gesetzgebungs- und Wissensmodule sind im Fraktionsmandanten über ihre lokalen Aktionen nutzbar. |
| A6 · Entscheidungen | Büro- und Fraktionsentscheidungen verwenden denselben Pfad. Eine aktive, berechtigte Person stimmt in ihrem Mandanten ab; eine fremde oder ehemalige Person kann weder lesen noch abstimmen. `visible_to_all`, Tokens, Antwortverlauf, Anhänge, alte RPC-Signaturen und direkte Tabellenrechte werden geprüft. Fraktionsergebnis kann als freigegebenes Paket zugestellt werden; die lokale Folgearbeit erzeugt keine Stimme und ändert den Fraktionsbeschluss nicht. Parallele Abstimmung, Phasenübergang und Zustellung bleiben konsistent. |
| A7 · Migration und Betrieb | Upgrade eines Bestands mit mehreren Büros sowie Neuinstallation funktionieren. Ein Dry Run meldet unklare Rollen, Mandantentypen, Altbeziehungen und Referenzen. Zugriffstests, Bestandszählungen, Wiederanlauf und Restore sind dokumentiert. Die Scope-Registry, Funktionsinventarisierung und Selbsttest-Abdeckung sind für alle betroffenen Pfade geprüft. |

Vor Freigabe sind `npm run check:tenant-scope` und die bestehenden Prüfungen für Rollen, RLS, Provisionierung und Entscheidungen um passende Fälle zu ergänzen bzw. auszuführen. Anknüpfungspunkte sind die Scope-Tests im Client, die Rollen- und RLS-Harnesses, die Entscheidungs-Selbsttests und der Mehrverbindungstest mit `DECISION_TEST_DATABASE_URL`. Syntaktische SQL-Prüfung und PGlite-Harnesses ergänzen den Test auf der migrierten Instanz. Ein übersprungener Selbsttest blockiert die Abnahme. Für spätere funktionale Änderungen gelten die Vorgaben zum Funktionskatalog und zu fachlichen Selbsttests aus `AGENTS.md`. [Client-Tests][fetch-test] · [Rollenprüfungen][role-test] · [RLS-Harness][rls-test] · [Provisionierungstest][seed-test] · [Entscheidungsszenario][decision-selftest] · [Mehrverbindungstest][decision-test] · [Repository-Regeln][agents]

## 7. Implementierungsroadmap

| Etappe | Umsetzung und Freigabepunkt |
| --- | --- |
| **0 · Laufenden Stand erfassen** | Auf einer isolierten Kopie Migrationen, Policies, Grants, Trigger, Buckets, Edge-Konfiguration und aktive Integrationen mit dem Checkout abgleichen. Pro Pfad handelnde Person oder Dienst, Mandant, Berechtigung und Datenklasse erfassen. Insbesondere `law_catalog_pins`, Rollen-Fallbacks, Superadmin-Ausnahmen, zusätzliche Entscheidungs-Policies, Profilprojektionen und alte Kollaborationen prüfen. Ergebnis sind reproduzierbare Ist-Checks für A2/A3/A6 und ein geprüfter Migrationsbestand. |
| **1 · Topologie und Bestandszuordnung** | Neues Typfeld additiv einführen. Bestehende fachliche Büros nach geprüftem Inventar als `buero` zuordnen. Eine bestehende Fraktion nur bei ausdrücklicher Zuordnung übernehmen. Unklare Datensätze bleiben bis zur Klärung fachlich gesperrt. Vorlagenstatus, typgültige Rollen, Unique-Index und aktive Mitgliedschaften konsistent erzwingen. Den vorhandenen Assistenten um mandantentypbezogene Initialisierung erweitern. Voraussetzung für die nächste Etappe ist A1 auf Upgrade und Neuinstallation. |
| **2 · Rollen und Isolierung** | Fachliche Verbraucher auf lokale Mitgliedschaften und explizite Aktionen umstellen. Den Bestand an lokalen Rollen und Aktionsregeln vor Abschalten globaler Ausweichpfade prüfen. Plattform-Operationen aus fachlichen Gates herauslösen. RLS, Referenzen, Storage, Exporte, Search und Worker bis zu den effektiven Grants absichern. Direkte und alte privilegierte Pfade nach Umstellung der normalen Aufrufer entziehen. Neue Fraktions- bzw. Außenaustauschfunktionen bleiben bis A2/A3 geschlossen. |
| **3 · Zero-Switch und gemeinsame Entscheidungen** | Vorhandene Fachansichten über explizit kontextgebundene Routen und Requests nutzen. Cache, Realtime, Benachrichtigungen, Deep Links und Offline-Replay auf Isolation prüfen. Die vorhandene Entscheidungsengine im Fraktionsmandanten erproben und die fachlichen Rollen für Erstellung, Teilnahme und Beschluss einsetzen. A4 und A6 müssen mit zwei gleichzeitig genutzten Kontexten bestehen. |
| **4 · Freigabepilot** | Die aktive organisatorische Zuordnung als einzige Beziehungsquelle des Austauschs nutzen; eine zusätzliche beidseitig bestätigte Beziehung ist nicht erforderlich. Zuordnungsbeginn, Zuordnungsende, Deaktivierung und erneute Zuordnung absichern. Zuerst eine Fraktionsmitteilung an ein Pilotbüro und eine bewusst freigegebene Bürorückmeldung freischalten. Danach freigegebene Ergebniszusammenfassungen und lokale Übernahme ergänzen. Die Aufgaben-, Dossier-, Gesetzgebungs- und Wissensmodule im Fraktionsmandanten prüfen. A5 muss inklusive Widerruf, ausstehenden Zustellungen und Zustell-Retry bestehen. |
| **5 · Rollout und Altpfade abbauen** | Nach vollständiger Prüfung A1–A7 gestaffelt weitere Büros freischalten. Schutz vor Rechteausweitung und Quellzugriff behalten, auch wenn Austausch oder Navigation im Störungsfall deaktiviert werden. Wiederanlauf mit idempotenten Migrationen und Jobs oder korrigierender Folgemigration. Restliche alte Rollenschreibpfade, direkte Kollaborationsänderungen und Auswahl-Fallbacks entfernen, sobald Verbraucher und Telemetrie ihren Wegfall belegen. |

[deploy]: disaster-recovery.md
[db-tenants]: ../supabase/migrations/20261130110000_live_schema_baseline.sql#L39739
[seed]: ../supabase/functions/_shared/tenant-seed.ts
[manage]: ../supabase/functions/manage-tenant-user/index.ts
[tenant-provider]: ../src/hooks/useTenant.tsx
[fetch]: ../src/integrations/supabase/tenantScopeFetch.ts
[registry]: ../src/integrations/supabase/tenantScopedTables.ts
[edge]: ../supabase/functions/_shared/tenant-access.ts
[edge-policy]: ../supabase/functions/_shared/tenant-policy.ts
[function-matrix]: security-function-matrix.md
[db-members]: ../supabase/migrations/20261130110000_live_schema_baseline.sql#L21245
[db-guard]: ../supabase/migrations/20261130110000_live_schema_baseline.sql#L19824
[db-task-rls]: ../supabase/migrations/20261130110000_live_schema_baseline.sql#L54486
[role]: ../src/hooks/useResolvedUserRole.ts
[action]: ../src/hooks/useActionPermission.ts
[db-action]: ../supabase/migrations/20261130110000_live_schema_baseline.sql#L26556
[db-audit]: ../supabase/migrations/20261130110000_live_schema_baseline.sql#L52173
[db-collab]: ../supabase/migrations/20261130110000_live_schema_baseline.sql#L39657
[db-collab-rls]: ../supabase/migrations/20261130110000_live_schema_baseline.sql#L52049
[collab]: ../src/components/admin/TenantCollaboration.tsx
[coverage]: selftest-coverage.md#L424
[decision-model]: ../src/features/decisions/model.ts
[decision-api]: ../src/features/decisions/api.ts
[decision-scope]: ../supabase/migrations/20261202320000_decision_explicit_tenant_scope.sql
[decision-security]: ../supabase/migrations/20261202160000_decision_security_boundaries.sql
[decision-write]: decision-vote-write-path.md
[db-decision-insert]: ../supabase/migrations/20261130110000_live_schema_baseline.sql#L56601
[scope-check]: ../scripts/check-tenant-scope.mjs
[law-pins]: ../supabase/migrations/20261202890000_law_catalog_central.sql
[db-profiles]: ../supabase/migrations/20261130110000_live_schema_baseline.sql#L54405
[decision-domain]: decision-domain-model.md
[decision-phase]: decision-phase-model.md
[decision-outcome]: decision-outcome-rules.md
[decision-references]: decision-typed-references.md
[decision-token]: decision-token-security.md
[decision-outbox]: decision-outbox-hardening.md
[decision-realtime]: ../src/features/decisions/useDecisionChildRealtime.ts
[decision-search]: ../supabase/migrations/20261202330000_decision_search_cursor.sql
[audit]: audit-writepath.md
[fetch-test]: ../src/integrations/supabase/tenantScopeFetch.test.ts
[role-test]: ../scripts/test-admin-role-replacement.mjs
[rls-test]: ../scripts/test-rls-audit-deny-all.mjs
[seed-test]: ../scripts/test-tenant-provisioning.mjs
[decision-selftest]: ../src/features/selftest/scenarios/decision-lifecycle.ts
[decision-test]: ../scripts/test-decision-concurrency.mjs
[agents]: ../AGENTS.md
