# Parlamentarische Berater-Werkbank

**Stand** 4. Dezember 2026

Die Berater-Werkbank ist der durchgängige Arbeitsvorgang im bestehenden Fraktionsarbeitsplatz. Sie ersetzt keine Fachfunktion und legt keine zweite Wissens-, Gesetzes-, Dossier- oder Entscheidungslogik an. Ein Vorgang bündelt den Bezug auf ein Dossier, optional einen zentralen Rechtsakt und eine PARLIS-Referenz, die festgestellte Antragsfassung, das bestehende Fraktionsverfahren und das veröffentlichte Austauschpaket.

## Arbeitsschritte

| Schritt | Bestehende Fachfunktion | Aufgabe der Werkbank |
| --- | --- | --- |
| Fachliche Analyse | Zentrale Gesetzessuche, Volltext, Norm-Notizen, persönliche Markierungen, Fraktions-Fachvermerke, PARLIS und Wissensansicht | Rechtsakt und PARLIS-Referenz auswählen; die vollständige Gesetzesansicht wird unverändert eingebettet. |
| Dossier & Position | `DossierDetailView`, `dossiers.positions`, `dossier_position_versions`, `dossier_talking_points`, Dossier-Links und Quellen | Das bestehende Dossier wird unverändert geöffnet. Die Werkbank kopiert weder Positionen noch Talking Points. |
| Antragsentwurf | Neue interne, versionierte Werkbank-Fassung | Entwurf speichern und eine Fassung ausdrücklich feststellen. Die festgestellte Fassung ist unveränderlich; Korrekturen erzeugen eine höhere Version. |
| Mitzeichnung & Beschluss | `create_fraktion_decision`, Teilnehmende, Mitzeichnung, Abstimmung, Quorum und Ergebnis der bestehenden Entscheidungsengine | Die festgestellte Fassung wird unverändert an ein Fraktionsverfahren übergeben und nach der Anlage verknüpft. Die Werkbank berechnet kein Ergebnis. |
| Veröffentlichung | `publish_fraktion_exchange_package` mit Typ `beschlusszusammenfassung` | Erst nach `decided_at` darf eine getrennte, minimierte Beschlusszusammenfassung über den Austauschdienst veröffentlicht werden. |

## Trennung interner und veröffentlichter Inhalte

- `fraktion_berater_vorgaenge`, `fraktion_berater_entwuerfe` und `fraktion_berater_audit` sind interne Fraktionsdaten. Direkte Tabellenrechte bestehen nicht; gelesen und geschrieben wird ausschließlich über geprüfte RPCs.
- Die interne Projektion enthält keinen Pakettext. Der veröffentlichte Text liegt ausschließlich in `fraktion_exchange_packages` und wird über den bestehenden Austauschdienst gelesen.
- Der veröffentlichte Text ist ein eigenes, vor der Freigabe minimierbares Feld. Er wird nicht automatisch aus dem internen Entwurf erzeugt oder mit Beratungsnotizen angereichert.
- Ein veröffentlichter Vorgang und ein laufendes Verfahren machen die Analysedaten und den Entwurf unveränderlich. Die festgestellte Fassung bleibt aufbewahrt.

## Servergrenzen

| Aktion | Rollenobergrenze | Weitere Prüfung |
| --- | --- | --- |
| `fraktion.berater.read` | alle vier Fraktionsrollen | aktive Fraktionsmitgliedschaft und `x-tenant-id` |
| `fraktion.berater.manage` | Geschäftsführung, parlamentarische Beratung | Dossier und Rechtsakt im zulässigen Bezug; Fassungs- und Verfahrenssperren |
| Verfahrensanlage | bestehende `fraktion.decisions.manage` | bestehende Entscheidungsengine und Freischaltsperre |
| Veröffentlichung | bestehende `fraktion.exchange.publish` | Beschlussfassung (`decided_at`) und bestehender Austauschdienst |

Die Verknüpfung eines Verfahrens prüft zusätzlich, dass die private Verfahrensfassung exakt der festgestellten Werkbankfassung entspricht, dass das Verfahren zur Fraktion gehört und von der handelnden Person angelegt wurde. Ein abweichender Entwurf, eine nicht festgestellte Fassung oder ein fremdes Verfahren werden abgelehnt.

## Nachweis

- `scripts/test-fraktion-berater-werkbank.mjs` prüft in PGlite: Mandantengrenzen, Aktionen, Dossierzugehörigkeit, Fassungsschutz, Versionskorrektur, Bindung an die Entscheidungsfassung, Veröffentlichungssperre vor dem Beschluss, einmalige Veröffentlichung und die getrennte Projektion.
- Das Selbsttest-Szenario `fraktion-berater-werkbank` prüft die Rollen- und Ablaufgrenzen im Anwendungskatalog.

Nicht geprüft sind ein echter Browser-Klicktest, JWT/RLS/Realtime gegen eine laufende Supabase-Instanz und die Abnahme mit zwei echten Mandanten. Die produktive Fraktionsfreigabe bleibt gesperrt.
