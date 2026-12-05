# Notizen: Wachstum, Pagination und Suche

Status: **Stufe 1 (1.1–1.4, 1.6), Stufe 2, die serverseitige Volltextsuche
aus Stufe 3 sowie die paginierten Archiv-/Papierkorb-Sichten umgesetzt** (Stand
05.12.2026); Stufe 0, 1.5, die leichte Liste und die
Trefferquoten-/Laufzeitmessung sind offen. Dieses Dokument legt Zielwerte,
Auslöser und die Reihenfolge fest. Der Umsetzungsstand steht je Stufe dabei.

## 1. Ist-Zustand (aus dem Code belegt)

| Bereich | Verhalten heute | Fundstelle |
| --- | --- | --- |
| Aktive Liste | Seit Stufe 2 liefert `list_quick_notes_page` 50er-Seiten über einen Keyset-Cursor (`is_pinned desc, created_at desc, id desc`). `list_quick_notes` bleibt ohne Limit für Einzelnotiz-Aufrufe (Editor, Konflikt-Rebase) und liefert weiterhin alle aktiven Notizen in derselben Zeilenform. | `20261129090000_quick_note_keyset_pagination.sql` |
| Archiv & Papierkorb | Seit QN-19 je 50er-Seiten über `list_quick_notes_archive` und `list_quick_notes_trash` mit Keyset-Cursor, serverseitiger Teilstringsuche und Filtern. Die Sicht bleibt auf eigene Notizen des Mandanten beschränkt. | `20261205143000_quick_note_archive_pagination.sql` |
| Zähler | `count_quick_notes` zählt Alle/Angeheftet/Fällig/Geteilt/Offen/Verknüpft/Älter als 30 Tage über **alle** aktiven Notizen; die geladene Seite taugt nicht als Zählquelle. | ebd. |
| Index | `quick_notes_tenant_page_idx (tenant_id, coalesce(is_pinned,false) desc, created_at desc, id desc) where deleted_at is null and not coalesce(is_archived,false)` für die aktive Liste; `quick_notes_archive_page_idx` und `quick_notes_trash_page_idx` für die Seitensortierung der beiden anderen Sichten. | ebd., QN-19 |
| Client | Seitenweise Abfrage mit „Mehr laden“, `staleTime` 30 s, `gcTime` 15 min, Refetch bei Fensterfokus lädt genau die zuvor geladenen Seiten; Realtime aktualisiert einzelne Notizen. Listen-Invalidierungen wirken seit QN-17 nur auf die Liste, nicht auf Zähler und Suchabfragen. | `useQuickNotesData.ts`, `QuickNotesList.tsx` |
| Inhaltsänderungen | Autosave nach 1,2 s Inaktivität; jede Änderung an `title`/`content` schreibt eine **vollständige** Versionszeile. | `useQuickNoteEditor.ts`, `save_quick_note` |
| Versionen | Aufbewahrung seit Stufe 1: letzte 20 je Notiz und alles der letzten 90 Tage, neueste immer; täglicher Lauf. | `20261128340000_quick_note_retention_and_limits.sql` |
| Schreibquittungen | Eine Zeile je Vorgang; `result` enthält weiterhin die ganze Notiz. Seit Stufe 1 löscht ein täglicher Lauf alles älter als 30 Tage; Index auf `created_at`. | ebd. |
| Papierkorb | `permanent_delete_at` wird auf +30 Tage gesetzt; seit Stufe 1 löscht ein täglicher Lauf fällige Zeilen endgültig (Versionen und Quittungen per Cascade). | ebd. |
| Größe | Seit Stufe 1: `content ≤ 100.000` und `title ≤ 300` Zeichen als CHECK (`not valid`, Altbestand ungeprüft), zusätzlich clientseitig vor dem Absenden. | Tabelle `quick_notes`, `src/features/quick-notes/limits.ts` |
| Suche | Seit Auftrag 23 sucht `search_quick_notes` serverseitig über einen deutschen Suchvektor (Titel vor Inhalt, GIN) und paginiert per Keyset-Cursor. Wartende Offline-Änderungen legt der Client über die Treffer; ohne Verbindung durchsucht er den lokalen Bestand. Die globale Suche bleibt ein PostgREST-Fan-out. | `20261205141000_quick_note_fulltext_search.sql`, `useQuickNoteSearch.ts` |

