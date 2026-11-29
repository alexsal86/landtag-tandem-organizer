import { getErrorMessage } from "@/utils/errorHandler";
import { purgeLocalNoteData, type LocalCleanupResult } from "@/features/quick-notes/localCleanup";
import {
  deleteMatrixCryptoStores,
  listLocalDataKeys,
  localDataIdentity,
  purgeLocalDataKeys,
  type LocalDataPurgeEntry,
} from "./localData";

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
 *
 * Die Matrix-Geheimnisse tragen die Matrix-ID, nicht die Supabase-ID. Welche
 * Matrix-ID zu diesem Konto gehört, sagt die Zuordnung im selben Speicher; sie
 * wird vor dem Löschen gelesen. Der geräteweite Schlüsselspeicher verschwindet
 * nur, wenn dieses Konto überhaupt Matrix nutzt – sonst bliebe er für eine
 * andere Person im selben Browserprofil unangetastet.
 */
export async function purgeLocalUserData(userId: string): Promise<LocalUserDataCleanup> {
  const keys = listLocalDataKeys();
  const identity = localDataIdentity(userId, keys);
  // Zuerst die kleinen Schlüssel: Sie gelingen auch dann, wenn der
  // IndexedDB-Speicher blockiert ist.
  const entries = purgeLocalDataKeys(userId, keys);
  let notes: LocalCleanupResult = { snapshotScopes: 0, outboxWrites: 0, drafts: 0 };
  let notesError: string | undefined;
  try {
    notes = await purgeLocalNoteData(userId);
  } catch (error) {
    notesError = getErrorMessage(error);
  }
  const matrixStores = identity.matrixUserIds.length > 0 ? await deleteMatrixCryptoStores() : 0;
  return { notes, entries, matrixStores, notesError };
}
