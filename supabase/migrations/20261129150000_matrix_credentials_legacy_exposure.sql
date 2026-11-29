-- Altbestand der Matrix-Zugänge als belastet markieren.
--
-- Die Migration 20261129130000 hat die Tokens aus `profiles.matrix_access_token`
-- unverändert übernommen. Diese Spalte war für alle aktiven Mitglieder eines
-- Büros lesbar; ob ein Token damals tatsächlich abgerufen wurde, lässt sich
-- nicht feststellen. Eine Offenlegung ist damit nicht ausschließbar.
--
-- Deshalb:
--   * `legacy_exposed` markiert jeden Token, der aus dieser Zeit stammt.
--   * Die App verwendet markierte Tokens nicht mehr (siehe
--     `src/features/privacy/matrixCredentialTrust.ts`) und verlangt eine neue
--     Anmeldung.
--   * Ein serverseitiger Lauf (`manage-tenant-user`, Aktion
--     `revokeLegacyMatrixCredentials`) meldet sie am Homeserver ab und löscht
--     erst danach die Zeile.
--   * Sobald ein neuer Token gespeichert wird, fällt die Markierung – auch bei
--     einem Update, das den Token nicht ändert, bleibt sie bestehen.

ALTER TABLE public.matrix_credentials
  ADD COLUMN IF NOT EXISTS legacy_exposed BOOLEAN NOT NULL DEFAULT false;

COMMENT ON COLUMN public.matrix_credentials.legacy_exposed IS
  'true: Token stammt aus der Zeit der büroweit lesbaren Profilspalte, wird nicht mehr verwendet und muss neu angemeldet werden.';

-- Alles, was zu diesem Zeitpunkt gespeichert ist, gilt als möglicherweise
-- offengelegt. Neue Zeilen starten mit false.
UPDATE public.matrix_credentials
SET legacy_exposed = true
WHERE legacy_exposed = false;

CREATE OR REPLACE FUNCTION public.reset_matrix_credential_legacy_exposure()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  -- Ein neuer Token ist eine neue Anmeldung und damit nicht mehr belastet.
  IF NEW.access_token IS DISTINCT FROM OLD.access_token THEN
    NEW.legacy_exposed := false;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS clear_matrix_credential_legacy_exposure ON public.matrix_credentials;
CREATE TRIGGER clear_matrix_credential_legacy_exposure
  BEFORE UPDATE ON public.matrix_credentials
  FOR EACH ROW
  EXECUTE FUNCTION public.reset_matrix_credential_legacy_exposure();