Rechenbeispiel für die Dimensionierung: 200 Personen × 500 aktive Notizen × 4 KB
Inhalt ≈ **400 MB** aktive Liste pro Mandant. Bei 15 Autosave-Pausen pro
Schreibsitzung entstehen 15 Vollkopien; 20 Versionen je Notiz sind weitere
**40 MB**. Quittungen verdoppeln den Speicherbedarf der zuletzt geschriebenen
Notizen, bis die Notiz gelöscht wird. Keine dieser Größen wird heute begrenzt.

## 2. Zielwerte und Auslöser

| Kennzahl | Ziel | Auslöser für die Stufe |
| --- | --- | --- |
| Antwortzeit `list_quick_notes` p95 | < 150 ms | > 400 ms an drei Tagen oder > 300 aktive Notizen je Mandant → Stufe 2 |
| Nutzlast der ersten Listenansicht | < 60 KB | > 250 KB → Stufe 3 (leichte Liste) |
| Versionen je Notiz | ≤ 20 und ≤ 90 Tage | Tabellengröße > 20 % der Datenbank → Stufe 1 |
| Schreibquittungen | 30 Tage | älterer Bestand vorhanden → Stufe 1 |
| Schreibvorgänge | 1.800 je 10 Min. und Konto/Arbeitsbereich | Überschreitung → `PT429` mit Wartezeit, der Client überträgt erneut (Stufe 1.6) |
| Versionen je Notiz | ≤ 300 | mehr → älteste weichen in derselben Transaktion (Stufe 1.6) |
| Quittungen je Notiz | ≤ 1.000 | mehr → älteste bestätigte Quittungen weichen (Stufe 1.6) |
| Papierkorb | 30 Tage nach `permanent_delete_at` | Löschfrist überschritten → Stufe 1 |
| Inhalt je Notiz | ≤ 100.000 Zeichen, Titel ≤ 300 | erste Notiz darüber → Stufe 1 |
| Suche | < 300 ms p95 bei 100.000 Notizen | clientseitige Suche liefert unvollständige Treffer → Stufe 3 |

Die Schwellen sind bewusst an **Messwerten** aufgehängt, nicht an Kalenderdaten:
Stufe 1 ist unabhängig davon fällig, weil sie keine Oberfläche ändert und nur
Bestand entfernt, der niemanden mehr erreicht.

## 3. Stufenplan

### Stufe 0 – Messen (kein Verhalten) · Aufwand S · Umsetzung: offen

```sql
-- Größe und Wachstum je Tabelle
select relname, n_live_tup as zeilen,
       pg_size_pretty(pg_total_relation_size(relid)) as gesamt
from pg_stat_user_tables
where relname in ('quick_notes','quick_note_versions','quick_note_write_receipts')
order by pg_total_relation_size(relid) desc;

-- Spitzenreiter je Mandant
select tenant_id,
       count(*) filter (where deleted_at is null and not coalesce(is_archived,false)) as aktiv,
       count(*) filter (where deleted_at is not null) as papierkorb,
       pg_size_pretty(sum(pg_column_size(content))::bigint) as inhalt
from quick_notes group by tenant_id order by sum(pg_column_size(content)) desc limit 20;

-- Versionen und Quittungen je Notiz
select 'versionen' as art, note_id, count(*) from quick_note_versions group by note_id order by 3 desc limit 20;
select 'quittungen' as art, note_id, count(*) from quick_note_write_receipts group by note_id order by 3 desc limit 20;
```

Ergebnis wird vor jeder Stufe erhoben und im Änderungscommit festgehalten.

### Stufe 1 – Aufräumen und begrenzen (unsichtbar) · Aufwand S/M · Umsetzung: 1.1–1.4 und 1.6 umgesetzt, 1.5 offen

1. **Schreibquittungen nach 30 Tagen löschen.** Die Quittung dient der
   Wiederholungssicherheit eines Transports (Sekunden bis Minuten), nicht der
   Historie. Index `(created_at)` ergänzen, täglicher Lauf, `service_role`.
