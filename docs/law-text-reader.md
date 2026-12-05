# Digitaler Gesetzestext

Der Reiter **Gesetzestext** in der Gesetzesakte zeigt veröffentlichte Fassungen
aus dem zentralen Rechtsbestand `legal_acts`. Die interne Akte bleibt die
mandantenbezogene Klammer; der öffentliche Text wird ausschließlich gelesen und
nicht verändert.

## Daten und Berechtigungen

- Gelesen werden `legal_acts`, `legal_act_versions`, `legal_provisions` und
  `legal_provision_versions` sowie die Read-RPC `legal_act_version_read`.
- Der Bestand ist für angemeldete Personen global lesbar. Es gibt keine
  Mandantenfreigabe und keine Schreibrechte für reguläre Nutzer.
- Der Reader listet nur veröffentlichte Fassungen (`is_published = true`).
  Die Lesepolicies lassen unveröffentlichte Fassungen und ihre Normtexte nicht
  mehr zu; `legal_act_version_read` prüft den Publish-Status seit
  `20261204002100_legal_security_hardening.sql` zusätzlich ausdrücklich und
  liefert auch aus einem Definer-Kontext ohne Adminrechte `NULL`. Eine direkt
  per URL aufgerufene Entwurfs-ID erzeugt deshalb kein scheinbares
  Dokument. Die administrative Vorschau liest Entwürfe weiterhin über eine
  eigene `SECURITY DEFINER`-RPC.
- Ein Wissensbezug mit Rechtsstand (`legal_as_of`) ist nur zulässig, wenn der
  Tag im halboffenen Gültigkeitsintervall der gewählten Normfassung liegt;
  der Austrittstag selbst gehört nicht mehr dazu. Das prüft der Server beim
  Anlegen und Ändern des Bezugs.
- Fehlt die verknüpfte Vorschrift, ist keine Fassung veröffentlicht oder ist
  die im Link genannte Fassung nicht vorhanden, bleibt der amtliche Link der
  internen Akte sichtbar.

## Teilbare Links

Der Reiterzustand liegt in der URL:

```text
/wissen/gesetze/<lawId>?reiter=gesetzestext&fassung=<versionId>&norm=<canonicalKey>&stichtag=YYYY-MM-DD&vergleich=<linke-versionId>
```

- `fassung` enthält die UUID der Fassung.
- `norm` enthält den kanonischen, über Fassungen stabilen Normschlüssel.
- `vergleich` öffnet den Änderungsvergleich mit der genannten linken Fassung
  gegen die aktive Fassung aus `fassung`; die erste betroffene Norm aus
  `norm` wird ausgewählt. Ein Fassungs- oder Stichtagswechsel entfernt den
  Parameter.
- `stichtag` hält die Auswahl über ein Datum fest. Eine explizite `fassung`
  hat Vorrang; beim manuellen Fassungswechsel wird der Stichtag entfernt.
- Das Inhaltsverzeichnis und die Suchtreffer verlinken direkt auf die Norm.
- Der Reader zeigt einen kopierbaren Link auf die aktuell ausgewählte Fassung
  und Norm. Ungültige UUIDs oder Normschlüssel werden verworfen.

## Absatz-Anker

Absatz-Anker werden im Browser aus dem gespeicherten Label erzeugt und von
persönlichen Markierungen, privaten Notizen sowie gemeinsamen Büronotizen als
exakter Anker gespeichert. Ältere Zeilen ohne Anker werden weiterhin aus dem
Label abgeleitet. Ein einfaches Label behält den bisherigen Anker, zum Beispiel
`#law-abs-2`. Wiederholte gleiche Labels derselben geöffneten Norm werden mit
`~2`, `~3` usw. eindeutig fortgeschrieben; der erste Absatz bleibt unter
`#law-abs-2` kompatibel. Unsichere Zeichen werden als sechsstellige
Unicode-Escape-Sequenz kodiert, zum Beispiel `#law-abs-2~00002f3` für `2/3`.
Dadurch erhalten unterschiedliche Labels nie denselben Anker. Frühere, aus
dem Prozentzeichen entfernte Anker wie `#law-abs-22F3` bleiben als
Kompatibilitätsziel erhalten; neue Links verwenden die eindeutige Form. Hat
die frühere Prozent-Entfernung mehrere verschiedene Labels auf denselben
Altanker abgebildet, bleibt nur die erste Fundstelle erreichbar; ohne
gespeicherte Absatzidentität ist dort keine exakte Zuordnung möglich.

