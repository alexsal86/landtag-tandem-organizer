/**
 * Register aller lokalen Bestände im Browserprofil (Schritt 1 des
 * Local-Data-Manager-Konzepts).
 *
 * Jeder Eintrag deklariert eine Schlüsselform (`patterns`, `*` als variabler
 * Teil), den Umgang beim Abmelden (`disposition`) und die reine Zuordnungsregel.
 * `LOCAL_DATA_STORES` deklariert die IndexedDB-Datenbanken, `LOCAL_DATA_DYNAMIC_KEY_SITES`
 * die Stellen, deren Schlüssel erst zur Laufzeit entstehen. Der Wächter
 * `scripts/check-local-data-registry.mjs` liest den Quelltext und schlägt fehl,
 * sobald ein Schlüssel oder eine Datenbank benutzt wird, die hier fehlt.
 *
 * Drei Arten von Beständen:
 * - `purge`: verschwindet beim Abmelden und bei „Lokale Kopie löschen“ (Matrix,
 *   Tageszettel, Suchverlauf, Entwürfe, Zähler).
 * - `other-cleanup`: gehört einer anderen Bereinigung (Notiz-Kopie). Hier nur
 *   deklariert, damit es nicht doppelt gezählt oder vergessen wird.
 * - `keep`: reine Einstellungen und die Supabase-Sitzung; sie bleiben bewusst.
 *
 * Matrix-Geheimnisse liegen unter der Matrix-ID (`@name:server`), die
 * Bereinigung arbeitet aber mit der Supabase-Benutzerkennung. Deshalb merkt
 * sich das Gerät die Zuordnung beider Kennungen (`matrix_owner:`) – ohne sie
 * ließe sich weder warnen noch gezielt löschen.
 */

import { localWritesAllowed } from "./localWriteLock";
import { PENDING_CLEANUP_STORAGE_KEY } from "./pendingCleanup";

export type LocalDataCategory = "secret" | "content" | "activity" | "preference";

/**
 * `purge`: Das Register löscht den Bestand beim Abmelden.
 * `other-cleanup`: Eine andere Bereinigung (Notiz-Kopie) löscht ihn.
 * `keep`: Der Bestand bleibt bewusst auf dem Gerät (Einstellungen, Sitzung).
 */
export type LocalDataDisposition = "purge" | "keep" | "other-cleanup";

/**
 * `user`: Der Schlüssel trägt die Benutzer-ID; er gehört genau einer Person.
 * `unowned`: Kein Kontobezug (Altbestände, geräteweite Verläufe). Diese Daten
 * können nicht sicher zugeordnet werden und werden deshalb bei jeder Bereinigung
 * mit entfernt, statt sie unbegrenzt liegen zu lassen.
 */
export type LocalDataOwnership = "user" | "unowned";

/** Wer auf diesem Gerät zu wem gehört: Supabase-Konto und zugeordnete Matrix-IDs. */
export type LocalDataIdentity = {
  userId: string;
  matrixUserIds: readonly string[];
};

export type LocalDataRule = {
  id: string;
  label: string;
  category: LocalDataCategory;
  ownership: LocalDataOwnership;
  disposition: LocalDataDisposition;
  /**
   * Deklarierte Schlüsselformen; `*` steht für einen variablen Teil. Der
   * Abdeckungswächter vergleicht damit jeden Speicherzugriff im Quelltext.
   */
  patterns: string[];
  /** Reine Prüfung: sagt nur, ob der Schlüssel zu dieser Regel und Person gehört. */
  match: (key: string, identity: LocalDataIdentity) => boolean;
};

/** Deklarierte IndexedDB-Datenbank im Browserprofil. */
export type LocalDataStore = {
  id: string;
  label: string;
  databases: string[];
  disposition: LocalDataDisposition;
  /** Wer den Bestand tatsächlich löscht. */
  cleanup: string;
};

/**
 * Stelle, an der ein Schlüssel erst zur Laufzeit entsteht (z. B. aus einer
 * Parameterliste). Der Wächter verlangt hier eine bewusste Zuordnung zur Regel.
 */
export type LocalDataDynamicKeySite = { file: string; ruleId: string; reason: string };

/** Prüft einen Schlüssel gegen eine deklarierte Form (`*` = beliebiger Teil). */
export function matchesLocalDataPattern(key: string, pattern: string): boolean {
  if (!pattern.includes("*")) return key === pattern;
  const escaped = pattern
    .split("*")
    .map(part => part.replace(/[|\\{}()[\]^$+?.]/g, "\\$&"))
    .join(".*");
  return new RegExp(`^${escaped}$`).test(key);
}

function matchesAnyLocalDataPattern(key: string, patterns: readonly string[]): boolean {
  return patterns.some(pattern => matchesLocalDataPattern(key, pattern));
}

const DAY_SLIP_PREFIX = "day-slip-v2:";
// Rückfallablage des Tageszettels, wenn IndexedDB nicht verfügbar ist: Sie enthält
// denselben Inhalt wie die Tageszettel-Kopie und wird mit ihr bereinigt.
const DAY_SLIP_OFFLINE_PREFIX = "day-slip-offline-v1:";
const MATRIX_OWNER_PREFIX = "matrix_owner:";
const MATRIX_RECOVERY_PREFIX = "matrix_recovery_key:";
const MATRIX_RECOVERY_CONFIRMATION_PREFIX = "matrix_recovery_key_confirmed:";
const MATRIX_DEVICE_PREFIX = "matrix_device_id:";

/**
 * Name des Eintrags, der eine Matrix-ID diesem Supabase-Konto zuordnet. Er
 * enthält kein Geheimnis, nur beide Kennungen, und wird mit den
 * Matrix-Geheimnissen gelöscht.
 */
export function matrixOwnerKey(matrixUserId: string, userId: string): string {
  return `${MATRIX_OWNER_PREFIX}${matrixUserId}:${userId}`;
}

