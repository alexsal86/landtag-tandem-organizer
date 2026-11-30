-- Matrix-Zugangstoken verlässt die für das ganze Büro lesbare Profiltabelle.
--
-- profiles ist für alle aktiven Mitglieder eines Büros lesbar (Policy
-- "Users can view profiles in their tenant"). Der Matrix-Zugangstoken ist ein
-- vollwertiges Login und war damit für Kolleginnen und Kollegen abrufbar. Er
-- zieht deshalb in eine eigene Tabelle, deren Zeilen nur die eigene user_id
-- sieht.
--
-- Ein bloßes Spalten-REVOKE reicht nicht: die Rolle authenticated hält
-- Tabellen-SELECT auf public.profiles, und in PostgreSQL hebt ein
-- Tabellenprivileg fehlende Spaltenrechte auf. Die restriktive Variante wäre,
-- Tabellen-SELECT zu entziehen und alle Spalten einzeln zu gewähren – das
-- bricht jedes bestehende select('*') auf profiles. Deshalb wandert der Wert
-- und die Spalte entfällt.

CREATE TABLE IF NOT EXISTS public.matrix_credentials (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  matrix_user_id TEXT,
  access_token TEXT NOT NULL,
  homeserver_url TEXT NOT NULL DEFAULT 'https://matrix.org',
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, tenant_id)
);

ALTER TABLE public.matrix_credentials ENABLE ROW LEVEL SECURITY;

-- Nur die eigene Zeile: kein Lesen, Schreiben oder Löschen fremder Zugänge,
-- auch nicht innerhalb desselben Büros.
DROP POLICY IF EXISTS "Users can view their own Matrix credentials" ON public.matrix_credentials;
CREATE POLICY "Users can view their own Matrix credentials"
  ON public.matrix_credentials
  FOR SELECT
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Users can insert their own Matrix credentials" ON public.matrix_credentials;
CREATE POLICY "Users can insert their own Matrix credentials"
  ON public.matrix_credentials
  FOR INSERT
  WITH CHECK (user_id = auth.uid() AND tenant_id = ANY (get_user_tenant_ids(auth.uid())));

DROP POLICY IF EXISTS "Users can update their own Matrix credentials" ON public.matrix_credentials;
CREATE POLICY "Users can update their own Matrix credentials"
  ON public.matrix_credentials
  FOR UPDATE
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid() AND tenant_id = ANY (get_user_tenant_ids(auth.uid())));

DROP POLICY IF EXISTS "Users can delete their own Matrix credentials" ON public.matrix_credentials;
CREATE POLICY "Users can delete their own Matrix credentials"
  ON public.matrix_credentials
  FOR DELETE
  USING (user_id = auth.uid());

-- anon hat auf Zugangsdaten keinen Zugriff; authenticated bleibt über RLS auf
-- die eigenen Zeilen beschränkt.
REVOKE ALL ON public.matrix_credentials FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.matrix_credentials TO authenticated;

DROP TRIGGER IF EXISTS update_matrix_credentials_updated_at ON public.matrix_credentials;
CREATE TRIGGER update_matrix_credentials_updated_at
  BEFORE UPDATE ON public.matrix_credentials
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

COMMENT ON TABLE public.matrix_credentials IS
  'Matrix-Zugang je Benutzer und Arbeitsbereich; nur die eigene Zeile ist lesbar (früher profiles.matrix_access_token).';
COMMENT ON COLUMN public.matrix_credentials.access_token IS 'Matrix access token for chat authentication';

-- Bestand übernehmen, bevor die Spalte entfällt. Zeilen ohne Arbeitsbereich
-- konnte der Client nie verwenden (die Oberfläche arbeitet immer in einem Büro).
INSERT INTO public.matrix_credentials (user_id, tenant_id, matrix_user_id, access_token, homeserver_url)
SELECT p.user_id,
       p.tenant_id,
       NULLIF(p.matrix_user_id, ''),
       p.matrix_access_token,
       COALESCE(NULLIF(p.matrix_homeserver_url, ''), 'https://matrix.org')
FROM public.profiles p
WHERE p.matrix_access_token IS NOT NULL
  AND p.matrix_access_token <> ''
  AND p.tenant_id IS NOT NULL
ON CONFLICT (user_id, tenant_id) DO NOTHING;

ALTER TABLE public.profiles DROP COLUMN IF EXISTS matrix_access_token;
