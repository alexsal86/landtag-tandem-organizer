> **Hinweis (3. Dezember 2026):** Dieser Zuordnungsdialog und die lokalen
> Gesetzesakten sind entfallen. Es gibt nur noch den zentralen Rechtsbestand;
> Wissensbezüge, Vorgänge und Pins zeigen direkt auf `legal_acts`. Die
> Migration `20261203920000_unified_legal_base.sql` hängt bestehende Bezüge um.
> Die folgenden Abschnitte dokumentieren den früheren Stand.

# Gesetzesakte und öffentliche Rechtsvorschrift

Interne Gesetzesakten im mandantenbezogenen Katalog `laws` können optional auf
eine öffentliche Rechtsvorschrift aus `legal_acts` verweisen. Die Verknüpfung
ist eine Referenz und keine Kopie: Titel, Fassungen und Normen des öffentlichen
Bestands bleiben unabhängig von der internen Akte. Wissensbezüge
(`knowledge_law_links`) und PARLIS-Verknüpfungen (`law_proceedings`) werden
durch die Zuordnung weder verändert noch gelöscht.

## Datenmodell

- `laws.legal_act_id` ist nullable und verweist mit `ON DELETE RESTRICT` auf
  `legal_acts.id`.
- Ein partieller Unique-Index
  `laws_tenant_legal_act_key (tenant_id, legal_act_id)` verhindert, dass
  dieselbe öffentliche Vorschrift innerhalb eines Mandanten mehrfach
  zugeordnet wird. Bestehende Gesetze ohne Zuordnung bleiben unverändert.
- `law_legal_act_link_events` protokolliert `linked`, `changed` und `unlinked`
  append-only mit Akte, alter und neuer Vorschrift, ausführender Person und
  Zeitpunkt. Authenticated hat nur Leserechte; geschrieben wird der Verlauf
  ausschließlich vom Trigger.

## Schreibwege

- `laws_create` und `laws_update` bleiben unverändert. Ein bestehender
  `laws_update`-Aufruf lässt eine vorhandene Zuordnung unangetastet.
- `laws_create_linked` legt eine Akte an und setzt optional die Zuordnung in
  derselben Transaktion.
- `laws_update_linked` ändert die Katalogdaten und setzt die Zuordnung
  ausdrücklich. `p_legal_act = null` entfernt sie.
- Beide verknüpften RPCs prüfen `knowledge.manage`, die öffentliche Referenz
  und den mandantenweiten Unique-Index. Ein Konflikt wird als `23505` mit einer
  verständlichen Meldung zurückgegeben; eine fehlende Vorschrift als `23503`.
- Die öffentliche Seite wird nicht beschrieben. Ein interner Katalog darf
  weiterhin ohne zentrale Vorschrift oder mit einer Vorschrift ohne
  veröffentlichte Fassung bestehen.

## Auswahl im Dialog

`LawEditDialog` enthält den `LegalActPicker`. Die Suche läuft über
`laws_legal_act_search` und deckt Titel, Kurzbezeichnung, amtliche Abkürzung
sowie das Rechtsgebiet ab. Treffer werden nach exakter Abkürzung, exaktem
Titel, Präfix und sonstiger Übereinstimmung sortiert.

Die Treffer sind Vorschläge. Es gibt keine automatische Zuordnung anhand
ähnlicher Titel: Die Auswahl wird erst durch einen ausdrücklichen Klick
gesetzt. Eine Vorschrift, die im selben Mandanten bereits einer anderen Akte
zugeordnet ist, wird mit dieser Akte angezeigt und ist nicht auswählbar.
Zusätzlich verhindert der Datenbankindex jeden Umgehungsversuch.

## Detailansicht

Die Gesetzesakte zeigt die verknüpfte öffentliche Vorschrift getrennt von den
internen Kopfdaten. Ein amtlicher Link der internen Akte und die Quellen-URL der
öffentlichen Vorschrift bleiben getrennte Angaben. Ist keine veröffentlichte
Fassung vorhanden, bleibt die Zuordnung dennoch bestehen; die Auswahl
kennzeichnet diesen Zustand.

## Automatische Sichtbarkeit und Anpinnen

Veröffentlichte zentrale Vorschriften erscheinen im Reiter „Gesetze“
automatisch in jedem Mandanten, ohne dass eine lokale `laws`-Zeile angelegt
oder ein Import wiederholt werden muss. `laws_list` liest sie mit
`catalog_kind = 'central'` dynamisch aus `legal_acts`, sofern mindestens eine
veröffentlichte Fassung existiert und die Vorschrift nicht bereits über eine
lokale Akte verknüpft ist. Der Bereich `tenant` bleibt ausschließlich lokal;
`central`, `pinned` und `all` blenden den zentralen Bestand ein.

Zentrale Treffer öffnen dieselbe Detailroute wie lokale Akten, werden dort aber
schreibgeschützt über den Reader gelesen. Wissen, Vorgänge und Chronik bleiben
der lokalen Akte vorbehalten. Ein Klick auf die Stecknadel setzt eine
persönliche Markierung in `law_catalog_pins`; sie ist an Benutzer und Mandant
gebunden, steht in der Liste oben und verändert weder `laws` noch `legal_acts`.
Die RPC `law_catalog_pin_set` prüft Mandantenmitgliedschaft, Ziel und bei
zentralen Vorschriften eine veröffentlichte Fassung.

## Prüfung

- `scripts/test-laws-catalog.mjs` prüft mit PGlite und zwei Mandanten:
  optionale Zuordnung, Anlage/Änderung/Entfernen, Unique-Konflikt,
  Fremdschlüssel, Audit-Reihenfolge, Suche nach Titel/Abkürzung/Rechtsgebiet,
  Sichtbarkeit der öffentlichen Daten, automatische zentrale Katalogtreffer
  ohne lokale Kopie, Bereichstrennung, persönliche Pins und Nichtoffenlegung
  fremder Zuordnungen.
- Vitest prüft Such- und Zuordnungsregeln, Hooks sowie Dialog- und
  Detaildarstellung.
- Das Szenario `laws-catalog` prüft die Auswahlregeln, die Erreichbarkeit der
  Such-RPC sowie die neue zentrale Sichtbarkeit und das Anpinnen über
  `law_catalog_central_selftest`. Die konkrete Zuordnung mit Audit wird im
  PGlite-Test geprüft.
