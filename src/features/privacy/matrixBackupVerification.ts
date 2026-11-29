/**
 * Technische Prüfung der Matrix-Schlüsselsicherung.
 *
 * „Ich habe eine Kopie“ war bisher eine reine Angabe: Fehler beim Einrichten von
 * Secret Storage, Cross-Signing oder Key Backup wurden nur protokolliert, und
 * der Schlüssel galt trotzdem als gesichert. Diese Prüfung belegt stattdessen,
 * dass die Sicherung wirklich steht:
 *
 * - Secret Storage ist bereit und hat einen Standardschlüssel.
 * - Der gespeicherte Cross-Signing-Schlüssel und der Sicherungsschlüssel lassen
 *   sich mit dem Wiederherstellungsschlüssel entschlüsseln
 *   (`secretStorageKeyValidityMap`) – das ist der eigentliche
 *   Wiederherstellungs-Rücklesetest.
 * - Es gibt eine aktive Schlüsselsicherung, sie ist von einem vertrauenswürdigen
 *   Gerät signiert und der lokale Schlüssel passt dazu.
 *
 * Die Regeln sind rein; die Matrix-Aufrufe werden über eine schmale Schnittstelle
 * hereingereicht, damit der Selbsttest ohne Matrix prüfen kann.
 */

export type SecretStorageStatusLike = {
  ready?: boolean;
  defaultKeyId?: string | null;
  secretStorageKeyValidityMap?: Record<string, boolean | undefined>;
};

export type BackupTrustLike = {
  trusted?: boolean;
  matchesDecryptionKey?: boolean;
};

export type KeyBackupInfoLike = { version?: string };

export type RecoveryBackupFacts = {
  secretStorage: SecretStorageStatusLike | null;
  activeBackupVersion: string | null;
  backupTrust: BackupTrustLike | null;
};

export type RecoveryBackupCheck = {
  ok: boolean;
  problems: string[];
  verified: {
    secretStorageReady: boolean;
    defaultKeyId: string | null;
    backupVersion: string | null;
    backupTrusted: boolean;
    backupKeyMatches: boolean;
    /** Rücklesetest: gespeicherte Geheimnisse mit diesem Schlüssel entschlüsselbar. */
    storedSecretsReadable: boolean;
  };
};

/** Geheimnisse, ohne die eine Wiederherstellung nicht gelingt. */
export const RECOVERY_SECRET_NAMES = ["m.cross_signing.master", "m.megolm_backup.v1"] as const;

export function failedRecoveryBackupCheck(message: string): RecoveryBackupCheck {
  return {
    ok: false,
    problems: [message],
    verified: {
      secretStorageReady: false,
      defaultKeyId: null,
      backupVersion: null,
      backupTrusted: false,
      backupKeyMatches: false,
      storedSecretsReadable: false,
    },
  };
}

/** Prüft die Tatsachen; jeder fehlende Beleg ist ein Problem. */
export function verifyRecoveryBackup(facts: RecoveryBackupFacts): RecoveryBackupCheck {
  const problems: string[] = [];
  const status = facts.secretStorage;
  const secretStorageReady = status?.ready === true;
  const defaultKeyId = typeof status?.defaultKeyId === "string" && status.defaultKeyId.trim() ? status.defaultKeyId : null;
  const validity = status?.secretStorageKeyValidityMap ?? {};
  const storedSecretsReadable = RECOVERY_SECRET_NAMES.every(name => validity[name] === true);
  const backupVersion = facts.activeBackupVersion?.trim() || null;
  const backupTrusted = facts.backupTrust?.trusted === true;
  const backupKeyMatches = facts.backupTrust?.matchesDecryptionKey === true;

  if (!secretStorageReady) problems.push("Secret Storage ist nicht eingerichtet oder nicht entsperrt.");
  if (!defaultKeyId) problems.push("Secret Storage hat keinen Schlüssel.");
  if (validity["m.cross_signing.master"] !== true) {
    problems.push("Der gespeicherte Cross-Signing-Schlüssel lässt sich mit diesem Wiederherstellungsschlüssel nicht entschlüsseln.");
  }
  if (validity["m.megolm_backup.v1"] !== true) {
    problems.push("Der gespeicherte Sicherungsschlüssel lässt sich mit diesem Wiederherstellungsschlüssel nicht entschlüsseln.");
  }
  if (!backupVersion) problems.push("Es ist keine aktive Schlüsselsicherung eingerichtet.");
  if (!facts.backupTrust) problems.push("Die Schlüsselsicherung wurde nicht geprüft.");
  else {
    if (!backupTrusted) problems.push("Die Schlüsselsicherung ist nicht von einem vertrauenswürdigen Gerät signiert.");
    if (!backupKeyMatches) problems.push("Der Wiederherstellungsschlüssel passt nicht zur Schlüsselsicherung.");
  }

  return {
    ok: problems.length === 0,
    problems,
    verified: { secretStorageReady, defaultKeyId, backupVersion, backupTrusted, backupKeyMatches, storedSecretsReadable },
  };
}

/** Schmale Sicht auf `CryptoApi`, damit die Prüfung testbar bleibt. */
export type RecoveryCryptoApi = {
  getSecretStorageStatus?: () => Promise<SecretStorageStatusLike>;
  getActiveSessionBackupVersion: () => Promise<string | null>;
  getKeyBackupInfo: () => Promise<KeyBackupInfoLike | null>;
  isKeyBackupTrusted: (info: KeyBackupInfoLike) => Promise<BackupTrustLike>;
};

/**
 * Liest den tatsächlichen Zustand. Fehler beim Lesen werden zu fehlenden
 * Belegen – nie zu einem stillen Erfolg.
 */
export async function readRecoveryBackupFacts(api: RecoveryCryptoApi): Promise<RecoveryBackupFacts> {
  let secretStorage: SecretStorageStatusLike | null = null;
  if (typeof api.getSecretStorageStatus === "function") {
    try { secretStorage = await api.getSecretStorageStatus(); } catch { secretStorage = null; }
  }

  let activeBackupVersion: string | null = null;
  try { activeBackupVersion = await api.getActiveSessionBackupVersion(); } catch { activeBackupVersion = null; }

  let backupTrust: BackupTrustLike | null = null;
  const info = await api.getKeyBackupInfo().catch(() => null);
  if (info) {
    try { backupTrust = await api.isKeyBackupTrusted(info); } catch { backupTrust = null; }
  }

  return { secretStorage, activeBackupVersion, backupTrust };
}
