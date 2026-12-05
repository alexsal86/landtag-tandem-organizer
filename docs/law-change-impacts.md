# Auswirkungen von Normänderungen auf Wissen und Fraktionsvermerke

## Zweck

Bei einer veröffentlichten Normänderung zeigt der Reiter **Fachwissen** einer
zentralen Gesetzesakte einen Prüfhinweis: Welche sichtbaren Wissenseinträge und
welche Fraktions-Fachvermerke hängen an den geänderten Normen? Der Hinweis
ändert nichts automatisch. Er ist ein Prüfauftrag für das Büro und ausdrücklich
keine juristische Bewertung.

## Zuordnung

Die Auswertung ist rein lesend und vergleicht die gewählte – ohne Angabe die
jüngste – veröffentlichte Fassung mit der vorherigen veröffentlichten Fassung
derselben Akte. Betroffene Normen stammen aus dem bestehenden Fassungsvergleich
(`private.law_watch_affected_provisions`) und werden ausschließlich über die
bestätigten IDs zugeordnet. Der Vergleich normalisiert den sichtbaren Text
serverseitig mit denselben Regeln wie `compare.ts`: Unicode-NFC, einheitliche
Zeilenenden, keine unsichtbaren Zeichen, geschützte Leerzeichen als normale
Leerzeichen und zusammengefasster Leerraum. Reine Whitespace- oder
Unicode-Formatänderungen gelten deshalb nicht als betroffene Norm.

- `knowledge_law_links.legal_provision_id` (dauerhafte Norm),
- `knowledge_law_links.legal_provision_version_id` (nur als Zusatzinformation),
- `law_fraktion_notes.provision_id` (dauerhafte Norm).

Ein Bezug auf die **ausgewählte** Fassung gilt als bereits aktuell und erzeugt
keinen offenen Prüfhinweis. Ein Bezug ohne Fassung oder auf eine frühere
Fassung derselben Norm bleibt sichtbar und wird als solcher gekennzeichnet.
Bezüge auf unveränderte Normen derselben Akte werden nicht ausgewertet.

Die Fassungsauswahl der Gesetzesakte liegt im URL-Zustand des Readers. Der
Reiter **Fachwissen** liest denselben Zustand und vergleicht deshalb auch
eine dort ausgewählte historische Fassung; ohne Auswahl gilt die jüngste
veröffentlichte Fassung.

Ohne vorherige veröffentlichte Fassung gibt es keinen Vergleich; die erste
Veröffentlichung ist keine Normänderung. Unveröffentlichte Entwürfe werden nicht
ausgewertet. Ein ausdrücklich angeforderter historischer Stand wird nur
ausgewertet, wenn er veröffentlicht ist; der Vergleich bleibt auf Fassungen
beschränkt, die nicht jünger als die gewählte Fassung sind.

## Sichtbarkeit und Berechtigungen

Die RPC `law_change_impact_list` prüft die aktive Mitgliedschaft im Mandanten
selbst. Wissenseinträge folgen derselben Sichtbarkeit wie die Wissensliste:
aktive Büromitglieder sehen aktive, nicht archivierte und nicht
zusammengeführte Fragen; `[PRIVATE]`-Fragen bleiben `knowledge.manage`
vorbehalten. Fraktions-Fachvermerke erscheinen nur für die Fraktion, die der
aktive Mandant über die bestehende Kontextauflösung
(`private.law_fraktion_note_context`) erreicht – also für die Fraktion selbst
oder ein aktuell verknüpftes Büro. Fremde Mandanten werden mit `42501`
abgewiesen. Es gibt keinen direkten Tabellenzugriff; die RLS-Regeln der
Quelltabellen bleiben unverändert maßgeblich.

## Grenzen

- Die Auswertung verändert weder Wissenseinträge noch Fachvermerke und legt
  keine Zeilen an; wiederholte Aufrufe liefern dasselbe Ergebnis.
- Fraktions-Fachvermerke haben keinen eigenen Fassungsbezug. Sie hängen an der
  dauerhaften Norm und erscheinen deshalb auch dann als Prüfhinweis, wenn der
  Wortlaut einer Fassung geändert wurde.
- Der Hinweis ersetzt keine juristische Prüfung. Er nennt weder eine Antwort noch
  eine Änderung und bestätigt nicht, dass der Gesetzestext heute unverändert
  gilt.
- Ein echter Browser-Klicktest der Oberfläche und ein Lasttest gegen einen großen
  Bestand wurden nicht ausgeführt. Abgedeckt sind der PGlite-Datenbanktest, die
  Regeltests, der Hook-Test und der Selbsttest-Schritt.

## Tests

- `npm run test:law-change-impacts:db` – PGlite-Test der RPC: Norm- und
  Fassungszuordnung, private und archivierte Einträge, Mandantentrennung,
  Fraktionssichtbarkeit, Reinheit der Auswertung und Ausschluss reiner
  Whitespace-/Unicode-Formatänderungen.
- `npx vitest run src/features/knowledge/laws/changeImpacts.test.ts` – Grenze,
  Kennzeichnung und Zusammenfassung.
- `npx vitest run src/features/knowledge/laws/hooks.test.tsx` – RPC-Aufruf mit
  und ohne ausdrückliche Fassung.
- Selbsttest-Schritt `change-impact-rules` im Szenario `laws-links`.
- `npm run check:supabase-rpc-types` und `npm run test:supabase-type-drift`
  prüfen die RPC-Signatur gegen den Typenvertrag.