2. **Papierkorb wirklich leeren.** Zeilen mit `permanent_delete_at < now()`
   endgültig löschen; Versionen und Quittungen hängen per `cascade` daran.
   Vorher prüfen, ob verknüpfte Aufgaben/Entscheidungen als Waise zurückbleiben
   (die Lösch-RPC entkoppelt nur auf ausdrücklichen Wunsch) und ob sie dann
   `source_id` verlieren sollen.
3. **Versionsaufbewahrung.** Behalten werden die **letzten 20** Versionen je
   Notiz **und** alles der letzten **90 Tage**; die jeweils neueste Version
   bleibt immer. Löschung in Stapeln (5.000 Zeilen je Lauf), damit die
   Transaktion kurz bleibt.
4. **Längengrenzen.** `check (char_length(content) <= 100000)` und
   `check (char_length(title) <= 300)`. Zuerst `not valid`, Bestand messen,
   Ausreißer einzeln prüfen, dann `validate constraint` – keine stille Kürzung.
5. **Quittungsnutzlast verkleinern** (erst mit Client-Änderung): `result` auf
   `{id, revision, updated_at, title}` reduzieren, sobald der Client die Quittung
   nicht mehr als vollständige Notiz liest.

**Umsetzung (28.11.2026):** `20261128340000_quick_note_retention_and_limits.sql`
legt die Funktionen `cleanup_quick_note_receipts(30, 5000)`,
`purge_quick_note_trash(5000)`, `prune_quick_note_versions(20, 90, 5000)` und
den Einstieg `run_quick_note_retention()` an. Der tägliche pg_cron-Lauf
(`quick-note-retention`, 03:05) wird nur angelegt, wenn die Erweiterung
vorhanden ist; alle Funktionen sind `security definer` und nur für
`service_role` ausführbar. Stapelgrenze 5.000 Zeilen je Lauf. Die Längengrenzen
liegen als `check ... not valid` an `quick_notes`: neue und geänderte Zeilen
werden sofort geprüft, der Altbestand erst nach Sichtung der Stufe-0-Zahlen über
`validate constraint`; es gibt keine stille Kürzung. Die Oberfläche prüft
dieselben Werte vor dem lokalen Speichern (`limits.ts`). PGlite-Harness und
Selbsttest (`quick-note-retention`) prüfen Grenzen und Aufbewahrungslogik.

Der ursprüngliche Vorschlag für 1–3 (Muster wie `cleanup_stale_news_articles`):

```sql
create index if not exists quick_note_write_receipts_created_idx
  on public.quick_note_write_receipts (created_at);

create or replace function public.cleanup_quick_note_receipts(p_days integer default 30)
returns integer language plpgsql security definer set search_path = public as $$
declare removed integer;
begin
  if p_days is null or p_days < 7 then raise exception 'Frist muss mindestens 7 Tage betragen.'; end if;
  delete from public.quick_note_write_receipts where created_at < now() - make_interval(days => p_days);
  get diagnostics removed = row_count; return removed;
end $$;

create or replace function public.prune_quick_note_versions(p_keep integer default 20, p_days integer default 90)
returns integer language plpgsql security definer set search_path = public as $$
declare removed integer;
begin
  with ranked as (
    select v.id, row_number() over (partition by v.note_id order by v.created_at desc, v.id desc) as rang
    from public.quick_note_versions v
  ), doomed as (
    select r.id from ranked r
    join public.quick_note_versions v on v.id = r.id
    where r.rang > p_keep and v.created_at < now() - make_interval(days => p_days)
    limit 5000
  )
  delete from public.quick_note_versions v using doomed d where v.id = d.id;
  get diagnostics removed = row_count; return removed;
end $$;
-- cron: täglich 03:15 bzw. 03:25, nur wenn pg_extension 'pg_cron' vorhanden ist
```

### Stufe 1.6 – Serverseitige Quoten · Aufwand S/M · Umsetzung: umgesetzt (05.12.2026)

