import { getErrorMessage } from "@/utils/errorHandler";
import { purgeLocalNoteData, type LocalCleanupResult } from "@/features/quick-notes/localCleanup";
import { clearDaySlipOfflineCopies } from "@/components/dayslip/offline/offlineStore";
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
  /** Dauerhafte Tageszettel-Kopien dieses Kontos (IndexedDB und Rückfallablage). */
  daySlipCopies: number;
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
export async function purgeLocalUserData(
  userId: string,
  options: {
    includeMatrixStores?: boolean;
    forceMatrixStores?: boolean;
    /** Wird nach dem awaited Notiz-Löschen erneut gefragt; eine neue Sitzung stoppt den geräteweiten Speicher. */
    shouldDeleteMatrixStores?: () => boolean;
  } = {},
): Promise<LocalUserDataCleanup> {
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
  // Der Tageszettel liegt seit der Offline-First-Ablage auch in IndexedDB; die
  // localStorage-Schlüssel allein decken ihn nicht mehr ab.
  let daySlipCopies = 0;
  try {
    daySlipCopies = await clearDaySlipOfflineCopies(userId);
  } catch { /* Die kleinen Schlüssel oben sind bereits entfernt. */ }
  // Ist ein anderes Konto angemeldet, gehört der geräteweite Speicher
  // möglicherweise zu diesem; dann bleibt er unangetastet.
  const includeMatrixStores = options.includeMatrixStores ?? true;
  // `forceMatrixStores` räumt einen geräteweiten Speicher auch dann ab, wenn die
  // Zuordnungsschlüssel eines früheren, unvollständigen Laufs schon fehlen.
  // Nur ohne angemeldetes Konto zulässig; dann nutzt ihn niemand.
  const shouldDeleteStores = includeMatrixStores
    && (identity.matrixUserIds.length > 0 || options.forceMatrixStores === true)
    && (options.shouldDeleteMatrixStores?.() ?? true);
  const matrixStores = shouldDeleteStores ? await deleteMatrixCryptoStores() : 0;
  return { notes, entries, matrixStores, daySlipCopies, notesError };
}
