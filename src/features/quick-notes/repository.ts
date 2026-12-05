import { toggleChecklistItem } from "./checklists";
import { QueryClient } from "@tanstack/react-query";
import type { Database } from "@/integrations/supabase/types";
import { supabase } from "@/integrations/supabase/client";
import { getErrorMessage } from "@/utils/errorHandler";
import { fetchNotes, fetchNotesPage, isNetworkError, parseNote, sendWrite } from "./api";
import { NOTE_PAGE_SIZE, appendNotePage, type NoteCursor } from "./pagination";
import { noteStorage, scopeKey, type NoteScope, type NoteWrite } from "./storage";
import { overlayWrites } from "./overlay";
import { noteLengthError } from "./limits";
import { syncWriteAllowedNow, trackLocalSync } from "@/features/privacy/syncSessionState";
import { localWritesAllowed } from "@/features/privacy/localWriteLock";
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
  // Geladene Seiten und Cursor der letzten Zeile; ein Neuladen holt genau so
  // viele Seiten wie zuvor, damit „Mehr laden“ bei Fensterfokus nicht springt.
  private pages = 1;
  private cursor: NoteCursor | null = null;
  private loadingMore = false;
  private running: Promise<void> | null = null;
  private syncController: AbortController | null = null;
  private refs = 0;
  private stop?: () => void;
  private broadcast?: BroadcastChannel;
  private ownRevisions = new Map<string, Map<number, number>>();
  // Letzter bekannter Stand je Notiz: erlaubt „Archivieren rückgängig“ und
  // Metadatenänderungen, nachdem die Notiz aus der Liste verschwunden ist.
  private knownNotes = new Map<string, QuickNote>();
  private checklistQueue = new Map<string, Promise<unknown>>();
  private patchQueue = new Map<string, Promise<unknown>>();
  constructor(readonly scope: NoteScope, private client: QueryClient) {
    this.key = notesKey(scope);
    this.scopeId = scopeKey(scope);
  }
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  getSnapshot = () => this.state;
  private emit(patch: Partial<SyncState>) {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) listener();
  }
  getNotes = () => this.client.getQueryData<QuickNote[]>(this.key) ?? [];
  setNotes = (update: QuickNote[] | ((notes: QuickNote[]) => QuickNote[])) => {
    // Nach der Abmeldung darf kein nachlaufender Lauf den geleerten Cache füllen.
    if (!localWritesAllowed()) return;
    this.client.setQueryData<QuickNote[]>(this.key, old => {
      for (const note of old ?? []) this.knownNotes.set(note.id, note);
      const next = typeof update === "function" ? update(old ?? []) : update;
      for (const note of next) this.knownNotes.set(note.id, note);
      return next;
    });
  };
  private async persist() {
    // Eine laufende Abmeldung löscht die Kopie; sie darf nicht neu entstehen.
    if (!localWritesAllowed()) return;
    try { await noteStorage.writeSnapshot(this.scopeId, this.getNotes()); }
    catch (error) { this.emit({ error: `Notiz-Cache nicht verfügbar: ${getErrorMessage(error)}` }); }
  }
  private async refreshWrites() {
    const writes = await noteStorage.writes(this.scopeId);
    this.emit({ writes });
    return writes;
  }
  async read(signal?: AbortSignal) {
    if (!navigator.onLine) {
      const cached = await noteStorage.readSnapshot(this.scopeId);
      const writes = await this.refreshWrites();
      return overlayWrites(cached ?? [], writes, this.scope);
    }
    try {
      const notes = await this.readPages(signal);
      let writes: NoteWrite[] = [];
      try { writes = await this.refreshWrites(); } catch (error) { this.emit({ error: getErrorMessage(error) }); }
      const existing = this.getNotes();
      const result = overlayWrites(notes.map(note => {
        const cached = existing.find(old => old.id === note.id);
        return cached && (cached.revision ?? 0) > (note.revision ?? 0) ? cached : note;
      }), writes, this.scope);
      this.emit({ error: null });
      await noteStorage.writeSnapshot(this.scopeId, result).catch(error => this.emit({ error: getErrorMessage(error) }));
      return result;
    } catch (error) {
      if (signal?.aborted) throw error;
      if (!isNetworkError(error)) {
        this.setNotes([]);
        await noteStorage.removeSnapshot(this.scopeId).catch(() => {});
        throw error;
      }
      const cached = await noteStorage.readSnapshot(this.scopeId);
      this.emit({ error: "Verbindung unterbrochen. Angezeigt werden lokal gespeicherte Notizen." });
      return overlayWrites(cached ?? [], await this.refreshWrites(), this.scope);
    }
  }
  /** Holt so viele Seiten, wie zuvor geladen waren; die erste Seite immer. */
  private async readPages(signal?: AbortSignal) {
    const target = Math.max(1, this.pages);
    let notes: QuickNote[] = [];
    let cursor: NoteCursor | null = null;
    let fetched = 0;
    let hasMore: boolean;
    do {
      const page = await fetchNotesPage(this.scope.tenantId, { limit: NOTE_PAGE_SIZE, cursor }, signal);
      notes = appendNotePage(notes, page.notes);
      cursor = page.nextCursor;
      hasMore = Boolean(cursor);
      fetched += 1;
    } while (hasMore && fetched < target);
    this.pages = Math.max(1, fetched);
    this.cursor = cursor;
    this.emit({ hasMore });
    return notes;
  }
  /**
   * Lädt die nächste Seite hinter dem Cursor der letzten Zeile. Anheften kann
   * Zeilen über die Seitengrenze schieben – der Cursor bleibt trotzdem stabil,
   * weil er an den Werten hängt, nicht am Offset.
   */
  async loadMore() {
    if (!navigator.onLine) {
      this.emit({ error: "Weitere Notizen brauchen eine Verbindung." });
      return 0;
    }
    if (this.loadingMore || !this.state.hasMore) return 0;
    this.loadingMore = true;
    this.emit({ loadingMore: true });
    try {
      const page = await fetchNotesPage(this.scope.tenantId, { limit: NOTE_PAGE_SIZE, cursor: this.cursor });
      this.cursor = page.nextCursor;
      this.pages += 1;
      const writes = await this.refreshWrites().catch(() => this.state.writes);
      let added = 0;
      this.setNotes(old => {
        const merged = appendNotePage(old, overlayWrites(page.notes, writes, this.scope));
        added = merged.length - old.length;
        return merged;
      });
      await this.persist();
      this.emit({ hasMore: Boolean(this.cursor), error: null });
      return added;
    } catch (error) {
      this.emit({ error: `Weitere Notizen nicht geladen: ${getErrorMessage(error)}` });
      return 0;
    } finally {
      this.loadingMore = false;
      this.emit({ loadingMore: false });
    }
  }
  async removeCachedNote(id: string) {
    this.setNotes(notes => notes.filter(note => note.id !== id));
    await this.persist();
  }
  /** Liest den aktuellen Serverstand, ohne die lokale Fassung zu übernehmen. */
  async serverSnapshot(id: string): Promise<QuickNote | null> {
    if (!navigator.onLine) throw new Error("Für den Vergleich wird eine Verbindung benötigt");
    const notes = await fetchNotes(this.scope.tenantId, id);
    return notes.find(note => note.id === id) ?? null;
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
    if (input.note?.tenant_id && input.note.tenant_id !== this.scope.tenantId) throw new Error("Notiz gehört zu einem anderen Arbeitsbereich");
    if (input.patch && !input.note) throw new Error("Notiz nicht gefunden");
    if (input.patch === undefined) {
      // Dieselbe Grenze wie die CHECK-Constraint, aber als verständliche Meldung
      // bevor der Text im lokalen Ausgangskorb landet.
      const lengthError = noteLengthError(input.title ?? null, input.content ?? "");
      if (lengthError) throw new Error(lengthError);
    }
    await this.client.cancelQueries({ queryKey: this.key });
    const writes = await this.refreshWrites();
    const noteId = input.note?.id ?? crypto.randomUUID();
    const predecessors = writes.filter(write => write.noteId === noteId);
    if (predecessors.some(write => write.status !== "pending")) throw new Error("Bitte zuerst den Synchronisierungskonflikt dieser Notiz lösen");
    const predecessor = predecessors[predecessors.length - 1];
    let baseRevision = input.note?.revision;
    const lineage = this.ownRevisions.get(noteId);
    const seenRevisions = new Set<number>();
    while (baseRevision !== undefined && lineage?.has(baseRevision) && !seenRevisions.has(baseRevision)) {
      seenRevisions.add(baseRevision); baseRevision = lineage.get(baseRevision);
    }
    const isPatch = input.patch !== undefined;
    const write: NoteWrite = {
      id: crypto.randomUUID(), scope: this.scopeId, noteId,
      kind: isPatch ? "patch" : input.note ? "edit" : "create",
      title: isPatch ? input.note?.title ?? null : input.title ?? null,
      content: isPatch ? input.note?.content ?? "" : input.content ?? "",
      ...(isPatch
        ? { patch: input.patch as Record<string, unknown> }
        : { color: input.color, isPinned: input.isPinned }),
      baseRevision: predecessor ? undefined : baseRevision,
      dependsOn: predecessor?.id, createdAt: new Date().toISOString(), status: "pending",
    };
    // IDB commit must succeed before the caller is allowed to clear its draft.
    await noteStorage.putWrite(write);
    const pending = await this.refreshWrites();
    this.setNotes(old => overlayWrites(old, pending, this.scope));
    await this.persist();
    this.announce();
    void this.sync();
    return { id: noteId };
  }
  sync = (signal?: AbortSignal) => {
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
      if (!navigator.onLine) { this.emit({ online: false }); return; }
      this.emit({ syncing: true, online: true });
      try {
        let progress = true;
        while (progress && navigator.onLine) {
          // Vor jedem Durchlauf: Abgebrochen, gesperrt oder anderes Konto?
          if (!syncWriteAllowedNow(this.scope.userId, abortSignal)) return;
          progress = false;
          const writes = await this.refreshWrites();
          for (const write of writes) {
            if (!syncWriteAllowedNow(this.scope.userId, abortSignal)) return;
            if (write.status !== "pending" || write.dependsOn || writes.some(other => other.noteId === write.noteId && other.status !== "pending")) continue;
            try {
              // Ein freigegebener Metadatenvorgang kann ohne Basisstand in der Outbox
              // liegen (verworfener Vorgänger, Altbestand): einmal den Serverstand holen.
              if (write.kind === "patch" && write.baseRevision === undefined) {
                if (await this.rebasePatch(write)) { progress = true; continue; }
                throw new Error("Serverstand der Notiz nicht erreichbar – erneut versuchen lädt ihn neu.");
              }
              const saved = await sendWrite(this.scope, write, abortSignal);
              // Die Antwort eines abgebrochenen Laufs darf nichts mehr schreiben.
              if (!syncWriteAllowedNow(this.scope.userId, abortSignal)) return;
              await noteStorage.completeWrite(write, saved.revision ?? 0);
              if (write.baseRevision !== undefined && saved.revision !== undefined && saved.revision !== write.baseRevision) {
                const lineage = this.ownRevisions.get(write.noteId) ?? new Map<number, number>();
                lineage.set(write.baseRevision, saved.revision);
                this.ownRevisions.set(write.noteId, lineage);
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
              const conflict = /NOTE_CONFLICT|inzwischen geändert/i.test(message);
              // Metadaten sind feldweise und unabhängig vom Text: einen fremden
              // Stand einmalig übernehmen und dieselbe Änderung erneut setzen,
              // statt den Nutzer mit einem Konflikt ohne Textentscheidung zu
              // blockieren. Textänderungen bleiben echte Konflikte.
              if (conflict && write.kind === "patch" && !write.rebased && await this.rebasePatch(write)) {
                progress = true;
                continue;
              }
              // Ein Metadatenkonflikt ist keine Textentscheidung: Er bleibt als
              // wiederholbarer Fehler stehen, damit „Erneut versuchen“ den aktuellen
              // Stand übernimmt und kein rescue eine zweite Notiz anlegt.
              const metadataConflict = conflict && write.kind === "patch";
              const failureMessage = metadataConflict
                ? "Die Eigenschaften wurden an anderer Stelle geändert. Erneut versuchen übernimmt den aktuellen Stand."
                : message;
              const failed: NoteWrite = {
                ...write,
                status: conflict && !metadataConflict ? "conflict" : "error",
                error: failureMessage,
              };
              await noteStorage.putWrite(failed);
              const pending = await this.refreshWrites();
              this.setNotes(old => overlayWrites(old, pending, this.scope));
              this.emit({ error: failureMessage });
            }
          }
        }
      } catch (error) { this.emit({ error: `Lokale Warteschlange nicht verfügbar: ${getErrorMessage(error)}` }); }
      finally { this.emit({ syncing: false }); }
    };
    // Web Locks serialize tabs. The operation receipt also makes transport retries
    // safe on browsers without Web Locks and after a crash during acknowledgement.
    this.running = (navigator.locks ? navigator.locks.request(`quick-notes:${this.scopeId}`, work).then(() => undefined) : work())
      .finally(() => { this.running = null; this.syncController = null; unlink(); untrack(); });
    return this.running;
  };
  /** Hebt einen Metadatenvorgang auf den aktuellen Serverstand; `false`, wenn keiner erreichbar ist. */
  private async rebasePatch(write: NoteWrite): Promise<boolean> {
    const fresh = await fetchNotes(this.scope.tenantId, write.noteId).catch(() => null);
    const latest = fresh?.find(note => note.id === write.noteId);
    if (latest?.revision === undefined || latest.revision === write.baseRevision) return false;
    await noteStorage.putWrite({ ...write, baseRevision: latest.revision, rebased: true });
    this.setNotes(old => [...old.filter(note => note.id !== write.noteId), latest]);
    await this.persist();
    return true;
  }
  async retry(write: NoteWrite) {
    // Textkonflikte brauchen eine Entscheidung über den Text; Metadaten sind wiederholbar.
    if (write.scope !== this.scopeId || (write.status === "conflict" && write.kind !== "patch")) return;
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
    const related = (await this.refreshWrites()).filter(item => item.noteId === write.noteId);
    const latest = related[related.length - 1] ?? write;
    await this.queue({ title: latest.title, content: latest.content, color: latest.color });
    // The recovered copy is durably queued before removing any failed edit.
    for (const item of related) await noteStorage.deleteWrite(item.id);
    await this.refreshWrites();
    if (navigator.onLine) await this.refreshNote(write.noteId);
    else await this.removeCachedNote(write.noteId);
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
  patch(noteId: string, patch: NotePatch) {
    const previous = this.patchQueue.get(noteId) ?? Promise.resolve();
    const next = previous.catch(() => {}).then(async () => {
      // Metadaten wandern wie Text in die lokale Warteschlange und werden danach
      // übertragen. Damit funktionieren Priorität, Farbe, Wiedervorlage,
      // Anheften und Archivieren auch ohne Verbindung.
      await this.client.cancelQueries({ queryKey: this.key });
      let before = this.getNotes().find(note => note.id === noteId);
      if (!before) {
        // Archivieren blendet die Notiz aus der Liste aus. Ein direktes
        // „Rückgängig“ kennt nur die ID und holt den letzten Stand zurück.
        const known = this.knownNotes.get(noteId);
        if (known && (patch.is_archived === false || patch.deleted_at === null)) {
          this.setNotes(old => [...old.filter(note => note.id !== noteId), known]);
          before = known;
        }
      }
      if (!before) throw new Error("Notiz nicht gefunden");
      this.knownNotes.set(before.id, before);
      await this.queue({ note: before, patch });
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
  acquire() {
    if (++this.refs === 1) this.start();
    return () => { if (--this.refs === 0) { this.stop?.(); this.stop = undefined; } };
  }
  private start() {
    const online = () => { this.emit({ online: navigator.onLine }); void this.sync(); void this.client.invalidateQueries({ queryKey: this.key }); };
    const local = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== this.scopeId) return;
      void this.refreshWrites().then(writes => this.setNotes(old => overlayWrites(old, writes, this.scope))).catch(error => this.emit({ error: getErrorMessage(error) }));
    };
    window.addEventListener("online", online);
    window.addEventListener("offline", online);
    window.addEventListener("quick-notes-local-change", local);
    if (typeof BroadcastChannel !== "undefined") {
      this.broadcast = new BroadcastChannel(`quick-notes:${this.scopeId}`);
      this.broadcast.onmessage = () => { void this.client.invalidateQueries({ queryKey: this.key }); void this.sync(); };
    }
    const channel = supabase.channel(`quick-notes:${this.scopeId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "quick_notes", filter: `tenant_id=eq.${this.scope.tenantId}` }, payload => {
        const record = payload.eventType === "DELETE" ? payload.old : payload.new;
        if (typeof record.id === "string") void this.refreshNote(record.id).catch(error => this.emit({ error: getErrorMessage(error) }));
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "quick_note_shares", filter: `tenant_id=eq.${this.scope.tenantId}` }, () => { void this.client.invalidateQueries({ queryKey: this.key }); })
      .on("postgres_changes", { event: "*", schema: "public", table: "quick_note_global_shares", filter: `tenant_id=eq.${this.scope.tenantId}` }, () => { void this.client.invalidateQueries({ queryKey: this.key }); })
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "quick_note_shares" }, () => { void this.client.invalidateQueries({ queryKey: this.key }); })
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "quick_note_global_shares" }, () => { void this.client.invalidateQueries({ queryKey: this.key }); })
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "quick_notes" }, payload => { if (typeof payload.old.id === "string") void this.removeCachedNote(payload.old.id); })
      .subscribe(status => { if (status === "SUBSCRIBED") void this.client.invalidateQueries({ queryKey: this.key }, { cancelRefetch: false }); });
    const retryTimer = window.setInterval(() => { void this.sync(); }, 30_000);
    void this.sync();
    this.stop = () => {
      window.removeEventListener("online", online); window.removeEventListener("offline", online);
      window.removeEventListener("quick-notes-local-change", local);
      window.clearInterval(retryTimer); this.broadcast?.close(); this.broadcast = undefined; void supabase.removeChannel(channel);
    };
  }
}
const repositories = new WeakMap<QueryClient, Map<string, QuickNotesRepository>>();
export function getNotesRepository(client: QueryClient, scope: NoteScope) {
  let scopes = repositories.get(client);
  if (!scopes) { scopes = new Map(); repositories.set(client, scopes); }
  let repository = scopes.get(scopeKey(scope));
  if (!repository) { repository = new QuickNotesRepository(scope, client); scopes.set(scopeKey(scope), repository); }
  return repository;
}