Deep Links springen beim Laden und bei `hashchange` genau einmal an, ohne
eigenes Scrollen zu überschreiben. Fehlt der exakte Anker, sucht der Reader
den alten Kompatibilitätsanker; fehlt auch dieser, bleibt die Fundstelle ohne
Sprung lesbar.

## Bestandsweite Suche

Die Suche im Inhaltsverzeichnis durchsucht ausschließlich die bereits
geladene Fassung. Zusätzlich gibt es im Gesetzeskatalog und in der globalen
Suche eine serverseitige Volltextsuche über die heute geltende Fassung jedes
Gesetzes mit Treffer-Snippets und Direktsprung über `fassung` und `norm`.
Details stehen in `docs/law-fulltext-search.md`.

## Anzeige

- Titel und amtliche Abkürzung stammen aus dem öffentlichen Rechtsakt.
- Fassungsart, Fassungsbezeichnung, Gültigkeitszeitraum und Status werden
  getrennt angezeigt. Die Normart erscheint auf Deutsch (Teil, Kapitel,
  Abschnitt, Unterabschnitt, Titel, Artikel, Paragraph, Satz, Überschrift,
  Anlage, Präambel, Sonstige Norm); die englischen Importschlüssel werden
  nicht angezeigt. Die Standardfassung ist die heute geltende (`in_force` und
  Gültigkeitsintervall enthält heute); fehlt eine solche, wird die jüngste
  veröffentlichte, bereits begonnene Fassung mit Status `in_force`, `repealed`
  oder `unknown` verwendet. Entwürfe und zukünftige Fassungen sind nie Standard.
- Amtliche Fundstelle und Verkündungsdatum stehen getrennt vom Quellenlink der
  digitalen Fassung.
- Verifizierung und Vollständigkeit verwenden die Werte der Fassung. Die
  Read-RPC liefert zusätzlich `is_complete` und einen Hinweis, wenn Normen oder
  Normfassungen unvollständig sind.
- Eine historische Fassung wird als solche gekennzeichnet. Eine fehlende
  historische Fassung wird nicht durch eine andere Fassung ersetzt, ohne dass
  der Unterschied sichtbar wird.
- Fassungsdaten und der Einstieg in den Fassungsvergleich liegen in einem
  eingeklappten Bereich „Fassungsdetails“; der Normtext beginnt direkt unter den
  Reitern. Während eines offenen Fassungsvergleichs bleibt der Bereich geöffnet und
  der Umschalter deaktiviert, weil der Vergleich seine Fassungswahl dort braucht.
  Die Anzeige bleibt eine digitale Lesefassung; rechtsverbindlich ist die amtliche
  Verkündung.

## Historie, Stichtag und zukünftige Fassungen

Die Fassungsauswahl enthält alle veröffentlichten historischen, aktuellen und
bereits verkündeten zukünftigen Fassungen. Zusätzlich kann ein Stichtag
(`stichtag=YYYY-MM-DD`) gesetzt werden. Der Reader wählt dann ausschließlich die
veröffentlichte Fassung, deren Gültigkeitsintervall diesen Tag enthält. Gibt es
zu diesem Tag keine belegte Fassung, bleibt der Text leer und es wird keine
Fassung aus einem anderen Zeitraum als Ersatz konstruiert.

Bereits verkündete Fassungen mit einem zukünftigen Geltungsbeginn werden
oberhalb des Textes mit Verkündungs- und Geltungsdatum angezeigt. Sie können
direkt geöffnet werden; die bestehende Warnung für zukünftige Fassungen bleibt
erhalten.

## Änderungsvergleich

Über „Fassungen vergleichen“ werden zwei veröffentlichte Fassungen ausdrücklich
ausgewählt. Der Vergleich ordnet Normen ausschließlich über `provision_id` zu.
Gleiche Paragraphennummern oder Überschriften begründen ohne diese bestätigte
Identität keine Umnummerierung.

Die Vergleichslogik liegt in `compare.ts` und ist unabhängig von der Oberfläche
testbar. Sie unterscheidet:

