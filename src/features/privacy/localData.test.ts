import { beforeEach, describe, expect, it } from "vitest";
import {
  LOCAL_DATA_DYNAMIC_KEY_SITES,
  LOCAL_DATA_RULES,
  LOCAL_DATA_STORES,
  RECOVERY_PASSPHRASE_MIN_LENGTH,
  classifyLocalDataKey,
  countPendingDaySlips,
  deleteMatrixCryptoStores,
  hasMatrixRecoveryKey,
  localDataIdentity,
  matrixCryptoStoreNames,
  matrixOwnerKey,
  matrixRecoveryConfirmationKey,
  matchesLocalDataPattern,
  matrixRecoveryKeyBackupState,
  parseDaySlipPending,
  planLocalDataPurge,
  planSignOutWarning,
  purgeLocalDataKeys,
  recoveryPassphraseError,
  rememberMatrixOwner,
  rememberMatrixRecoveryKeyConfirmed,
  storedLocalDataCleanupTargets,
} from "./localData";

// Realistische Kennungen: Matrix-Geheimnisse liegen unter der Matrix-ID, die
// Bereinigung arbeitet mit der Supabase-ID.
const MATRIX_ID = "@anna:matrix.org";
const USER = "8a1c6f6e-5b2d-4f1e-9a3c-7d4b2e1f0c3a";
const FOREIGN_MATRIX_ID = "@bob:matrix.org";
const FOREIGN_USER = "1f2e3d4c-9b8a-4b2e-8d1c-0a2b4c6d8e0f";
const OWNER = matrixOwnerKey(MATRIX_ID, USER);
const FOREIGN_OWNER = matrixOwnerKey(FOREIGN_MATRIX_ID, FOREIGN_USER);

const identityOf = (keys: string[], userId = USER) => localDataIdentity(userId, keys);

