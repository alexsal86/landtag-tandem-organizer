# Parlamentarische Berater-Werkbank

**Stand** 4. Dezember 2026

Die Berater-Werkbank ist der durchgängige Arbeitsvorgang im bestehenden Fraktionsarbeitsplatz. Sie ersetzt keine Fachfunktion und legt keine zweite Wissens-, Gesetzes-, Dossier- oder Entscheidungslogik an. Ein Vorgang bündelt den Bezug auf ein Dossier, optional einen zentralen Rechtsakt und eine PARLIS-Referenz, die vollständige Fassungshistorie, mehrere aufeinanderfolgende Runden mit der bestehenden Entscheidungsengine und die veröffentlichten Austauschpakete.

## Arbeitsschritte

| Schritt | Bestehende Fachfunktion | Aufgabe der Werkbank |
| --- | --- | --- |
| Fachliche Analyse | Zentrale Gesetzessuche, Volltext, Norm-Notizen, persönliche Markierungen, Fraktions-Fachvermerke, PARLIS und Wissensansicht | Rechtsakt und PARLIS-Referenz auswählen; die vollständige Gesetzesansicht wird unverändert eingebettet. |
| Dossier & Position | `DossierDetailView`, `dossiers.positions`, `dossier_position_versions`, `dossier_talking_points`, Dossier-Links und Quellen | Das bestehende Dossier wird unverändert geöffnet. Die Werkbank kopiert weder Positionen noch Talking Points. |
| Antragsentwurf | Versionierte Werkbank-Fassung | Entwurf speichern und eine Fassung ausdrücklich feststellen. Jede Fassung bleibt in der Historie; die festgestellte Fassung ist unveränderlich, Korrekturen erzeugen eine höhere Version. |
| Runden & Beschlüsse | `create_fraktion_decision`, Teilnehmende, Mitzeichnung, Abstimmung, Quorum und Ergebnis der bestehenden Entscheidungsengine | Jede Runde übergibt eine festgestellte Fassung unverändert an ein Fraktionsverfahren. Runden sind nummeriert und dauerhaft an Fassungs-ID, Version und Inhalt gebunden. Die Werkbank berechnet kein Ergebnis. |
| Veröffentlichung | `publish_fraktion_exchange_package` mit Typ `beschlusszusammenfassung` | Nach dem festgestellten politischen Ergebnis wird ein ausdrücklich bestätigter Text an mehrere ausgewählte Büros veröffentlicht. Ergebnis und Datum stammen aus der Entscheidungsengine. |

## Runden und Fassungsbindung

`fraktion_berater_runden` speichert je Vorgang eine fortlaufende Runde mit:

- `verfahrensart` (`fachliche_freigabe`, `mitzeichnung`, `beschluss`) und der daraus abgeleiteten `ebene` (`administrativ` beziehungsweise `politisch`),
- der gebundenen `entwurf_id`, `entwurf_version` und dem Inhalts-Hash,
- dem Verweis auf die Entscheidung der bestehenden Engine (`decision_id`) sowie deren festgestelltem `decision_result` und `decision_result`-Auswertung,
- `entscheidung` (`offen`, `angenommen`, `abgelehnt`, `unentschieden`) und `decided_at`.

Die Runde wird beim Start gegen `private.fraktion_decision_versions` geprüft: Verfahrensart, Fassungsnummer und Text müssen exakt der festgestellten Werkbankfassung entsprechen. Ein abweichender oder nachträglich geänderter Entwurf wird abgelehnt. Der Trigger `sync_fraktion_berater_runde` übernimmt ausschließlich das von `decide_decision` festgestellte Ergebnis; die Runde selbst kann nicht frei umgeschrieben werden.

### Ablaufregeln

- Es läuft immer höchstens eine Runde. Während einer laufenden Runde sind Analysedaten und Entwurf gesperrt.
- Mehrere Runden sind nacheinander möglich: fachliche Freigaben, Mitzeichnungen und weitere Freigaben können sich wiederholen.
- **Administrativ:** `fachliche_freigabe` ist eine fachliche Freigabe der parlamentarischen Beratung, kein politischer Beschluss.
- **Politisch:** `mitzeichnung` und `beschluss` sind Fraktionsentscheidungen. Ein `beschluss` setzt zusätzlich eine **angenommene fachliche Freigabe derselben Fassung** voraus (gleicher Inhalts-Hash). Nach einer Überarbeitung ist daher eine neue fachliche Freigabe erforderlich.
- Eine abgelehnte oder unentschiedene politische Runde sperrt den Vorgang nicht: Der Entwurf darf überarbeitet, neu festgestellt und erneut beraten werden (Überarbeitungsrunde).
- Eine angenommene politische Runde schließt den Vorgang ab; weitere Runden sind nicht möglich.
- Eine laufende Entscheidung kann nicht ein zweites Mal als Runde verknüpft werden; jede Entscheidung gehört zu genau einer Runde.

