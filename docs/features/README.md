# Funktionskatalog

_Auto-generiert mit `npm run update:feature-catalog`. Nicht von Hand bearbeiten._

Der Katalog ist das führende Verzeichnis des tatsächlich implementierten Funktionsumfangs. Er beschreibt keine Soll-Anforderungen. Quellcode liefert die Nachweise, Selbsttests den Prüfumfang, das Security-Cockpit Sicherheitsbefunde – ohne dass daraus automatisch ein bestandener Test wird.

## Kennzahlen

| Kennzahl | Wert |
|---|---:|
| Erfasste Funktionen | 333 |
| Funktionsbereiche | 18 |
| Unterbereiche | 129 |
| Implementiert | 324 |
| Teilweise implementiert | 1 |
| Deaktiviert | 1 |
| Potenziell verwaist | 0 |
| Prüfkandidaten (offene Punkte) | 62 |
| Funktionen mit Selbsttest | 205 |
| Funktionen mit Unit-Test | 108 |
| Funktionen mit Integrationstest | 25 |
| Funktionen mit Browser-Test | 4 |
| Funktionen mit Security-Test | 1 |
| Funktionen ohne zugeordneten Test | 82 |
| Funktionen ohne Dokumentationsverweis | 180 |
| Funktionen mit bekannten Einschränkungen | 158 |
| Nicht nachweisbar eingebundene Funktionen | 3 |
| Technische Zuordnungen | 2156 |

## Funktionsbereiche

| Bereich | Unterbereiche | Funktionen | implementiert | ohne Test | ohne Doku |
|---|---:|---:|---:|---:|---:|
| [Administration, Sicherheit & Qualität](./verwaltung.md) | 12 | 31 | 30 | 10 | 12 |
| [Aufgaben & Stafette](./aufgaben.md) | 13 | 21 | 20 | 3 | 12 |
| [Automatisierung & Workflows](./automation.md) | 8 | 15 | 15 | 9 | 8 |
| [Dokumente, Briefe & Annotationen](./dokumente.md) | 3 | 18 | 18 | 2 | 14 |
| [Entscheidungen](./entscheidungen.md) | 18 | 36 | 35 | 1 | 5 |
| [Externe Schnittstellen](./schnittstellen.md) | 7 | 10 | 10 | 6 | 5 |
| [Fachlicher Austausch](./austausch.md) | 1 | 1 | 1 | 0 | 0 |
| [Fraktionsarbeitsplatz](./fraktion.md) | 2 | 2 | 2 | 0 | 0 |
| [Jour fixe, Dossiers & Themen](./organisation.md) | 5 | 19 | 18 | 10 | 16 |
| [Kontakte & Netzwerk](./kontakte.md) | 10 | 16 | 16 | 0 | 12 |
| [Meine Arbeit & Benachrichtigungen](./arbeitsbereich.md) | 9 | 21 | 19 | 4 | 11 |
| [Mitarbeit, Personal & Zeit](./mitarbeit.md) | 5 | 20 | 20 | 2 | 14 |
| [Redaktion, News & Chat](./kommunikation.md) | 5 | 14 | 14 | 10 | 9 |
| [Termine, Anfragen & Briefings](./termine.md) | 8 | 21 | 21 | 4 | 15 |
| [Veranstaltungen & Umfragen](./veranstaltungen.md) | 3 | 9 | 8 | 2 | 6 |
| [Vorgänge & Fallakten](./vorgaenge.md) | 7 | 23 | 22 | 2 | 14 |
| [Wahlanalyse & Wahlhistorie](./wahl.md) | 4 | 23 | 22 | 12 | 15 |
| [Wissensbereich](./wissen.md) | 9 | 33 | 33 | 5 | 12 |

## Kategorien

| Kategorie | Funktionen |
|---|---:|
| fachlich | 229 |
| administrativ | 32 |
| automatisiert | 22 |
| integration | 27 |
| sicherheit | 18 |
| technisch | 5 |

## Implementierungsstatus

| Status | Funktionen |
|---|---:|
| implementiert | 324 |
| teilweise | 1 |
| deaktiviert | 1 |
| verwaist | 0 |
| veraltet | 3 |
| entfernt | 4 |
| unklar | 0 |

## Einbindungsstatus

| Einbindung | Funktionen |
|---|---:|
| UI | 170 |
| systemseitig | 42 |
| rollenabhängig | 113 |
| Feature Flag | 1 |
| ohne Einbindung | 3 |
| ungeprüft | 0 |
| nicht anwendbar | 4 |

## Testabdeckung

| Abdeckung | Funktionen |
|---|---:|
| Selbsttest | 178 |
| Unit-Test | 49 |
| Integrationstest | 6 |
| Browser-Test | 0 |
| Security-Test | 1 |
| teilweise | 17 |
| kein Test | 82 |
| ungeprüft | 0 |

## Konsistenz

Der Generator inventarisiert Routen, Edge Functions, wirksame Datenbankfunktionen, Tabellen, Testszenarien und Testdateien. Aktuell **0** nicht zugeordnete Prüfkandidaten und **0** Review-Hinweise. Eindeutige Inkonsistenzen brechen `npm run check:feature-catalog` ab; Details: [Prüfbericht](./review.md).

## Dokumentation

- [Funktions- und Testabdeckungsmatrix](./matrix.md)
- [Rollen- und Berechtigungszuordnungen](./roles.md)
- [Modulübergreifende Abhängigkeiten](./dependencies.md)
- [Ungeprüfte Funktionen und Prüfkandidaten](./review.md)
- [Entitätskarte](../entity-map.md)

## Pflege

1. Funktion in `src/features/feature-catalog/inventory/<bereich>.json` erfassen oder aktualisieren.
2. Mindestens einen Quellcode-Nachweis in `evidence` hinterlegen.
3. Testzuordnung und Abdeckungsstatus ehrlich setzen; fehlende Tests bleiben sichtbar.
4. `npm run update:feature-catalog` und `npm run check:feature-catalog` ausführen.

Verbindlich: Abschnitt „Funktionskatalog" in [AGENTS.md](../../AGENTS.md).
