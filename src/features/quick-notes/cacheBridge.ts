import type { QueryClient, QueryKey } from "@tanstack/react-query";
import { getErrorMessage } from "@/utils/errorHandler";
import {
  MAX_KNOWN_NOTES,
  MAX_REVISIONS_PER_NOTE,
  MAX_REVISION_NOTES,
  recordRevision,
  resolveRevision,
  touchBounded,
} from "./boundedCache";
import type { QuickNote } from "./types";

/**
 * Brücke zwischen dem Query-Cache, den begrenzten Sitzungs-Caches und der
 * Offline-Kopie (Audit QN-12). Sie kapselt die Freigabe- und Schreibsperren,
 * damit das Repository nur noch fachliche Abläufe enthält.
 */

/** Die von der Brücke benötigten Snapshot-Funktionen aus `storage.ts`. */
export type NoteSnapshotStore = {
  writeSnapshot(scopeId: string, notes: QuickNote[]): Promise<unknown>;
  readSnapshot(scopeId: string): Promise<QuickNote[] | undefined>;
  removeSnapshot(scopeId: string): Promise<unknown>;
};

export type NotesCacheBridgeOptions = {
  client: QueryClient;
  key: QueryKey;
  scopeId: string;
  store: NoteSnapshotStore;
  /** Lokale Schreibsperre (Abmeldung, Kontowechsel). */
  canWrite: () => boolean;
  isDisposed: () => boolean;
  onError: (message: string) => void;
};

export class NotesCacheBridge {
  // Beide Caches sind begrenzt (Audit QN-13/QN-27): eine lange Sitzung darf
  // nicht jede je gesehene Notiz und jede Revisionskette behalten.
  private knownNotes = new Map<string, QuickNote>();
  private ownRevisions = new Map<string, Map<number, number>>();

  constructor(private readonly options: NotesCacheBridgeOptions) {}

  /** Nur für Diagnose und Tests: Anzahl gehaltener Caches. */
  size() {
    return { knownNotes: this.knownNotes.size, revisionNotes: this.ownRevisions.size };
  }

  /** Nach dem Sitzungsende gibt es für diese Instanz keinen lesbaren Cache mehr. */
  notes(): QuickNote[] {
    if (this.options.isDisposed()) return [];
    return this.options.client.getQueryData<QuickNote[]>(this.options.key) ?? [];
  }

  setNotes(update: QuickNote[] | ((notes: QuickNote[]) => QuickNote[])) {
    // Nach der Abmeldung darf kein nachlaufender Lauf den geleerten Cache füllen.
    if (this.options.isDisposed() || !this.options.canWrite()) return;
    this.options.client.setQueryData<QuickNote[]>(this.options.key, old => {
      for (const note of old ?? []) this.remember(note);
      const next = typeof update === "function" ? update(old ?? []) : update;
      for (const note of next) this.remember(note);
      return next;
    });
  }

  /**
   * Schreibt die Offline-Kopie. `notes` erlaubt dem Aufrufer, den gerade
   * berechneten Serverstand zu sichern, bevor er im Query-Cache liegt.
   */
  async persist(
    notes: QuickNote[] = this.notes(),
    describeError: (error: unknown) => string = error => `Notiz-Cache nicht verfügbar: ${getErrorMessage(error)}`,
  ) {
    // Eine laufende Abmeldung löscht die Kopie; sie darf nicht neu entstehen.
    if (this.options.isDisposed() || !this.options.canWrite()) return;
    try {
      await this.options.store.writeSnapshot(this.options.scopeId, notes);
    } catch (error) {
      this.options.onError(describeError(error));
    }
  }

  readSnapshot() {
    return this.options.store.readSnapshot(this.options.scopeId);
  }

  removeSnapshot() {
    return this.options.store.removeSnapshot(this.options.scopeId);
  }

  /** Letzter bekannter Stand einer Notiz, auch nach dem Ausblenden aus der Liste. */
  known(noteId: string): QuickNote | undefined {
    return this.knownNotes.get(noteId);
  }

  remember(note: QuickNote) {
    touchBounded(this.knownNotes, note.id, note, MAX_KNOWN_NOTES);
  }

  /** Folgt dieser Gerätekette bis zum zuletzt bestätigten eigenen Stand. */
  resolveBase(noteId: string, start: number | undefined): number | undefined {
    return resolveRevision(this.ownRevisions, noteId, start);
  }

  recordRevision(noteId: string, base: number, next: number) {
    recordRevision(this.ownRevisions, noteId, base, next, MAX_REVISION_NOTES, MAX_REVISIONS_PER_NOTE);
  }

  clear() {
    this.knownNotes.clear();
    this.ownRevisions.clear();
  }
}
