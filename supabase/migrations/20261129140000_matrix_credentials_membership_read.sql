-- Lesen, Ändern und Löschen der eigenen Matrix-Zugangsdaten setzt eine aktive
-- Mandantenmitgliedschaft voraus.
--
-- Bisher genügte `user_id = auth.uid()`. Wer aus einem Büro ausscheidet,
-- behielt damit Zugriff auf den dort gespeicherten Zugangstoken, obwohl er im
-- Arbeitsbereich keine Rechte mehr hat. Die Schreibwege waren bereits über
-- `get_user_tenant_ids` begrenzt; jetzt gilt dieselbe Grenze für SELECT, UPDATE
-- und DELETE.
--
-- Den Zugang selbst sperrt serverseitig das Ausscheiden
-- (manage-tenant-user → _shared/matrixRevocation.ts): Der Token wird am
-- Homeserver abgemeldet, erst danach entfällt die Zeile.

DROP POLICY IF EXISTS "Users can view their own Matrix credentials" ON public.matrix_credentials;
CREATE POLICY "Users can view their own Matrix credentials"
  ON public.matrix_credentials
  FOR SELECT
  USING (
    user_id = auth.uid()
    AND tenant_id = ANY (public.get_user_tenant_ids(auth.uid()))
  );

DROP POLICY IF EXISTS "Users can update their own Matrix credentials" ON public.matrix_credentials;
CREATE POLICY "Users can update their own Matrix credentials"
  ON public.matrix_credentials
  FOR UPDATE
  USING (
    user_id = auth.uid()
    AND tenant_id = ANY (public.get_user_tenant_ids(auth.uid()))
  )
  WITH CHECK (
    user_id = auth.uid()
    AND tenant_id = ANY (public.get_user_tenant_ids(auth.uid()))
  );

DROP POLICY IF EXISTS "Users can delete their own Matrix credentials" ON public.matrix_credentials;
CREATE POLICY "Users can delete their own Matrix credentials"
  ON public.matrix_credentials
  FOR DELETE
  USING (
    user_id = auth.uid()
    AND tenant_id = ANY (public.get_user_tenant_ids(auth.uid()))
  );

COMMENT ON TABLE public.matrix_credentials IS
  'Matrix-Zugang je Benutzer und Arbeitsbereich; nur die eigene Zeile in einem Büro mit aktiver Mitgliedschaft ist lesbar (früher profiles.matrix_access_token).';