function parseMatrixOwner(key: string): { matrixUserId: string; userId: string } | null {
  if (!key.startsWith(MATRIX_OWNER_PREFIX)) return null;
  const rest = key.slice(MATRIX_OWNER_PREFIX.length);
  // Matrix-IDs enthalten selbst Doppelpunkte (`@name:server`); die Supabase-ID
  // steht dahinter und enthält keine.
  const splitAt = rest.lastIndexOf(":");
  if (splitAt <= 0 || splitAt === rest.length - 1) return null;
  return { matrixUserId: rest.slice(0, splitAt), userId: rest.slice(splitAt + 1) };
}

/**
 * Hält fest, dass die Matrix-Geheimnisse unter `matrixUserId` zu diesem Konto
 * gehören. Wird beim Laden und Speichern der Matrix-Zugangsdaten aufgerufen.
 */
export function rememberMatrixOwner(
  matrixUserId: string | null | undefined,
  userId: string | null | undefined,
): boolean {
  const matrix = matrixUserId?.trim();
  const owner = userId?.trim();
  if (!matrix || !owner || !matrix.startsWith("@") || !matrix.includes(":")) return false;
  // Während einer Abmeldung entsteht keine neue Zuordnung mehr.
  if (!localWritesAllowed()) return false;
  try {
    localStorage.setItem(matrixOwnerKey(matrix, owner), "1");
    return true;
  } catch {
    return false;
  }
}

/** Markiert, dass der Nutzer eine zweite Kopie des Schlüssels bestätigt hat. */
export function matrixRecoveryConfirmationKey(matrixUserId: string): string {
  return `${MATRIX_RECOVERY_CONFIRMATION_PREFIX}${matrixUserId}`;
}

export function rememberMatrixRecoveryKeyConfirmed(matrixUserId: string | null | undefined): boolean {
  const matrix = matrixUserId?.trim();
  if (!matrix || !matrix.startsWith("@")) return false;
  if (!localWritesAllowed()) return false;
  try {
    localStorage.setItem(matrixRecoveryConfirmationKey(matrix), "1");
    return true;
  } catch {
    return false;
  }
}

/** Matrix-IDs, die dieses Gerät dem Konto zuordnet. */
export function matrixUserIdsFor(userId: string, keys: string[]): string[] {
  const ids = new Set<string>();
  for (const key of keys) {
    const parsed = parseMatrixOwner(key);
    if (parsed?.userId === userId) ids.add(parsed.matrixUserId);
  }
  return [...ids];
}

export function localDataIdentity(userId: string, keys: string[] = listLocalDataKeys()): LocalDataIdentity {
  return { userId, matrixUserIds: matrixUserIdsFor(userId, keys) };
}

function isOwnMatrixSecret(key: string, prefix: string, identity: LocalDataIdentity): boolean {
  if (!key.startsWith(prefix)) return false;
  return identity.matrixUserIds.includes(key.slice(prefix.length));
}

function isDaySlipCacheKey(key: string, userId: string): boolean {
  return key.startsWith(DAY_SLIP_PREFIX) && key.slice(DAY_SLIP_PREFIX.length).startsWith(`${userId}:`);
}

function isDaySlipOfflineKey(key: string, userId: string): boolean {
  return key.startsWith(DAY_SLIP_OFFLINE_PREFIX) && key.slice(DAY_SLIP_OFFLINE_PREFIX.length).startsWith(`${DAY_SLIP_PREFIX}${userId}:`);
}

