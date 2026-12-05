# Rollenabhängige operative Startseite der Fraktion

Die Übersicht des `FraktionWorkspace` ist keine statische Kachelwand mehr, sondern eine operative Startseite je Fraktionsrolle. Sie bündelt laufende Gesetzesvorhaben, offene Mitzeichnungen, parlamentarische Fristen, Arbeitskreiszuständigkeiten, Beschlüsse, Folgeaufgaben und persönliche Wiedervorlagen.

## Grundsätze

- **Keine zweite Dashboard-Engine.** Die Startseite liest ausschließlich vorhandene Quellen: das Beschlussregister (`get_decision_page` und `get_fraktion_decision_versions`), die Berater-Werkbank (`fraktion_berater_overview`) und die Arbeitskreisübersicht (`fraktion_arbeitskreis_overview`). Sie führt keine eigene Kennzahlen-, Fristen- oder Aufgabenabfrage.
- **Keine Überwachung interner Büroaktivitäten.** Ausgewertet werden nur Fraktionsvorgänge, Beschlüsse und Arbeitskreisbezüge. Es gibt keinen Bereich, der Aktivitäten einzelner Büros sammelt oder gegenüberstellt.
- **Verlinken statt duplizieren.** Jede Karte öffnet den vorhandenen Arbeitsbereich (Beschlussregister, Aufgaben, Arbeitskreise, Gesetzgebung). Bearbeitet wird dort, nicht auf der Startseite.
- **Persönliche Wiedervorlagen bleiben persönlich.** Sie kommen ausschließlich aus `meine_wiedervorlagen` der Arbeitskreisübersicht und werden nicht als Teamliste angezeigt.

## Rollenlayouts

| Rolle | Reihenfolge | Reichweite |
| --- | --- | --- |
| Geschäftsführung | Fristen, Beschlüsse, Mitzeichnungen, Vorhaben, Folgeaufgaben, Zuständigkeiten, Wiedervorlagen | Fristen/Beschlüsse/Vorhaben/Folgeaufgaben fraktionsweit, Persönliches eigene |
| Parlamentarische Beratung | Vorhaben, Mitzeichnungen, Fristen, Beschlüsse, Folgeaufgaben, Zuständigkeiten, Wiedervorlagen | Vorhaben/Fristen/Beschlüsse/Folgeaufgaben fraktionsweit, Persönliches eigene |
| Fraktionsverwaltung | Fristen, Beschlüsse, Folgeaufgaben, Zuständigkeiten, Wiedervorlagen | Fristen/Beschlüsse/Folgeaufgaben fraktionsweit, Persönliches eigene; keine Vorhabenkarte |
| Fraktionsmitglied | Mitzeichnungen, Beschlüsse, Wiedervorlagen, Fristen, Zuständigkeiten, Folgeaufgaben | Mitzeichnungen/Fristen/Zuständigkeiten/Wiedervorlagen eigene, Beschlüsse fraktionsweit |

Die Regeln liegen als reine Funktionen in `src/features/fraktion/startseite/startseiteModel.ts`; die Oberfläche rendert nur das Ergebnis.

## Auswahlregeln

- **Offene Mitzeichnungen:** Verfahren der Art `mitzeichnung`, Status `open`/`active`, eigene Beteiligung, noch keine Antwort und Frist nicht abgelaufen.
- **Offene Beschlüsse:** Verfahren der Art `beschluss` mit Status `open`/`active`; offene eigene Antworten zuerst.
- **Folgeaufgaben:** entschiedene Beschlüsse mit verknüpfter Aufgabe (`task_decisions.task_id`) aus dem Register; offene Folgeschritte und fehlgeschlagene Folgeschritte werden ausgewiesen.
- **Parlamentarische Fristen:** offene Fristen der Arbeitskreise, nach Fälligkeit sortiert; Mitglieder sehen nur die ihnen zugewiesenen, die übrigen Rollen alle.
- **Arbeitskreiszuständigkeiten:** eigene Federführungen, Mitwirkungen und Berichtspflichten mit Thema und Bezugsobjekt.
- **Persönliche Wiedervorlagen:** eigene, nicht erledigte Wiedervorlagen, nach Fälligkeit sortiert.

## Aktionen und Sichtbarkeit

Die Startseite selbst schreibt nichts. Jede Karte ist nur gefüllt, wenn die entsprechende Leseberechtigung besteht (`fraktion.decisions.read`, `fraktion.berater.read`, `fraktion.arbeitskreise.read`); fehlt sie, bleibt die Karte leer statt Daten zu erraten.

## Prüfung

Das Selbsttestszenario `fraktion-startseite` prüft die vier Rollenlayouts, die Auswahl offener Mitzeichnungen und Beschlüsse, die Fristen- und Zuständigkeitsgrenzen, die persönlichen Wiedervorlagen, die Folgeaufgaben aus dem Register und dass kein Bereich für interne Büroaktivitäten existiert.