- inhaltlich geänderte Normen,
- neu eingefügte Normen,
- aufgehobene beziehungsweise entfernte Normen,
- umnummerierte Normen,
- reine Formatänderungen (Unicode-Kompatibilität, unsichtbare Zeichen,
  geschützte Leerzeichen und Whitespace) sowie
- unklare Datenlagen.

Textunterschiede werden wortgenau mit Unicode-Grenzen und unter Beibehaltung
von Paragraphenzeichen, Absatznummern und Sonderzeichen hervorgehoben. Die
Vergleichsfunktionen arbeiten auf Kopien; die gespeicherten Fassungen und
Originaltexte werden nie verändert.

Ist eine der beiden Fassungen unvollständig, wird das Fehlen einer Norm nicht
als Einfügung oder Aufhebung ausgegeben. Stattdessen erscheint „Datenlage
unklar“ mit einem Hinweis. Dadurch entsteht keine scheinbar vollständige
historische Fassung.

## Navigation und Suche

Das hierarchische Inhaltsverzeichnis wird aus `parent_provision_id` und
`sort_order` der flachen Fassung gebildet. Fehlende Eltern werden als Wurzel
angezeigt, damit kein Wortlaut verborgen bleibt. Auf Desktop steht es links,
auf mobilen Breiten ist es über eine Schaltfläche ein- und ausklappbar.

Der Hauptbereich zeigt den vollständigen verfügbaren Wortlaut der ausgewählten
Norm sowie ihre Absätze. Gliederungen ohne eigenen Text verweisen auf ihre
Unternormen. Die Suche arbeitet auf der geladenen Fassung und findet
Bezeichnung, Überschrift, Wortlaut und Absätze; sie ersetzt keine
serverseitige Volltextsuche über alle Fassungen.

## Sichtbares Fachwissen zur Norm

Unter dem Normtext lädt der Reader über `law_provision_knowledge_list` die für
die aktuelle Person sichtbaren Wissensbeiträge zur ausgewählten
`provision_id`. Der Server gruppiert sie ausschließlich nach dem ausdrücklich
gespeicherten Fassungsbezug:

- **Zur ausgewählten Fassung:** `legal_provision_version_id` entspricht der
gelesenen Fassung.
- **Zu anderen Fassungen:** dieselbe dauerhafte Norm, aber eine andere
  historische Normfassung.
- **Ohne eindeutigen Fassungsbezug:** die Norm ist bestätigt, aber keine
  konkrete Fassung wurde festgelegt.

Es werden nur Gruppen mit tatsächlich sichtbaren Beiträgen aufgebaut; die
Zähler kommen aus derselben RLS-gefilterten Abfrage. Ein Beitrag mit mehreren
Bezügen zur selben Norm erscheint einmal. Freitextangaben ohne bestätigte
Normidentität werden nicht über Nummern, Labels oder Textähnlichkeit
zugeordnet. Beiträge verlinken in die bestehende Wissensansicht; der Reader
kopiert weder Antworten noch Prüfstände.

## Wissensaktionen an der ausgewählten Norm

Für Personen mit `knowledge.write` zeigt der Reader an der ausgewählten Norm
drei Aktionen:

- **Wissensfrage stellen** öffnet den vorhandenen Fragedialog. Gesetzesakte,
  dauerhafte `provision_id`, konkrete `legal_provision_version_id` und – bei
  einer abgeschlossenen historischen Fassung – deren Gültigkeitsbeginn als
  Rechtsstand sind vorausgefüllt.
- **Bestehendes Wissen zuordnen** öffnet die vorhandene Sammelzuordnung mit
  denselben vorausgewählten Bezügen. Mehrere aktive Wissenseinträge können
  gleichzeitig zugeordnet werden.
- **Zugeordnetes Wissen öffnen** springt zum bestehenden Wissensbereich unter
  dem Normtext und fokussiert ihn. Es wird keine Kopie und keine zweite
  Notiz- oder Kommentardatenbank angelegt.