export const LOCAL_DATA_RULES: LocalDataRule[] = [
  // --- Geheimnisse -------------------------------------------------------
  {
    id: "matrix-recovery-key",
    label: "Matrix-Wiederherstellungsschlüssel",
    category: "secret",
    ownership: "user",
    disposition: "purge",
    patterns: ["matrix_recovery_key:*"],
    match: (key, identity) => isOwnMatrixSecret(key, MATRIX_RECOVERY_PREFIX, identity),
  },
  {
    id: "matrix-device-id",
    label: "Matrix-Gerätekennung",
    category: "secret",
    ownership: "user",
    disposition: "purge",
    patterns: ["matrix_device_id:*"],
    match: (key, identity) => isOwnMatrixSecret(key, MATRIX_DEVICE_PREFIX, identity),
  },
  {
    id: "local-signout-marker",
    label: "Merker für eine Abmeldung in einem anderen Tab",
    category: "activity",
    ownership: "user",
    disposition: "keep",
    patterns: ["local_data_signout:*"],
    match: (key, identity) => key === `${LOCAL_SIGN_OUT_MARKER_PREFIX}${identity.userId}`,
  },
  {
    id: "pending-cleanup-queue",
    label: "Auftrag für eine ausstehende Nachbereinigung (Konto, Grund, Versuche)",
    category: "activity",
    ownership: "unowned",
    disposition: "keep",
    patterns: ["local_data_cleanup_pending"],
    match: key => key === PENDING_CLEANUP_STORAGE_KEY,
  },
  {
    id: "local-write-lock",
    label: "Sperrflag für lokale Schreiber (pro Tab)",
    category: "activity",
    ownership: "user",
    disposition: "keep",
    patterns: ["local_write_lock:*"],
    match: key => key.startsWith("local_write_lock:"),
  },
  {
    id: "device-identifier",
    label: "Gerätekennung dieses Browsers (Wiedererkennung)",
    category: "preference",
    ownership: "unowned",
    disposition: "keep",
    patterns: ["device_id"],
    match: key => key === "device_id",
  },
  {
    id: "supabase-auth-session",
    label: "Supabase-Sitzung",
    category: "secret",
    ownership: "unowned",
    disposition: "keep",
    patterns: ["sb-*"],
    match: key => matchesAnyLocalDataPattern(key, ["sb-*"]),
  },
  // --- Aktivität und Zuordnungen ----------------------------------------
  {
    id: "matrix-owner",
    label: "Zuordnung der Matrix-ID zum Konto",
    category: "activity",
    ownership: "user",
    disposition: "purge",
    patterns: ["matrix_owner:*"],
    match: (key, identity) => parseMatrixOwner(key)?.userId === identity.userId,
  },
  {
    id: "matrix-recovery-key-confirmation",
    label: "Bestätigte Kopie des Matrix-Schlüssels",
    category: "activity",
    ownership: "user",
    disposition: "purge",
    patterns: ["matrix_recovery_key_confirmed:*"],
    match: (key, identity) => identity.matrixUserIds.some(matrixUserId => key === matrixRecoveryConfirmationKey(matrixUserId)),
  },
  {
    id: "global-search-recent",
    label: "Letzte Suchbegriffe",
    category: "activity",
    ownership: "unowned",
    disposition: "purge",
    patterns: ["global-search-recent"],
    match: key => key === "global-search-recent",
  },
  {
    id: "navigation-recently-visited",
    label: "Zuletzt besuchte Seiten",
    category: "activity",
    ownership: "unowned",
    disposition: "purge",
    patterns: ["nav-recently-visited"],
    match: key => key === "nav-recently-visited",
  },
  {
    id: "mywork-special-day-dismissals",
    label: "Ausgeblendete Sondertage im Dashboard",
    category: "activity",
    ownership: "unowned",
    disposition: "purge",
    patterns: ["mywork-dashboard-special-day-dismissals"],
    match: key => key === "mywork-dashboard-special-day-dismissals",
  },
  {
    id: "matrix-unread-count",
    label: "Matrix-Ungelesen-Zähler",
    category: "activity",
    ownership: "unowned",
    disposition: "purge",
    patterns: ["matrix_unread_count"],
    match: key => key === "matrix_unread_count",
  },
  {
    id: "tenant-memberships",
    label: "Zwischengespeicherte Arbeitsbereiche",
    category: "activity",
    ownership: "user",
    disposition: "purge",
    patterns: ["tenant-memberships:*"],
    match: (key, identity) => key === `tenant-memberships:${identity.userId}`,
  },
  {
    id: "current-tenant",
    label: "Zuletzt gewählter Arbeitsbereich dieses Kontos",
    category: "activity",
    ownership: "user",
    disposition: "purge",
    patterns: ["currentTenantId_*"],
    match: (key, identity) => key === `currentTenantId_${identity.userId}`,
  },
  {
    id: "current-tenant-legacy",
    label: "Arbeitsbereich ohne Kontobezug",
    category: "activity",
    ownership: "unowned",
    disposition: "purge",
    patterns: ["currentTenantId"],
    match: key => key === "currentTenantId",
  },
  {
    id: "navigation-visit-sync",
    label: "Übertragungsstand der Navigationszähler",
    category: "activity",
    ownership: "unowned",
    disposition: "purge",
    patterns: ["navigation_visit_sync"],
    match: key => key === "navigation_visit_sync",
  },
  {
    id: "notifications-marked-read",
    label: "Zuletzt gelesene Benachrichtigungen",
    category: "activity",
    ownership: "unowned",
    disposition: "purge",
    patterns: ["notifications_marked_read"],
    match: key => key === "notifications_marked_read",
  },
  {
    id: "notifications-update-stamp",
    label: "Zeitstempel der Benachrichtigungs-Aktualisierung",
    category: "activity",
    ownership: "user",
    disposition: "purge",
    patterns: ["notifications-update-*"],
    match: (key, identity) => key === `notifications-update-${identity.userId}`,
  },
  {
    id: "selftest-runs",
    label: "Selbsttest-Berichte",
    category: "activity",
    ownership: "user",
    disposition: "purge",
    patterns: ["selftest:runs:*"],
    match: (key, identity) => key.startsWith("selftest:runs:") && key.endsWith(`:${identity.userId}`),
  },
  {
    id: "demo-runs",
    label: "Testdaten-Laufakte",
    category: "activity",
    ownership: "user",
    disposition: "purge",
    patterns: ["office-demo-data:v1:*"],
    match: (key, identity) => key.startsWith("office-demo-data:v1:") && key.endsWith(`:${identity.userId}`),
  },
  // --- Inhalte -----------------------------------------------------------
  {
    id: "day-slip-legacy",
    label: "Tageszettel-Kopie ohne Kontobezug",
    category: "content",
    ownership: "unowned",
    disposition: "purge",
    patterns: ["day-slip-v2"],
    match: key => key === "day-slip-v2",
  },
  {
    id: "day-slip-cache",
    label: "Tageszettel-Kopie",
    category: "content",
    ownership: "user",
    disposition: "purge",
    patterns: ["day-slip-v2:*"],
    match: (key, identity) => isDaySlipCacheKey(key, identity.userId),
  },
  {
    id: "day-slip-offline-cache",
    label: "Tageszettel-Offline-Kopie",
    category: "content",
    ownership: "user",
    disposition: "purge",
    patterns: ["day-slip-offline-v1:*"],
    match: (key, identity) => isDaySlipOfflineKey(key, identity.userId),
  },
  {
    id: "day-slip-legacy-settings",
    label: "Tageszettel-Einstellungen ohne Kontobezug",
    category: "content",
    ownership: "unowned",
    disposition: "purge",
    patterns: ["day-slip-recurring-v2", "day-slip-day-templates-v1"],
    match: key => key === "day-slip-recurring-v2" || key === "day-slip-day-templates-v1",
  },
  {
    id: "custom-notification-sound",
    label: "Eigener Benachrichtigungston",
    category: "content",
    ownership: "unowned",
    disposition: "purge",
    patterns: ["custom_notification_sound"],
    match: key => key === "custom_notification_sound",
  },
  {
    id: "office-feedback-draft",
    label: "Entwurf für Büro-Feedback",
    category: "content",
    ownership: "user",
    disposition: "purge",
    patterns: ["office-feedback-draft:*:*:*"],
    match: (key, identity) => key.startsWith("office-feedback-draft:") && key.split(":")[2] === identity.userId,
  },
  {
    id: "election-editor-drafts",
    label: "Entwürfe im Wahlkreis-Editor",
    category: "content",
    ownership: "user",
    disposition: "purge",
    patterns: ["election-editor-drafts:v1:*"],
    match: (key, identity) => key === `election-editor-drafts:v1:${identity.userId}`,
  },
  {
    id: "quick-note-follow-ups",
    label: "Heutige Notiz-Nachfassungen",
    category: "content",
    ownership: "user",
    disposition: "purge",
    patterns: ["quick-note-follow-ups:*:*:*"],
    match: (key, identity) => key.startsWith("quick-note-follow-ups:") && key.split(":")[1] === identity.userId,
  },
  {
    id: "quick-note-draft",
    label: "Editor-Entwurf einer Schnellnotiz",
    category: "content",
    ownership: "user",
    disposition: "other-cleanup",
    patterns: ["quick-note-draft:*"],
    match: (key, identity) => key.startsWith("quick-note-draft:") && key.includes(`:${identity.userId}:`),
  },
  // --- Reine Einstellungen (bleiben bewusst) ----------------------------
  {
    id: "theme",
    label: "Hell-/Dunkel-Einstellung",
    category: "preference",
    ownership: "unowned",
    disposition: "keep",
    patterns: ["theme"],
    match: key => key === "theme",
  },
  {
    id: "user-preferences",
    label: "Persönliche Ansichtseinstellungen",
    category: "preference",
    ownership: "unowned",
    disposition: "keep",
    patterns: ["pref_*"],
    match: key => key.startsWith("pref_"),
  },
  {
    id: "navigation-preferences",
    label: "Navigation: Breite und Schnellzugriffe",
    category: "preference",
    ownership: "unowned",
    disposition: "keep",
    patterns: ["nav-sidebar-width", "nav-quick-access-pages"],
    match: key => key === "nav-sidebar-width" || key === "nav-quick-access-pages",
  },
  {
    id: "dayslip-ui",
    label: "Tageszettel: Andocken, Breite, Panel, Nachfrage-Merker",
    category: "preference",
    ownership: "unowned",
    disposition: "keep",
    patterns: ["day-slip-docked", "day-slip-dock-width", "day-slip-panel-open", "dayslip.followup-asked.*"],
    match: key => ["day-slip-docked", "day-slip-dock-width", "day-slip-panel-open"].includes(key)
      || key.startsWith("dayslip.followup-asked."),
  },
  {
    id: "contacts-view",
    label: "Kontakte: Spalten und Ansichtsart",
    category: "preference",
    ownership: "unowned",
    disposition: "keep",
    patterns: [
      "contacts-split-name",
      "contacts-show-salutation",
      "contacts-org-column",
      "contacts-view-mode",
      "stakeholders-view-mode",
      "distribution-view-mode",
    ],
    match: key => [
      "contacts-split-name",
      "contacts-show-salutation",
      "contacts-org-column",
      "contacts-view-mode",
      "stakeholders-view-mode",
      "distribution-view-mode",
    ].includes(key),
  },
  {
    id: "event-planning-view",
    label: "Ansichtsart in Terminplanung und Vorbereitung",
    category: "preference",
    ownership: "unowned",
    disposition: "keep",
    patterns: ["eventPlanningView", "appointmentPreparationView"],
    match: key => key === "eventPlanningView" || key === "appointmentPreparationView",
  },
  {
    id: "decision-defaults",
    label: "Standardwerte für Entscheidungen",
    category: "preference",
    ownership: "unowned",
    disposition: "keep",
    patterns: ["default_decision_settings", "default_decision_participants"],
    match: key => key === "default_decision_settings" || key === "default_decision_participants",
  },
  {
    id: "tasks-preferences",
    label: "Aufgaben: Ausblenden und Auto-Archiv",
    category: "preference",
    ownership: "unowned",
    disposition: "keep",
    patterns: ["hideSnoozeSubtasks", "autoArchiveDays"],
    match: key => key === "hideSnoozeSubtasks" || key === "autoArchiveDays",
  },
  {
    id: "case-list-state",
    label: "Aufgeklappte Nachreichungen in der Fallliste",
    category: "preference",
    ownership: "unowned",
    disposition: "keep",
    patterns: ["cases:resubmission-open"],
    match: key => key === "cases:resubmission-open",
  },
  {
    id: "feature-flags",
    label: "Lokaler Stand der Funktionsschalter",
    category: "preference",
    ownership: "unowned",
    disposition: "keep",
    patterns: ["featureFlags"],
    match: key => key === "featureFlags",
  },
  {
    id: "matrix-debug-console",
    label: "Matrix-Debugkonsole ein/aus",
    category: "preference",
    ownership: "unowned",
    disposition: "keep",
    patterns: ["matrix_debug_console"],
    match: key => key === "matrix_debug_console",
  },
  {
    id: "coi-runtime",
    label: "Merker des eingebetteten CoI-Laufs",
    category: "preference",
    ownership: "unowned",
    disposition: "keep",
    patterns: ["coi-cleanup-state", "coi-iframe-reload-done"],
    match: key => key === "coi-cleanup-state" || key === "coi-iframe-reload-done",
  },
  {
    id: "app-reload-retry",
    label: "Zähler für Neuladeversuche nach Update",
    category: "preference",
    ownership: "unowned",
    disposition: "keep",
    patterns: ["chunk-reload-retry-*"],
    match: key => key.startsWith("chunk-reload-retry-"),
  },
  {
    id: "quicknotes-widget",
    label: "Notiz-Widget: Einstellungen und Aufgabensicht",
    category: "preference",
    ownership: "unowned",
    disposition: "keep",
    patterns: ["quicknotes_settings_*", "quicknotes_showTasks_*"],
    match: key => key.startsWith("quicknotes_settings_") || key.startsWith("quicknotes_showTasks_"),
  },
  {
    id: "quickactions-config",
    label: "Schnellaktionen: eigene Kacheln",
    category: "preference",
    ownership: "unowned",
    disposition: "keep",
    patterns: ["quickactions-config-*"],
    match: key => key.startsWith("quickactions-config-"),
  },
  {
    id: "stakeholder-presets",
    label: "Stakeholder-Netzwerk: eigene Voreinstellungen",
    category: "preference",
    ownership: "unowned",
    disposition: "keep",
    patterns: ["stakeholder-network-presets-*"],
    match: key => key.startsWith("stakeholder-network-presets-"),
  },
  {
    id: "team-bingo",
    label: "Team-Bingo: Stand der Runde",
    category: "preference",
    ownership: "unowned",
    disposition: "keep",
    patterns: ["team-bingo:*:*"],
    match: key => key.startsWith("team-bingo:"),
  },
  {
    id: "reaction-analytics",
    label: "Einwilligung zu Reaktions-Statistiken",
    category: "preference",
    ownership: "unowned",
    disposition: "keep",
    patterns: ["allowReactionAnalytics"],
    match: key => key === "allowReactionAnalytics",
  },
  {
    id: "time-entry-reminder",
    label: "Merker für Zeitbuchungs-Erinnerung",
    category: "preference",
    ownership: "unowned",
    disposition: "keep",
    patterns: ["time_entry_reminder_*"],
    match: key => key.startsWith("time_entry_reminder_"),
  },
];

