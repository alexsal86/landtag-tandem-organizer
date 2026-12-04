# Notizen und Markierungen im Gesetzesbereich

Der Gesetzesreader unterscheidet vier Ebenen, die bewusst nicht in den
Wissensbestand fließen:

| Ebene | Tabelle | Sichtbarkeit | Schreibpfad |
| --- | --- | --- | --- |
| Persönliche Textmarker | `law_text_highlights` | nur die eigene Person im aktiven Büro | `law_text_highlight_*` |
| Private Norm-Notizen | `law_private_notes` | nur die eigene Person im aktiven Büro | `law_private_note_*` |
| Gemeinsame Büronotizen | `law_provision_notes` | aktive Mitglieder des Büros | `law_provision_note_save` |
| Änderungshistorie | `law_provision_note_events` | aktive Mitglieder des Büros, nur lesend | Trigger auf `law_provision_notes` |

## Textauswahlmenü

Eine Markierung im Normtext öffnet das Auswahlmenü mit sechs Aktionen:

- **Zitat kopieren** – Zitat, Gesetz, Norm, Fassung und Direktlink.
- **Markierung speichern** – legt eine fassungsgebundene persönliche
  Markierung an (Dedupe je Fassung, Norm, Zitat und Absatz).
- **Notiz erstellen** – private Notiz oder, mit `knowledge.write`, gemeinsame
  Büronotiz; beide übernehmen den Absatzbezug der Auswahl.
- **Fundstelle teilen** – Direktlink auf Gesetz, Fassung und Absatz-Anker
  (`#law-abs-2`).
- **Frage stellen** und **Aufgabe erstellen** wie bisher.

## Fassungsbindung

Markierungen und fassungsgebundene Notizen speichern die Fassungs-ID, in der
sie entstanden sind. Der Reader zeigt sie mit der Angabe „Fassung …“; gehört
eine Anmerkung zu einer anderen Fassung, erscheint zusätzlich der Hinweis
„Anmerkung zur Fassung …“. Eine Übernahme auf die geöffnete Fassung passiert
nie automatisch: Sie ist eine ausdrückliche Aktion und die RPC prüft vorher,
ob der markierte Wortlaut in der Ziel-Fassung noch vorkommt
(`law_provision_text_present`, gefalteter Wortlaut). Ist er dort nicht mehr
enthalten, bleibt die Anmerkung an ihrer Ursprungsfassung.

## Erwähnungen und Benachrichtigungen

Gemeinsame Notizen speichern Erwähnungen im Format `@[Name](Konto-ID)`; die
Oberfläche fügt sie über eine Personenauswahl ein und zeigt sie als `@Name`.
Der Datenbank-Trigger `private.law_provision_note_track` leitet die gemeinten
Konten ab, begrenzt sie auf aktive Mitglieder desselben Büros, schreibt
`law_provision_note_mentions` und ruft `create_notification` mit dem Typ
`law_note_mention` auf. Die Meldung öffnet den Gesetzestext in der betroffenen
Fassung; die eigene Person wird nie benachrichtigt. Der Typ wird für bestehende
und neue Mandanten angelegt.

## Historie

Jede Anlage, Änderung und Löschung einer gemeinsamen Notiz schreibt einen
Eintrag mit Wortlaut, Revision, Absatz und Person. Die Historie ist
append-only, für aktive Büromitglieder lesbar und bleibt auch nach dem Löschen
der Notiz erhalten. Die Notizliste bietet je Eintrag „Verlauf“.

## Aufgabenbezüge

Eine aus einer Markierung erstellte Aufgabe wird über `law_task_link_create`
mit Gesetz, Norm, Fassung und Absatz verknüpft. `law_provision_tasks_list`
listet die Aufgaben unter dem Normtext; die Funktion läuft mit Aufruferrechten,
damit die normalen Aufgabenrichtlinien jede fremde Aufgabe ausblenden. Der
Reader ist keine zweite Aufgabenpflege.

## Prüfungen

- `src/features/knowledge/laws/annotations.test.ts` prüft Eingabegrenzen,
  Absatz- und Fassungslabels, Zitatformat, Erwähnungstoken und Aufgabensortierung.
- Der Selbsttest `law-text-reader` enthält die Schritte `annotation-rules`
  (reine Regeln) und `annotations-db` (Markierung und private Notiz an einer
  veröffentlichten Fassung, inklusive Aufräumen).
- `LawTextReader.test.tsx` und `LawProvisionKnowledge.test.tsx` decken die
  Einbindung der neuen Panels ab.

## Grenzen

- Markierungen erscheinen als Liste unter dem Normtext, nicht als farbige
  Inline-Hervorhebung.
- Die Übernahme prüft nur das Vorkommen des Wortlauts, keine inhaltliche
  Gleichwertigkeit.
- Erwähnungen werden über eine Personenauswahl eingefügt, nicht über eine
  Vorschlagsliste beim Tippen von `@`.
- Push- und E-Mail-Zustellung folgen den bestehenden
  Benachrichtigungseinstellungen; der Selbsttest prüft nur den Vertrag.
