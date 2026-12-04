# Strukturierte Fachvermerke der Fraktion

Fachvermerke bringen Struktur in die fachliche Arbeit der Fraktion, ohne ein zweites Wissenssystem zu bauen. Sie verweisen auf den vorhandenen Rechtsbestand, auf Dossiers, Wissensdokumente, Entscheidungen und Aufgaben und speichern nur, was diese Objekte nicht leisten: Art, Fassung, Quellenbezüge, fachliche Prüfung, Empfängerfreigabe und Herkunft.

## Sechs getrennte Arten

| Art | Zweck |
| --- | --- |
| `normkommentar` | Kommentar zu genau einer Norm; Rechtsvorschrift und Norm sind Pflicht. |
| `bewertung` | Interne fachliche Bewertung eines Vorhabens. |
| `position` | Politische Position der Fraktion. |
| `empfehlung` | Handlungsempfehlung an Fraktion oder Büros. |
| `argumentation` | Argumentationsbaustein, der an Büros freigegeben und von ihnen übernommen werden kann. |
| `veroeffentlichung` | Freigegebene Veröffentlichung, die an Büros freigegeben wird. |

Die Art ist unveränderlich. Nur `argumentation` und `veroeffentlichung` können an Büros freigegeben werden.

## Aufbau auf dem bestehenden System

Ein Fachvermerk speichert keine eigene Wissensablage. Quellen verweisen auf vorhandene Objekte:

- `norm` – Norm im zentralen Rechtsbestand,
- `dossier` und `dossier_eintrag` – Dossiers des Fraktionsmandanten,
- `wissensdokument` und `wissensfrage` – bestehende Wissensobjekte,
- `entscheidung` – Entscheidung mit persönlichem Leserecht,
- `aufgabe` – Aufgabe des Fraktionsmandanten,
- `extern` – ausschließlich `http(s)`-Adressen.

Der Server prüft beim Anlegen jeder Quelle, ob sie zum lesbaren Bestand gehört. Eine Quelle verleiht keine Rechte.

## Fassungen und fachliche Prüfung

- Jede Änderung erzeugt eine neue, nummerierte Fassung. Fassungen sind unveränderlich; ein direkter `UPDATE` wird verworfen.
- Eine neue Fassung setzt den Status auf `entwurf`. Frühere Freigaben bleiben an ihre Fassung gebunden, berechtigen aber nicht mehr zu neuen Übernahmen.
- Die fachliche Prüfung ist personengetrennt: Wer die Fassung erstellt hat, kann sie nicht selbst prüfen. Ergebnisse sind `freigegeben`, `aenderungen` oder `abgelehnt`; Änderungswünsche und Ablehnungen brauchen eine Begründung.
- Erst eine `freigegeben`-Prüfung der aktuellen Fassung macht einen Argumentationsbaustein oder eine Veröffentlichung freigabefähig.

## Kontrollierte Empfängerfreigabe

`fraktion_fachvermerk_freigeben` gibt genau die aktuelle, geprüfte Fassung an ausdrücklich gewählte Büros frei. Voraussetzungen:

1. Das Ziel ist ein aktives, mit der Fraktion verknüpftes Büro (`fraktion_buero_aktive_links`).
2. Die aktuelle Fassung ist fachlich freigegeben.
3. Die handelnde Person hat `fraktion.fachvermerke.release`.

Empfänger werden dedupliziert; jede Freigabe ist eine eigene Zeile und kann mit Begründung widerrufen werden. Ein Widerruf ist endgültig. Freigaben werden nie gelöscht.

## Übernahme durch Büros mit Herkunft

Büros sehen auf der Austauschseite ausschließlich aktive Freigaben ihrer Fraktion (`office.fachvermerke.read`). Die Übernahme (`office.fachvermerke.adopt`) ist ausdrücklich und an drei vorhandene Zielarten gebunden:

| Zielart | Bestehendes Ziel |
| --- | --- |
| `brief` | `letters` des Büros |
| `rede` | `documents` des Büros |
| `redaktionell` | `social_content_items` des Büros |

Der Server prüft, dass Freigabe, Fraktion-Büro-Verknüpfung und Ziel zum Büro gehören. Eine Übernahme ist nur einmal je Freigabe und Ziel möglich. Der Zielinhalt wird nicht verändert. Gespeichert wird ein unveränderlicher Herkunftssnapshot mit Fraktionsname, Fachvermerktitel, Art, Fassung, Autor, Freigabe, Zieldatum und Quellen. Die Fraktion sieht, wie oft ein Baustein übernommen wurde.

## Aktionen

| Aktion | Geschäftsführung | Parlamentarische Beratung | Verwaltung | Mitglied |
| --- | :---: | :---: | :---: | :---: |
| `fraktion.fachvermerke.read` | Ja | Ja | Ja | Ja |
| `fraktion.fachvermerke.write` | Ja | Ja | — | — |
| `fraktion.fachvermerke.review` | Ja | Ja | — | — |
| `fraktion.fachvermerke.release` | Ja | Ja | — | — |

Büroseite:

| Aktion | Abgeordnete:r | Büroleitung | Mitarbeit | Praktikum |
| --- | :---: | :---: | :---: | :---: |
| `office.fachvermerke.read` | Ja | Ja | Ja | Ja |
| `office.fachvermerke.adopt` | Ja | Ja | Ja | — |

Alle RPCs prüfen zusätzlich aktive Mitgliedschaft, Rolle des passenden Mandantentyps und den `x-tenant-id`-Kontext. Es gibt keine direkten Tabellenrechte für Browserkonten.

## Oberfläche

- **Fraktion:** Reiter „Fachvermerke“ im Fraktionsarbeitsplatz mit Arten, Fassungen, Quellen, Prüfung, Empfängerfreigabe, Widerruf und Übernahmeübersicht.
- **Büro:** Abschnitt „Freigegebene Fachvermerke“ auf der Austauschseite mit ausdrücklicher Übernahme in Brief, Rede oder redaktionellen Inhalt und der Liste der Herkunftsnachweise.

## Prüfung

`node scripts/test-fraktion-fachvermerke.mjs` spielt die Migrationen in PGlite und prüft unter anderem:

- Anlegen der Arten, Pflicht zu Rechtsvorschrift und Norm beim Normkommentar,
- nummerierte, unveränderliche Fassungen und Rücksetzen der Freigabe,
- Quellen aus Dossier, Norm und externer Adresse sowie Ablehnung fremder und unsicherer Quellen,
- personengetrennte Prüfung und Begründungspflicht,
- Freigabe nur an verknüpfte Büros, Deduplizierung und Widerruf,
- Sichtbarkeit beim Büro und Ablehnung fremder oder falscher Kontexte,
- Übernahme in Brief, Rede und redaktionellen Inhalt mit vollständiger Herkunft,
- Ablehnung doppelter Übernahmen und fremder Ziele,
- gesperrte Direktzugriffe und fremde Fraktionsmandanten.

Der Test ersetzt keine Abnahme mit echtem JWT, RLS und zwei echten Mandanten.