- **Schreibvorgänge**: `private.quick_note_consume_write_quota` zählt in einem
  festen 10-Minuten-Fenster je Konto und Arbeitsbereich. Die Quote liegt bei
  1.800; eine Wiederholung mit vorhandener Quittung zählt nicht, ein Konflikt
  (`PT409`) wird vor der Quote geprüft. Bei Erschöpfung antwortet der Server mit
  `PT429`/`QUOTA_EXCEEDED` samt Wartezeit; der Client lässt den Vorgang wartend
  und überträgt ihn beim nächsten Abgleich erneut. Ein abgewiesener Versuch
  rollt mit seiner Transaktion zurück und verbraucht kein Kontingent.
- **Versionen je Notiz**: höchstens 300. Ältere Versionen weichen in derselben
  Transaktion; die Aufbewahrung aus Stufe 1 (20/90 Tage) bleibt unverändert.
- **Quittungen je Notiz**: höchstens 1.000. Nur bestätigte, ältere Quittungen
  weichen; offene Transportwiederholungen liegen immer in den neuesten 1.000,
  deshalb bleibt die Idempotenz von Wiederholungen erhalten.
- **Grenze**: Wird eine Quittung verdrängt und ein sehr alter Vorgang später
  erneut gesendet, entsteht kein stiller Doppelschreibvorgang: Ein Textvergleich
  scheitert am fortgeschrittenen Stand (Konflikt), ein Create am eindeutigen
  Schlüssel. Die Quoten ändern keine Policy, Signatur oder Mandantengrenze; die
  Einstellungen liegen in `private.quick_note_quota_settings` und lassen sich
  ohne Migration anpassen.
- Der PGlite-Harness prüft Erschöpfung, Wartezeit, kostenlose Wiederholung,
  Versions- und Quittungsgrenze; Client-Klassifikation und die wartende
  Übertragung prüfen `syncStatus.test.ts` und `repository.test.ts`.

### Stufe 2 – Pagination · Aufwand M · Umsetzung: umgesetzt (29.11.2026)

- **Keyset statt Offset.** Sortierschlüssel `(is_pinned desc, created_at desc,
  id desc)`; Cursor sind die drei Werte der letzten Zeile. Offset-Pagination
  scheidet aus, weil Einfügungen und Anheften die Seiten verschieben.
- **Neue RPC `list_quick_notes_page(p_tenant_id, p_limit default 50,
  p_cursor jsonb default null)`**, die dieselbe Zeilenform liefert wie
  `list_quick_notes`. Die alte RPC bleibt, bis alle Clients umgestellt sind;
  `list_quick_notes` bekommt **kein** stilles Limit, sonst verlieren bestehende
  Aufrufer Notizen.
- **Index** `(tenant_id, is_pinned desc, created_at desc, id desc) where
  deleted_at is null and not coalesce(is_archived,false)`. Der bestehende
  `quick_notes_tenant_active` bleibt für die Papierkorb-/Archivsichten.
- **Client**: `useInfiniteQuery` mit 50er-Seiten, „Mehr laden“ am Listenende.
  Zähler (`byFilter`, `totalCount`) kommen aus einer schlanken Zähl-RPC, nicht
  aus der geladenen Seite. Realtime invalidiert weiterhin nur die betroffene
  Notiz; neue Notizen invalidieren die erste Seite.
- **Nebenwirkung dokumentieren**: Anheften verschiebt Zeilen über Seitengrenzen.
  Der Cursor bleibt trotzdem stabil, weil er an den Werten hängt, nicht am
  Offset; einzelne Notizen können zwischen zwei Seiten erscheinen, bis neu
  geladen wird.

