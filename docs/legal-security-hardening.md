# Sicherheitskorrekturen im Gesetzesbereich

Die Migration `20261204002100_legal_security_hardening.sql` schließt drei
Lücken, ohne bereits angewendete Migrationen zu verändern. Sie ersetzt
Funktionen, ergänzt einen Trigger und Kommentare; Tabellen und bestehende Daten
bleiben unangetastet.

## 1. Unveröffentlichte Fassungen sperren

Die Lesepolicies aus `20261204001600_legal_published_read.sql` lassen für
`authenticated` nur veröffentlichte Fassungen und deren Normtexte zu. Zusätzlich
prüft `legal_act_version_read` das nun selbst:

```sql
AND (v.is_published OR public.legal_corpus_can_write())
```

Die RLS bleibt die erste Verteidigungslinie. Der ausdrückliche Guard wirkt auch
dann, wenn die `SECURITY INVOKER`-Funktion aus einer `SECURITY DEFINER`-Funktion
aufgerufen wird, in der RLS für den Eigentümer nicht greift. Ein normaler
angemeldeter Aufruf erhält für einen Entwurf `NULL`; Superadmin und
`service_role` lesen Entwürfe weiterhin über die administrative Vorschau.

Dieselbe Lücke bestand in den `SECURITY DEFINER`-RPCs für Norm-Notizen: Sie
prüften die Fassung nur auf Existenz. `law_provision_notes_list` gibt die
Fassungsbezeichnung jetzt nur noch für veröffentlichte Fassungen aus, und ein
Trigger auf `law_provision_notes` lehnt Notizen an unveröffentlichten Fassungen
ab – auch wenn sie über `law_provision_note_save` oder direkt eingefügt werden.
Bestehende Notizen an später depublizierten Fassungen bleiben lesbar, aber ohne
Fassungsbezeichnung und ohne Bearbeitungsangebot; die verfassende Person kann sie
weiterhin löschen. Die Liste liefert dafür getrennt `can_edit` und `can_delete`.

## 2. Rechtsstand gegen die gewählte Fassung prüfen

`knowledge_law_links.legal_as_of` ist der Kalendertag, für den ein
Wissensbezug fachlich gilt. Der bestehende Trigger
`knowledge_law_link_validate_provision` prüft bereits Rechtsakt, dauerhafte
Norm und veröffentlichte Fassung. Er prüft jetzt zusätzlich das halboffene
Intervall der gewählten Normfassung und der zugehörigen Fassung des Rechtsakts:

```text
valid_from <= legal_as_of < valid_to        (valid_to NULL = offen)
```

- Der Austrittstag `valid_to` selbst ist bereits außerhalb.
- Die Prüfung greift beim Anlegen und beim Ändern des Rechtsstands, unabhängig
  davon, ob der Schreibpfad über eine RPC oder direkt über die Tabelle läuft.
- Ohne `legal_as_of` bleibt der Bezug ein reiner Verweis auf die Fassung.
- Reine Freitextbezüge ohne gewählte Fassung dürfen weiterhin einen Rechtsstand
  tragen; es gibt dort keinen Fassungszeitraum, gegen den geprüft werden könnte.
- Ein Entwurf darf nicht als gewählte Normfassung referenziert werden.
- Ein strukturierter Normbezug mit `legal_as_of` muss eine konkrete
  Normfassung tragen. Ohne diese Pflicht wäre die Intervallprüfung über den
  Dialogpfad "Norm ohne Fassung plus Datum" umgehbar.
- Die zusätzliche Prüfung der Rechtsaktfassung fängt dateninkonsistente
  Normfassungen ab, deren eigener Zeitraum über die Fassung hinausreicht.

Die Oberfläche füllt bei einer abgeschlossenen historischen Fassung deren
Gültigkeitsbeginn als Rechtsstand vor. Ein manuell abweichendes Datum wird
serverseitig abgelehnt; die Meldung nennt das erlaubte Intervall.

### Bestandsdaten

Die Prüfung ist nicht rückwirkend. Bereits vorhandene Bezüge mit einem
Rechtsstand außerhalb ihrer Fassung werden nicht stillschweigend verändert und
beim nächsten Schreibzugriff abgewiesen. Die Migration meldet ihre Anzahl als
`WARNING`; der Deploy scheitert dadurch nicht an Altdaten. Vor einer Bereinigung
lässt sich der Bestand mit dieser Query prüfen:

