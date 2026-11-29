/**
 * Weitere sensible Bestände im Browserprofil – außerhalb der Notiz-Kopie.
 *
 * Die Notizinhalte (IndexedDB, Entwürfe) räumt `quick-notes/localCleanup.ts`.
 * Hier stehen die übrigen Daten, die beim Abmelden und bei „Lokale Kopie
 * löschen“ mit verschwinden müssen: Matrix-Zugang, Tageszettel, Suchverlauf,
 * Benachrichtigungston, Selbsttest-Berichte. Die Regeln sind rein und werden im
 * Selbsttest unabhängig von `localStorage` geprüft.
 */

export type LocalDataCategory = "secret" | "content" | "activity";

/**
 * `user`: Der Schlüssel trägt die Benutzer-ID; er gehört genau einer Person.
 * `unowned`: Kein Kontobezug (Altbestände, geräteweite Verläufe). Diese Daten
 * können nicht sicher zugeordnet werden und werden deshalb bei jeder Bereinigung
 * mit entfernt, statt sie unbegrenzt liegen zu lassen.
 */
export type LocalDataOwnership = "user" | "unowned";

export type LocalDataRule = {
  id: string;
  label: string;
  category: LocalDataCategory;
  ownership: LocalDataOwnership;
  /** Reine Prüfung: sagt nur, ob der Schlüssel zu dieser Regel und Person gehört. */
  match: (key: string, userId: string) => boolean;
};

const DAY_SLIP_PREFIX = "day-slip-v2:";

export const LOCAL_DATA_RULES: LocalDataRule[] = [
  {
    id: "matrix-recovery-key",
    label: "Matrix-Wiederherstellungsschlüssel",
    category: "secret",
    ownership: "user",
    match: (key, userId) => key === `matrix_recovery_key:${userId}`,
  },
  {
    id: "matrix-device-id",
    label: "Matrix-Gerätekennung",
    category: "secret",
    ownership: "user",
    match: (key, userId) => key === `matrix_device_id:${userId}`,
  },
  {
    id: "day-slip-cache",
    label: "Tageszettel-Kopie",
    category: "content",
    ownership: "user",
    match: (key, userId) => key.startsWith(DAY_SLIP_PREFIX) && key.slice(DAY_SLIP_PREFIX.length).startsWith(`${userId}:`),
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
    match: (key, userId) => key === `tenant-memberships:${userId}`,
  },
  {
    id: "selftest-runs",
    label: "Selbsttest-Berichte",
    category: "activity",
    ownership: "user",
    match: (key, userId) => key.startsWith("selftest:runs:") && key.endsWith(`:${userId}`),
  },
];

/**
 * Ordnet einen Schlüssel der ersten passenden Regel zu. Notiz-Entwürfe
 * (`quick-note-draft:`) fehlen bewusst: sie zählt und löscht bereits die
 * Notiz-Bereinigung, sonst würden sie doppelt gezählt.
 */
export function classifyLocalDataKey(key: string, userId: string): LocalDataRule | undefined {
  return LOCAL_DATA_RULES.find(rule => rule.match(key, userId));
}

/**
 * Liegt der Matrix-Wiederherstellungsschlüssel dieser Person auf diesem Gerät?
 * Der Schlüssel ist ein Geheimnis: ohne zweite Kopie ist er nach dem Löschen
 * nicht wiederherstellbar, verschlüsselte Nachrichten bleiben dann gesperrt.
 */
export function hasMatrixRecoveryKey(keys: string[], userId: string): boolean {
  return keys.includes(`matrix_recovery_key:${userId}`);
}

export type SignOutWarning = {
  required: boolean;
  losesRecoveryKey: boolean;
  pendingWrites: number;
  title: string;
  description: string;
  confirmLabel: string;
};

/**
 * Entscheidet, ob die Abmeldung bestätigt werden muss, und formuliert den Text.
 * Reine Regel, damit der Selbsttest dieselbe Zusage prüft wie die Oberfläche:
 * der Matrix-Schlüssel verschwindet bei der Abmeldung, deshalb wird vorher
 * deutlich gewarnt; wartende Notizänderungen kommen im selben Hinweis.
 */
export function planSignOutWarning(input: { keys: string[]; userId: string; pendingWrites: number }): SignOutWarning {
  const losesRecoveryKey = hasMatrixRecoveryKey(input.keys, input.userId);
  const pendingWrites = Math.max(0, Math.trunc(input.pendingWrites));
  const parts: string[] = [];
  if (losesRecoveryKey) {
    parts.push(
      "Beim Abmelden werden der Matrix-Wiederherstellungsschlüssel und der Matrix-Schlüsselspeicher von diesem Gerät gelöscht. "
      + "Ohne eine zweite Kopie des Schlüssels (sicher notiert, als Passphrase hinterlegt oder auf einem anderen angemeldeten Gerät) "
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
  const title = losesRecoveryKey && pendingWrites > 0
    ? "Abmelden löscht Notizen und Matrix-Schlüssel"
    : losesRecoveryKey
      ? "Matrix-Wiederherstellungsschlüssel wird gelöscht"
      : "Nicht übertragene Notizen bleiben zurück?";
  return {
    required: losesRecoveryKey || pendingWrites > 0,
    losesRecoveryKey,
    pendingWrites,
    title,
    description: parts.join(" "),
    confirmLabel: "Trotzdem abmelden",
  };
}

export type LocalDataPurgeEntry = { id: string; label: string; category: LocalDataCategory; removed: number };

/** Plant die Löschung, ohne etwas anzufassen – so prüfbar wie die anderen Regeln. */
export function planLocalDataPurge(keys: string[], userId: string): { key: string; rule: LocalDataRule }[] {
  const planned: { key: string; rule: LocalDataRule }[] = [];
  const seen = new Set<string>();
  for (const key of keys) {
    if (seen.has(key)) continue;
    const rule = classifyLocalDataKey(key, userId);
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
export function purgeLocalDataKeys(userId: string): LocalDataPurgeEntry[] {
  const planned = planLocalDataPurge(listLocalDataKeys(), userId);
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

/** IndexedDB-Namen, in denen der Matrix-Schlüsselbund (E2E-Schlüssel) liegt. */
export const MATRIX_CRYPTO_STORE_HINTS = ["matrix-js-sdk:crypto", "rust-crypto", "matrix-sdk-crypto"] as const;

export function matrixCryptoStoreNames(userId: string): string[] {
  return [`matrix-js-sdk:crypto:${userId}`, `matrix-rust-sdk-crypto-${userId}`];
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
 * Löscht die Matrix-Schlüsselspeicher dieses Benutzers. Gibt die Anzahl der
 * tatsächlich bestätigten Löschungen zurück; blockierte Speicher werden später
 * vom Browser entfernt, sobald die Verbindung geschlossen ist.
 */
export async function deleteMatrixCryptoStores(userId: string): Promise<number> {
  const names = new Set(matrixCryptoStoreNames(userId));
  try {
    if (typeof indexedDB.databases === "function") {
      for (const database of await indexedDB.databases()) {
        const name = database.name;
        if (!name || !name.includes(userId)) continue;
        if (MATRIX_CRYPTO_STORE_HINTS.some(hint => name.includes(hint))) names.add(name);
      }
    }
  } catch { /* Ohne `databases()` bleiben die bekannten Namen. */ }
  let removed = 0;
  for (const name of names) {
    if (await deleteDatabase(name)) removed += 1;
  }
  return removed;
}
