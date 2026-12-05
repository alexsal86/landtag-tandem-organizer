import type { NoteWrite } from "./storage";

/**
 * Wartende Vorgänge sind normal: sie werden übertragen, sobald eine Verbindung
 * besteht. Fehlgeschlagene Vorgänge brauchen einen erneuten Versuch, echte
 * Konflikte brauchen eine Entscheidung über den Text. Diese Unterscheidung ist
 * hier gebündelt, damit Anzeige und Selbsttest dieselben Aussagen prüfen.
 */
export type NoteSyncState = "offline" | "conflict" | "error" | "syncing" | "pending" | "ok";

export type NoteSyncSummary = {
  state: NoteSyncState;
  label: string;
  pending: NoteWrite[];
  errors: NoteWrite[];
  conflicts: NoteWrite[];
  problemCount: number;
};

const plural = (count: number, one: string, many: string) => (count === 1 ? `1 ${one}` : `${count} ${many}`);

export type NoteWriteErrorClass = "conflict" | "quota" | "permission" | "network" | "validation" | "missing" | "unknown";

export type NoteWriteErrorInfo = {
  code: NoteWriteErrorClass;
  label: string;
  hint: string;
  /** Ein erneuter Versuch kann den Vorgang sinnvoll weiterbringen. */
  retryable: boolean;
};

export function describeWriteKind(kind: NoteWrite["kind"]): string {
  if (kind === "create") return "Neue Notiz";
  if (kind === "patch") return "Eigenschaften";
  return "Textänderung";
}

/** Relative Angabe ohne Lokalisierungsabhängigkeit; ältere Vorgänge nennen das Datum. */
export function formatWriteAge(createdAt: string, now = Date.now()): string {
  const at = Date.parse(createdAt);
  if (!Number.isFinite(at)) return "Zeit unbekannt";
  const age = Math.max(0, now - at);
  if (age < 60_000) return "gerade eben";
  if (age < 3_600_000) return `vor ${Math.max(1, Math.floor(age / 60_000))} Min.`;
  if (age < 86_400_000) return `vor ${Math.max(1, Math.floor(age / 3_600_000))} Std.`;
  if (age < 7 * 86_400_000) {
    const days = Math.max(1, Math.floor(age / 86_400_000));
    return days === 1 ? "vor 1 Tag" : `vor ${days} Tagen`;
  }
  const date = new Date(at);
  return `seit ${String(date.getDate()).padStart(2, "0")}.${String(date.getMonth() + 1).padStart(2, "0")}.${date.getFullYear()}`;
}

/**
 * Der Server hat ein temporäres Kontingent erschöpft (PT429/QUOTA_EXCEEDED).
 * Das ist kein Fehler des Vorgangs: Er bleibt wartend und wird beim nächsten
 * Abgleich erneut übertragen (QN-16).
 */
export function isQuotaError(message: string): boolean {
  return /QUOTA_EXCEEDED|PT429|limit erreicht|zu viele schreibvorgänge/i.test(message);
}

/** Vom Server ausdrücklich verweigerter Zugriff – nicht mit einer fehlenden Seite oder einem Netzfehler verwechseln. */
export function isPermissionError(message: string): boolean {
  return /42501|permission|berechtig|kein zugriff|nicht angemeldet|jwt|row-level|rls/i.test(message);
}

/**
 * Ein Sitzungsfehler (abgelaufenes oder ungültiges JWT, fehlende Anmeldung)
 * ist kein Berechtigungsentzug auf Dauer: nach dem Neuanmelden gilt der
 * Zugriff wieder. Editor-Entwürfe bleiben deshalb stehen, statt verworfen zu
 * werden.
 */
export function isSessionError(message: string): boolean {
  return /\bPGRST301\b|jwt|nicht angemeldet|not authenticated|token[^.]{0,30}(?:expired|invalid|abgelaufen|ungültig)|session[^.]{0,20}(?:expired|abgelaufen)/i.test(message);
}