## Veröffentlichung

`fraktion_berater_veroeffentlichen` veröffentlicht ausschließlich:

- die letzte Runde, sofern sie politisch und mit festgestelltem Ergebnis abgeschlossen ist,
- deren tatsächliches Ergebnis aus `task_decisions.decision_result` (inklusive Zählung aus `decision_result_summary`), nicht eine Client-Angabe,
- das Beschlussdatum aus `decided_at`,
- einen ausdrücklich bestätigten Veröffentlichungstext (`_text_bestaetigt`), der nie aus dem internen Entwurf vorbelegt wird,
- an eine ausdrücklich ausgewählte, entdoppelte Liste von 1 bis 20 aktiven Büros.

Je Empfänger entsteht ein eigenes, unveränderliches Paket im bestehenden Austauschdienst; die Werkbank speichert die Zuordnung in `fraktion_berater_veroeffentlichungen`. Der Austauschdienst prüft weiterhin beidseitig bestätigte Mandantenbeziehung und lokale Austauschfreigabe. Schlägt ein Empfänger fehl, wird die gesamte Veröffentlichung zurückgerollt; es entstehen keine Teilpakete. Die Metadaten enthalten Vorgang, Runde, Entscheidung, Fassungsnummer und -Hash sowie den Nachweis, ob der Text mit dem internen Entwurf übereinstimmt.

## Trennung interner und veröffentlichter Inhalte

- `fraktion_berater_vorgaenge`, `fraktion_berater_entwuerfe`, `fraktion_berater_runden`, `fraktion_berater_veroeffentlichungen` und `fraktion_berater_audit` sind interne Fraktionsdaten. Direkte Tabellenrechte bestehen nicht; gelesen und geschrieben wird ausschließlich über geprüfte RPCs.
- Die interne Projektion enthält den vollständigen internen Fassungsverlauf, aber keinen Pakettext. Der veröffentlichte Text liegt ausschließlich in `fraktion_exchange_packages` und wird über den bestehenden Austauschdienst gelesen.
- Der veröffentlichte Text ist ein eigenes, vor der Freigabe minimierbares Feld. Er wird nicht automatisch aus dem internen Entwurf erzeugt oder mit Beratungsnotizen angereichert; die ausdrückliche Bestätigung wird auditiert.
- Ein veröffentlichter Vorgang ist unveränderlich. Festgestellte Fassungen, Runden und Veröffentlichungen bleiben aufbewahrt.

## Servergrenzen

| Aktion | Rollenobergrenze | Weitere Prüfung |
| --- | --- | --- |
| `fraktion.berater.read` | alle vier Fraktionsrollen | aktive Fraktionsmitgliedschaft und `x-tenant-id` |
| `fraktion.berater.manage` | Geschäftsführung, parlamentarische Beratung | Dossier und Rechtsakt im zulässigen Bezug; Fassungs-, Runden- und Abschlusssperren |
| Verfahrensanlage | bestehende `fraktion.decisions.manage` | bestehende Entscheidungsengine und Freischaltsperre |
| Rundenstart | `fraktion.berater.manage` | festgestellte aktuelle Fassung, keine offene Runde, exakte Fassungsbindung, Freigabe vor politischem Beschluss |
| Veröffentlichung | bestehende `fraktion.exchange.publish` | abgeschlossene politische Runde, festgestelltes Ergebnis, bestätigter Text, geprüfte Empfänger |

## Nachweis

- `scripts/test-fraktion-berater-werkbank.mjs` prüft in PGlite: Mandantengrenzen, Aktionen, Dossierzugehörigkeit, Fassungsschutz und -historie, Rundenbindung, administrative/politische Trennung, Beschluss nur nach fachlicher Freigabe, Überarbeitung nach Ablehnung, Abschluss nach angenommenem Beschluss, Veröffentlichungssperren, abgelehnte Empfänger ohne Teilpaket, Mehrfachempfänger, abgeleitetes Ergebnis, bestätigten Text, einmalige Veröffentlichung und die getrennte Projektion.
- Das Selbsttest-Szenario `fraktion-berater-werkbank` prüft die Rollen- und Ablaufgrenzen im Anwendungskatalog.

Nicht geprüft sind ein echter Browser-Klicktest, JWT/RLS/Realtime gegen eine laufende Supabase-Instanz, die echte Zustellung an mehrere Büros und die Abnahme mit zwei echten Mandanten. Die produktive Fraktionsfreigabe bleibt gesperrt.
