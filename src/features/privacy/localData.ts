/**
 * Weitere sensible Bestände im Browserprofil – außerhalb der Notiz-Kopie.
 *
 * Die Notizinhalte (IndexedDB, Entwürfe) räumt `quick-notes/localCleanup.ts`.
 * Hier stehen die übrigen Daten, die beim Abmelden und bei „Lokale Kopie
 * löschen“ mit verschwinden müssen: Matrix-Zugang, Tageszettel, Suchverlauf,
 * Benachrichtigungston, Selbsttest-Berichte. Die Regeln sind rein und werden im
 * Selbsttest unabhängig von `localStorage` geprüft.
 *
 * Matrix-Geheimnisse liegen unter der Matrix-ID (`@name:server`), die
 * Bereinigung arbeitet aber mit der Supabase-Benutzerkennung. Deshalb merkt
 * sich das Gerät die Zuordnung beider Kennungen (`matrix_owner:`) – ohne sie
 * ließe sich weder warnen noch gezielt löschen.
 */

export type LocalDataCategory = "secret" | "content" | "activity";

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
  /** Reine Prüfung: sagt nur, ob der Schlüssel zu dieser Regel und Person gehört. */
  match: (key: string, identity: LocalDataIdentity) => boolean;
};

const DAY_SLIP_PREFIX = "day-slip-v2:";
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

export const LOCAL_DATA_RULES: LocalDataRule[] = [
  {
    id: "matrix-recovery-key",
    label: "Matrix-Wiederherstellungsschlüssel",
    category: "secret",
    ownership: "user",
    match: (key, identity) => isOwnMatrixSecret(key, MATRIX_RECOVERY_PREFIX, identity),
  },
  {
    id: "matrix-device-id",
    label: "Matrix-Gerätekennung",
    category: "secret",
    ownership: "user",
    match: (key, identity) => isOwnMatrixSecret(key, MATRIX_DEVICE_PREFIX, identity),
  },
  {
    id: "matrix-owner",
    label: "Zuordnung der Matrix-ID zum Konto",
    category: "activity",
    ownership: "user",
    match: (key, identity) => parseMatrixOwner(key)?.userId === identity.userId,
  },
  {
    id: "matrix-recovery-key-confirmation",
    label: "Bestätigte Kopie des Matrix-Schlüssels",
    category: "activity",
    ownership: "user",
    match: (key, identity) => identity.matrixUserIds.some(matrixUserId => key === matrixRecoveryConfirmationKey(matrixUserId)),
  },
  {
    id: "day-slip-cache",
    label: "Tageszettel-Kopie",
    category: "content",
    ownership: "user",
    match: (key, identity) => isDaySlipCacheKey(key, identity.userId),
  },
  {
    id: "day-slip-legacy",
    label: "Ältere Tageszettel ohne Kontobezug",
    category: "content",
    ownership: "unowned",
    match: key => key === "day-slip-v2",
  },
  {
    id: "day-slip-legacy-settings",
    label: "Ältere Tageszettel-Einstellungen",
    category: "content",
    ownership: "unowned",
    match: key => key === "day-slip-recurring-v2" || key === "day-slip-day-templates-v1",
  },
  {
    id: "global-search-recent",
    label: "Letzte Suchbegriffe",
    category: "activity",
    ownership: "unowned",
    match: key => key === "global-search-recent",
  },
  {
    id: "navigation-recently-visited",
    label: "Zuletzt besuchte Seiten",
    category: "activity",
    ownership: "unowned",
    match: key => key === "nav-recently-visited",
  },
  {
    id: "custom-notification-sound",
    label: "Eigener Benachrichtigungston",
    category: "content",
    ownership: "unowned",
    match: key => key === "custom_notification_sound",
  },
  {
    id: "mywork-special-day-dismissals",
    label: "Ausgeblendete Sondertage im Dashboard",
    category: "activity",
    ownership: "unowned",
    match: key => key === "mywork-dashboard-special-day-dismissals",
  },
  {
    id: "matrix-unread-count",
    label: "Matrix-Ungelesen-Zähler",
    category: "activity",
    ownership: "unowned",
    match: key => key === "matrix_unread_count",
  },
  {
    id: "tenant-memberships",
    label: "Zwischengespeicherte Arbeitsbereiche",
    category: "activity",
    ownership: "user",
    match: (key, identity) => key === `tenant-memberships:${identity.userId}`,
  },
  {
    id: "selftest-runs",
    label: "Selbsttest-Berichte",
    category: "activity",
    ownership: "user",
    match: (key, identity) => key.startsWith("selftest:runs:") && key.endsWith(`:${identity.userId}`),
  },
];

/**
 * Ordnet einen Schlüssel der ersten passenden Regel zu. Notiz-Entwürfe
 * (`quick-note-draft:`) fehlen bewusst: sie zählt und löscht bereits die
 * Notiz-Bereinigung, sonst würden sie doppelt gezählt.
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
  pendingWrites: number;
  pendingDaySlipDays: number;
  pendingDaySlipSettings: boolean;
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
  pendingWrites: number;
  pendingDaySlipDays?: number;
  pendingDaySlipSettings?: boolean;
}): SignOutWarning {
  // Nur warnen, solange keine zweite Kopie bestätigt ist: Wer den Schlüssel
  // gesichert hat, verliert beim Abmelden nichts.
  const losesRecoveryKey = matrixRecoveryKeyBackupState(input.keys, input.userId) === "unconfirmed";
  const pendingWrites = Math.max(0, Math.trunc(input.pendingWrites));
  const pendingDaySlipDays = Math.max(0, Math.trunc(input.pendingDaySlipDays ?? 0));
  const pendingDaySlipSettings = input.pendingDaySlipSettings === true;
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
  const title = losesRecoveryKey && pendingWrites > 0
    ? "Abmelden löscht Notizen und Matrix-Schlüssel"
    : losesRecoveryKey && losesDaySlips
      ? "Abmelden löscht Tageszettel und Matrix-Schlüssel"
      : losesRecoveryKey
        ? "Matrix-Wiederherstellungsschlüssel wird gelöscht"
        : pendingWrites > 0
          ? "Nicht übertragene Notizen bleiben zurück?"
          : "Nicht übertragene Tageszettel bleiben zurück?";
  return {
    required: losesRecoveryKey || pendingWrites > 0 || losesDaySlips,
    losesRecoveryKey,
    pendingWrites,
    pendingDaySlipDays,
    pendingDaySlipSettings,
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
    if (!rule) continue;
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
 * `-meta`. Andere Namen existieren in der Anwendung nicht.
 */
export const MATRIX_CRYPTO_STORE_NAMES = [
  "matrix-js-sdk::matrix-sdk-crypto",
  "matrix-js-sdk::matrix-sdk-crypto-meta",
] as const;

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