**Umsetzung (29.11.2026):** `20261129090000_quick_note_keyset_pagination.sql`
legt den Teilindex, die Zeilenfunktion `quick_note_list_row` (beide Listen-RPCs
nutzen sie, damit die Zeilenform nicht auseinanderläuft),
`list_quick_notes_page(p_tenant_id, p_limit default 50, p_cursor jsonb default
null)` und `count_quick_notes(p_tenant_id)` an. `list_quick_notes` behält
Signatur und vollständigen Rückgabewert ohne Limit; nur die Sortierung nutzt
jetzt `coalesce(is_pinned,false)`, damit Altbestand ohne Anheft-Wert nicht vor
angehefteten Notizen landet. Die Seitengröße ist auf 1–200 begrenzt, ein
ungültiger Cursor wird mit `22023` abgewiesen. Der Client lädt 50er-Seiten,
zeigt am Listenende „Mehr laden“ und bezieht die Filterzähler aus
`count_quick_notes`. Die Zähler werden nach bestätigter Übertragung,
Metadatenänderungen und Realtime-Ereignissen gezielt neu geholt; offline
angelegte Notizen ergänzt der Client einmalig je Vorgangskette, damit sie nicht
doppelt zählen (Audit QN-18). Filter wirken weiterhin auf die geladenen Seiten;
die seitenübergreifende Suche ist in Stufe 3 umgesetzt. Der PGlite-Harness prüft den vollständigen
Seitendurchlauf (lückenlos, ohne Doppelte), die Cursor-Werte, die Grenzen, die
Zähler und dass fremde Mandanten gesperrt bleiben.

### Stufe 3 – Leichte Liste und serverseitige Volltextsuche · Aufwand M/L · Umsetzung: Volltextsuche umgesetzt (05.12.2026), leichte Liste offen

- **Leichte Liste** (optional, nur wenn die Nutzlast-Schwelle greift): Die
  Seiten-RPC liefert `content` nicht mit, sondern eine Textvorschau (200 Zeichen,
  HTML entfernt). Der Editor lädt den Inhalt beim Öffnen über `list_quick_notes`
  mit `p_note_id`. Das ist eine sichtbare Änderung (Ladezustand im Editor) und
  braucht einen eigenen Beschluss.
- **Volltextsuche**:
  - `strip_html(text)` als `immutable` SQL-Funktion (`regexp_replace`), damit sie
    in einer generierten Spalte verwendet werden darf.
  - Generierte Spalte `search tsvector` mit
    `to_tsvector('german', strip_html(coalesce(title,'') || ' ' || content))`;
    GIN-Index darauf. `to_tsvector(regconfig, text)` ist immutable, die
    German-Konfiguration ist ohne Erweiterung vorhanden.
  - `search_quick_notes(p_tenant_id, p_query, p_limit, p_cursor)` mit
    `websearch_to_tsquery('german', p_query)`, `ts_rank_cd`, `ts_headline` für
    den Ausschnitt und derselben Keyset-Pagination. Zugriff über
    `security invoker` + `quick_note_access`, damit RLS und Freigaben gelten.
  - Die generierte Spalte schreibt die Tabelle einmal neu. Bei > 1 Mio. Zeilen
    stattdessen triggergepflegte Spalte plus Backfill in Stapeln.
  - Deutsche Komposita treffen schlechter als Stämme; falls die Trefferquote
    nicht reicht, `pg_trgm` als Ergänzung (Ähnlichkeitssuche auf dem Titel),
    nicht als Ersatz.
- **Client**: Die Notizsuche ruft die Such-RPC statt die geladene Liste zu
  filtern; Treffer werden mit Ausschnitt angezeigt. Das ist eine sichtbare
  Änderung und setzt Stufe 2 voraus.