/**
 * Stellen, deren Schlüssel erst zur Laufzeit entsteht. Jede Zeile nennt die
 * Regel, die die Form deklariert – der Wächter prüft, dass beides existiert.
 */
export const LOCAL_DATA_DYNAMIC_KEY_SITES: LocalDataDynamicKeySite[] = [
  { file: "src/components/dayslip/DaySlipLayout.tsx", ruleId: "dayslip-ui", reason: "Haken liest und schreibt über einen Schlüssel-Parameter." },
  { file: "src/components/dayslip/hooks/useDaySlipPersistence.ts", ruleId: "day-slip-cache", reason: "Cache-Schlüssel kommt als Parameter vom Tageszettel." },
  { file: "src/features/appointments/briefing/officeFeedbackDraft.ts", ruleId: "office-feedback-draft", reason: "Schlüssel wird von officeFeedbackDraftKey gebaut." },
  { file: "src/features/appointments/briefing/feedbackDraftStore.ts", ruleId: "office-feedback-draft", reason: "Lesen und Schreiben nutzt den beim Durchlaufen gelesenen Schlüssel aus localStorage.key." },
  { file: "src/features/quick-notes/localRetention.ts", ruleId: "quick-note-draft", reason: "Entwurfsschlüssel stammen aus listDraftKeys." },
  { file: "src/features/selftest/reports.ts", ruleId: "selftest-runs", reason: "Schlüssel wird aus Arbeitsbereich und Konto gebaut." },
  { file: "src/features/test-data/runStore.ts", ruleId: "demo-runs", reason: "Schlüssel wird aus Büro und Konto gebaut." },
  { file: "src/hooks/useQuickNoteDraft.ts", ruleId: "quick-note-draft", reason: "Entwurfsschlüssel kommt aus draftStorageKey." },
  { file: "src/integrations/supabase/previewAuthStorage.ts", ruleId: "supabase-auth-session", reason: "Supabase reicht seine eigenen Sitzungsschlüssel durch." },
];