describe("sensible lokale Bestände", () => {
  beforeEach(() => localStorage.clear());

  it("ordnet Geheimnisse, Inhalte und Verläufe den passenden Regeln zu", () => {
    const identity = identityOf([OWNER]);
    expect(classifyLocalDataKey(`matrix_recovery_key:${MATRIX_ID}`, identity)).toMatchObject({
      id: "matrix-recovery-key",
      category: "secret",
      ownership: "user",
    });
    expect(classifyLocalDataKey(`matrix_device_id:${MATRIX_ID}`, identity)?.category).toBe("secret");
    expect(classifyLocalDataKey(OWNER, identity)?.id).toBe("matrix-owner");
    expect(classifyLocalDataKey(`day-slip-v2:${USER}:t1`, identity)?.id).toBe("day-slip-cache");
    expect(classifyLocalDataKey("day-slip-v2", identity)).toMatchObject({ id: "day-slip-legacy", ownership: "unowned" });
    expect(classifyLocalDataKey("global-search-recent", identity)?.category).toBe("activity");
    expect(classifyLocalDataKey("nav-recently-visited", identity)?.category).toBe("activity");
    expect(classifyLocalDataKey("custom_notification_sound", identity)?.category).toBe("content");
    expect(classifyLocalDataKey(`selftest:runs:v2:t1:${USER}`, identity)?.id).toBe("selftest-runs");
  });

  it("findet Matrix-Geheimnisse über die Matrix-ID, nicht über die Supabase-ID", () => {
    const identity = identityOf([OWNER]);
    const recoveryKeys = [`matrix_recovery_key:${MATRIX_ID}`, OWNER, "theme"];

    expect(hasMatrixRecoveryKey(recoveryKeys, USER)).toBe(true);
    // Der Schlüssel trägt die Matrix-ID: mit der Supabase-ID allein ist er nicht auffindbar.
    expect(hasMatrixRecoveryKey([`matrix_recovery_key:${MATRIX_ID}`], USER)).toBe(false);
    expect(classifyLocalDataKey(`matrix_recovery_key:${MATRIX_ID}`, identityOf([]))).toBeUndefined();
  });

  it("lässt fremde Benutzer und reine Einstellungen unangetastet", () => {
    const identity = identityOf([OWNER]);
    expect(classifyLocalDataKey(`matrix_recovery_key:${FOREIGN_MATRIX_ID}`, identity)).toBeUndefined();
    expect(classifyLocalDataKey(FOREIGN_OWNER, identity)).toBeUndefined();
    expect(classifyLocalDataKey(`day-slip-v2:${FOREIGN_USER}:t1`, identity)).toBeUndefined();
    expect(classifyLocalDataKey(`selftest:runs:v2:t1:${FOREIGN_USER}`, identity)).toBeUndefined();
    // Einstellungen sind deklariert, aber zum Behalten – kein Löschplan.
    expect(classifyLocalDataKey("theme", identity)).toMatchObject({ id: "theme", disposition: "keep" });
    expect(classifyLocalDataKey("featureFlags", identity)).toMatchObject({ disposition: "keep" });
    const kept = planLocalDataPurge(["theme", "featureFlags", "pref_sidebar_mode", `pref_${USER}`], USER);
    expect(kept).toEqual([]);
  });

  it("merkt sich die Zuordnung Matrix-ID → Konto ohne Geheimnis", () => {
    expect(rememberMatrixOwner(MATRIX_ID, USER)).toBe(true);
    expect(localStorage.getItem(OWNER)).toBe("1");
    expect(localStorage.getItem(OWNER)).not.toContain("recovery");

    expect(rememberMatrixOwner("anna", USER)).toBe(false);
    expect(rememberMatrixOwner("", USER)).toBe(false);
    expect(rememberMatrixOwner(MATRIX_ID, "")).toBe(false);

    localStorage.clear();
    // Ohne Zuordnung bleibt ein Altbestand liegen: er lässt sich keinem Konto beweisen.
    localStorage.setItem(`matrix_recovery_key:${MATRIX_ID}`, "geheim");
    expect(purgeLocalDataKeys(USER)).toEqual([]);
    expect(localStorage.getItem(`matrix_recovery_key:${MATRIX_ID}`)).toBe("geheim");
  });

  it("warnt vor der Abmeldung, wenn der Matrix-Schlüssel oder Notizänderungen verloren gehen", () => {
    const keys = [`matrix_recovery_key:${MATRIX_ID}`, OWNER];
    const withKey = planSignOutWarning({ keys, userId: USER, pendingWrites: 0 });
    expect(withKey).toMatchObject({ required: true, losesRecoveryKey: true, confirmLabel: "Trotzdem abmelden" });
    expect(withKey.title).toContain("Matrix");
    expect(withKey.description).toContain("zweite Kopie");
    expect(withKey.description).toContain("unwiederbringlich");

    const quiet = planSignOutWarning({ keys: ["theme"], userId: USER, pendingWrites: 0 });
    expect(quiet.required).toBe(false);
    expect(quiet.description).toBe("");

    const foreign = planSignOutWarning({
      keys: [`matrix_recovery_key:${FOREIGN_MATRIX_ID}`, FOREIGN_OWNER],
      userId: USER,
      pendingWrites: 0,
    });
    expect(foreign.required).toBe(false);

    const pendingOnly = planSignOutWarning({ keys: [], userId: USER, pendingWrites: 2 });
    expect(pendingOnly).toMatchObject({ required: true, losesRecoveryKey: false });
    expect(pendingOnly.description).toContain("2 Notizänderungen");

    const both = planSignOutWarning({ keys, userId: USER, pendingWrites: 1 });
    expect(both.title).toContain("Notizen");
    expect(both.description).toContain("Matrix-Wiederherstellungsschlüssel");
    expect(both.description).toContain("eine Notizänderung");
  });

  it("bezieht ungesendete Tageszettel in die Warnung ein", () => {
    const daySlip = `day-slip-v2:${USER}:t1`;
    expect(parseDaySlipPending(JSON.stringify({ dirtyDays: ["2026-11-28", "2026-11-29"], settingsDirty: true })))
      .toEqual({ days: 2, settingsDirty: true });
    expect(parseDaySlipPending(JSON.stringify({ dirtyDays: ["2026-11-28", "2026-11-28"] })))
      .toEqual({ days: 1, settingsDirty: false });
    expect(parseDaySlipPending("{kaputt")).toEqual({ days: 0, settingsDirty: false });
    expect(parseDaySlipPending(null)).toEqual({ days: 0, settingsDirty: false });

    const pending = countPendingDaySlips(
      USER,
      [daySlip, `day-slip-v2:${USER}:t2`, `day-slip-v2:${FOREIGN_USER}:t1`, "theme"],
      key => {
        if (key === daySlip) return JSON.stringify({ dirtyDays: ["2026-11-28"], settingsDirty: false });
        if (key === `day-slip-v2:${USER}:t2`) return JSON.stringify({ dirtyDays: [], settingsDirty: true });
        return JSON.stringify({ dirtyDays: ["2026-11-27"], settingsDirty: true });
      },
    );
    expect(pending).toEqual({ days: 1, settingsDirty: true });

    const daySlipWarning = planSignOutWarning({
      keys: [],
      userId: USER,
      pendingWrites: 0,
      pendingDaySlipDays: 2,
      pendingDaySlipSettings: false,
    });
    expect(daySlipWarning).toMatchObject({ required: true, losesRecoveryKey: false, pendingDaySlipDays: 2 });
    expect(daySlipWarning.title).toContain("Tageszettel");
    expect(daySlipWarning.description).toContain("2 Tageszettel");

    const single = planSignOutWarning({ keys: [], userId: USER, pendingWrites: 0, pendingDaySlipDays: 1 });
    expect(single.description).toContain("liegt ein Tageszettel");

    const settingsOnly = planSignOutWarning({ keys: [], userId: USER, pendingWrites: 0, pendingDaySlipSettings: true });
    expect(settingsOnly.required).toBe(true);
    expect(settingsOnly.description).toContain("Einstellungen");

    const withKey = planSignOutWarning({
      keys: [`matrix_recovery_key:${MATRIX_ID}`, OWNER],
      userId: USER,
      pendingWrites: 0,
      pendingDaySlipDays: 1,
    });
    expect(withKey.title).toContain("Tageszettel");
    expect(withKey.description).toContain("Matrix-Wiederherstellungsschlüssel");
  });

  it("warnt nur, solange keine zweite Kopie des Schlüssels bestätigt ist", () => {
    const recovery = `matrix_recovery_key:${MATRIX_ID}`;
    const confirmation = matrixRecoveryConfirmationKey(MATRIX_ID);

    expect(matrixRecoveryKeyBackupState([OWNER], USER)).toBe("none");
    expect(matrixRecoveryKeyBackupState([OWNER, recovery], USER)).toBe("unconfirmed");
    expect(matrixRecoveryKeyBackupState([OWNER, recovery, confirmation], USER)).toBe("confirmed");
    // Ohne Zuordnung bleibt der Schlüssel fremd und wird nicht bewertet.
    expect(matrixRecoveryKeyBackupState([recovery], USER)).toBe("none");

    const unconfirmed = planSignOutWarning({ keys: [OWNER, recovery], userId: USER, pendingWrites: 0 });
    expect(unconfirmed).toMatchObject({ required: true, losesRecoveryKey: true });
    expect(unconfirmed.description).toContain("keine zweite Kopie bestätigt");

    const confirmed = planSignOutWarning({ keys: [OWNER, recovery, confirmation], userId: USER, pendingWrites: 0 });
    expect(confirmed).toMatchObject({ required: false, losesRecoveryKey: false });

    expect(classifyLocalDataKey(confirmation, identityOf([OWNER]))?.id).toBe("matrix-recovery-key-confirmation");
    expect(rememberMatrixRecoveryKeyConfirmed(MATRIX_ID)).toBe(true);
    expect(localStorage.getItem(confirmation)).toBe("1");
    expect(rememberMatrixRecoveryKeyConfirmed("anna")).toBe(false);
  });

  it("prüft die Passphrase für den Wiederherstellungsschlüssel", () => {
    expect(RECOVERY_PASSPHRASE_MIN_LENGTH).toBe(12);
    expect(recoveryPassphraseError("")).toBe("Bitte eine Passphrase eingeben.");
    expect(recoveryPassphraseError("   ")).toBe("Bitte eine Passphrase eingeben.");
    expect(recoveryPassphraseError("zu-kurz")).toContain("mindestens 12");
    expect(recoveryPassphraseError("eine ausreichend lange passphrase")).toBeNull();
  });

  it("zählt Notiz-Entwürfe nicht doppelt", () => {
    const draft = `quick-note-draft:${USER}:t1:capture`;
    expect(classifyLocalDataKey(draft, identityOf([OWNER]))).toMatchObject({
      id: "quick-note-draft",
      disposition: "other-cleanup",
    });
    expect(planLocalDataPurge([draft], USER)).toEqual([]);
  });

  it("führt alle lokalen Bestände in einem Register", () => {
    const ids = LOCAL_DATA_RULES.map(rule => rule.id);
    const patterns = LOCAL_DATA_RULES.flatMap(rule => rule.patterns);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(patterns).size).toBe(patterns.length);
    expect(LOCAL_DATA_RULES.every(rule => rule.patterns.length > 0)).toBe(true);
    expect(LOCAL_DATA_RULES.every(rule => ["purge", "keep", "other-cleanup"].includes(rule.disposition))).toBe(true);
    expect(patterns.includes("*")).toBe(false);

    // Feste Formen müssen genau ihre eigene Regel treffen.
    for (const rule of LOCAL_DATA_RULES) {
      for (const pattern of rule.patterns.filter(entry => !entry.includes("*"))) {
        expect(classifyLocalDataKey(pattern, localDataIdentity(USER, []))?.id).toBe(rule.id);
      }
    }

    // Jede dynamische Fundstelle nennt eine existierende Regel.
    for (const site of LOCAL_DATA_DYNAMIC_KEY_SITES) {
      expect(ids).toContain(site.ruleId);
      expect(site.reason.length).toBeGreaterThan(10);
    }
  });

  it("deklariert die vorher fehlenden Entwürfe und räumt sie ab", () => {
    const office = `office-feedback-draft:t1:${USER}:event-1`;
    const foreignOffice = `office-feedback-draft:t1:${FOREIGN_USER}:event-1`;
    const election = `election-editor-drafts:v1:${USER}`;
    const foreignElection = `election-editor-drafts:v1:${FOREIGN_USER}`;
    const followUp = `quick-note-follow-ups:${USER}:t1:2026-11-29`;

    expect(classifyLocalDataKey(office, localDataIdentity(USER, []))).toMatchObject({
      id: "office-feedback-draft",
      disposition: "purge",
    });
    expect(classifyLocalDataKey(election, localDataIdentity(USER, []))).toMatchObject({
      id: "election-editor-drafts",
      disposition: "purge",
    });

    const planned = planLocalDataPurge([office, foreignOffice, election, foreignElection, followUp], USER)
      .map(entry => entry.key);
    expect(planned).toEqual([office, election, followUp]);

    expect(matchesLocalDataPattern(office, "office-feedback-draft:*:*:*")).toBe(true);
    // Ein Platzhalter deckt auch Doppelpunkte ab; das Präfix muss aber stimmen.
    expect(matchesLocalDataPattern("office-feedback-draft", "office-feedback-draft:*:*:*")).toBe(false);
    expect(matchesLocalDataPattern("office-note:t1:u:e", "office-feedback-draft:*:*:*")).toBe(false);
    expect(matchesLocalDataPattern("sb-abc-auth-token", "sb-*")).toBe(true);
    expect(matchesLocalDataPattern("day-slip-v2", "day-slip-v2:*")).toBe(false);
  });

  it("deklariert die IndexedDB-Datenbanken mit ihrer Bereinigung", () => {
    const quickNotes = LOCAL_DATA_STORES.find(store => store.id === "quick-notes-db");
    expect(quickNotes).toMatchObject({ disposition: "other-cleanup", databases: ["landtagsos-quick-notes"] });
    expect(quickNotes?.cleanup).toContain("purgeLocalNoteData");
    const matrix = LOCAL_DATA_STORES.find(store => store.id === "matrix-crypto-db");
    expect(matrix?.databases).toEqual([...matrixCryptoStoreNames()]);
    expect(matrix?.disposition).toBe("purge");
    expect(storedLocalDataCleanupTargets()).toEqual([
      { id: "quick-notes-db", database: "landtagsos-quick-notes", cleanup: quickNotes?.cleanup },
    ]);
  });

  it("entfernt nur geplante Schlüssel und meldet die Anzahl je Bestand", () => {
    localStorage.setItem(`matrix_recovery_key:${MATRIX_ID}`, "geheim");
    localStorage.setItem(`matrix_device_id:${MATRIX_ID}`, "DEVICE");
    localStorage.setItem(OWNER, "1");
    localStorage.setItem(matrixRecoveryConfirmationKey(MATRIX_ID), "1");
    localStorage.setItem(`matrix_recovery_key:${FOREIGN_MATRIX_ID}`, "fremd");
    localStorage.setItem(FOREIGN_OWNER, "1");
    localStorage.setItem(`day-slip-v2:${USER}:t1`, "{}");
    localStorage.setItem(`day-slip-v2:${FOREIGN_USER}:t1`, "{}");
    localStorage.setItem("global-search-recent", "[]");
    localStorage.setItem("theme", "dark");

    const entries = purgeLocalDataKeys(USER);

    expect(localStorage.getItem(`matrix_recovery_key:${MATRIX_ID}`)).toBeNull();
    expect(localStorage.getItem(`matrix_device_id:${MATRIX_ID}`)).toBeNull();
    expect(localStorage.getItem(OWNER)).toBeNull();
    expect(localStorage.getItem(matrixRecoveryConfirmationKey(MATRIX_ID))).toBeNull();
    expect(localStorage.getItem(`day-slip-v2:${USER}:t1`)).toBeNull();
    expect(localStorage.getItem("global-search-recent")).toBeNull();
    expect(localStorage.getItem(`matrix_recovery_key:${FOREIGN_MATRIX_ID}`)).toBe("fremd");
    expect(localStorage.getItem(FOREIGN_OWNER)).toBe("1");
    expect(localStorage.getItem(`day-slip-v2:${FOREIGN_USER}:t1`)).toBe("{}");
    expect(localStorage.getItem("theme")).toBe("dark");
    expect(entries.find(entry => entry.id === "matrix-recovery-key")).toMatchObject({ removed: 1, category: "secret" });
    expect(entries.find(entry => entry.id === "matrix-recovery-key-confirmation")).toMatchObject({ removed: 1 });
    expect(entries.reduce((sum, entry) => sum + entry.removed, 0)).toBe(6);
  });

  it("plant jeden Schlüssel nur einmal und nennt die echten Matrix-Speicher", () => {
    const recovery = `matrix_recovery_key:${MATRIX_ID}`;
    const planned = planLocalDataPurge([recovery, recovery, OWNER, "day-slip-v2", "theme"], USER);
    expect(planned.map(entry => entry.key)).toEqual([recovery, OWNER, "day-slip-v2"]);
    // Geräteweiter Rust-Crypto-Store samt Metadatenbank, ohne Benutzer-ID.
    expect(matrixCryptoStoreNames()).toEqual([
      "matrix-js-sdk::matrix-sdk-crypto",
      "matrix-js-sdk::matrix-sdk-crypto-meta",
    ]);
  });

  it("fordert die Löschung für beide echten Datenbanken an", async () => {
    const deleted: string[] = [];
    const original = globalThis.indexedDB;
    Object.defineProperty(globalThis, "indexedDB", {
      configurable: true,
      value: {
        deleteDatabase: (name: string) => {
          deleted.push(name);
          const request: { onsuccess?: () => void; onerror?: () => void; onblocked?: () => void } = {};
          setTimeout(() => request.onsuccess?.(), 0);
          return request;
        },
      },
    });
    try {
      expect(await deleteMatrixCryptoStores()).toBe(2);
      expect(deleted).toEqual([
        "matrix-js-sdk::matrix-sdk-crypto",
        "matrix-js-sdk::matrix-sdk-crypto-meta",
      ]);
    } finally {
      Object.defineProperty(globalThis, "indexedDB", { configurable: true, value: original });
    }
  });

  it("bereinigt die Tageszettel-Offline-Kopie nur für das eigene Konto", () => {
    const own = `day-slip-offline-v1:day-slip-v2:${USER}:tenant`;
    const foreign = "day-slip-offline-v1:day-slip-v2:andere-person:tenant";
    const planned = planLocalDataPurge([own, foreign, "day-slip-v2", "day-slip-v2:user-a"], USER).map(item => item.key);

    expect(planned).toContain(own);
    expect(planned).not.toContain(foreign);
    // Die kontoungebundene Altkopie bleibt als eigener, ungebundener Bestand sichtbar.
    expect(classifyLocalDataKey("day-slip-v2", localDataIdentity(USER, ["day-slip-v2"]))).toMatchObject({ id: "day-slip-legacy", ownership: "unowned" });
  });

});
