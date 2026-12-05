# Verbindliche Berechtigungsmatrix der Fraktion

Rollen gelten ausschließlich für die aktive Mitgliedschaft der Person im aktiven Zielmandanten. Eine Büro-Fraktions-Zuordnung und eine kontoweite Altrolle erweitern diese Rechte nicht. Das Büro behält die Rollen `abgeordneter`, `bueroleitung`, `mitarbeiter` und `praktikant`. Die Fraktion verwendet die vier folgenden Rollen. Zusätzlich entsteht dort die Rolle `abgeordneter` ausschließlich aus der Zuordnung eines Büros; sie ist keine von Hand vergebbare Rolle. Numerische Rangfolgen gibt es nur in der alten Bürokompatibilität.

## Fraktionsaktionen

Die Matrix definiert die Obergrenze und die initial gespeicherten Regeln. Die Plattform kann eine Erlaubnis in `action_permissions` einschränken. Eine fehlende oder leere Regel verweigert die Aktion. Dasselbe gilt für unbekannte Fraktionsaktionen, deaktivierte Mandanten, beendete Mitgliedschaften und Rollen eines anderen Mandantentyps.

| Aktion | `fraktionsgeschaeftsfuehrer` | `parlamentarischer_berater` | `fraktionsverwaltung` | `fraktionsmitglied` |
| --- | :---: | :---: | :---: | :---: |
| `fraktion.workspace.read` – Arbeitsbereich öffnen | Ja | Ja | Ja | Ja |
| `fraktion.members.read` – Fraktionsmitgliedschaften einsehen | Ja | — | Ja | — |
| `fraktion.members.manage` – bestehende untergeordnete Mitgliedschaften ändern, deaktivieren oder reaktivieren | Ja | — | — | — |
| `fraktion.berater.read` – interne Berater-Werkbank und Vorgangsstand lesen | Ja | Ja | Ja | Ja |
| `fraktion.berater.manage` – Vorgänge, Entwurfsfassungen und Runden führen | Ja | Ja | — | — |
| `fraktion.arbeitskreise.read` – Arbeitskreise, Mitglieder und Themen lesen | Ja | Ja | Ja | Ja |
| `fraktion.arbeitskreise.manage` – Arbeitskreise anlegen, ändern und löschen | Ja | Ja | — | — |
| `fraktion.arbeitskreise.members` – Vorsitz, Mitgliedschaften und parlamentarische Berater zuordnen | Ja | Ja | — | — |
| `fraktion.arbeitskreise.topics` – Themen und fachpolitische Sprecher pflegen | Ja | Ja | — | — |
| `fraktion.arbeitskreise.links` – fachliche Verknüpfungen anlegen und entfernen | Ja | Ja | — | — |
| `fraktion.arbeitskreise.responsibilities` – Zuständigkeiten zuordnen | Ja | Ja | — | — |
| `fraktion.arbeitskreise.deadlines` – parlamentarische Fristen pflegen und erledigen | Ja | Ja | Ja | Ja |
| `fraktion.arbeitskreise.wiedervorlagen` – eigene persönliche Wiedervorlagen führen | Ja | Ja | Ja | Ja |
| `fraktion.fachvermerke.read` – strukturierte Fachvermerke lesen | Ja | Ja | Ja | Ja |
| `fraktion.fachvermerke.write` – Fachvermerke, Fassungen und Quellen pflegen | Ja | Ja | — | — |
| `fraktion.fachvermerke.review` – Fassungen fachlich prüfen | Ja | Ja | — | — |
| `fraktion.fachvermerke.release` – Fassungen an Büros freigeben und widerrufen | Ja | Ja | — | — |
| `fraktion.tasks.read` – bestehende Aufgabenansicht im Fraktionskontext öffnen | Ja | Ja | Ja | Ja |
| `fraktion.law.read` – bestehenden Gesetzeskatalog im Fraktionskontext öffnen | Ja | Ja | Ja | Ja |
| `fraktion.knowledge.read` – bestehende Wissensansicht im Fraktionskontext öffnen | Ja | Ja | Ja | Ja |
| `fraktion.law-note.write` – offiziellen Fraktions-Fachvermerk an einer Norm hinterlegen, ändern oder entfernen | — | Ja | — | — |