**Umsetzung (05.12.2026):** `20261205141000_quick_note_fulltext_search.sql`
legt `quick_note_plain_text(text)` (immutable), die generierte Spalte
`quick_notes.search` mit gewichtetem deutschen Suchvektor (Titel A, Inhalt B),
den Teil-GIN-Index `quick_notes_search_idx` und
`search_quick_notes(p_tenant_id, p_query, p_limit, p_cursor)` an. Die RPC prüft
Mitgliedschaft und `quick_note_access`, schließt Papierkorb und Archiv aus und
liefert `items`, `total_count` und einen Cursor aus
`(search_rank desc, created_at desc, id desc)`. Der Cursor trägt Version und
Suchbegriff; ein fremder oder beschädigter Cursor wird mit `22023` abgewiesen.
Jeder Treffer enthält `search_snippet` mit den Markern `[[[` und `]]]`; die
Notizkarte zeigt den Ausschnitt in Suchtreffern, zerlegt die Marker über
`searchSnippetSegments` in markierte Stellen und Text (kein HTML aus dem
Ausschnitt) und bevorzugt den Serverausschnitt. Lokal erzeugte oder wartende
Treffer ohne Serverausschnitt bekommen denselben Ausschnitt aus
`noteSearchSnippet`; außerhalb der Suche bleibt die Karte unverändert. Der
Suchvektor wird aus der Zeilenfunktion der Liste entfernt, und der Schreibtrigger
nimmt ihn von seinen Zeilenvergleichen aus, damit freigegebene Notizen weiterhin
nur Inhalt und Farbe ändern dürfen. Der Client (`useQuickNoteSearch`,
`repository.search`) entprellt den Begriff, legt wartende Schreibvorgänge über
die Treffer, ergänzt lokal angelegte Notizen auf der ersten Seite und fällt ohne
Verbindung oder bei einem Netzfehler auf den lokalen Bestand samt Ausgangskorb
zurück. Die Trefferzahl stammt aus der RPC, nicht aus der geladenen Seite.
Der PGlite-Harness prüft Treffer, Rangfolge, Ausschnitt, Seitendurchlauf,
Cursorgrenzen, Stoppwörter, Freigaben, fremde Mandanten und den GIN-Index.

### Archiv und Papierkorb paginieren (QN-19) · Umsetzung: 05.12.2026

- Vorher las `NotesArchive` beide Sichten mit einem unbegrenzten PostgREST-
  Select. Jetzt liefern `list_quick_notes_archive` und
  `list_quick_notes_trash` standardmäßig 50 Einträge (serverseitig auf 1–100
  begrenzt) und einen Keyset-Cursor. Beide sind schmale Wrapper um den
  gemeinsamen Seitenschritt `quick_note_storage_page`.
- Sortiert wird über `coalesce(deleted_at, archived_at, updated_at,
  created_at) desc, id desc`. Im Archiv deckt der Ausdruck Altdaten ohne
  `archived_at` ab; im Papierkorb ist `deleted_at` gesetzt. Die beiden
  Teilindizes tragen denselben Ausdruck und die jeweilige Bereichsbedingung.
- Der Cursor enthält Version, Sicht (`archive`/`trash`), Suchbegriff, Filter,
  Sortierzeit und ID. Ein Cursor aus einer anderen Suche, einem anderen Filter
  oder der anderen Sicht wird mit `22023` abgewiesen. Eine Zeile mehr als das
  Limit entscheidet über `next_cursor`, ohne eine zweite Zählabfrage.
- Suche: Teilstring in Titel oder Inhalt, ohne Beachtung der Groß-/
  Kleinschreibung und ohne HTML-Auszeichnung (`quick_note_plain_text`). Filter:
  Archiv `all | pinned | linked`; Papierkorb `all | expiring` (Löschfrist in den
  nächsten drei Tagen oder bereits überschritten).
- Beide RPCs bleiben `security invoker`, prüfen die Mitgliedschaft einmal und
  filtern zusätzlich auf `user_id = auth.uid()` und den Mandanten. Damit gilt
  dieselbe Beschränkung wie in der bisherigen Oberflächenabfrage; die
  restriktiven Policies bleiben unverändert.
- Client: `useNoteArchive` nutzt `useInfiniteQuery`, entprellt die Suche um
  250 ms und beginnt bei einem Wechsel von Suche oder Filter wieder auf Seite 1.
  Der Badge zeigt die geladenen Einträge und bei weiteren Seiten ein `+`; eine
  Gesamtzahl wird bewusst nicht zusätzlich berechnet. Wiederherstellen,
  Löschfrist und endgültiges Löschen invalidieren die betroffene Sicht.
- Der PGlite-Harness prüft 55 Archiv- und 55 Papierkorb-Zeilen, beide
  Seitendurchläufe ohne Lücken oder Doppelte, Suche, alle Filter, Cursor-
  bindung, Grenzen, fremde Nutzer/Mandanten, anonyme Aufrufe und die Indizes.
