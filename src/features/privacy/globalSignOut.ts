/**
 * Ablauf „Von allen Geräten abmelden“ auf der Client-Seite.
 *
 * Der serverseitige Widerruf (`global-logout`) beendet die Sitzungen und sperrt
 * die Erneuerung, aber er beendet nicht automatisch die lokale Sitzung dieses
 * Tabs: Dessen Access-Token bliebe bis zum Ablauf gültig und die Anwendung
 * zeigte weiter Daten. Deshalb gilt eine feste Reihenfolge – erst den
 * serverseitigen Widerruf bestätigen lassen, dann die eigene, bereits geprüfte
 * Abmeldung ausführen. Scheitert der Widerruf, bleibt die lokale Sitzung
 * bestehen; die vorbereitete Schreibsperre wird dann wieder freigegeben, damit
 * der Tab nicht still aufhört zu speichern.
 *
 * Ein bereits ausgestelltes Access-Token eines **anderen** Geräts lässt sich
 * nicht zurückrufen (GoTrue prüft JWTs nicht gegen eine Sperrliste); es bleibt
 * bis zu seinem Ablauf gültig, nur die Erneuerung ist gesperrt.
 */

export const GLOBAL_SIGN_OUT_TOKEN_NOTE =
  "Bereits ausgestellte Zugriffstokens anderer Geräte bleiben bis zu ihrem Ablauf gültig; die Erneuerung ist gesperrt.";

export type GlobalSignOutResult = {
  /** Der Server hat alle Sitzungen widerrufen. */
  revoked: boolean;
  /** Die lokale Sitzung dieses Tabs wurde beendet. */
  signedOut: boolean;
};

/**
 * Führt den Widerruf vor der lokalen Abmeldung aus. Ein Fehler beim Widerruf
 * wird weitergereicht, ohne lokal abzumelden; die Schreibsperre der
 * Abmelde-Vorbereitung wird dabei ausdrücklich aufgehoben.
 */
export async function runGlobalSignOut(input: {
  revokeSessions: () => Promise<void>;
  localSignOut: () => Promise<void>;
  releaseWriteLock: () => void;
}): Promise<GlobalSignOutResult> {
  try {
    await input.revokeSessions();
  } catch (error) {
    input.releaseWriteLock();
    throw error;
  }
  await input.localSignOut();
  return { revoked: true, signedOut: true };
}
