-- Sitzungen an die Supabase-Sitzung binden statt an den User-Agent.
--
-- `device_info` (User-Agent) beschreibt eine Browser-/Systemversion, nicht ein
-- Gerät: Zwei Rechner mit derselben Version teilten sich eine Zeile, und das
-- Abmelden löschte auch die Zeile des anderen Rechners. Ab jetzt ist
-- `session_id` (Claim `session_id` des Supabase-Zugriffstokens) der Schlüssel
-- einer Zeile, `device_id` eine zufällige Kennung je Browserprofil zur
-- Wiedererkennung. Beides ist kein Geheimnis.
--
-- Bestehende Zeilen bleiben ohne `session_id` (NULL): Sie lassen sich keiner
-- laufenden Sitzung mehr zuordnen und werden von der 30-Tage-Bereinigung der
-- Sitzungsliste entfernt; sie werden bewusst nicht nachträglich mit einer
-- erfundenen Kennung versehen.

ALTER TABLE public.user_sessions ADD COLUMN IF NOT EXISTS session_id text;
ALTER TABLE public.user_sessions ADD COLUMN IF NOT EXISTS device_id text;

COMMENT ON COLUMN public.user_sessions.session_id IS
  'Supabase-Sitzungskennung aus dem Zugriffstoken; eine Zeile je Anmeldung. NULL bei Altbeständen.';
COMMENT ON COLUMN public.user_sessions.device_id IS
  'Zufällige Kennung des Browserprofils zur Wiedererkennung; kein Geheimnis, bleibt nach der Abmeldung erhalten.';
COMMENT ON COLUMN public.user_sessions.is_current IS
  'Gilt nur für die Zeile der gerade laufenden Sitzung dieses Browsers; andere Geräte bleiben unberührt.';
COMMENT ON COLUMN public.user_sessions.device_info IS
  'Anzeige (User-Agent), keine Gerätekennung – nicht zum Zuordnen oder Löschen verwenden.';

-- Eine Zeile je Anmeldung; der Upsert beim Anmelden und Wiederherstellen
-- stützt sich darauf. Altbestände (NULL) sind ausgenommen.
CREATE UNIQUE INDEX IF NOT EXISTS user_sessions_user_session_id_key
  ON public.user_sessions (user_id, session_id)
  WHERE session_id IS NOT NULL;

-- Wiedererkennung dieses Browsers (nur eigene Zeilen auf „nicht aktuell“
-- setzen, gezieltes Löschen ohne Sitzungskennung).
CREATE INDEX IF NOT EXISTS idx_user_sessions_user_id_device_id
  ON public.user_sessions (user_id, device_id);