/**
 * Ordnet einen Schlüssel der ersten passenden Regel des Registers zu – auch
 * Einstellungen, die bleiben, und Bestände, die eine andere Bereinigung löscht.
 * Wer löschen will, prüft `disposition` (siehe `planLocalDataPurge`).
 */
export function classifyLocalDataKey(key: string, identity: LocalDataIdentity): LocalDataRule | undefined {
  return LOCAL_DATA_RULES.find(rule => rule.match(key, identity));
}

/**
 * Legt der Matrix-Wiederherstellungsschlüssel dieser Person auf dem Gerät?
 * Der Schlüssel ist ein Geheimnis: ohne zweite Kopie ist er nach dem Löschen
 * nicht wiederherstellbar, verschlüsselte Nachrichten bleiben dann gesperrt.
 */
export function hasMatrixRecoveryKey(keys: string[], userId: string): boolean {
  const identity = localDataIdentity(userId, keys);
  return keys.some(key => isOwnMatrixSecret(key, MATRIX_RECOVERY_PREFIX, identity));
}

export type MatrixRecoveryKeyBackupState = "none" | "unconfirmed" | "confirmed";

/**
 * `none`: kein Wiederherstellungsschlüssel auf diesem Gerät.
 * `unconfirmed`: Schlüssel liegt hier, aber niemand hat eine zweite Kopie bestätigt.
 * `confirmed`: Der Nutzer hat eine zweite Kopie bestätigt (notiert, Passphrase oder
 * anderes Gerät) – dann ist die Löschung beim Abmelden verkraftbar.
 */
export function matrixRecoveryKeyBackupState(keys: string[], userId: string): MatrixRecoveryKeyBackupState {
  const identity = localDataIdentity(userId, keys);
  let confirmedKey = false;
  for (const matrixUserId of identity.matrixUserIds) {
    if (!keys.includes(`${MATRIX_RECOVERY_PREFIX}${matrixUserId}`)) continue;
    if (!keys.includes(matrixRecoveryConfirmationKey(matrixUserId))) return "unconfirmed";
    confirmedKey = true;
  }
  return confirmedKey ? "confirmed" : "none";
}

export const LOCAL_SIGN_OUT_MARKER_PREFIX = "local_data_signout:";

/**
 * Warteschlange ausstehender Nachbereinigungen. Sie gehört bewusst keinem
 * Konto (bleibt also beim Löschen stehen) und enthält nur Konto-ID, Grund und
 * Versuche, keine Inhalte.
 */
export { PENDING_CLEANUP_STORAGE_KEY };

/**
 * Bleibender Merker „hier wurde abgemeldet“. Er überlebt die Bereinigung
 * absichtlich: Ein Tab, der das Kanal-Ereignis verpasst hat (Suspended,
 * bfcache), erkennt daran beim nächsten Sichtbarwerden, dass er lokale
 * Schreiber sperren, Matrix trennen und nachbereinigen muss.
 */
