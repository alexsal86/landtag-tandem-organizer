import { toggleChecklistItem } from "./checklists";
import { QueryClient } from "@tanstack/react-query";
import type { Database } from "@/integrations/supabase/types";
import { supabase } from "@/integrations/supabase/client";
import { getErrorMessage } from "@/utils/errorHandler";
import { fetchNotes, fetchNotesPage, isNetworkError, parseNote, searchNotes, sendWrite, type NoteSearchPage } from "./api";
import { NOTE_PAGE_SIZE, NotePagination, appendNotePage } from "./pagination";
import { NOTE_SEARCH_PAGE_SIZE, noteMatchesSearch, type NoteSearchCursor } from "./search";
import { noteStorage, scopeKey, type NoteScope, type NoteWrite } from "./storage";
import { overlayWrites } from "./overlay";
import { newNoteEmptyError, noteLengthError } from "./limits";
import { assertSyncWriteAllowed, syncWriteAllowedNow, trackLocalSync } from "@/features/privacy/syncSessionState";
import { LocalWritesLockedError, localWritesAllowed, subscribeLocalWriteLock } from "@/features/privacy/localWriteLock";
import { MAX_SCOPE_REPOSITORIES } from "./boundedCache";
import { NotesCacheBridge } from "./cacheBridge";
import { classifyWriteFailure } from "./conflict";
import { buildQueuedWrite, canRetryWrite, isWriteSendable } from "./outbox";
import { SyncTelemetryReporter } from "./syncTelemetry";
import { classifyNoteWriteError, isConfirmedWorkspaceLoss, isPermissionError, isQuotaError, isSessionError } from "./syncStatus";
import { removeEditDraft, removeEditDrafts } from "./localRetention";
import type { QuickNote } from "./types";

/** Verbindet ein äußeres Abbruchsignal (Abmelde-Zeitlimit) mit dem eigenen Lauf. */
const linkAbort = (source: AbortSignal | undefined, onAbort: () => void): (() => void) => {
  if (!source) return () => {};
  if (source.aborted) { onAbort(); return () => {}; }
  source.addEventListener("abort", onAbort, { once: true });
  return () => source.removeEventListener("abort", onAbort);
};

export { overlayWrites };