### Abgeordnete aus der Büro-Zuordnung

`abgeordneter` ist im Fraktionsmandanten keine einstellbare Rolle. Sie entsteht ausschließlich, solange ein Büro mit einem aktiven Abgeordneten der Fraktion zugeordnet ist (`fraktion_buero_links`, Migration `20261204010200`). Die Ableitung ist die einzige Quelle:

- `set_fraktion_membership` und `provision_fraktion_user` lehnen `abgeordneter` ausdrücklich ab.
- Endet die Zuordnung, das Büro, die Fraktion oder die Abgeordnetenrolle im Büro, wird genau die abgeleitete Mitgliedschaft entzogen. Zuordnungshistorie, festgestellte Fassungen und bereits abgegebene Stimmen bleiben erhalten.
- Abgeleitete Abgeordnete dürfen Fraktionsverfahren lesen und persönlich abstimmen, sobald die Freischaltung und die Aktionen `fraktion.decisions.read` und `fraktion.decisions.vote` sie ausdrücklich einschließen. Fraktionsarbeitsbereich, Berater-Werkbank, Arbeitskreise, Fachvermerke und Mitgliederverwaltung bleiben ihnen verschlossen.
- Eine bestehende manuelle Fraktionsrolle hat Vorrang: Sie wird weder überschrieben noch beim Zuordnungsende entzogen.

`fraktion.berater.read` bleibt davon unberührt: Die Berater-Werkbank ist kein Lesepfad für Abgeordnete.

Für die Plattform gibt es einen getrennten Verwaltungsweg über `set_fraktion_membership`. Er erlaubt die Zuweisung vorhandener Konten und der Geschäftsführung. Die Geschäftsführung kann keine neuen Mitglieder hinzufügen, keine Geschäftsführung vergeben oder ändern und die eigene Mitgliedschaft nicht bearbeiten. Die Plattformrolle allein gilt bei Fachaktionsprüfungen der Fraktion nicht als Mitgliedschaft. Der Arbeitsbereich zeigt Mitgliedschaftsdaten ohne Zugriff auf personenbezogene Büroprofile.

