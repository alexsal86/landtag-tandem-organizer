import { getErrorMessage } from "@/utils/errorHandler";
import { noteStorage } from "./storage";
import { listDraftKeys, planLocalPurge, removeDraftKeys } from "./localRetention";

export type LocalCleanupResult = { snapshotScopes: number; outboxWrites: number; drafts: number };

/**
 * Noch nicht übertragene Schreibvorgänge des Benutzers. Sie liegen nur im
 * lokalen Ausgangskorb; nach einer Abmeldung wären sie verloren.
 *
 * Ein Lesefehler wird bewusst weitergereicht: `0` würde einen unbekannten
 * Stand als „alles übertragen“ ausgeben. Die Abmeldewarnung macht daraus einen
 * eigenen Warnfall (`pendingWrites: null`), das erzwungene Sitzungsende einen
 * Problemtext.
 */
export async function countPendingNoteWrites(userId: string): Promise<number> {
  return (await noteStorage.allWrites()).filter(write => write.scope.startsWith(`${userId}:`)).length;
}

/**
 * Entfernt alle lokalen Notizinhalte eines Benutzers: Offline-Kopien,
 * wartende Schreibvorgänge und Editor-Entwürfe – über alle Arbeitsbereiche.
 * Die Serverdaten bleiben unberührt.
 */
export async function purgeLocalNoteData(userId: string): Promise<LocalCleanupResult> {
  let snapshotScopes: string[] = [];
  let outboxScopes: string[] = [];
  try {
    snapshotScopes = await noteStorage.snapshotScopes();
    outboxScopes = await noteStorage.outboxScopes();
  } catch (error) {
    throw new Error(`Lokale Notizen konnten nicht gelesen werden: ${getErrorMessage(error)}`);
  }

  const plan = planLocalPurge({ userId, snapshotScopes, outboxScopes, draftKeys: listDraftKeys(userId) });
  const scopes = [...new Set([...plan.snapshotScopes, ...plan.outboxScopes])].sort();
  let snapshots = 0;
  let writes = 0;
  for (const scope of scopes) {
    const deleted = await noteStorage.deleteScope(scope);
    if (deleted.snapshot) snapshots += 1;
    writes += deleted.writes;
  }
  const drafts = removeDraftKeys(plan.draftKeys);
  return { snapshotScopes: snapshots, outboxWrites: writes, drafts };
}