```sql
SELECT l.id, l.tenant_id, l.legal_act_id, l.legal_as_of,
       pv.valid_from, pv.valid_to, av.valid_from AS act_valid_from,
       av.valid_to AS act_valid_to
FROM public.knowledge_law_links l
JOIN public.legal_provision_versions pv
  ON pv.id = l.legal_provision_version_id
JOIN public.legal_act_versions av
  ON av.id = pv.act_version_id
WHERE l.legal_as_of IS NOT NULL
  AND NOT (
    pv.valid_from <= l.legal_as_of
    AND (pv.valid_to IS NULL OR l.legal_as_of < pv.valid_to)
    AND av.valid_from <= l.legal_as_of
    AND (av.valid_to IS NULL OR l.legal_as_of < av.valid_to)
  )
ORDER BY l.tenant_id, l.legal_act_id, l.legal_as_of;
```

Strukturierte Bezüge mit Rechtsstand, aber ohne konkrete Fassung, werden
ebenfalls separat als `WARNING` gemeldet:

```sql
SELECT id, tenant_id, legal_act_id, legal_as_of
FROM public.knowledge_law_links
WHERE legal_provision_id IS NOT NULL
  AND legal_as_of IS NOT NULL
  AND legal_provision_version_id IS NULL
ORDER BY tenant_id, legal_act_id, legal_as_of;
```

Bezüge auf inzwischen unveröffentlichte Fassungen werden separat als `WARNING`
gemeldet. Sie werden ebenfalls erst bei der nächsten Änderung abgewiesen.
Bestehende Notizen an depublizierten Fassungen bleiben lesbar, werden aber
nicht mehr zur Bearbeitung angeboten; die verfassende Person kann sie löschen.

## 3. Purge-Hinweis für Notizen und Fraktionsvermerke

`legal_corpus_admin_act_usage` zählt zusätzlich:

- `provision_notes` – mandantenprivate Notizen zu Normen der Akte,
- `faction_notes` – offizielle Fraktionsvermerke zu Normen der Akte.

Der Purge verlangt bei Bestand in einem dieser Zähler dieselbe ausdrückliche
Bestätigung wie bei Wissensbezügen, Fragen oder Anmerkungen. Ohne
`p_acknowledge_usage = true` bricht er mit `55000` ab. Mit Bestätigung entfernt
er die Akte; Notizen und Fraktionsvermerke werden über ihre
`ON DELETE CASCADE`-Fremdschlüssel gelöscht. Wissensfragen und Anmerkungen der
Büros bleiben erhalten. Die Oberfläche nennt die Zähler, weist vor dem Löschen
ausdrücklich auf die endgültige Löschung von Notizen und Fraktionsvermerken hin
und verlangt die Bestätigung auch dann, wenn ausschließlich solche Vermerke
bestehen.

## Tests

`scripts/test-legal-security-hardening.mjs` (PGlite, echte Migrationen und
Constraints) prüft:

- Entwurfsschutz direkt und über einen Definer-Aufruf; Superadmin liest den
  Entwurf, normaler Nutzer nicht,
- Notiz-RPCs: Schreiben an einer veröffentlichten Fassung ist erlaubt, an einem
  Entwurf nicht; nach dem Depublizieren liefert die Liste keine
  Fassungsbezeichnung und kein Bearbeitungsangebot mehr,
- Rechtsstand am `valid_from`, im Intervall, am exklusiven `valid_to`, davor,
  beim Update, bei offenem Intervall, bei Freitext, bei einem strukturierten
  Bezug ohne Fassung und bei einer unveröffentlichten Fassung,
- Purge-Zähler, Bestätigungspflicht bei ausschließlich Notizen und
  Fraktionsvermerken sowie die Kaskadenlöschung.

Zusätzlich prüft `scripts/test-legal-fulltext-search.mjs` den Definer-Aufruf
ohne Adminrechte. `src/features/knowledge/legal-admin/__tests__/ActDetail.test.tsx`
prüft die Purge-Dialogformulierung mit einer vorhandenen Norm-Notiz und ohne
Fraktionsvermerk. Die DB-Tests laufen gegen eine PGlite-Datenbank; ein
Produktionslauf und ein Browser-Klicktest sind nicht Teil davon.
