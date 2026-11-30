-- Lesen der eigenen Matrix-Zugangsdaten verlangt eine aktive Mitgliedschaft.
--
-- Die Policy aus 20261129130000 prüfte nur `user_id = auth.uid()`. Die
-- Mitgliedschaftsprüfung aus 20261129140000 stützt sich auf
-- `get_user_tenant_ids`, eine SECURITY-DEFINER-Funktion, die intern
-- `is_active = true` filtert. Diese Migration macht die Bedingung direkt in der
-- Policy sichtbar und stützt sie auf die dafür vorgesehene Prüffunktion
-- `user_belongs_to_tenant` (SECURITY DEFINER, fester search_path, `is_active`):
--
--   * Ein ausgeschiedenes Konto sieht auch die eigene Zeile nicht mehr, weil
--     `user_belongs_to_tenant` für den alten Arbeitsbereich `false` liefert.
--   * Gilt für SELECT, UPDATE und DELETE; INSERT war bereits so begrenzt.
--
-- Den Zugangstoken selbst sperrt zusätzlich der serverseitige Widerruf
-- (`matrix_revocation_outbox` + `revoke-matrix-access`), weil ein bereits
-- kopierter Token vom RLS nicht erfasst wird.

DROP POLICY IF EXISTS "Users can view their own Matrix credentials" ON public.matrix_credentials;
CREATE POLICY "Users can view their own Matrix credentials"
  ON public.matrix_credentials
  FOR SELECT
  USING (
    user_id = auth.uid()
    AND public.user_belongs_to_tenant(tenant_id)
  );

DROP POLICY IF EXISTS "Users can insert their own Matrix credentials" ON public.matrix_credentials;
CREATE POLICY "Users can insert their own Matrix credentials"
  ON public.matrix_credentials
  FOR INSERT
  WITH CHECK (
    user_id = auth.uid()
    AND public.user_belongs_to_tenant(tenant_id)
  );

DROP POLICY IF EXISTS "Users can update their own Matrix credentials" ON public.matrix_credentials;
CREATE POLICY "Users can update their own Matrix credentials"
  ON public.matrix_credentials
  FOR UPDATE
  USING (
    user_id = auth.uid()
    AND public.user_belongs_to_tenant(tenant_id)
  )
  WITH CHECK (
    user_id = auth.uid()
    AND public.user_belongs_to_tenant(tenant_id)
  );

DROP POLICY IF EXISTS "Users can delete their own Matrix credentials" ON public.matrix_credentials;
CREATE POLICY "Users can delete their own Matrix credentials"
  ON public.matrix_credentials
  FOR DELETE
  USING (
    user_id = auth.uid()
    AND public.user_belongs_to_tenant(tenant_id)
  );

COMMENT ON TABLE public.matrix_credentials IS
  'Matrix-Zugang je Benutzer und Arbeitsbereich; lesbar nur für die eigene user_id in einem Büro mit aktiver Mitgliedschaft (user_belongs_to_tenant).';