- Grenzen: Die Teilstringsuche nutzt keinen Trigramm-Index und scannt den
  gefilterten Bestand; für große Archive ist die Laufzeit nicht gemessen. Die
  Gesamtzahl je Sicht fehlt absichtlich, um keine vollständige Zählung pro Seite
  zu erzwingen. Ein `explain (analyze, buffers)` auf Produktionsdaten steht aus.

### Datenbankabfragen und Refetches (QN-17) · Umsetzung: 05.12.2026

- `list_quick_notes_page` und `count_quick_notes` prüfen die Mitgliedschaft des
  Aufrufers einmal am Anfang. Die Sichtbarkeit (eigene Notiz ODER aktiver
  Eigentümer mit Freigabe) wird set-basiert aus Mitgliedschaften, expliziten und
  globalen Freigaben gebildet; `quick_note_access` wird nicht mehr je Zeile
  aufgerufen. `can_edit` wird im Seitenschritt mit derselben Regel berechnet und
  an die Zeilenfunktion übergeben. Die öffentliche Zeilenform
  `quick_note_list_row(n)` bleibt unverändert und delegiert intern.
- Beide RPCs bleiben `security invoker`; Mandanten-, Freigabe- und
  Besprechungs-Policies werden nicht geändert oder abgeschaltet.
- Der Client invalidiert beim manuellen Listen-Neuladen nur noch den exakten
  Listen-Schlüssel. Zähler (`…/counts`) und Suchabfragen (`…/search/…`) liegen
  unter demselben Präfix und wurden vorher unbeabsichtigt mit neu geholt. Das
  erste Realtime-Abonnement löst keinen zusätzlichen Seitenabruf mehr aus; nach
  einem Reconnect wird weiterhin invalidiert.

**Messung.** Reproduzierbar mit `node scripts/benchmark-quick-notes-db.mjs
 tests/database/node_modules/@electric-sql/pglite/dist/index.js` in einer
ephemeren PGlite-Datenbank: 2.000 aktive Notizen von 20 Eigentümern, 100
explizite und 5 globale Freigaben, davon 580 für die Leserin sichtbar; je 10
Aufwärm- und 60 Messläufe, Median. Ein repräsentativer Lauf:

| Abfrage | vorher | nachher | Änderung |
| --- | ---: | ---: | ---: |
| `list_quick_notes_page(…, 50)` | 34,9 ms | 26,4 ms | −24 % |
| `count_quick_notes(…)` | 258,1 ms | 203,4 ms | −21 % |

Die p95 im selben Lauf sanken von 35,6 auf 27,8 ms (Liste) und von 273,7
auf 210,9 ms (Zähler).

Die Werte sind relative PGlite-Messungen, keine Produktions-p95. Die RLS-Policy
`Users can view shared notes` ruft `quick_note_access` weiterhin für jede vom
Plan gelesene Zeile auf; dieser Anteil bleibt bewusst bestehen. Eine Messung mit
`explain (analyze, buffers)` und echten Mandantendaten steht aus.

## 4. Reihenfolge und Abhängigkeiten

1. Stufe 0 (Messung) – jederzeit, keine Abhängigkeit.
2. Stufe 1.1–1.3 (Quittungen, Papierkorb, Versionen) – unabhängig, zuerst.
3. Stufe 1.4 (Längen) – nach Sichtung der Ausreißer aus Stufe 0.
4. Stufe 2 (Pagination) – setzt die Zähl-RPC und den neuen Index voraus.
5. Stufe 3 (leichte Liste, Volltextsuche) – setzt Stufe 2 voraus (Cursor,
   Seitenform) und ist die einzige Stufe mit sichtbarer Oberflächenänderung. Die
   Volltextsuche ist umgesetzt; die leichte Liste bleibt offen.
6. Stufe 1.5 (Quittungsnutzlast) – nach der Client-Umstellung auf
   `update_quick_note`/`save_quick_note`-Antworten, nicht als Vorleistung.

## 5. Verifikation je Stufe

- **Stufe 1**: `scripts/verify-quick-notes-db.mjs` (PGlite) um Fälle erweitern:
  Frist unterschritten → nichts gelöscht; die neueste Version bleibt; Papierkorb
  nach Frist leer, Versionen/Quittungen mitgelöscht; `check`-Verletzung wird
  abgewiesen. Zusätzlich Trockenlauf mit `select count(*)` vor dem Löschen.
