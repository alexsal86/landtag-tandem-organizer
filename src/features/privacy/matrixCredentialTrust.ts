/**
 * Darf ein gespeicherter Matrix-Zugang noch verwendet werden?
 *
 * Die Tokens aus `profiles.matrix_access_token` waren für alle aktiven
 * Mitglieder eines Büros lesbar. Ob eines davon abgerufen wurde, lässt sich
 * nicht feststellen – eine Offenlegung ist also nicht ausschließbar. Solche
 * Zeilen tragen `legacy_exposed` und werden von der Oberfläche nicht mehr
 * benutzt: Der Chat verlangt eine neue Anmeldung, und der serverseitige Lauf
 * `revokeLegacyMatrixCredentials` meldet sie am Homeserver ab.
 *
 * Die Regel ist rein, damit der Selbsttest sie ohne Matrix prüfen kann.
 */

export type StoredMatrixCredential = {
  access_token?: string | null;
  legacy_exposed?: boolean | null;
};

/** Wahr, solange der Token nicht als Altbestand markiert ist. */
export function matrixCredentialUsable(credential: StoredMatrixCredential | null | undefined): boolean {
  if (!credential) return false;
  const token = typeof credential.access_token === "string" ? credential.access_token.trim() : "";
  if (!token) return false;
  return credential.legacy_exposed !== true;
}

/**
 * Wahr, wenn ein Token vorhanden ist, aber wegen früherer Offenlegung neu
 * angemeldet werden muss (Hinweis in der Oberfläche).
 */
export function matrixCredentialNeedsReauth(credential: StoredMatrixCredential | null | undefined): boolean {
  if (!credential) return false;
  const token = typeof credential.access_token === "string" ? credential.access_token.trim() : "";
  return token.length > 0 && credential.legacy_exposed === true;
}
