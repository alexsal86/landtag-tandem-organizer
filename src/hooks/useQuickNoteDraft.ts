import { useEffect, useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import { useTenant } from "@/hooks/useTenant";
import { DRAFT_MAX_AGE_MS, draftStorageKey, isRetentionExpired, parseDraft, pruneExpiredDrafts } from "@/features/quick-notes/localRetention";
import { localWritesAllowed } from "@/features/privacy/localWriteLock";

type Draft = { title: string; content: string; baseRevision?: number };
const EMPTY: Draft = { title: "", content: "" };

/** Writes on every change so a reload cannot race a debounce or an effect. */
export function useQuickNoteDraft(scope: string, initial: Draft = EMPTY) {
  const { user } = useAuth();
  const { currentTenant } = useTenant();
  const key = user?.id && currentTenant?.id
    ? draftStorageKey(user.id, currentTenant.id, scope) : null;
  // Abgelaufene Entwürfe verschwinden, bevor der Editor sie wieder anbietet.
  useEffect(() => { if (user?.id) pruneExpiredDrafts(user.id); }, [user?.id]);
  const stored = (() => {
    try {
      const draft = parseDraft(key ? JSON.parse(localStorage.getItem(key) || "null") : null);
      if (draft && !isRetentionExpired(draft.updatedAt, DRAFT_MAX_AGE_MS)) {
        return { title: draft.title, content: draft.content, baseRevision: draft.baseRevision };
      }
    } catch { /* A blocked or malformed store must not prevent editing. */ }
    return null;
  })();
  const [state, setState] = useState<{ key: string | null; value: Draft } | null>(null);
  const [failed, setFailed] = useState(false);
  const value = state?.key === key ? state.value : stored ?? initial;
  const write = (next: Draft) => {
    setState({ key, value: next });
    // Während einer Abmeldung wird kein Entwurf mehr lokal angelegt; der Text
    // lebt dann nur im offenen Editor, und der Status sagt das auch.
    if (!localWritesAllowed()) { setFailed(true); return; }
    try {
      if (key) {
        if (next.title || next.content) localStorage.setItem(key, JSON.stringify({ ...next, updatedAt: Date.now() }));
        else localStorage.removeItem(key);
      }
      setFailed(false);
    } catch { setFailed(true); }
  };
  return {
    ...value,
    draftBaseRevision: value.baseRevision,
    draftRestored: stored !== null,
    setTitle: (title: string) => write({ ...value, title }),
    setContent: (content: string) => write({ ...value, content }),
    clearDraft: () => {
      write(EMPTY);
      setState(null);
    },
    draftStatus: failed || !key ? "Entwurf kann nicht lokal gesichert werden" :
      (state?.key === key || stored) && (value.title || value.content) ? "Entwurf lokal gesichert" : "",
  };
}
