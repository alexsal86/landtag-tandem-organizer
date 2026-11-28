import { beforeEach, describe, expect, it } from "vitest";
import {
  classifyLocalDataKey,
  matrixCryptoStoreNames,
  planLocalDataPurge,
  purgeLocalDataKeys,
} from "./localData";

describe("sensible lokale Bestände", () => {
  beforeEach(() => localStorage.clear());

  it("ordnet Geheimnisse, Inhalte und Verläufe den passenden Regeln zu", () => {
    expect(classifyLocalDataKey("matrix_recovery_key:u1", "u1")).toMatchObject({
      id: "matrix-recovery-key",
      category: "secret",
      ownership: "user",
    });
    expect(classifyLocalDataKey("matrix_device_id:u1", "u1")?.category).toBe("secret");
    expect(classifyLocalDataKey("day-slip-v2:u1:t1", "u1")?.id).toBe("day-slip-cache");
    expect(classifyLocalDataKey("day-slip-v2", "u1")).toMatchObject({ id: "day-slip-legacy", ownership: "unowned" });
    expect(classifyLocalDataKey("global-search-recent", "u1")?.category).toBe("activity");
    expect(classifyLocalDataKey("nav-recently-visited", "u1")?.category).toBe("activity");
    expect(classifyLocalDataKey("custom_notification_sound", "u1")?.category).toBe("content");
    expect(classifyLocalDataKey("selftest:runs:v2:t1:u1", "u1")?.id).toBe("selftest-runs");
  });

  it("lässt fremde Benutzer und reine Einstellungen unangetastet", () => {
    expect(classifyLocalDataKey("matrix_recovery_key:u2", "u1")).toBeUndefined();
    expect(classifyLocalDataKey("day-slip-v2:u2:t1", "u1")).toBeUndefined();
    expect(classifyLocalDataKey("selftest:runs:v2:t1:u2", "u1")).toBeUndefined();
    expect(classifyLocalDataKey("theme", "u1")).toBeUndefined();
    expect(classifyLocalDataKey("featureFlags", "u1")).toBeUndefined();
  });

  it("zählt Notiz-Entwürfe nicht doppelt", () => {
    expect(classifyLocalDataKey("quick-note-draft:u1:t1:capture", "u1")).toBeUndefined();
  });

  it("entfernt nur geplante Schlüssel und meldet die Anzahl je Bestand", () => {
    localStorage.setItem("matrix_recovery_key:u1", "geheim");
    localStorage.setItem("matrix_recovery_key:u2", "fremd");
    localStorage.setItem("day-slip-v2:u1:t1", "{}");
    localStorage.setItem("day-slip-v2:u2:t1", "{}");
    localStorage.setItem("global-search-recent", "[]");
    localStorage.setItem("theme", "dark");

    const entries = purgeLocalDataKeys("u1");

    expect(localStorage.getItem("matrix_recovery_key:u1")).toBeNull();
    expect(localStorage.getItem("day-slip-v2:u1:t1")).toBeNull();
    expect(localStorage.getItem("global-search-recent")).toBeNull();
    expect(localStorage.getItem("matrix_recovery_key:u2")).toBe("fremd");
    expect(localStorage.getItem("day-slip-v2:u2:t1")).toBe("{}");
    expect(localStorage.getItem("theme")).toBe("dark");
    expect(entries.find(entry => entry.id === "matrix-recovery-key")).toMatchObject({ removed: 1, category: "secret" });
    expect(entries.reduce((sum, entry) => sum + entry.removed, 0)).toBe(3);
  });

  it("plant jeden Schlüssel nur einmal und nennt die Matrix-Speicher", () => {
    const planned = planLocalDataPurge(
      ["matrix_recovery_key:u1", "matrix_recovery_key:u1", "day-slip-v2", "theme"],
      "u1",
    );
    expect(planned.map(entry => entry.key)).toEqual(["matrix_recovery_key:u1", "day-slip-v2"]);
    expect(matrixCryptoStoreNames("u1")).toEqual([
      "matrix-js-sdk:crypto:u1",
      "matrix-rust-sdk-crypto-u1",
    ]);
  });
});