/**
 * Nur eine ausdrückliche Ablehnung des ganzen Arbeitsbereichs rechtfertigt,
 * alle Editor-Entwürfe zu verwerfen. Die generische Mandanten-Ablehnung
 * („Kein Zugriff auf diesen Mandanten“, 42501) und ein abgelaufenes JWT sind
 * das nicht: Beide können eine bloße Sitzungs- oder Einzelnotiz-Lage sein.
 * Eine Ablehnung, die eine Notiz nennt, entwertet weiterhin nur deren Entwurf.
 */
export function isConfirmedWorkspaceLoss(message: string): boolean {
  if (!message || isSessionError(message)) return false;
  return /(?:arbeitsbereich|mandant)[^.]{0,40}(?:gesperrt|deaktiviert|nicht mehr verfügbar|gelöscht)|mitgliedschaft[^.]{0,30}(?:beendet|entzogen)/i.test(message);
}

/** Fehlerklasse getrennt vom technischen Text; die Anzeige bleibt auch bei rohen Meldungen verständlich. */
export function classifyNoteWriteError(write: NoteWrite): NoteWriteErrorInfo {
  if (write.status === "conflict") {
    return {
      code: "conflict",
      label: "Konflikt",
      hint: write.kind === "patch"
        ? "Der Serverstand ist neuer. Beim erneuten Versuch wird nur diese Eigenschaft auf den neuen Stand gehoben."
        : "Der Text wurde an anderer Stelle geändert. Deine Fassung bleibt lokal erhalten.",
      retryable: write.kind === "patch",
    };
  }
  const message = write.error ?? "";
  if (/NOTE_CONFLICT|inzwischen geändert|konflikt/i.test(message)) {
    return {
      code: "conflict",
      label: "Konflikt",
      hint: "Der Serverstand weicht ab. Prüfen Sie den Text, bevor Sie ihn erneut senden.",
      retryable: write.kind === "patch",
    };
  }
  if (isQuotaError(message)) {
    return {
      code: "quota",
      label: "Auslastung",
      hint: "Der Server hat ein temporäres Limit erreicht. Die Änderung bleibt wartend und wird beim nächsten Abgleich erneut übertragen.",
      retryable: true,
    };
  }
  if (isPermissionError(message)) {
    return {
      code: "permission",
      label: "Berechtigung",
      hint: "Anmeldung oder Arbeitsbereich prüfen. Die Änderung bleibt lokal und kann danach erneut versucht werden.",
      retryable: true,
    };
  }
  if (/netzwerk|network|failed to fetch|fetch failed|timeout|timed out|verbindung|offline/i.test(message)) {
    return {
      code: "network",
      label: "Verbindung",
      hint: "Sobald die Verbindung steht, kann dieser Vorgang erneut versucht werden.",
      retryable: true,
    };
  }
  if (/23514|23502|22P02|constraint|check|zu lang|ungültig|invalid|length/i.test(message)) {
    return {
      code: "validation",
      label: "Datenfehler",
      hint: "Der Inhalt passt nicht zu den Regeln. Prüfen oder verwerfen Sie nur diesen Vorgang.",
      retryable: false,
    };
  }
  if (/nicht gefunden|not found|PGRST116|keine zeile/i.test(message)) {
    return {
      code: "missing",
      label: "Nicht gefunden",
      hint: "Die Notiz ist auf dem Server nicht mehr vorhanden. Sichern Sie eine Kopie oder verwerfen Sie den Vorgang.",
      retryable: false,
    };
  }
  return {
    code: "unknown",
    label: "Unbekannt",
    hint: "Prüfen Sie die technische Meldung. Erneut versuchen ist möglich; die Änderung bleibt bis dahin lokal.",
    retryable: true,
  };
}

function sortedWrites(writes: NoteWrite[]): NoteWrite[] {
  return [...writes].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
}

/** Alle Nachfolger eines Vorgangs in Kettenreihenfolge, inklusive der Wurzel. */
export function chainForWrite(writes: NoteWrite[], root: NoteWrite): NoteWrite[] {
  const chain: NoteWrite[] = [];
  const seen = new Set<string>();
  const visit = (write: NoteWrite) => {
    if (seen.has(write.id)) return;
    seen.add(write.id);
    chain.push(write);
    sortedWrites(writes.filter(item => item.dependsOn === write.id)).forEach(visit);
  };
  visit(root);
  return chain;
}

