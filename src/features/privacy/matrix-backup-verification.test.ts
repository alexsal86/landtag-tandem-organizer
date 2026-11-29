import { describe, expect, it } from "vitest";
import {
  failedRecoveryBackupCheck,
  readRecoveryBackupFacts,
  verifyRecoveryBackup,
  type RecoveryBackupFacts,
  type RecoveryCryptoApi,
} from "./matrixBackupVerification";

const good = (): RecoveryBackupFacts => ({
  secretStorage: {
    ready: true,
    defaultKeyId: "key-1",
    secretStorageKeyValidityMap: {
      "m.cross_signing.master": true,
      "m.megolm_backup.v1": true,
    },
  },
  activeBackupVersion: "7",
  backupTrust: { trusted: true, matchesDecryptionKey: true },
});

describe("Technische Prüfung der Schlüsselsicherung", () => {
  it("bestätigt nur, wenn Secret Storage, Rücklesetest und Backup stimmen", () => {
    const check = verifyRecoveryBackup(good());
    expect(check.ok).toBe(true);
    expect(check.problems).toEqual([]);
    expect(check.verified).toMatchObject({
      secretStorageReady: true,
      defaultKeyId: "key-1",
      backupVersion: "7",
      backupTrusted: true,
      backupKeyMatches: true,
      storedSecretsReadable: true,
    });
  });

  it("meldet fehlenden Secret Storage statt Erfolg", () => {
    const check = verifyRecoveryBackup({ ...good(), secretStorage: { ready: false } });
    expect(check.ok).toBe(false);
    expect(check.problems).toContain("Secret Storage ist nicht eingerichtet oder nicht entsperrt.");
    expect(check.problems).toContain("Secret Storage hat keinen Schlüssel.");
  });

  it("erkennt einen Schlüssel, der die gespeicherten Geheimnisse nicht entschlüsselt", () => {
    const facts = good();
    facts.secretStorage = {
      ...facts.secretStorage,
      secretStorageKeyValidityMap: { "m.cross_signing.master": true, "m.megolm_backup.v1": false },
    };
    const check = verifyRecoveryBackup(facts);
    expect(check.ok).toBe(false);
    expect(check.verified.storedSecretsReadable).toBe(false);
    expect(check.problems.join(" ")).toContain("Sicherungsschlüssel");
  });

  it("verlangt eine aktive, vertrauenswürdige Sicherung mit passendem Schlüssel", () => {
    const withoutBackup = verifyRecoveryBackup({ ...good(), activeBackupVersion: null, backupTrust: null });
    expect(withoutBackup.problems).toContain("Es ist keine aktive Schlüsselsicherung eingerichtet.");
    expect(withoutBackup.problems).toContain("Die Schlüsselsicherung wurde nicht geprüft.");

    const untrusted = verifyRecoveryBackup({ ...good(), backupTrust: { trusted: false, matchesDecryptionKey: true } });
    expect(untrusted.problems).toContain("Die Schlüsselsicherung ist nicht von einem vertrauenswürdigen Gerät signiert.");

    const wrongKey = verifyRecoveryBackup({ ...good(), backupTrust: { trusted: true, matchesDecryptionKey: false } });
    expect(wrongKey.problems).toContain("Der Wiederherstellungsschlüssel passt nicht zur Schlüsselsicherung.");
  });

  it("beschreibt einen nicht verbundenen Zustand als Fehlschlag", () => {
    const check = failedRecoveryBackupCheck("Matrix ist nicht verbunden.");
    expect(check.ok).toBe(false);
    expect(check.problems).toEqual(["Matrix ist nicht verbunden."]);
  });
});

describe("Zustand aus der CryptoApi lesen", () => {
  it("übernimmt die tatsächlichen Werte", async () => {
    const api: RecoveryCryptoApi = {
      getSecretStorageStatus: async () => good().secretStorage ?? {},
      getActiveSessionBackupVersion: async () => "7",
      getKeyBackupInfo: async () => ({ version: "7" }),
      isKeyBackupTrusted: async () => ({ trusted: true, matchesDecryptionKey: true }),
    };
    const facts = await readRecoveryBackupFacts(api);
    expect(facts.activeBackupVersion).toBe("7");
    expect(verifyRecoveryBackup(facts).ok).toBe(true);
  });

  it("macht Lesefehler zu fehlenden Belegen, nie zu Erfolg", async () => {
    const api: RecoveryCryptoApi = {
      getSecretStorageStatus: async () => { throw new Error("kaputt"); },
      getActiveSessionBackupVersion: async () => { throw new Error("kaputt"); },
      getKeyBackupInfo: async () => ({ version: "7" }),
      isKeyBackupTrusted: async () => { throw new Error("kaputt"); },
    };
    const facts = await readRecoveryBackupFacts(api);
    expect(facts).toEqual({ secretStorage: null, activeBackupVersion: null, backupTrust: null });
    expect(verifyRecoveryBackup(facts).ok).toBe(false);
  });

  it("kommt ohne Sicherung auf dem Server zurecht", async () => {
    const api: RecoveryCryptoApi = {
      getActiveSessionBackupVersion: async () => null,
      getKeyBackupInfo: async () => null,
      isKeyBackupTrusted: async () => ({ trusted: true, matchesDecryptionKey: true }),
    };
    const facts = await readRecoveryBackupFacts(api);
    expect(facts.backupTrust).toBeNull();
    expect(verifyRecoveryBackup(facts).ok).toBe(false);
  });
});