export function markLocalSignOut(userId: string, at = Date.now()): boolean {
  if (!userId) return false;
  try {
    // Bewusst am Schreib-Sperrflag vorbei: der Merker entsteht genau dann.
    localStorage.setItem(`${LOCAL_SIGN_OUT_MARKER_PREFIX}${userId}`, String(at));
    return true;
  } catch {
    return false;
  }
}

export function localSignOutMarker(userId: string): number | null {
  try {
    const raw = localStorage.getItem(`${LOCAL_SIGN_OUT_MARKER_PREFIX}${userId}`);
    const value = raw === null ? NaN : Number(raw);
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

/**
 * Entfernt den Merker dieses Kontos. Nötig, wenn die Abmeldung nach der
 * Bestätigung scheitert: Dann lebt die Sitzung weiter, und weder dieser Tab
 * noch Nachzügler dürfen die Reste als abgemeldet nachbereinigen.
 */
export function clearLocalSignOutMarker(userId: string): boolean {
  if (!userId) return false;
  try {
    localStorage.removeItem(`${LOCAL_SIGN_OUT_MARKER_PREFIX}${userId}`);
    return true;
  } catch {
    return false;
  }
}

/**
 * Entfernt einen sehr alten Merker, bevor eine neue Abmeldung ihn
 * überschreibt. Für das Nachholen selbst gibt es keine Frist mehr: Die
 * dauerhafte Warteschlange (`pendingCleanup.ts`) trägt die Bereinigung auch
 * dann, wenn kein Tab mehr offen ist.
 */
export function clearStaleLocalSignOutMarker(userId: string, now = Date.now(), ttlMs = 24 * 60 * 60 * 1000): boolean {
  const at = localSignOutMarker(userId);
  if (at === null || now - at <= ttlMs) return false;
  try {
    localStorage.removeItem(`${LOCAL_SIGN_OUT_MARKER_PREFIX}${userId}`);
    return true;
  } catch {
    return false;
  }
}

export const RECOVERY_PASSPHRASE_MIN_LENGTH = 12;

/** Prüft eine neue Passphrase für den Matrix-Wiederherstellungsschlüssel. */
export function recoveryPassphraseError(passphrase: string): string | null {
  const value = passphrase.trim();
  if (!value) return "Bitte eine Passphrase eingeben.";
  if (value.length < RECOVERY_PASSPHRASE_MIN_LENGTH) {
    return `Die Passphrase braucht mindestens ${RECOVERY_PASSPHRASE_MIN_LENGTH} Zeichen.`;
  }
  return null;
}

export type PendingDaySlipChanges = { days: number; settingsDirty: boolean };

/** Regeln, die Entwürfe ohne Serverstand beschreiben; sie zählen vor der Abmeldung mit. */
export const LOCAL_DATA_DRAFT_RULE_IDS = ["quick-note-draft", "office-feedback-draft", "election-editor-drafts"] as const;

/**
 * Zählt noch nicht abgeschickte Entwürfe dieses Kontos – Notizen, Büro-Feedback
 * und Wahlkreis-Editor. Sie lassen sich nach der Abmeldung nicht wiederherstellen
 * und gehören deshalb in den Abmeldehinweis.
 */
export function countPendingDrafts(keys: string[], userId: string): number {
  const identity = localDataIdentity(userId, keys);
  return keys.filter(key => {
    const rule = classifyLocalDataKey(key, identity);
    return Boolean(rule && (LOCAL_DATA_DRAFT_RULE_IDS as readonly string[]).includes(rule.id));
  }).length;
}

/**
 * Liest aus einer Tageszettel-Kopie, was noch nicht übertragen wurde. Der
 * Cache hält die betroffenen Tage und die Einstellungen; beim Abmelden
 * verschwindet beides mit der Kopie.
 */
export function parseDaySlipPending(raw: string | null): PendingDaySlipChanges {
  if (!raw) return { days: 0, settingsDirty: false };
  try {
    const parsed = JSON.parse(raw) as { dirtyDays?: unknown; settingsDirty?: unknown };
    const days = Array.isArray(parsed.dirtyDays)
      ? new Set(parsed.dirtyDays.filter(day => typeof day === "string")).size
      : 0;
    return { days, settingsDirty: parsed.settingsDirty === true };
  } catch {
    return { days: 0, settingsDirty: false };
  }
}

/** Zählt ungesendete Tageszettel-Änderungen dieses Kontos über alle Arbeitsbereiche. */
export function countPendingDaySlips(
  userId: string,
  keys: string[] = listLocalDataKeys(),
  read: (key: string) => string | null = key => localStorage.getItem(key),
): PendingDaySlipChanges {
  let days = 0;
  let settingsDirty = false;
  for (const key of keys) {
    if (!isDaySlipCacheKey(key, userId)) continue;
    let raw: string | null = null;
    try { raw = read(key); } catch { /* Blockierter Speicher: nichts zu zählen. */ }
    const pending = parseDaySlipPending(raw);
    days += pending.days;
    settingsDirty = settingsDirty || pending.settingsDirty;
  }
  return { days, settingsDirty };
}

export type SignOutWarning = {
  required: boolean;
  losesRecoveryKey: boolean;
  /** `null` bedeutet: Der Zählstand war nicht ermittelbar – nicht „null offen“. */
  pendingWrites: number | null;
  pendingWritesUnknown: boolean;
  pendingDaySlipDays: number;
  pendingDaySlipSettings: boolean;
  pendingDrafts: number;
  /** Die Übertragung vor der Abmeldung wurde nicht für alle Bereiche bestätigt. */
  syncIncomplete: boolean;
  /** Bereiche (Flush-Labels), deren Stand unbestätigt blieb – z. B. „Tageszettel“. */
  syncTargets: string[];
  title: string;
  description: string;
  confirmLabel: string;
};

/**
 * Entscheidet, ob die Abmeldung bestätigt werden muss, und formuliert den Text.
 * Reine Regel, damit der Selbsttest dieselbe Zusage prüft wie die Oberfläche:
 * der Matrix-Schlüssel verschwindet bei der Abmeldung, deshalb wird vorher
 * deutlich gewarnt; wartende Notizänderungen und ungesendete Tageszettel kommen
 * im selben Hinweis.
 */
export function planSignOutWarning(input: {
  keys: string[];
  userId: string;
  /** `null`: Die Zählung ist gescheitert; das ist ein eigener Warnfall. */
  pendingWrites: number | null;
  pendingDaySlipDays?: number;
  pendingDaySlipSettings?: boolean;
  pendingDrafts?: number;
  /** Ein Flush hat seinen Stand nicht bestätigt (`false`, Fehler, Zeitlimit, Abbruch). */
  syncIncomplete?: boolean;
  /** Betroffene Bereiche aus dem Sync-Ergebnis. */
  syncTargets?: string[];
}): SignOutWarning {
  // Nur warnen, solange keine zweite Kopie bestätigt ist: Wer den Schlüssel
  // gesichert hat, verliert beim Abmelden nichts.
  const losesRecoveryKey = matrixRecoveryKeyBackupState(input.keys, input.userId) === "unconfirmed";
  const pendingWritesUnknown = input.pendingWrites === null || !Number.isFinite(input.pendingWrites);
  const pendingWrites = pendingWritesUnknown ? 0 : Math.max(0, Math.trunc(input.pendingWrites ?? 0));
  const pendingDaySlipDays = Math.max(0, Math.trunc(input.pendingDaySlipDays ?? 0));
  const pendingDaySlipSettings = input.pendingDaySlipSettings === true;
  const pendingDrafts = Math.max(0, Math.trunc(input.pendingDrafts ?? 0));
  const syncIncomplete = input.syncIncomplete === true;
  const syncTargets = [...new Set((input.syncTargets ?? []).filter(label => label.trim().length > 0))];
  const losesDaySlips = pendingDaySlipDays > 0 || pendingDaySlipSettings;
  const parts: string[] = [];
  if (losesRecoveryKey) {
    parts.push(
      "Für den Matrix-Wiederherstellungsschlüssel auf diesem Gerät ist keine zweite Kopie bestätigt. "
      + "Beim Abmelden werden der Schlüssel und der Matrix-Schlüsselspeicher gelöscht; ohne zweite Kopie "
      + "(sicher notiert, als Passphrase hinterlegt oder auf einem anderen angemeldeten Gerät) "
      + "bleiben verschlüsselte Nachrichten danach unwiederbringlich gesperrt.",
    );
  }
  if (pendingWritesUnknown) {
    parts.push(
      "Der Stand der noch nicht übertragenen Notizänderungen konnte auf diesem Gerät nicht geprüft werden. "
      + "Beim Abmelden wird die lokale Notizkopie gelöscht; möglicherweise noch nicht übertragene Änderungen sind danach weg.",
    );
  }
  if (pendingWrites > 0) {
    parts.push(
      `Auf diesem Gerät ${pendingWrites === 1 ? "liegt eine Notizänderung" : `liegen ${pendingWrites} Notizänderungen`}, `
      + `die noch nicht übertragen ${pendingWrites === 1 ? "ist" : "sind"}. Beim Abmelden wird die lokale Notizkopie gelöscht; `
      + "diese Änderungen sind danach weg. Mit Verbindung werden sie vorher automatisch synchronisiert.",
    );
  }
  if (losesDaySlips) {
    const settingsNote = pendingDaySlipSettings ? " samt noch nicht übertragener Einstellungen" : "";
    parts.push(
      pendingDaySlipDays > 0
        ? `Auf diesem Gerät ${pendingDaySlipDays === 1 ? "liegt ein Tageszettel" : `liegen ${pendingDaySlipDays} Tageszettel`} `
          + `mit noch nicht übertragenen Änderungen${settingsNote}. Beim Abmelden wird die lokale Tageszettel-Kopie gelöscht; `
          + "diese Einträge sind danach weg. Mit Verbindung werden sie vorher automatisch gespeichert."
        : "Auf diesem Gerät liegen noch nicht übertragene Tageszettel-Einstellungen. Beim Abmelden wird die lokale "
          + "Tageszettel-Kopie gelöscht; die Einstellungen sind danach weg.",
    );
  }
  if (syncIncomplete) {
    parts.push(
      `Die Übertragung vor der Abmeldung wurde für ${syncTargets.length ? syncTargets.join(", ") : "mindestens einen Bereich"} nicht bestätigt. `
      + "Beim Abmelden wird die lokale Kopie gelöscht; was nicht übertragen wurde, ist danach auf diesem Gerät nicht mehr vorhanden. "
      + "Prüfe die Verbindung und speichere vor dem Abmelden erneut.",
    );
  }
  if (pendingDrafts > 0) {
    parts.push(
      `Auf diesem Gerät ${pendingDrafts === 1 ? "liegt ein Entwurf" : `liegen ${pendingDrafts} Entwürfe`} `
      + `(Notizen, Büro-Feedback oder Wahlkreis-Editor), ${pendingDrafts === 1 ? "der" : "die"} noch nicht abgeschickt `
      + `${pendingDrafts === 1 ? "wurde" : "wurden"}. Beim Abmelden ${pendingDrafts === 1 ? "wird er" : "werden sie"} verworfen; `
      + `einen Serverstand gibt es dafür nicht.`,
    );
  }
  const title = losesRecoveryKey && (pendingWrites > 0 || pendingWritesUnknown)
    ? "Abmelden löscht Notizen und Matrix-Schlüssel"
    : losesRecoveryKey && losesDaySlips
      ? "Abmelden löscht Tageszettel und Matrix-Schlüssel"
      : losesRecoveryKey
        ? "Matrix-Wiederherstellungsschlüssel wird gelöscht"
        : pendingWritesUnknown
          ? "Stand der ungesendeten Notizen unklar"
          : pendingWrites > 0
            ? "Nicht übertragene Notizen bleiben zurück?"
            : losesDaySlips
              ? "Nicht übertragene Tageszettel bleiben zurück?"
              : syncIncomplete
                ? "Übertragung vor der Abmeldung nicht bestätigt"
                : "Nicht abgeschickte Entwürfe werden verworfen";
  return {
    required: losesRecoveryKey || pendingWritesUnknown || pendingWrites > 0 || losesDaySlips || pendingDrafts > 0 || syncIncomplete,
    losesRecoveryKey,
    pendingWrites: pendingWritesUnknown ? null : pendingWrites,
    pendingWritesUnknown,
    pendingDaySlipDays,
    pendingDaySlipSettings,
    pendingDrafts,
    syncIncomplete,
    syncTargets,
    title,
    description: parts.join(" "),
    confirmLabel: "Trotzdem abmelden",
  };
}

export type LocalDataPurgeEntry = { id: string; label: string; category: LocalDataCategory; removed: number };

/** Plant die Löschung, ohne etwas anzufassen – so prüfbar wie die anderen Regeln. */
export function planLocalDataPurge(keys: string[], userId: string): { key: string; rule: LocalDataRule }[] {
  const identity = localDataIdentity(userId, keys);
  const planned: { key: string; rule: LocalDataRule }[] = [];
  const seen = new Set<string>();
  for (const key of keys) {
    if (seen.has(key)) continue;
    const rule = classifyLocalDataKey(key, identity);
    // Einstellungen bleiben; Notiz-Entwürfe zählt die Notiz-Bereinigung, sonst
    // würden sie doppelt gezählt.
    if (!rule || rule.disposition !== "purge") continue;
    seen.add(key);
    planned.push({ key, rule });
  }
  return planned;
}

export function listLocalDataKeys(): string[] {
  try {
    const keys: string[] = [];
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (key) keys.push(key);
    }
    return keys;
  } catch {
    return [];
  }
}

/** Entfernt die zugeordneten Bestände dieses Benutzers aus localStorage. */
export function purgeLocalDataKeys(userId: string, keys: string[] = listLocalDataKeys()): LocalDataPurgeEntry[] {
  const planned = planLocalDataPurge(keys, userId);
  const entries = new Map<string, LocalDataPurgeEntry>();
  for (const { key, rule } of planned) {
    const entry = entries.get(rule.id) ?? { id: rule.id, label: rule.label, category: rule.category, removed: 0 };
    try {
      localStorage.removeItem(key);
      entry.removed += 1;
    } catch { /* Blockierter Speicher: nichts zu löschen. */ }
    entries.set(rule.id, entry);
  }
  return [...entries.values()].filter(entry => entry.removed > 0);
}

/**
 * IndexedDB-Namen des Matrix-Schlüsselbunds. Der Rust-Crypto-Store der
 * matrix-js-sdk ist geräteweit und trägt keine Benutzer-ID: `initRustCrypto`
 * legt genau diese beiden Datenbanken an, die Metadatenbank mit dem Zusatz
 * `-meta`. Weitere Datenbanken der Anwendung stehen in `LOCAL_DATA_STORES`.
 */
export const MATRIX_CRYPTO_STORE_NAMES = [
  "matrix-js-sdk::matrix-sdk-crypto",
  "matrix-js-sdk::matrix-sdk-crypto-meta",
] as const;

/**
 * IndexedDB-Datenbanken im Browserprofil. `cleanup` nennt die Funktion, die sie
 * tatsächlich leert – das Register selbst löscht nur, was `purge` sagt.
 */
export const LOCAL_DATA_STORES: LocalDataStore[] = [
  {
    id: "quick-notes-db",
    label: "Offline-Kopie der Schnellnotizen",
    databases: ["landtagsos-quick-notes"],
    disposition: "other-cleanup",
    cleanup: "purgeLocalNoteData (src/features/quick-notes/localCleanup.ts)",
  },
  {
    id: "matrix-crypto-db",
    label: "Matrix-Schlüsselspeicher (Rust-Crypto)",
    databases: [...MATRIX_CRYPTO_STORE_NAMES],
    disposition: "purge",
    cleanup: "deleteMatrixCryptoStores (src/features/privacy/localData.ts)",
  },
];

/** IndexedDB-Datenbanken, die eine andere Bereinigung leert. */
export function storedLocalDataCleanupTargets(): { id: string; database: string; cleanup: string }[] {
  return LOCAL_DATA_STORES
    .filter(store => store.disposition === "other-cleanup")
    .flatMap(store => store.databases.map(database => ({ id: store.id, database, cleanup: store.cleanup })));
}

export function matrixCryptoStoreNames(): string[] {
  return [...MATRIX_CRYPTO_STORE_NAMES];
}

function deleteDatabase(name: string): Promise<boolean> {
  return new Promise(resolve => {
    let settled = false;
    const done = (value: boolean) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    try {
      const request = indexedDB.deleteDatabase(name);
      request.onsuccess = () => done(true);
      request.onerror = () => done(false);
      // Eine offene Matrix-Verbindung blockiert das Löschen; sie wird beim
      // Abmelden geschlossen, dann schließt der Browser die Löschung ab.
      request.onblocked = () => done(false);
      setTimeout(() => done(false), 2000);
    } catch {
      done(false);
    }
  });
}

/**
 * Löscht die geräteweiten Matrix-Schlüsselspeicher. Gibt die Anzahl der
 * tatsächlich bestätigten Löschungen zurück; blockierte Speicher werden später
 * vom Browser entfernt, sobald die Verbindung geschlossen ist.
 */
export async function deleteMatrixCryptoStores(): Promise<number> {
  let removed = 0;
  for (const name of MATRIX_CRYPTO_STORE_NAMES) {
    if (await deleteDatabase(name)) removed += 1;
  }
  return removed;
}