function hasFailedAncestor(write: NoteWrite, byId: Map<string, NoteWrite>): boolean {
  const seen = new Set<string>();
  let current: NoteWrite | undefined = write;
  while (current?.dependsOn) {
    if (seen.has(current.id)) return false;
    seen.add(current.id);
    const predecessor = byId.get(current.dependsOn);
    if (!predecessor) return false;
    if (predecessor.status !== "pending") return true;
    current = predecessor;
  }
  return false;
}

/**
 * Genau eine Karte je blockierter Kette: Fehlgeschlagene Nachfolger erscheinen
 * in der Kette der Wurzel, nicht als eigene, scheinbar unabhängige Reparatur.
 */
export function failedChainRoots(writes: NoteWrite[]): NoteWrite[] {
  const byId = new Map(writes.map(write => [write.id, write]));
  return sortedWrites(writes)
    .filter(write => write.status !== "pending" && !hasFailedAncestor(write, byId));
}

export function describeWriteStatus(write: NoteWrite): string {
  if (write.status === "conflict") return "Konflikt";
  if (write.status === "error") return "fehlgeschlagen";
  return "wartet";
}

export function summarizeNoteSync(writes: NoteWrite[], online: boolean, syncing: boolean): NoteSyncSummary {
  const pending = writes.filter(write => write.status === "pending");
  const errors = writes.filter(write => write.status === "error");
  const conflicts = writes.filter(write => write.status === "conflict");
  const problemCount = errors.length + conflicts.length;
  const parts: string[] = [];
  if (conflicts.length) parts.push(`${plural(conflicts.length, "Konflikt", "Konflikte")} (Text an anderer Stelle geändert)`);
  if (errors.length) parts.push(`${plural(errors.length, "Änderung", "Änderungen")} fehlgeschlagen`);
  if (pending.length) parts.push(`${plural(pending.length, "Änderung", "Änderungen")} wartend`);

  if (!online) {
    return {
      state: "offline",
      label: pending.length || problemCount
        ? `Offline – ${parts.join(", ")} auf diesem Gerät`
        : "Offline – Notizen werden auf diesem Gerät gespeichert",
      pending, errors, conflicts, problemCount,
    };
  }
  if (conflicts.length) return { state: "conflict", label: parts.join(", "), pending, errors, conflicts, problemCount };
  if (errors.length) return { state: "error", label: `${parts.join(", ")} – erneuter Versuch möglich`, pending, errors, conflicts, problemCount };
  if (syncing) return { state: "syncing", label: "Notizen werden synchronisiert…", pending, errors, conflicts, problemCount };
  if (pending.length) return { state: "pending", label: `${parts.join(", ")} – wird bei Verbindung übertragen`, pending, errors, conflicts, problemCount };
  return { state: "ok", label: "Alle Notizen synchronisiert", pending, errors, conflicts, problemCount };
}

/** Kurzbeschreibung je Vorgang; Metadaten werden anders behandelt als Text. */
export function describeNoteWrite(write: NoteWrite) {
  const title = (write.title ?? "").replace(/<[^>]*>/g, "").trim() || "Notiz ohne Titel";
  const base = {
    kindLabel: describeWriteKind(write.kind),
    ageLabel: formatWriteAge(write.createdAt),
    errorClass: classifyNoteWriteError(write),
  };
  if (write.kind === "patch") {
    return {
      ...base,
      title: `${title}: Eigenschaften`,
      action: "retry" as const,
      detail: write.error ?? "Die Änderung konnte nicht übertragen werden.",
      discardable: true,
      retryable: base.errorClass.retryable,
    };
  }
  const action = write.status === "conflict" ? ("rescue" as const) : ("retry" as const);
  return {
    ...base,
    title,
    action,
    detail: write.status === "conflict"
      ? "Der Text wurde an anderer Stelle geändert. Deine Fassung bleibt lokal erhalten."
      : write.error ?? "Die Änderung konnte nicht übertragen werden.",
    discardable: false,
    retryable: action === "retry" && base.errorClass.retryable,
  };
}
