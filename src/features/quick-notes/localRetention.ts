import type { QuickNote } from "./types";

/**
 * Aufbewahrungsregeln für lokal gespeicherte Notizinhalte.
 *
 * Die Regeln sind bewusst hier gebündelt, damit Ablauf, Bereinigung und
 * Selbsttest dieselben Grenzen prüfen. Sie ersetzen keine Verschlüsselung:
 * sie begrenzen nur, wie lange und für wen eine Kopie auf dem Gerät liegt.
 */

/** Offline-Kopie des Serverstands: nach 14 Tagen ist sie zu alt, um noch zu gelten. */
export const SNAPSHOT_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;
/** Ungespeicherte Editor-Entwürfe: nach 30 Tagen verworfen. */
export const DRAFT_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
export const DRAFT_KEY_PREFIX = "quick-note-draft:";

export type DraftRecord = {
  title: string;
  content: string;
  baseRevision?: number;
  /** Zeitpunkt der letzten Änderung; fehlt bei Beständen vor der Aufbewahrungsregel. */
  updatedAt?: number;
};

export type SnapshotEnvelope = { version: 1; storedAt: number; notes: QuickNote[] };
export type SnapshotRead = { notes: QuickNote[]; storedAt?: number };
export type PurgePlan = { snapshotScopes: string[]; outboxScopes: string[]; draftKeys: string[] };

/** Scope-Schlüssel sind immer `<userId>:<tenantId>`. */
export const belongsToUser = (scope: string, userId: string) => scope.startsWith(`${userId}:`);
export const draftStorageKey = (userId: string, tenantId: string, scope: string) =>
  `${DRAFT_KEY_PREFIX}${userId}:${tenantId}:${scope}`;
export const draftKeyBelongsToUser = (key: string, userId: string) =>
  key.startsWith(`${DRAFT_KEY_PREFIX}${userId}:`);

/** Einträge ohne Zeitstempel gelten als frisch; sie altern ab der ersten Lesung. */
export function isRetentionExpired(storedAt: number | undefined, maxAgeMs: number, now = Date.now()): boolean {
  if (typeof storedAt !== "number" || !Number.isFinite(storedAt)) return false;
  return now - storedAt > maxAgeMs;
}

export function parseDraft(value: unknown): DraftRecord | null {
  if (!value || typeof value !== "object") return null;
  const candidate = value as Partial<DraftRecord>;
  if (typeof candidate.title !== "string" || typeof candidate.content !== "string") return null;
  return {
    title: candidate.title,
    content: candidate.content,
    baseRevision: typeof candidate.baseRevision === "number" ? candidate.baseRevision : undefined,
    updatedAt: typeof candidate.updatedAt === "number" && Number.isFinite(candidate.updatedAt) ? candidate.updatedAt : undefined,
  };
}

export function createSnapshot(notes: QuickNote[], now = Date.now()): SnapshotEnvelope {
  return { version: 1, storedAt: now, notes };
}

/** Liest auch den Altbestand (nackte Notizliste ohne Zeitstempel). */
export function parseSnapshot(value: unknown): SnapshotRead | null {
  if (Array.isArray(value)) return { notes: value as QuickNote[] };
  if (!value || typeof value !== "object") return null;
  const candidate = value as { notes?: unknown; storedAt?: unknown };
  if (!Array.isArray(candidate.notes)) return null;
  return {
    notes: candidate.notes as QuickNote[],
    storedAt: typeof candidate.storedAt === "number" && Number.isFinite(candidate.storedAt) ? candidate.storedAt : undefined,
  };
}

/**
 * Plant die vollständige lokale Bereinigung für genau einen Benutzer.
 * Fremde Benutzer im selben Browserprofil bleiben unangetastet.
 */
export function planLocalPurge(input: {
  userId: string;
  snapshotScopes: string[];
  outboxScopes: string[];
  draftKeys: string[];
}): PurgePlan {
  const scopes = (values: string[]) => [...new Set(values.filter(scope => belongsToUser(scope, input.userId)))].sort();
  return {
    snapshotScopes: scopes(input.snapshotScopes),
    outboxScopes: scopes(input.outboxScopes),
    draftKeys: [...new Set(input.draftKeys.filter(key => draftKeyBelongsToUser(key, input.userId)))].sort(),
  };
}

export function listDraftKeys(userId: string): string[] {
  try {
    const keys: string[] = [];
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (key && draftKeyBelongsToUser(key, userId)) keys.push(key);
    }
    return keys;
  } catch {
    return [];
  }
}

export function removeDraftKeys(keys: string[]): number {
  let removed = 0;
  for (const key of keys) {
    try {
      localStorage.removeItem(key);
      removed += 1;
    } catch { /* Blockierter Speicher: es gibt nichts zu löschen. */ }
  }
  return removed;
}

/** Löscht abgelaufene Entwürfe eines Benutzers und stempelt Altbestände. */
export function pruneExpiredDrafts(userId: string, now = Date.now()): number {
  let removed = 0;
  for (const key of listDraftKeys(userId)) {
    let draft: DraftRecord | null = null;
    try {
      draft = parseDraft(JSON.parse(localStorage.getItem(key) ?? "null"));
    } catch {
      draft = null;
    }
    if (!draft) {
      removed += removeDraftKeys([key]);
      continue;
    }
    if (isRetentionExpired(draft.updatedAt, DRAFT_MAX_AGE_MS, now)) {
      removed += removeDraftKeys([key]);
      continue;
    }
    if (draft.updatedAt === undefined) {
      try { localStorage.setItem(key, JSON.stringify({ ...draft, updatedAt: now })); } catch { /* Optional. */ }
    }
  }
  return removed;
}