- **Stufe 2**: `explain (analyze, buffers)` für die erste und eine tiefe Seite;
  Nachweis, dass der neue Index genutzt wird und keine Sortierung im Speicher
  stattfindet. Nutzlast der Antwort messen (Byte-Größe der ersten Seite).
  Im PGlite-Harness nachgewiesen: Existenz des Teilindex, lückenloser
  Seitendurchlauf über den Cursor, Abwesenheit von Doppelten, Cursor-Grenzen und
  Zählerdeckung. Neuladen (`read`) und „Mehr laden“ (`loadMore`) laufen über
  `NotePagination` (`src/features/quick-notes/pagination.ts`) serialisiert: Ein Nachladen wartet auf ein laufendes Neuladen,
  prüft danach `hasMore` erneut und hängt erst dann an dessen Cursor an. Eine
  späte Antwort kann so weder den Cursor zurücksetzen noch eine bereits
  angehängte Seite aus dem Cache verdrängen (Audit QN-05; Regressionstests in
  `pagination.test.ts` und `repository.test.ts`). **Nicht** nachgewiesen: die Indexnutzung im Ausführungsplan –
  dafür fehlen in der Cloud-Umgebung echte Mandantendaten und ein
  `explain (analyze)` auf Produktionsgröße; das bleibt Teil der Stufe-0-Messung.
- **Stufe 3**: Trefferquote gegen einen festen Fragensatz und `explain` für den
  GIN-Index stehen aus; der PGlite-Harness prüft Indexexistenz, Treffer,
  Pagination und die Mandanten-/Freigabegrenze, der Selbsttest-Schritt
  `quick-note-search` den Cursor- und Offline-Vertrag.
- **Archiv/Papierkorb (QN-19)**: Der PGlite-Harness prüft beide 50er-Seiten,
  Cursor-Bindung an Sicht/Suche/Filter, Suche, Filter, Grenzen, fremde Nutzer
  und Mandanten, anonyme Aufrufe sowie die beiden Teilindizes. Der Client-
  Vertrag (RPC-Argumente, Cursor, Fehler) ist in `archive.test.ts` abgedeckt.
  Eine Laufzeitmessung auf Produktionsgröße steht aus.
- Jede Stufe mit Geschäftsregel bekommt einen Szenario-Schritt in
  `src/features/selftest` (reine Regeln als `kind:"logic"`).

## 6. Bewusst nicht geplant

- **Diff- oder Delta-Versionierung**: Versionen sind vollständige Kopien; eine
  Diff-Kette macht Wiederherstellung fehleranfällig und spart bei 4-KB-Notizen
  wenig. Aufbewahrung ist der billigere Hebel.
- **Externe Suchmaschine** (Meilisearch/OpenSearch): ein weiterer Dienst mit
  eigenem Berechtigungsmodell. Postgres-Volltext deckt die erwartete Größe ab.
- **Versionen in Objektspeicher auslagern**: bricht Transaktion und
  Wiederherstellungsweg.
- **Quittungen komprimieren**: Sie werden nach 30 Tagen gelöscht; die
  Verkleinerung der Nutzlast (1.5) bringt mehr.
- **Sharding je Mandant**: erst Thema, wenn ein Mandant die Tabellengröße
  dominiert und Stufe 1–3 ausgeschöpft sind.

## 7. Offene Entscheidungen (Produkt, nicht Technik)

1. **Aufbewahrungsfristen**: 90 Tage / 20 Versionen und 30 Tage Quittungen sind
   Vorschläge. Wer Versionen als Zusage „jeder Stand bleibt erhalten“ versteht,
   braucht längere Fristen und eine sichtbare Auswahl im Editor.
2. **Papierkorb-Waisen**: Sollen Aufgaben und Entscheidungen, die auf eine
   endgültig gelöschte Notiz zeigen, deren `source_id` verlieren oder einen
   Hinweis behalten?
3. **Suche über Mandanten hinweg** für Super-Admins: bewusst ausgeschlossen,
   solange keine eigene Berechtigungsprüfung dafür existiert.