export const notesKey = (scope: NoteScope) => ["quick-notes", scope.userId, scope.tenantId] as const;
/** Zähler aller Notizen (count_quick_notes); eigener Schlüssel unterhalb des Listen-Keys. */
export const noteCountsKey = (scope: NoteScope) => [...notesKey(scope), "counts"] as const;
export type NotePatch = Database["public"]["Tables"]["quick_notes"]["Update"];
export type SyncState = {
  writes: NoteWrite[]; online: boolean; syncing: boolean; error: string | null;
  /** Es gibt eine weitere Seite über den Keyset-Cursor (Stufe 2). */
  hasMore: boolean;
  loadingMore: boolean;
};
export class QuickNotesRepository {
  readonly key;
  private scopeId;
  private listeners = new Set<() => void>();
  private state: SyncState = { writes: [], online: navigator.onLine, syncing: false, error: null, hasMore: false, loadingMore: false };
  // Cursor, Seitenzahl und Serialisierung der Liste (Audit QN-05/QN-12).
  private pagination = new NotePagination();
  // Query-Cache, begrenzte Sitzungs-Caches und Offline-Kopie (QN-12/QN-13/QN-27).
  private cache: NotesCacheBridge;
  private running: Promise<void> | null = null;
  private subscribedOnce = false;
  private syncController: AbortController | null = null;
  private refs = 0;
  private stop?: () => void;
  private broadcast?: BroadcastChannel;
  private checklistQueue = new Map<string, Promise<unknown>>();
  private patchQueue = new Map<string, Promise<unknown>>();
  private readonly telemetry = new SyncTelemetryReporter();
  private disposed = false;
  private unsubscribeLock?: () => void;
  private onDispose?: () => void;
  constructor(readonly scope: NoteScope, private client: QueryClient) {
    this.key = notesKey(scope);
    this.scopeId = scopeKey(scope);
    this.cache = new NotesCacheBridge({
      client,
      key: this.key,
      scopeId: this.scopeId,
      store: noteStorage,
      canWrite: localWritesAllowed,
      isDisposed: () => this.disposed,
      onError: message => this.emit({ error: message }),
    });
    // Ein Sitzungsende (auch aus einem anderen Tab) gibt die Instanz frei: Sie
    // darf danach weder den Cache lesen noch Kanäle oder Zeitgeber halten.
    this.unsubscribeLock = subscribeLocalWriteLock(lock => {
      if (lock && lock.userId === this.scope.userId) this.dispose();
    });
  }
  /** `true`, sobald die Sitzung dieses Arbeitsbereichs beendet wurde. */
  isDisposed = () => this.disposed;
  /** Nur für Diagnose und Tests: Anzahl gehaltener Caches. */
  cacheSize = () => this.cache.size();
  /** Kein Konsument mehr verbunden – Kandidat für die Registry-Begrenzung. */
  isIdle = () => this.disposed || this.refs === 0;
  /** @internal Meldet der Registry, dass die Instanz freigegeben ist. */
  setDisposeHandler(handler: () => void) { this.onDispose = handler; }
  /**
   * Gibt die Instanz frei: Kanäle, Zeitgeber und Listener enden, die Caches
   * werden geleert. Der lokale Ausgangskorb (`noteStorage`) bleibt unberührt –
   * ausstehende Offline-Änderungen überleben eine Abmeldung bis zur Bereinigung.
   */
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.syncController?.abort();
    this.stop?.();
    this.stop = undefined;
    this.broadcast?.close();
    this.broadcast = undefined;
    this.listeners.clear();
    this.cache.clear();
    this.checklistQueue.clear();
    this.patchQueue.clear();
    this.state = { writes: [], online: navigator.onLine, syncing: false, error: null, hasMore: false, loadingMore: false };
    this.unsubscribeLock?.();
    this.unsubscribeLock = undefined;
    const handler = this.onDispose;
    this.onDispose = undefined;
    handler?.();
  }
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  getSnapshot = () => this.state;
  private emit(patch: Partial<SyncState>) {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) listener();
  }
  /** Nach dem Sitzungsende gibt es für diese Instanz keinen lesbaren Cache mehr. */
  getNotes = () => this.cache.notes();
  setNotes = (update: QuickNote[] | ((notes: QuickNote[]) => QuickNote[])) => this.cache.setNotes(update);
  private async persist() {
    await this.cache.persist();
  }
  private async refreshWrites() {
    const writes = await noteStorage.writes(this.scopeId);
    this.emit({ writes });
    return writes;
  }
  async read(signal?: AbortSignal) {
    if (this.disposed) return [];
    if (!navigator.onLine) {
      const cached = await this.cache.readSnapshot();
      const writes = await this.refreshWrites();
      return overlayWrites(cached ?? [], writes, this.scope);
    }
    // Das Neuladen besitzt Liste und Cursor; ein Nachladen wartet darauf.
    return this.pagination.runExclusive(() => this.readFromServer(signal));
  }
  private async readFromServer(signal?: AbortSignal) {
    try {
      const notes = await this.pagination.reload(
        (cursor, pageSignal) => fetchNotesPage(this.scope.tenantId, { limit: NOTE_PAGE_SIZE, cursor }, pageSignal),
        signal,
      );
      this.emit({ hasMore: this.pagination.hasMore });
      let writes: NoteWrite[] = [];
      try { writes = await this.refreshWrites(); } catch (error) { this.emit({ error: getErrorMessage(error) }); }
      const existing = this.getNotes();
      const result = overlayWrites(notes.map(note => {
        const cached = existing.find(old => old.id === note.id);
        return cached && (cached.revision ?? 0) > (note.revision ?? 0) ? cached : note;
      }), writes, this.scope);
      this.emit({ error: null });
      // Ein Lauf, der während der Abfrage freigegeben wurde, schreibt keine
      // Offline-Kopie mehr für eine beendete Sitzung.
      await this.cache.persist(result, getErrorMessage);
      return result;
    } catch (error) {
      if (signal?.aborted) throw error;
      if (!isNetworkError(error)) {
        // Ein abgelaufenes JWT oder die generische Mandanten-Ablehnung der
        // Liste belegt keinen dauerhaften Verlust des Arbeitsbereichs. Nur eine
        // ausdrückliche Arbeitsbereichs-Ablehnung verwirft alle Editor-Entwürfe;
        // sonst bleibt der Entwurf stehen (eine leere Seite oder ein Netzfehler
        // genügt ohnehin nie).
        if (isConfirmedWorkspaceLoss(getErrorMessage(error))) {
          removeEditDrafts(this.scope.userId, this.scope.tenantId);
        }
        this.setNotes([]);
        await this.cache.removeSnapshot().catch(() => {});
        throw error;
      }
      const cached = await this.cache.readSnapshot();
      this.emit({ error: "Verbindung unterbrochen. Angezeigt werden lokal gespeicherte Notizen." });
      return overlayWrites(cached ?? [], await this.refreshWrites(), this.scope);
    }
  }
  /**
   * Lädt die nächste Seite hinter dem Cursor der letzten Zeile. Anheften kann
   * Zeilen über die Seitengrenze schieben – der Cursor bleibt trotzdem stabil,
   * weil er an den Werten hängt, nicht am Offset.
   */
  async loadMore() {
    if (this.disposed) return 0;
    if (!navigator.onLine) {
      this.emit({ error: "Weitere Notizen brauchen eine Verbindung." });
      return 0;
    }
    if (this.state.loadingMore) return 0;
    this.emit({ loadingMore: true });
    try {
      // Hinter einem laufenden Neuladen wartet dieser Lauf: erst danach
      // stehen Cursor, Seitenzahl und Cache auf demselben Stand.
      return await this.pagination.runExclusive(async () => {
        // Ein zwischenzeitliches Neuladen kann das Ende bereits erreicht haben.
        const page = await this.pagination.advance(cursor => fetchNotesPage(this.scope.tenantId, { limit: NOTE_PAGE_SIZE, cursor }));
        if (!page) return 0;
        const writes = await this.refreshWrites().catch(() => this.state.writes);
        let added = 0;
        this.setNotes(old => {
          const merged = appendNotePage(old, overlayWrites(page.notes, writes, this.scope));
          added = merged.length - old.length;
          return merged;
        });
        await this.persist();
        this.emit({ hasMore: this.pagination.hasMore, error: null });
        return added;
      });
    } catch (error) {
      this.emit({ error: `Weitere Notizen nicht geladen: ${getErrorMessage(error)}` });
      return 0;
    } finally {
      this.emit({ loadingMore: false });
    }
  }
  /**
   * Serverseitige Volltextsuche über alle berechtigt sichtbaren Notizen
   * (Auftrag 23 / FG-1), seitenweise über den Suchcursor. Wartende
   * Schreibvorgänge werden über die Treffer gelegt; lokal angelegte oder
   * geänderte Notizen, die der Server noch nicht kennt, ergänzt die erste Seite.
   * Ohne Verbindung – und als Rückfall bei einem Netzfehler – durchsucht sie den
   * lokal gespeicherten Bestand samt Ausgangskorb.
   */
  async search(query: string, cursor: NoteSearchCursor | null = null, signal?: AbortSignal): Promise<NoteSearchPage> {
    const empty: NoteSearchPage = { notes: [], nextCursor: null, total: 0 };
    const trimmed = query.trim();
    if (this.disposed || !trimmed) return empty;
    const writes = await this.refreshWrites().catch(() => this.state.writes);
    let localSource = this.getNotes();
    if (localSource.length === 0) {
      localSource = (await this.cache.readSnapshot().catch(() => null)) ?? [];
    }
    const localMatches = overlayWrites(localSource, writes, this.scope)
      .filter(note => noteMatchesSearch(note, trimmed));
    if (!navigator.onLine) {
      return { notes: localMatches, nextCursor: null, total: localMatches.length };
    }
    try {
      const page = await searchNotes(this.scope.tenantId, trimmed, { limit: NOTE_SEARCH_PAGE_SIZE, cursor }, signal);
      // overlayWrites fügt wartende Anlagen hinzu; auf einer Suchseite gehören
      // aber nur die vom Server gelieferten Zeilen (mit lokalen Änderungen).
      // Lokale Anlagen ergänzt ausschließlich die erste Seite.
      const serverIds = new Set(page.notes.map(note => note.id));
      const notes = overlayWrites(page.notes, writes, this.scope).filter(note => serverIds.has(note.id));
      // Lokale Treffer erscheinen nur auf der ersten Seite; sonst würde jede
      // weitere Seite dieselben ungesendeten Notizen erneut anfügen.
      const localOnly = cursor ? [] : localMatches.filter(note => !notes.some(hit => hit.id === note.id));
      return {
        notes: [...localOnly, ...notes],
        nextCursor: page.nextCursor,
        total: page.total + localOnly.length,
      };
    } catch (error) {
      if (signal?.aborted) throw error;
      if (!isNetworkError(error)) throw error;
      return { notes: localMatches, nextCursor: null, total: localMatches.length };
    }
  }
  async removeCachedNote(id: string) {
    this.setNotes(notes => notes.filter(note => note.id !== id));
    await this.persist();
  }
  /**
   * Entwertet den Editor-Entwurf einer Notiz. Aufrufer dürfen das nur nach
   * einer bestätigten Serversicht tun: Löschung, endgültiges Löschen oder ein
   * ausdrücklich verweigerter Zugriff. Eine bloß unvollständige Seite und ein
   * Offline-Stand sind keine Löschung.
   */
  forgetEditorDraft(noteId: string): number {
    return removeEditDraft(this.scope.userId, this.scope.tenantId, noteId);
  }
  /** Nach bestätigter endgültiger Löschung: Entwurf und Cache fallen weg. */
  async removeConfirmedDeletedNote(id: string) {
    this.forgetEditorDraft(id);
    await this.removeCachedNote(id);
  }
  /**
   * Lädt eine einzelne Notiz anhand ihrer ID, auch wenn sie auf keiner geladenen
   * Seite liegt (Deep-Link `?highlight=`, Audit QN-10). Fehlende Berechtigung,
   * fremder Mandant, Papierkorb und Archiv liefern `null`: die Lese-RPC gibt dann
   * keine Zeile zurück (oder weist den Mandanten mit 42501 ab). Eine lokal neuere
   * Fassung bleibt erhalten; wartende Schreibvorgänge werden überlagert.
   */
  async loadNote(noteId: string): Promise<QuickNote | null> {
    if (this.disposed || !navigator.onLine) return null;
    let notes: QuickNote[];
    try {
      notes = await fetchNotes(this.scope.tenantId, noteId);
    } catch (error) {
      const message = getErrorMessage(error);
      // Ein Sitzungsfehler belegt keinen Entzug dieser Notiz; der Entwurf
      // bleibt bis zur nächsten Anmeldung erhalten.
      if (isPermissionError(message) && !isSessionError(message)) this.forgetEditorDraft(noteId);
      throw error;
    }
    const server = notes.find(note => note.id === noteId);
    if (!server) return null;
    if (!localWritesAllowed()) return null;
    const cached = this.getNotes().find(note => note.id === noteId);
    if (cached && (cached.revision ?? 0) > (server.revision ?? 0)) return cached;
    const writes = await this.refreshWrites().catch(() => this.state.writes);
    const [note] = overlayWrites([server], writes, this.scope);
    this.setNotes(old => old.some(item => item.id === noteId)
      ? old.map(item => (item.id === noteId ? note : item))
      : [...old, note]);
    await this.persist();
    return note;
  }
  /** Liest den aktuellen Serverstand, ohne die lokale Fassung zu übernehmen. */
  async serverSnapshot(id: string): Promise<QuickNote | null> {
    if (!navigator.onLine) throw new Error("Für den Vergleich wird eine Verbindung benötigt");
    const notes = await fetchNotes(this.scope.tenantId, id);
    return notes.find(note => note.id === id) ?? null;
  }
  /**
   * Setzt die eingebettete Sitzung einer Notiz lokal, direkt nach einem
   * bestätigten Verknüpfungs-Patch. Der Server liefert `meetings` erst mit der
   * nächsten Listenabfrage; bis dahin zeigt der Karten-Badge Titel und Datum aus
   * der Auswahl, ohne auf den Sync zu warten – auch offline. `null` entfernt die
   * eingebettete Sitzung wieder.
   */
  async setMeetingPreview(
    noteId: string,
    meeting: { title: string; meeting_date: string; status?: string | null } | null,
  ) {
    if (this.disposed) return;
    this.setNotes(old => old.map(note => note.id === noteId
      ? { ...note, meetings: meeting ? { title: meeting.title, meeting_date: meeting.meeting_date, status: meeting.status ?? null } : null }
      : note));
    await this.persist();
  }
  async refreshNote(id: string) {
    if (!navigator.onLine) return;
    const notes = await fetchNotes(this.scope.tenantId, id);
    const writes = await this.refreshWrites().catch(() => this.state.writes);
    this.setNotes(old => overlayWrites([...old.filter(n => n.id !== id), ...notes.map(note => {
      const cached = old.find(item => item.id === id);
      return cached && (cached.revision ?? 0) > (note.revision ?? 0) ? cached : note;
    })], writes, this.scope));
    await this.persist();
  }
  async queue(input: { note?: QuickNote; title?: string | null; content?: string; color?: string | null; isPinned?: boolean; patch?: NotePatch }) {
    // Eine laufende Abmeldung sperrt lokale Schreiber; eine freigegebene Instanz
    // gehört zu einer beendeten Sitzung. Beides darf den Ausgangskorb nicht mehr
    // füllen, der Aufrufer behält seinen Entwurf.
    if (!localWritesAllowed()) throw new LocalWritesLockedError();
    if (this.disposed) throw new Error("Die Sitzung ist beendet – die Notiz wurde nicht gespeichert.");
    if (input.note?.tenant_id && input.note.tenant_id !== this.scope.tenantId) throw new Error("Notiz gehört zu einem anderen Arbeitsbereich");
    if (input.patch && !input.note) throw new Error("Notiz nicht gefunden");
    if (input.patch === undefined) {
      // Eine Neuanlage braucht sichtbaren Text: Die Oberfläche ist nicht die
      // einzige Verteidigung gegen eine leere Notiz im Ausgangskorb.
      if (!input.note) {
        const emptyError = newNoteEmptyError(input.title, input.content);
        if (emptyError) throw new Error(emptyError);
      }
      // Dieselbe Grenze wie die CHECK-Constraint, aber als verständliche Meldung
      // bevor der Text im lokalen Ausgangskorb landet.
      const lengthError = noteLengthError(input.title ?? null, input.content ?? "");
      if (lengthError) throw new Error(lengthError);
    }
    await this.client.cancelQueries({ queryKey: this.key });
    const noteId = input.note?.id ?? crypto.randomUUID();
    const baseRevision = this.cache.resolveBase(noteId, input.note?.revision);
    const write = buildQueuedWrite({
      input: { ...input, patch: input.patch as Record<string, unknown> | undefined },
      noteId,
      scopeId: this.scopeId,
      operationId: crypto.randomUUID(),
      baseRevision,
      createdAt: new Date().toISOString(),
    });
    // Vorgängerbestimmung und Einreihen laufen in einem IndexedDB-Vorgang, damit
    // zwei Tabs nicht denselben Vorgänger wählen und die Kette verzweigen. Der
    // Commit muss bestätigt sein, bevor der Aufrufer seinen Entwurf löschen darf.
    await noteStorage.enqueue(write);
    const pending = await this.refreshWrites();
    this.setNotes(old => overlayWrites(old, pending, this.scope));
    await this.persist();
    this.announce();
    void this.sync();
    return { id: noteId };
  }
  sync = (signal?: AbortSignal) => {
    if (this.disposed) return Promise.resolve();
    if (this.running) {
      // Ein bereits laufender Durchlauf übernimmt den Abbruch des neuen Aufrufs.
      linkAbort(signal, () => this.syncController?.abort(signal?.reason));
      return this.running;
    }
    const controller = new AbortController();
    this.syncController = controller;
    // Ein Sitzungsende bricht auch einen regulären Hintergrundlauf ab.
    const untrack = trackLocalSync(controller);
    const unlink = linkAbort(signal, () => controller.abort(signal?.reason));
    const abortSignal = controller.signal;
    const work = async () => {
      if (!navigator.onLine) {
        // Auch ohne Verbindung den lokalen Stau erfassen; der Zeitgeber läuft weiter.
        // Kein zusätzliches Await: Der Offline-Lauf muss sofort enden, damit ein
        // direkt folgender Online-Lauf nicht auf ihm wartet (bestehende Tests).
        this.telemetry.reportStalled(this.state.writes, false);
        this.emit({ online: false });
        return;
      }
      this.emit({ syncing: true, online: true });
      // Erst nach einer bestätigten Serveränderung werden die Zähler neu geholt.
      let acknowledged = 0;
      try {
        let progress = true;
        while (progress && navigator.onLine) {
          // Vor jedem Durchlauf: Abgebrochen, gesperrt oder anderes Konto?
          if (!syncWriteAllowedNow(this.scope.userId, abortSignal)) return;
          progress = false;
          const writes = await this.refreshWrites();
          for (const write of writes) {
            if (!syncWriteAllowedNow(this.scope.userId, abortSignal)) return;
            if (!isWriteSendable(write, writes)) continue;
            try {
              // Ein freigegebener Metadatenvorgang kann ohne Basisstand in der Outbox
              // liegen (verworfener Vorgänger, Altbestand): einmal den Serverstand holen.
              if (write.kind === "patch" && write.baseRevision === undefined) {
                if (await this.rebasePatch(write, abortSignal)) { progress = true; continue; }
                throw new Error("Serverstand der Notiz nicht erreichbar – erneut versuchen lädt ihn neu.");
              }
              const saved = await sendWrite(this.scope, write, abortSignal);
              // Die Antwort eines abgebrochenen Laufs darf nichts mehr schreiben.
              if (!syncWriteAllowedNow(this.scope.userId, abortSignal)) return;
              await noteStorage.completeWrite(write, saved.revision ?? 0);
              // Erst die Serverquittung macht den Papierkorb-Zustand wahr; die
              // lokal eingereihte Löschung allein darf keinen Entwurf entwerten.
              if (write.kind === "patch" && write.patch?.deleted_at) this.forgetEditorDraft(write.noteId);
              acknowledged += 1;
              if (write.baseRevision !== undefined && saved.revision !== undefined && saved.revision !== write.baseRevision) {
                this.cache.recordRevision(write.noteId, write.baseRevision, saved.revision);
              }
              if (!syncWriteAllowedNow(this.scope.userId, abortSignal)) return;
              const pending = await this.refreshWrites();
              this.setNotes(old => overlayWrites([
                ...old.filter(n => n.id !== saved.id),
                { ...old.find(n => n.id === saved.id), ...saved, sync_status: undefined, sync_error: undefined },
              ], pending, this.scope));
              await this.persist();
              progress = true;
              this.emit({ error: null });
              this.announce();
            } catch (error) {
              // Ein Abbruch (Zeitlimit oder Sitzungsende) beendet den Lauf, statt
              // die Änderung als Fehler zu markieren oder zu wiederholen.
              if (abortSignal.aborted || !syncWriteAllowedNow(this.scope.userId, abortSignal)) return;
              if (isNetworkError(error)) { this.emit({ error: "Synchronisierung wartet auf eine Verbindung" }); return; }
              const message = getErrorMessage(error);
              // Eine erschöpfte Serverquote ist vorübergehend: Der Vorgang bleibt
              // wartend, wird nicht als Fehler gespeichert und beim nächsten
              // Abgleich (Zeitgeber oder Verbindungsaufbau) erneut übertragen.
              if (isQuotaError(message)) { this.emit({ error: message }); return; }
              const failure = classifyWriteFailure(write, message);
              // Metadaten sind feldweise und unabhängig vom Text: einen fremden
              // Stand einmalig übernehmen und dieselbe Änderung erneut setzen.
              // Ein Metadatenkonflikt danach bleibt als wiederholbarer Fehler
              // stehen, damit „Erneut versuchen“ den aktuellen Stand übernimmt.
              if (failure.rebase && await this.rebasePatch(write, abortSignal)) {
                progress = true;
                continue;
              }
              const failed: NoteWrite = { ...write, status: failure.status, error: failure.message };
              await noteStorage.putWrite(failed);
              const pending = await this.refreshWrites();
              this.setNotes(old => overlayWrites(old, pending, this.scope));
              // Ein ausdrücklich verweigerter Zugriff entwertet den Editor-Entwurf
              // dieser Notiz. Netzfehler kehren oben zurück und löschen nichts.
              if (classifyNoteWriteError(failed).code === "permission" && !isSessionError(failed.error ?? "")) {
                this.forgetEditorDraft(write.noteId);
              }
              // Nur technische Metadaten; der rohe Fehlertext bleibt in der lokalen Anzeige.
              this.telemetry.reportFailure(failed, pending, navigator.onLine);
              this.emit({ error: failure.message });
            }
          }
        }
      } catch (error) { this.emit({ error: `Lokale Warteschlange nicht verfügbar: ${getErrorMessage(error)}` }); }
      finally {
        // Erst die übertragene Änderung macht den Serverzähler aktuell; wartende
        // Vorgänge gleicht die Oberfläche lokal aus (Audit QN-18).
        if (acknowledged > 0) this.invalidateCounts();
        this.emit({ syncing: false });
        this.telemetry.reportStalled(this.state.writes, navigator.onLine);
      }
    };
    // Web Locks serialize tabs. The operation receipt also makes transport retries
    // safe on browsers without Web Locks and after a crash during acknowledgement.
    this.running = (navigator.locks ? navigator.locks.request(`quick-notes:${this.scopeId}`, work).then(() => undefined) : work())
      .finally(() => { this.running = null; this.syncController = null; unlink(); untrack(); });
    return this.running;
  };
  /** Hebt einen Metadatenvorgang auf den aktuellen Serverstand; `false`, wenn keiner erreichbar ist. */
  private async rebasePatch(write: NoteWrite, signal?: AbortSignal): Promise<boolean> {
    // Der Rebase gehört zum laufenden Lauf: Abmeldung, Zeitlimit oder ein
    // anderes Konto beenden ihn, bevor er liest oder schreibt.
    assertSyncWriteAllowed(this.scope.userId, signal);
    // Das Signal reicht bis in die Supabase-Anfrage; ein hängender Aufruf wird
    // abgebrochen, statt nur das Warten des Flush zu beenden.
    const fresh = await fetchNotes(this.scope.tenantId, write.noteId, signal).catch(() => null);
    // Nach dem Netzzugriff erneut prüfen: Die Antwort eines abgebrochenen Laufs
    // darf weder Ausgangskorb noch Cache oder Offline-Kopie verändern.
    assertSyncWriteAllowed(this.scope.userId, signal);
    const latest = fresh?.find(note => note.id === write.noteId);
    if (latest?.revision === undefined || latest.revision === write.baseRevision) return false;
    await noteStorage.putWrite({ ...write, baseRevision: latest.revision, rebased: true });
    // Der Vorgang ist durabel gehoben; nach dem Sitzungsende wird nichts mehr
    // nachgezogen (kein Cache, keine Offline-Kopie).
    if (!syncWriteAllowedNow(this.scope.userId, signal)) return true;
    this.setNotes(old => [...old.filter(note => note.id !== write.noteId), latest]);
    await this.persist();
    return true;
  }
  async retry(write: NoteWrite) {
    // Textkonflikte brauchen eine Entscheidung über den Text; Metadaten sind wiederholbar.
    if (!canRetryWrite(write, this.scopeId)) return;
    // Ein erneuter Versuch darf den Serverstand wieder frisch einlesen.
    await noteStorage.putWrite({ ...write, status: "pending", error: undefined, rebased: false });
    await this.refreshWrites();
    await this.sync();
  }
  /** Verwirft eine fehlgeschlagene Metadatenänderung, ohne den Serverstand zu ändern. */
  async discard(write: NoteWrite) {
    if (write.scope !== this.scopeId) return;
    await noteStorage.deleteWrite(write.id);
    await this.refreshWrites();
    if (navigator.onLine) await this.refreshNote(write.noteId).catch(() => {});
    // Freigegebene Nachfolger sollen nicht bis zum nächsten Zeitgeber warten.
    void this.sync();
  }
  async rescue(write: NoteWrite) {
    if (write.scope !== this.scopeId) return;
    // Metadaten haben keinen eigenen Text: Eine Kopie würde die Notiz
    // duplizieren, statt den Konflikt zu lösen.
    if (write.kind === "patch") throw new Error("Metadatenänderungen werden nicht als neue Notiz gesichert.");
    // Kopie anlegen und die gescheiterte Kette entfernen laufen in einem
    // IndexedDB-Vorgang: Ein anderer Tab kann weder eine Waise hinterlassen noch
    // einen gerade ergänzten Text verlieren.
    await noteStorage.rescueInto({
      id: crypto.randomUUID(), scope: this.scopeId, noteId: crypto.randomUUID(), kind: "create",
      title: write.title, content: write.content, color: write.color,
      createdAt: new Date().toISOString(), status: "pending",
    }, write.noteId);
    const pending = await this.refreshWrites();
    this.setNotes(old => overlayWrites(old, pending, this.scope));
    await this.persist();
    this.announce();
    if (navigator.onLine) await this.refreshNote(write.noteId);
    else await this.removeCachedNote(write.noteId);
    void this.sync();
  }
  toggleChecklist(noteId: string, index: number) {
    const previous = this.checklistQueue.get(noteId) ?? Promise.resolve();
    const next = previous.catch(() => {}).then(async () => {
      const note = this.getNotes().find(item => item.id === noteId);
      if (!note) throw new Error("Notiz nicht gefunden");
      return this.queue({ note, title: note.title, content: toggleChecklistItem(note.content, index) });
    });
    this.checklistQueue.set(noteId, next);
    void next.finally(() => { if (this.checklistQueue.get(noteId) === next) this.checklistQueue.delete(noteId); }).catch(() => {});
    return next;
  }
  /**
   * Ändert Metadaten einer Notiz. `known` reicht eine Notiz herein, die nicht in
   * der geladenen Seite liegt (Archiv, Papierkorb): Sie wandert in denselben
   * Ausgangskorb und trägt ihre Revision als Basisstand.
   */
  patch(noteId: string, patch: NotePatch, known?: QuickNote) {
    const previous = this.patchQueue.get(noteId) ?? Promise.resolve();
    const next = previous.catch(() => {}).then(async () => {
      // Metadaten wandern wie Text in die lokale Warteschlange und werden danach
      // übertragen. Damit funktionieren Priorität, Farbe, Wiedervorlage,
      // Anheften und Archivieren auch ohne Verbindung.
      await this.client.cancelQueries({ queryKey: this.key });
      let before = this.getNotes().find(note => note.id === noteId) ?? known;
      if (!before) {
        // Archivieren blendet die Notiz aus der Liste aus. Ein direktes
        // „Rückgängig“ kennt nur die ID und holt den letzten Stand zurück.
        const known = this.cache.known(noteId);
        if (known && (patch.is_archived === false || patch.deleted_at === null)) {
          this.setNotes(old => [...old.filter(note => note.id !== noteId), known]);
          before = known;
        }
      }
      if (!before) throw new Error("Notiz nicht gefunden");
      this.cache.remember(before);
      await this.queue({ note: before, patch });
      // Anheften, Wiedervorlage und Archivieren verschieben die Zähler sofort.
      this.invalidateCounts();
      return before;
    });
    this.patchQueue.set(noteId, next);
    void next.finally(() => { if (this.patchQueue.get(noteId) === next) this.patchQueue.delete(noteId); }).catch(() => {});
    return next;
  }
  private announce() {
    window.dispatchEvent(new CustomEvent("quick-notes-local-change", { detail: this.scopeId }));
    this.broadcast?.postMessage(this.scopeId);
  }
  /**
   * Filterzähler nach einer Serveränderung gezielt neu holen (Audit QN-18). Die
   * Zähler umfassen alle sichtbaren Notizen, nicht nur die geladene Seite; ohne
   * diesen Anstoß blieben sie bis zum Ablauf der staleTime stehen. Offline wird
   * nichts angefordert – dort gilt der lokale Ausgleich wartender Vorgänge.
   */
  private invalidateCounts() {
    if (!navigator.onLine) return;
    void this.client.invalidateQueries({ queryKey: noteCountsKey(this.scope), exact: true });
  }
  acquire() {
    if (this.disposed) return () => {};
    if (++this.refs === 1) this.start();
    return () => { if (--this.refs === 0) { this.stop?.(); this.stop = undefined; } };
  }
  private start() {
    const online = () => {
      this.emit({ online: navigator.onLine });
      void this.sync();
      void this.client.invalidateQueries({ queryKey: this.key });
      // Eine Suche, die offline lokal beantwortet wurde, wird beim Wiederverbinden
      // gegen den Server wiederholt (Präfix-Schlüssel unter dem Listen-Key).
      void this.client.invalidateQueries({ queryKey: [...this.key, "search"] });
    };
    const local = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== this.scopeId) return;
      void this.refreshWrites().then(writes => this.setNotes(old => overlayWrites(old, writes, this.scope))).catch(error => this.emit({ error: getErrorMessage(error) }));
    };
    window.addEventListener("online", online);
    window.addEventListener("offline", online);
    window.addEventListener("quick-notes-local-change", local);
    if (typeof BroadcastChannel !== "undefined") {
      this.broadcast = new BroadcastChannel(`quick-notes:${this.scopeId}`);
      this.broadcast.onmessage = () => { void this.client.invalidateQueries({ queryKey: this.key, exact: true }); void this.sync(); };
    }
    const channel = supabase.channel(`quick-notes:${this.scopeId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "quick_notes", filter: `tenant_id=eq.${this.scope.tenantId}` }, payload => {
        const record = payload.eventType === "DELETE" ? payload.old : payload.new;
        if (typeof record.id === "string") {
          // Ein bestätigtes `deleted_at` aus einem anderen Tab/Gerät entwertet
          // den Editor-Entwurf; eine bloß unvollständige Liste tut das nicht.
          if (payload.eventType === "UPDATE" && record.deleted_at) this.forgetEditorDraft(record.id);
          void this.refreshNote(record.id).catch(error => this.emit({ error: getErrorMessage(error) }));
        }
        this.invalidateCounts();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "quick_note_shares", filter: `tenant_id=eq.${this.scope.tenantId}` }, () => { void this.client.invalidateQueries({ queryKey: this.key }); })
      .on("postgres_changes", { event: "*", schema: "public", table: "quick_note_global_shares", filter: `tenant_id=eq.${this.scope.tenantId}` }, () => { void this.client.invalidateQueries({ queryKey: this.key }); })
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "quick_note_shares" }, () => { void this.client.invalidateQueries({ queryKey: this.key }); })
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "quick_note_global_shares" }, () => { void this.client.invalidateQueries({ queryKey: this.key }); })
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "quick_notes" }, payload => {
        if (typeof payload.old.id === "string") {
          void this.removeConfirmedDeletedNote(payload.old.id).catch(error => this.emit({ error: getErrorMessage(error) }));
        }
        this.invalidateCounts();
      })
      .subscribe(status => {
        if (status !== "SUBSCRIBED") return;
        // Das erste Abonnieren begleitet den initialen Ladevorgang; ein
        // zusätzliches Invalidieren würde eine bereits geladene erste Seite
        // doppelt holen. Ohne Erfolg (Fehler oder noch kein Lauf) bleibt der
        // Anstoß erhalten; nach einem Reconnect wird immer nachgezogen.
        if (!this.subscribedOnce) {
          this.subscribedOnce = true;
          if (this.client.getQueryState(this.key)?.status === "success") return;
        }
        void this.client.invalidateQueries({ queryKey: this.key }, { cancelRefetch: false });
      });
    const retryTimer = window.setInterval(() => { void this.sync(); }, 30_000);
    void this.sync();
    this.stop = () => {
      window.removeEventListener("online", online); window.removeEventListener("offline", online);
      window.removeEventListener("quick-notes-local-change", local);
      this.subscribedOnce = false;
      window.clearInterval(retryTimer); this.broadcast?.close(); this.broadcast = undefined; void supabase.removeChannel(channel);
    };
  }
}
const repositories = new WeakMap<QueryClient, Map<string, QuickNotesRepository>>();

function register(client: QueryClient, scope: NoteScope): QuickNotesRepository {
  let scopes = repositories.get(client);
  if (!scopes) { scopes = new Map(); repositories.set(client, scopes); }
  const key = scopeKey(scope);
  // Auch freigegebene Instanzen zuerst aufräumen: Sie liefern keinen Cache mehr.
  const existing = scopes.get(key);
  if (existing && !existing.isDisposed()) return existing;
  scopes.delete(key);
  // Begrenzung der Registry: Inaktive Arbeitsbereiche zuerst freigeben, damit
  // lange Sitzungen mit vielen Konten/Arbeitsbereichen nicht anwachsen.
  while (scopes.size >= MAX_SCOPE_REPOSITORIES) {
    const idle = [...scopes.entries()].find(([, repository]) => repository.isIdle());
    if (!idle) break;
    scopes.delete(idle[0]);
    idle[1].dispose();
  }
  const repository = new QuickNotesRepository(scope, client);
  repository.setDisposeHandler(() => { if (scopes.get(key) === repository) scopes.delete(key); });
  scopes.set(key, repository);
  return repository;
}

export function getNotesRepository(client: QueryClient, scope: NoteScope) {
  return register(client, scope);
}

/**
 * Gibt alle Instanzen frei, die nicht zum aktiven Arbeitsbereich gehören
 * (Abmeldung, Mandantenwechsel). Ausstehende Offline-Vorgänge liegen im
 * lokalen Ausgangskorb und bleiben erhalten.
 */
export function releaseNotesRepositories(client: QueryClient, active: NoteScope | null): number {
  const scopes = repositories.get(client);
  if (!scopes) return 0;
  const keep = active ? scopeKey(active) : null;
  let released = 0;
  for (const [key, repository] of [...scopes]) {
    if (key === keep) continue;
    scopes.delete(key);
    repository.dispose();
    released += 1;
  }
  return released;
}
