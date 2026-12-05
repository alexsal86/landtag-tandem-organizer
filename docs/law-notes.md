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
  Markierung an (Dedupe je Büro, Fassung, Norm, Zitat und Absatz).
- **Notiz erstellen** – private Notiz oder, mit `knowledge.write`, gemeinsame
  Büronotiz; beide übernehmen den Absatzbezug der Auswahl.
- **Fundstelle teilen** – Direktlink auf Gesetz, Fassung und den exakten
  Absatz-Anker (`#law-abs-2`, bei wiederholtem Label `#law-abs-2~2`).

## Absatz-Anker

Einfache Absatzlabels behalten ihren bisherigen Anker `#law-abs-2`. Wiederholte
Labels derselben geöffneten Norm werden mit `~2`, `~3` usw. eindeutig; der
erste Absatz bleibt unter dem alten Anker erreichbar. Unsichere Zeichen werden
verlustfrei als sechsstellige Unicode-Sequenz kodiert (`2/3` wird zu
`#law-abs-2~00002f3`). Alte, aus Prozentzeichen entfernte Anker bleiben als
Kompatibilitätsziel erhalten. Die Anker ändern weder Normidentität noch
Fassungsbezug.

Persönliche Markierungen, private Notizen und gemeinsame Büronotizen
speichern den exakten Anker des ausgewählten Absatzes mit. Der Link aus der
persönlichen Liste und aus der Büronotiz verwendet diesen gespeicherten Anker
und öffnet deshalb auch bei wiederholten Labels den richtigen Absatz. Ältere
Zeilen ohne Anker fallen auf den bisherigen labelbasierten Anker zurück; das
bleibt eine Näherung an den ersten Absatz.
Beim ausdrücklichen Übernehmen in eine andere Fassung wird der Quellanker
nicht übertragen, weil er dort eine andere Stelle bezeichnen könnte.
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

## Bürogrenze

Persönliche Markierungen sind je Büro, Person, Fassung, Norm, Wortlaut und
Absatz eindeutig. Dieselbe Person darf denselben Wortlaut in mehreren Büros
markieren: Jedes Büro erhält seine eigene Zeile, die im aktiven Büro sichtbar,
löschbar und unabhängig vom anderen Büro bleibt. Der Unique-Index
`law_text_highlights_unique_idx` und das Upsert-Ziel von
`law_text_highlight_save` enthalten daher die `tenant_id`; ein erneutes
Speichern aktualisiert nur Kontext und Zeitstempel der Zeile im angegebenen
Büro. Auch `law_text_highlight_carry` bleibt im Büro der Quellmarkierung und
trifft nie die Zeile eines anderen Büros. Das Löschen im einen Büro lässt die
Markierung im anderen unberührt, und eine Markierung wird nie über die
Bürogrenze hinweg sichtbar.

## Textgrenzen und Kontrollzeichen

Client und Datenbank prüfen persönliche Markierungen mit denselben Grenzen:

- Das Zitat einer Markierung enthält 1 bis 1000 Zeichen.
- Der Kontext vor und nach der Markierung enthält je höchstens 400 Zeichen.
- Ein Absatzlabel enthält höchstens 40 Zeichen und wird ohne umgebende
  Leerzeichen gespeichert.
- Tab, Zeilenumbruch und Wagenrücklauf sind erlaubt. Alle übrigen
  C0-, DEL- und C1-Kontrollzeichen werden abgelehnt.

Die Zählung erfolgt in Unicode-Codepunkten, damit ein Emoji nicht als zwei
Zeichen zählt. Überschreitungen werden vor dem Schreiben abgelehnt; die RPC
kürzt weder Zitat noch Kontext stillschweigend mit `left()`. Der Browser
schneidet eine Auswahl auch nicht vor der Prüfung ab. Bestehende
Verletzungen werden bei der Migration nicht bereinigt: Die Constraints werden
ausdrücklich validiert und lassen die Migration bei einem Treffer fehlschlagen.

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

Aufgabenerstellung, Normverknüpfung und Benachrichtigung sind getrennte
Erfolgspfade. Nur ein gescheiterter Insert ist ein Fehler der
Aufgabenerstellung; die Aufgabe bleibt dann unangelegt und der Dialog offen.
Nach einer angelegten Aufgabe hält ein Fehler bei `law_task_link_create` die
Aufgabe und meldet ausdrücklich „Normverknüpfung fehlgeschlagen“; der Dialog
bleibt offen und der nächste Versuch wiederholt ausschließlich den Bezug,
statt eine zweite Aufgabe zu erzeugen. Eine fehlgeschlagene
Benachrichtigung wird nach gespeicherter Aufgabe und gespeichertem Bezug als
eigener Hinweis gemeldet („Benachrichtigung fehlgeschlagen“) und schließt den
Dialog, ohne die Aufgabe als gescheitert darzustellen. Nach einer angelegten
Aufgabe sind Titel, Beschreibung, Zuständigkeit und Frist gesperrt, damit ein
erneuter Versuch nichts anderes als den offenen Schritt nachholt.

## Prüfungen

- `src/features/knowledge/laws/annotations.test.ts` prüft Zitat-, Kontext-,
  Absatz- und Kontrollzeichengrenzen, Fassungslabels, Zitatformat,
  Erwähnungstoken, Aufgabensortierung und den Vorrang des gespeicherten
  Absatz-Ankers vor dem Label.
- `src/features/knowledge/laws/components/LawPersonalAnnotations.test.tsx`
  prüft, dass Markierungen und private Notizen ihre Anker-Links auch bei
  wiederholten Labels unterscheiden und alte Zeilen ohne Anker zurückfallen.
- `src/features/knowledge/laws/taskOutcome.test.ts` prüft die getrennten
  Erfolgspfade für Aufgabe, Normbezug und Benachrichtigung; der
  Komponententest deckt den erneuten Versuch ohne zweite Aufgabe ab.
- `scripts/test-law-provision-notes.mjs` prüft den exakten Anker der
gemeinsamen Büronotizen über Anlegen, Liste und Änderung ohne Anker; der
Anker bleibt beim Ändern eines anderen Felds erhalten.
- `LawSelectionNoteDialog.test.tsx` prüft, dass der Notizdialog den Anker der
Textauswahl sowohl an private als auch an gemeinsame Büronotizen übergibt.
- `LawProvisionKnowledge.test.tsx` prüft den Anker-Link aus der Büronotizliste.
- `scripts/test-law-annotations.mjs` (`npm run test:law-annotations:db`) prüft
  in PGlite dieselbe Person mit identischer Markierung in zwei Büros: getrennte
  Zeilen, bürogebundenes Speichern und Übernehmen sowie Löschen ohne Wirkung
  im anderen Büro. Derselbe Lauf prüft die Textgrenzen: 400 Zeichen Kontext
  werden exakt gespeichert, 401 Zeichen und C0-/C1-Zeichen abgelehnt, ohne eine
  gekürzte Zeile anzulegen; 1000 Emojis zählen als 1000 Zeichen. Markierungen
  und private Notizen speichern ihren exakten Absatz-Anker, geben ihn in der
  Liste zurück und lehnen einen ungültigen Anker ab; ein Update ohne Anker
  löscht einen bereits gespeicherten Anker nicht. Dasselbe gilt für die
  gemeinsamen Büronotizen.
- Der Selbsttest `law-text-reader` enthält die Schritte `annotation-rules`
  (reine Regeln), `task-outcome-rules` (getrennte Erfolgspfade) und
  `annotations-db` (Markierung und private Notiz an einer veröffentlichten
  Fassung, inklusive Aufräumen).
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
