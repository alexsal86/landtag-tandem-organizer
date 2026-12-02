-- Indizes für die Entscheidungsübersicht, das Archiv und die Sidebar-Feeds.
-- Die Abfragen filtern nach Mandant, Status und archiviert und sortieren nach
-- Priorität bzw. Erstellzeit; die Teilabfragen sortieren Antworten und Kommentare
-- je Entscheidung nach Zeit.

-- Offene/aktive Übersicht: tenant_id + Priorität + Datum, nur nicht archivierte Zeilen.
create index if not exists idx_task_decisions_overview_active
  on public.task_decisions (tenant_id, priority desc, created_at desc)
  where archived_at is null and status in ('open', 'active');

-- Archiv: neueste archivierte Entscheidungen je Mandant.
create index if not exists idx_task_decisions_overview_archived
  on public.task_decisions (tenant_id, created_at desc)
  where status = 'archived';

-- Antwortverlauf je Entscheidung (Wurzelantworten und Thread-Antworten nach Zeit).
create index if not exists idx_task_decision_responses_thread
  on public.task_decision_responses (decision_id, parent_response_id, created_at desc);

-- Sidebar-Feed: neueste Kommentare über mehrere Entscheidungen.
create index if not exists idx_task_decision_comments_feed
  on public.task_decision_comments (decision_id, created_at desc);

comment on index public.idx_task_decisions_overview_active is
  'Deckt die begrenzte Übersichtsabfrage (Mandant, offene/aktive, Priorität, Datum) ab.';
comment on index public.idx_task_decisions_overview_archived is
  'Deckt die seitenweise Archivabfrage (Mandant, neueste zuerst) ab.';
comment on index public.idx_task_decision_responses_thread is
  'Deckt Teilnehmer-/Antwortabfragen je Entscheidung inklusive Thread-Sortierung ab.';
comment on index public.idx_task_decision_comments_feed is
  'Deckt den Sidebar-Feed der neuesten Kommentare je Entscheidung ab.';
