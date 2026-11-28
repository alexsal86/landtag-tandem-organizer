import { getErrorMessage } from "@/utils/errorHandler";
import { purgeLocalNoteData, type LocalCleanupResult } from "@/features/quick-notes/localCleanup";
import { deleteMatrixCryptoStores, purgeLocalDataKeys, type LocalDataPurgeEntry } from "./localData";

export type LocalUserDataCleanup = {
  notes: LocalCleanupResult;
  entries: LocalDataPurgeEntry[];
  matrixStores: number;
  /** Gesetzt, wenn die Notiz-Kopie nicht vollständig gelesen werden konnte. */
  notesError?: string;
};

/**
 * Bereinigt das Browserprofil für genau einen Benutzer: Notiz-Kopie und
 * Entwürfe, Matrix-Zugang und -Schlüsselspeicher, Tageszettel, Suchverlauf,
 * Benachrichtigungston und Selbsttest-Berichte. Wird von der Abmeldung und von
 * „Lokale Kopie löschen“ gemeinsam genutzt; Serverdaten bleiben unberührt.
 */
export async function purgeLocalUserData(userId: string): Promise<LocalUserDataCleanup> {
  // Zuerst die kleinen Schlüssel: Sie gelingen auch dann, wenn der
  // IndexedDB-Speicher blockiert ist.
  const entries = purgeLocalDataKeys(userId);
  let notes: LocalCleanupResult = { snapshotScopes: 0, outboxWrites: 0, drafts: 0 };
  let notesError: string | undefined;
  try {
    notes = await purgeLocalNoteData(userId);
  } catch (error) {
    notesError = getErrorMessage(error);
  }
  const matrixStores = await deleteMatrixCryptoStores(userId);
  return { notes, entries, matrixStores, notesError };
}