Die Frage wird über `knowledge_qa_create_question_with_law` zusammen mit ihrer
Normverknüpfung in einem Statement erzeugt. Der bestehende Trigger prüft die
Kette Mandant → Gesetz → Rechtsakt → Norm → veröffentlichte Fassung; ein
ungültiger Bezug rollt auch die Frage zurück. Der Rechtsstand bleibt bei
laufenden oder zukünftigen Fassungen leer, weil dort kein einzelner
Rechtsstand eindeutig ist. Das Erfassen einer Frage ist auch beim Lesen einer
historischen Fassung möglich; der Wechsel der gelesenen Fassung ändert keine
vorhandenen Wissensbezüge.

Die Zähler im Inhaltsverzeichnis kommen aus einer einzigen gebündelten Abfrage
`law_provision_knowledge_counts(tenant, law)` je Akte. Sie zählen sichtbare,
nicht archivierte Wissenseinträge und davon die offenen Fragen je dauerhafter
`provision_id`; es gibt keine Abfrage pro Norm. Die Zählung ist unabhängig von
der ausgewählten Fassung und wird nach einer Zuordnung aktualisiert.

## Markierungen im Normtext

Wird Text mit der Maus oder per Tastatur im Normtext markiert, erscheint
direkt neben der Maus ein schwebendes Aktionsmenü mit zwei Aktionen:

- **Frage stellen** (nur mit `knowledge.write`) übernimmt den markierten Text,
  Paragraph und Absatz sowie begrenzten Kontext vor und nach der Markierung in
  den vorhandenen Fragedialog. Der markierte Text ist auf 4000 Zeichen, der
  Kontext auf je 220 Zeichen begrenzt.
- **Aufgabe erstellen** (nur mit `tasks.create`) öffnet einen vorbereiteten
  Aufgabendialog. Titel und Beschreibung enthalten den markierten Ausschnitt,
  Gesetz und Norm sowie den direkt teilbaren Link; Zuständigkeit und Frist
  sind optional und die Aufgabe wird im aktiven Mandanten angelegt. Eine
  zugewiesene Person erhält danach dieselbe `task_shared`-Benachrichtigung wie
  bei einer Aufgabe, die über die Seite `/create-task` angelegt wurde.

Der Dialog bleibt eine eigene, auf die Markierung zugeschnittene Komponente.
Der Standardweg zum Anlegen ist die Seite `/create-task` mit Rich-Text,
Mehrfachzuweisung, Themen und Verantwortungsmatrix; einen generischen
Aufgabendialog gibt es nicht. Auch der Quick-Notes-Dialog für markierten Text
ist eine eigene, kontextspezifische Variante. Reader und Standardweg teilen
sich deshalb nur die Benachrichtigungsfunktion `notifyTaskShared` und die
Aufgaben-RLS. Die Aktion `tasks.create` wird mit
`20261204002300_law_selection_task_permission.sql` für Büro-Mandanten mit
allen aktiven Bürorollen freigegeben; eine ausdrücklich eingeschränkte
Berechtigungsregel bleibt erhalten. Ohne `tasks.create` erscheint die
Aufgabenaktion nicht, die Wissensfrage bleibt bei `knowledge.write` verfügbar.

### Gespeicherte Markierungen

Persönliche Markierungen prüfen Client und Datenbank mit demselben Vertrag:
1 bis 1000 Zeichen im Zitat, je höchstens 400 Zeichen Kontext vor und nach
der Markierung und höchstens 40 Zeichen im Absatzlabel. Tab, Zeilenumbruch und
Wagenrücklauf sind erlaubt; alle übrigen C0-, DEL- und C1-Kontrollzeichen
werden abgelehnt. Die Zählung erfolgt in Unicode-Codepunkten. Überlange
Eingaben werden nicht gekürzt, sondern mit einer sichtbaren Fehlermeldung
abgelehnt; auch die Reader-Auswahl wird nicht vor der Prüfung beschnitten.

Escape, ein Klick außerhalb des Menüs oder Scrollen blendet es aus. Es gibt
keine zweite Aufgaben- oder Wissensdatenbank: Frage und Aufgabe landen in den
bestehenden Bereichen. Ohne eine der beiden Berechtigungen bleibt die
Markierung wirkungslos.

## Abgrenzung

Der Reader ist keine amtliche Verkündung, keine Rechtsprüfung und keine
Volltextsuche über den gesamten Bestand. Er verändert weder Wissens- noch
PARLIS-Bezüge. Die vorhandenen amtlichen Links der internen Akte bleiben
unabhängig von der zentralen Zuordnung erhalten.
