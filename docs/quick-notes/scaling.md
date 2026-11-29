# Notizen: Wachstum, Pagination und Suche

Status: **Stufe 1 (1.1–1.4) und Stufe 2 umgesetzt** (Stand 29.11.2026);
Stufe 0, 1.5 und 3 sind offen. Dieses Dokument legt Zielwerte, Auslöser und die
Reihenfolge fest. Der Umsetzungsstand steht je Stufe dabei.

## 1. Ist-Zustand (aus dem Code belegt)

| Bereich | Verhalten heute | Fundstelle |
| --- | --- | --- |
| Aktive Liste | Seit Stufe 2 liefert `list_quick_notes_page` 50er-Seiten über einen Keyset-Cursor (`is_pinned desc, created_at desc, id desc`). `list_quick_notes` bleibt ohne Limit für Einzelnotiz-Aufrufe (Editor, Konflikt-Rebase) und liefert weiterhin alle aktiven Notizen in derselben Zeilenform. | `20261129090000_quick_note_keyset_pagination.sql` |
| Zähler | `count_quick_notes` zählt Alle/Angeheftet/Fällig/Geteilt/Offen/Verknüpft/Älter als 30 Tage über **alle** aktiven Notizen; die geladene Seite taugt nicht als Zählquelle. | ebd. |
| Index | `quick_notes_tenant_page_idx (tenant_id, coalesce(is_pinned,false) desc, created_at desc, id desc) where deleted_at is null and not coalesce(is_archived,false)`; `quick_notes_tenant_active (tenant_id, updated_at desc)` bleibt für Papierkorb-/Archivsichten. | ebd. |
| Client | Seitenweise Abfrage mit „Mehr laden“, `staleTime` 30 s, `gcTime` 15 min, Refetch bei Fensterfokus lädt genau die zuvor geladenen Seiten; Realtime aktualisiert einzelne Notizen. | `useQuickNotesData.ts`, `QuickNotesList.tsx` |
| Inhaltsänderungen | Autosave nach 1,2 s Inaktivität; jede Änderung an `title`/`content` schreibt eine **vollständige** Versionszeile. | `useQuickNoteEditor.ts`, `save_quick_note` |
| Versionen | Aufbewahrung seit Stufe 1: letzte 20 je Notiz und alles der letzten 90 Tage, neueste immer; täglicher Lauf. | `20261128340000_quick_note_retention_and_limits.sql` |
| Schreibquittungen | Eine Zeile je Vorgang; `result` enthält weiterhin die ganze Notiz. Seit Stufe 1 löscht ein täglicher Lauf alles älter als 30 Tage; Index auf `created_at`. | ebd. |
| Papierkorb | `permanent_delete_at` wird auf +30 Tage gesetzt; seit Stufe 1 löscht ein täglicher Lauf fällige Zeilen endgültig (Versionen und Quittungen per Cascade). | ebd. |
| Größe | Seit Stufe 1: `content ≤ 100.000` und `title ≤ 300` Zeichen als CHECK (`not valid`, Altbestand ungeprüft), zusätzlich clientseitig vor dem Absenden. | Tabelle `quick_notes`, `src/features/quick-notes/limits.ts` |
| Suche | Die Notizsuche filtert die **geladene Liste im Client**; die globale Suche ist ein PostgREST-Fan-out ohne Volltextindex. | `MyWorkNotesList.tsx`, `GlobalSearchCommand.tsx` |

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

### Stufe 1 – Aufräumen und begrenzen (unsichtbar) · Aufwand S/M · Umsetzung: 1.1–1.4 umgesetzt, 1.5 offen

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
`count_quick_notes`. Filter und Suche wirken weiterhin auf die geladenen Seiten;
seitenübergreifende Suche ist Stufe 3. Der PGlite-Harness prüft den vollständigen
Seitendurchlauf (lückenlos, ohne Doppelte), die Cursor-Werte, die Grenzen, die
Zähler und dass fremde Mandanten gesperrt bleiben.

### Stufe 3 – Leichte Liste und serverseitige Volltextsuche · Aufwand M/L · Umsetzung: offen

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

## 4. Reihenfolge und Abhängigkeiten

1. Stufe 0 (Messung) – jederzeit, keine Abhängigkeit.
2. Stufe 1.1–1.3 (Quittungen, Papierkorb, Versionen) – unabhängig, zuerst.
3. Stufe 1.4 (Längen) – nach Sichtung der Ausreißer aus Stufe 0.
4. Stufe 2 (Pagination) – setzt die Zähl-RPC und den neuen Index voraus.
5. Stufe 3 (leichte Liste, Volltextsuche) – setzt Stufe 2 voraus (Cursor,
   Seitenform) und ist die einzige Stufe mit sichtbarer Oberflächenänderung.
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
  Zählerdeckung. **Nicht** nachgewiesen: die Indexnutzung im Ausführungsplan –
  dafür fehlen in der Cloud-Umgebung echte Mandantendaten und ein
  `explain (analyze)` auf Produktionsgröße; das bleibt Teil der Stufe-0-Messung.
- **Stufe 3**: Trefferquote gegen einen festen Fragensatz, `explain` für den
  GIN-Index, und ein Selbsttest-Schritt, der eine Suche im Mandanten gegen
  Freigaben und fremde Mandanten prüft.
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
