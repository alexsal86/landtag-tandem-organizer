-- Der Tageszettel wird über Jahre täglich geschrieben. Beim Öffnen lädt der Client nur
-- noch das Arbeitsfenster (`day_key >= heute - 45 Tage`), ältere abgeschlossene Tage holt
-- das Archiv seitenweise mit `ORDER BY day_key DESC` und `day_key < Anker`.
-- Beide Abfragen filtern immer nach Mandant und Konto und sortieren nach dem Tag.
-- Der bestehende Index `idx_day_slips_user_day` beginnt mit `user_id`; für die
-- mandantengefilterte Seitensuche kommt hier der passende Verbundindex dazu.
CREATE INDEX IF NOT EXISTS idx_day_slips_tenant_user_day
  ON public.day_slips (tenant_id, user_id, day_key DESC);

-- Die Archivseite fragt nur abgeschlossene Tage ab. Der Teilindex hält diese Menge klein,
-- ohne die Schreibkosten des Vollindex zu erhöhen.
CREATE INDEX IF NOT EXISTS idx_day_slips_tenant_user_completed_day
  ON public.day_slips (tenant_id, user_id, day_key DESC)
  WHERE data ? 'completedAt' AND data->>'completedAt' IS NOT NULL;

COMMENT ON INDEX public.idx_day_slips_tenant_user_day IS
  'Tageszettel: Arbeitsfenster und paginiertes Archiv je Mandant und Konto.';