Der Fraktions-Fachvermerk ist eine eigene Ebene neben den mandantenprivaten Büro-Notizen. Er hängt an der dauerhaften Norm, nicht an einer einzelnen Fassung, und wird serverseitig aus dem aktuellen Mandanten und der aktiven Büro-Verknüpfung aufgelöst. Lesen dürfen aktive Mitglieder der Fraktion und alle aktiven Mitglieder der aktuell verknüpften Büros. Schreiben, Ändern und Entfernen darf nur `parlamentarischer_berater` über `fraktion.law-note.write`; pro Fraktion und Norm existiert genau ein offizieller Vermerk. Direkte Tabellenzugriffe sind gesperrt, und der Vermerk erscheint nicht in der Wissenssuche. Der Reader löst die Sichtbarkeit über den leichten RPC `law_fraktion_note_context` einmal je Mandant auf und lädt den eigentlichen Vermerk nur bei einer tatsächlich sichtbaren Fraktion. Im aktiven Fraktionsmandanten entfällt dieser Kontextaufruf, weil die Fraktion bereits lokal bekannt ist. Ein unverknüpftes Büro lädt daher keine Note; der Vermerk wird nicht mehr im 15-Sekunden-Takt abgefragt, sondern nur beim Zurückkehren in den Tab neu geprüft, wenn der zwischengespeicherte Stand veraltet ist. Eigene Änderungen invalidieren gezielt genau diesen einen Vermerk statt aller Wissens- und Gesetzeslisten. Die Ausnahme und ihre Empfängergrenze stehen in der [Fraktionsarchitektur](fraktion-architecture.md#ausnahme-für-fraktions-fachvermerke).

Die Berater-Werkbank orchestriert vorhandene Fachfunktionen. `fraktion.berater.read` öffnet den internen Vorgangsstand; `fraktion.berater.manage` führt Vorgang, Entwurfsfassungen und die Runden mit einem bereits angelegten Fraktionsverfahren. Der Verfahrensstart selbst bleibt an `fraktion.decisions.manage`, die Veröffentlichung an `fraktion.exchange.publish` gebunden. Jede Runde ist an ihre festgestellte Fassung gebunden; fachliche Freigaben sind administrativ, Mitzeichnung und Beschluss politisch, und ein politischer Beschluss verlangt eine angenommene fachliche Freigabe derselben Fassung. Die Werkbank speichert keine Positionen, Talking Points, Norm-Notizen oder Entscheidungsergebnisse und veröffentlicht nur das festgestellte Ergebnis der letzten politischen Runde als getrennte Beschlusszusammenfassung an ausdrücklich gewählte Büros über den bestehenden Austauschdienst. Details stehen in [Berater-Werkbank](fraktion-berater-werkbank.md).

Der Austausch nutzt ausschließlich die aktive organisatorische Zuordnung `fraktion_buero_links` als Beziehungsquelle; eine zusätzliche beidseitig bestätigte `tenant_collaborations`-Zeile ist nicht erforderlich. Die Zuordnung öffnet den kontrollierten Austausch freigegebener Inhalte für ihr Zeitfenster und erzeugt keine Kollaborationsfreigabe und keinen Zugriff auf interne Mandantendaten. Unabhängig vom Austausch leitet sie die Fraktionsmitgliedschaft der Abgeordneten des Büros ab (siehe oben). Alle lokalen Rollen- und Aktionsprüfungen (`fraktion.exchange.*`, `office.exchange.*`) bleiben unverändert. Details stehen in [Kontrollierter Austausch](fraktion-exchange.md).

Die Büroseite hat eigene Aktionen: `office.fachvermerke.read` (alle Bürorollen) und `office.fachvermerke.adopt` (Abgeordnete, Büroleitung, Mitarbeit). Eine Übernahme ist nur aus einer aktiven Freigabe möglich und verändert den Zielinhalt nicht.

Arbeitskreise vergeben keine Fachrechte an den eingebundenen Ansichten. Verknüpfungen und Zuständigkeiten sind reine Verweise: Der Server prüft beim Anlegen und beim Lesen, ob die Person das Ziel bereits lesen darf, und leitet daraus kein Recht ab. Persönliche Wiedervorlagen werden ausschließlich der eigenen Person ausgeliefert; Fristen gehören dem Arbeitskreis. `fraktion.tasks.read`, `fraktion.law.read` und `fraktion.knowledge.read` öffnen ausschließlich die bestehenden Ansichten; Schreibrechte innerhalb dieser Ansichten bleiben eigene Aktionen. Ein Arbeitskreisvorsitz, eine Sprecherzuordnung oder eine Beraterrolle erzeugt keine dieser Aktionen. Die Arbeitskreisverwaltung prüft zusätzlich den aktiven Mandanten, die explizite `action_permissions`-Zeile und den `x-tenant-id`-Kontext. Details stehen in [Arbeitskreise](fraktion-arbeitskreise.md).

Weitere Fachaktionen, etwa Veröffentlichung, fachliche Entscheidung oder Abstimmung, benötigen einen eigenen Aktionseintrag, eine Objektprüfung und einen freigegebenen Serverpfad. Die Rollenbezeichnung allein schaltet sie nicht frei.

## Technische Grenzen

- **Speicherung.** `app_role` enthält alle acht Werte für Aktionslisten und generierte Typen. `user_tenant_memberships.role` bleibt für bestehende Schnittstellen ein Textfeld. Trigger prüfen den Mandantentyp und sperren einen Wechsel von Person oder Mandant einer Mitgliedschaft. `user_roles` und die alten Büro-Feldregeln akzeptieren nur Bürorollen. Aktive Altmitgliedschaften mit unklarer Rolle müssen vor der Migration ausdrücklich zugeordnet werden.
- **Rollenauflösung.** Frontend und Edge prüfen den konkreten Mandanten und aktive Zugehörigkeit. Büroflags werden nur aus den vier Bürorollen abgeleitet. Globale Altrollen und JWT-Metadaten bilden keinen Ersatz für eine fehlende Fachmitgliedschaft. `get_current_tenant_role` verwendet die authentifizierte Identität. Legacy-RPCs ohne eindeutigen Bürokontext dürfen keine Leitungsberechtigung ableiten.
- **Aktionsregeln.** Der vorhandene `is_tenant_action_allowed` wertet die Datenbankregeln aus. Der Rechte-Explorer simuliert nur Rollen des jeweiligen Mandantentyps. Die interne Simulationsfunktion ist für normale API-Konten gesperrt. Ab `20261204001100` werden die bisherigen Standards als explizite Regeln gespeichert. Die Datenbank lehnt unbekannte Aktionsschlüssel und fehlende Regeln ab. Eine Büroaktion setzt die lokale Bürorolle und den passenden Anfragekontext voraus. Fraktionsschlüssel sind in Büros stets gesperrt.
- **Plattform und Fachdaten.** Ab `20261204000500` verwendet auch ein Plattformkonto für Büroaktionen und die Feldrechte von Kontakten und Briefen ausschließlich seine aktive Bürorolle. Die Benutzeranlage im bestehenden Plattformpfad prüft die Plattformrolle und das aktive Zielbüro. Beim direkten Profilzugriff sind Eigenprofil und gemeinsame aktive Mitgliedschaft im Büro der gespeicherten Profilzeile maßgeblich.
- **Altpfade.** Die gemeinsam genutzten Büro-Mitgliedschaftshelfer und restriktive RLS auf vorhandenen mandantengebundenen Fachrelationen halten das alte Büromodell von Fraktionsdaten getrennt. Das gilt auch für permissive Policies. Für globale Diagnostik ist die Plattformzuordnung maßgeblich. Team-Ankündigungen, Kalender- und Briefkonfiguration, Ausgaben, Personal und Audit verwenden lokale Büroprüfungen. Arbeitsbereichszähler verlangen einen expliziten Büroparameter, außer bei einem eindeutig zuordenbaren Legacy-Aufruf. Annotieren und Aufgaben-Nudges verwenden den Objektmandanten. Die üblichen Edge-Fachendpunkte verwenden Bürozugriff; Fraktionszuweisungen laufen über den geprüften RPC.
- **Ausbau.** Die Trennung bestehender Büro- und Fraktionspfade ist der Ausgangspunkt für spätere Freigaben einzelner gemeinsam genutzter Fachfunktionen. Jede solche Freigabe erfordert einen neuen expliziten Eintrag im Aktionskatalog und einen Test für RPC, RLS und Nebenpfade.

## Prüfnachweis

`npm run test:fraktion-roles:db` spielt die Rollenmigrationen in eine Testdatenbank mit Büro A, Büro B und Fraktion ein. Geprüft werden rollenverschiedene Doppelmitgliedschaften, Altrollen, gefälschte Personen- und Mandantenparameter, direkter Schreibzugriff, unzulässige Matrixregeln, fehlende Regeln, Sperren nach Entzug und Deaktivierung sowie die getrennte Plattformzuweisung. Derselbe Lauf prüft den Fraktions-Fachvermerk: Lesbarkeit in beiden verknüpften Büros, Schreibsperre für Geschäftsführung und Verwaltung, Revisionsschutz, Ende einer Büro-Verknüpfung und die Sperre direkter Tabellenschreibzugriffe.

[Architektur](fraktion-architecture.md) · [Datenbanktests](../scripts/test-fraktion-roles.mjs)


## Vorbereitete Entscheidungsverfahren

Die Migration `20261204001900` ergänzt sechs ausdrücklich zu konfigurierende Aktionen. Die Freischaltsperre bleibt geschlossen. Die [Verfahrensbeschreibung](fraktion-decisions.md) enthält Rollenmatrix, Fassungsschutz, Servergrenzen und die noch erforderliche Sicherheitsabnahme.

| Aktion | Konfigurierbare Fraktionsrollen |
| --- | --- |
| `fraktion.decisions.read` | Geschäftsführung, parlamentarische Beratung, Verwaltung, Mitglied, abgeleiteter `abgeordneter` |
| `fraktion.decisions.manage` | Geschäftsführung, parlamentarische Beratung |
| `fraktion.decisions.vote` | Aktion für alle vier und den abgeleiteten `abgeordneten`; politische Stimme nur `fraktionsmitglied` oder abgeleiteter `abgeordneter` |
| `fraktion.decisions.cosign` | Geschäftsführung, parlamentarische Beratung, Mitglied |
| `fraktion.decisions.approve` | Parlamentarische Beratung |
| `fraktion.decisions.finalize` | Geschäftsführung |

Es werden keine Standardfreigaben gespeichert. Die persönliche Teilnahme verlangt zusätzlich eine aktuelle Mitgliedschaft im Fraktionsmandanten und den passenden serverseitigen Anfragekontext. Die organisatorische Bürozuordnung und das Leserecht für Fraktions-Fachvermerke tragen keine dieser Aktionen ein. Bei einem politischen `beschluss` ist `fraktion.decisions.vote` außerdem nur mit der Rolle `fraktionsmitglied` wirksam; Teilnehmende und persönliche Stimmen werden serverseitig entsprechend geprüft. Mitzeichnung und fachliche Freigabe bleiben eigene Aktionspfade.

## Direkte Fraktions-Benutzeranlage durch die Plattform

Unter **Superadmin → Tenants → Neuer Benutzer** stehen aktive Büros und die aktive Fraktion zur Auswahl. Die Rollenliste folgt dem ausgewählten Mandantentyp; ein Wechsel verwirft die bisherige Rolle. Im Fraktionsbereich öffnet **Fraktionsbenutzer erstellen** denselben Dialog mit vorbelegter Fraktion. Bestehende Konten werden weiterhin über die vorhandene Fraktions-Mitgliedschaftsverwaltung zugeordnet.

`manage-tenant-user` erlaubt `createUser` für die aktive Fraktion ausschließlich nach kanonischer Superadmin-Prüfung. Fraktionsrollen sind ausdrücklich erforderlich; `none`, fehlende Rollen und Bürorollen werden abgewiesen. Die Migration `20261204006100_fraktion_user_provisioning.sql` ergänzt nach `20261204006000` den dienstseitigen RPC `provision_fraktion_user`. Er prüft die Plattformidentität erneut, sperrt den aktiven Fraktionsmandanten und schreibt Mitgliedschaft, Profil, Status und Audit gemeinsam. Exakte Wiederholungen mit derselben Konto-ID sind idempotent. Eine abweichende Rolle, eine entzogene Mitgliedschaft oder ein vorhandenes Büroprofil werden nicht überschrieben.

Fraktionsrollen werden ausschließlich in `user_tenant_memberships` gespeichert. `user_roles`, Bürozuordnungen und `action_permissions` werden nicht ergänzt. Der bestehende Büro-Anlageweg bleibt erhalten. Bei einem Fehler der Fraktions-Datenbanktransaktion wird das neue Auth-Konto gelöscht und kein Passwort als Erfolg ausgegeben. Scheitert auch die Auth-Bereinigung, protokolliert die Funktion die Konto-ID zur administrativen Nachprüfung.

Die Migrationspipeline deployt `manage-tenant-user` erst nach erfolgreicher Anwendung der Migrationen. Die Versionen der Edge Function und der Datenbank müssen gemeinsam ausgeliefert werden. Nachweise: `scripts/test-tenant-provisioning.mjs` prüft den echten Handler mit Fake-Client; `scripts/test-fraktion-user-provisioning.mjs` prüft die echte Migration und den Rollen-Trigger in einer isolierten Datenbankfixture einschließlich Rollback und Wiederholung; UI- und Selbsttests prüfen Mandantenwechsel, Rollenliste und Anfrageparameter. Ein echter produktiver Benutzer wird durch diese Tests nicht angelegt.
