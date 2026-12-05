# Beobachtungsliste für Gesetzesakten und Themen

Die Beobachtungsliste meldet neue und zurückgezogene Fassungen im zentralen
Rechtsbestand. Sie ist bewusst eng gefasst: beobachtet werden nur konkrete
Akten und die Themen, die das Büro selbst pflegt.

## Was beobachtet werden kann

- **Zentrale Akte** (`legal_watchlist.legal_act_id`): nur veröffentlichte, nicht
  archivierte Rechtsakte.
- **Thema** (`legal_watchlist.topic_id`): nur aktive Themen des eigenen Büros,
  die nicht bereits zusammengeführt wurden.

Nicht möglich sind Suchbegriffe, Schlagwortabos, Normen oder Fassungen als
eigenes Ziel. Genau eines der beiden Ziele ist je Zeile gesetzt.

## Datenschutz

- Jede Zeile gehört genau einer Person in einem Büro. Lesen darf sie nur diese
  Person (`legal_watchlist_select_own` und `legal_watchlist_list`); Schreiben
  läuft ausschließlich über `legal_watch_set`.
- Es gibt keine Follower-Zahlen, keine Empfängerlisten und keine
  Verwaltungsauswertung. Der Server liefert weder Konten noch Suchbegriffe.
  Die Oberfläche liest die Antwort zusätzlich feldgenau
  (`src/features/knowledge/laws/watch.ts`) und verwirft alles außer Akten- und
  Themenfeldern.
- Eine Meldung geht nur an die beobachtende Person selbst; sie enthält Akte,
  Fassung, Ereignis und die betroffenen Normen, keine Personenangaben.

## Meldungen

Der Trigger `trg_legal_watch_notify_version` auf
`legal_act_versions.is_published` erzeugt bei Veröffentlichung und Rückzug je
Person und Büro genau eine Meldung vom Typ `legal_watch_update`. Wer Akte und
Thema gleichzeitig beobachtet, erhält über die UNION trotzdem nur eine
Meldung. Die Zustellung nutzt die bestehende Benachrichtigungsinfrastruktur
(`create_notification`, Einstellungen, Push, Benachrichtigungszentrale); es
gibt keinen zweiten Versandweg.

Jede Meldung nennt die betroffenen Normen als `affected_norms` (Norm-ID,
`canonical_key`, Bezeichnung und Art der Änderung: `inserted`, `removed`,
`status` oder `changed`). Der Server vergleicht dafür die vorherige
veröffentlichte Fassung mit der neuen Fassung über die bestätigte
`provision_id`; reine Formatänderungen zählen nicht, und ein Rückzug meldet
alle Normen der zurückgezogenen Fassung als entfernt. Bei der ersten
Veröffentlichung ohne Vorgängerfassung entfällt der Vergleichsverweis, die
Normen werden trotzdem als `inserted` gemeldet.

Die Zustellmarke
`private.law_watch_notification_deliveries` ist je Empfänger, Fassung und
Ereignis eindeutig. Ein wiederholter Trigger-Aufruf für dasselbe Ereignis
legt deshalb keine zweite Benachrichtigung an; die Ein-Minuten-Deduplizierung
von `create_notification` allein reicht dafür nicht aus.

Themen melden nur neue Fassungen von Akten, die dem Thema **bereits**
zugeordnet sind. Eine spätere Zuordnung löst keine Meldung aus.

## Im Gesetzeskatalog

Die Katalogliste (`law_catalog_list`, Migration
`20261204006000_law_catalog_watched.sql`) liefert je Akte ein persönliches
`watched`-Flag. Der Gesetzeskatalog zeigt beobachtete Akten mit der Markierung
„Beobachtet“ und bietet neben „Angepinnt“ den Filter „Beobachtet“ an. Beide
beziehen sich auf `auth.uid()` im gewählten Büro; fremde Beobachtungen sind
weder sichtbar noch zählbar. Nach dem Beobachten oder Beenden werden Katalog
und Beobachtungsliste gemeinsam neu geladen.

Markiert und gefiltert werden **direkte Aktenbeobachtungen**. Eine
Themenbeobachtung erscheint weiterhin nur auf der Beobachtungsseite; sie wird
nicht als Beobachtung jeder zugeordneten Akte ausgegeben.

## Deep-Links

- Veröffentlichung mit Vergleich:
  `/wissen/gesetze/<akte>?reiter=gesetzestext&fassung=<neue-fassung>&norm=<norm>&vergleich=<vorherige-fassung>`
- Veröffentlichung ohne Vorgängerfassung:
  `/wissen/gesetze/<akte>?reiter=gesetzestext&fassung=<fassung>&norm=<norm>`
- Rückzug: `/wissen/gesetze/<akte>` (die Fassung ist nicht mehr öffentlich)

Der Parameter `vergleich` benennt die linke Fassung, `fassung` die rechte.
Der Reader öffnet den Fassungsvergleich direkt, hebt die erste betroffene
Norm hervor und entfernt den Vergleichsparameter beim Wechsel von Fassung
oder Stichtag.

## Themen-Zusammenführung

`move_legal_watchlist_after_topic_merge` hängt Beobachtungen beim Merge auf das
Zielthema um und entfernt Doppelzeilen, wenn jemand Quell- und Zielthema
beobachtet.

## Pflege

- Beobachtungen lösen lassen: `legal_watch_set(..., p_watch => false)` oder
  Schaltfläche „Beenden“ auf `/wissen/beobachtungen`.
- Neue Meldungstypen müssen im Standard-Seed (`tenant-seed.ts`) stehen; die
  Migration zieht bestehende Büros nach. `npm run check:notification-types`
  erzwingt Seed, Kategorie und Deep-Link-Ziel.
- Datenbankprüfung: `npm run test:legal-watchlist:db`.
- Selbsttest: Schritt `law-watch-notification-rules` im Szenario
  `law-text-reader` unter `/selbsttest`.
