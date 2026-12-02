import { describe, expect, it } from "vitest";
import { acknowledgeWrite, enqueueWrite, nextWrite, pendingKeys, recordFailure, shouldRetryAutomatically, writeBaseRevision, MAX_AUTOMATIC_ATTEMPTS, UNKNOWN_BASE_REVISION, type PendingWrite } from "./changeQueue";

const entry = (key: string, version: number, enqueuedAt: number, overrides: Partial<PendingWrite> = {}): PendingWrite => ({ key, version, enqueuedAt, attempts: 0, ...overrides });

describe("dauerhafte Änderungswarteschlange", () => {
  it("hält je Tag genau eine Fassung und behält die Reihenfolge", () => {
    const first = enqueueWrite([], entry("2026-12-01", 1, 10));
    const second = enqueueWrite(first, entry("2026-12-02", 1, 20));
    const updated = enqueueWrite(second, entry("2026-12-01", 2, 30));

    expect(updated).toHaveLength(2);
    // Neueste Fassung gewinnt, der Tag bleibt an seiner Stelle (kein Nachrücken).
    expect(updated[0]).toMatchObject({ key: "2026-12-01", version: 2, enqueuedAt: 10 });
    expect(pendingKeys(updated)).toEqual(["2026-12-01", "2026-12-02"]);
  });

  it("überträgt den ältesten offenen Tag zuerst", () => {
    const queue = [entry("b", 1, 20), entry("a", 1, 10)];
    expect(nextWrite(queue)?.key).toBe("a");
    expect(nextWrite([])).toBeUndefined();
  });

  it("bestätigt nur die tatsächlich übertragene Fassung", () => {
    const queue = [entry("a", 1, 10)];
    expect(acknowledgeWrite(queue, "a", 1)).toEqual([]);
    // Während der Übertragung neu bearbeitet: die neuere Fassung bleibt vorgemerkt.
    expect(acknowledgeWrite([entry("a", 3, 10)], "a", 1)).toEqual([entry("a", 3, 10)]);
    expect(acknowledgeWrite(queue, "b", 1)).toEqual(queue);
  });

  it("behält die beim Einreihen festgehaltene Grundlage und den Ausgangsstand", () => {
    const started = { ...entry("a", 1, 10), baseRevision: 4, baseData: { html: "<p>alt</p>", plainText: "alt" } };
    const updated = enqueueWrite([started], { ...started, version: 2 });

    expect(updated[0]).toMatchObject({ version: 2, baseRevision: 4 });
    expect(updated[0].baseData?.plainText).toBe("alt");
  });

  it("schreibt nie ungeprüft auf einer unbekannten oder fremden Revision", () => {
    // Die persistierte Grundlage der ungespeicherten Änderung gilt.
    expect(writeBaseRevision({ ...entry("a", 1, 10), baseRevision: 4 })).toBe(4);
    // Eine bewusst als neu bekannte Zeile setzt auf Revision 0 auf.
    expect(writeBaseRevision({ ...entry("a", 1, 10), baseRevision: null })).toBeNull();
    // Altbestand ohne Grundlage erzwingt einen Konflikt, statt eine aktuelle Revision zu übernehmen.
    expect(writeBaseRevision(entry("a", 1, 10))).toBe(UNKNOWN_BASE_REVISION);
    expect(writeBaseRevision(undefined)).toBe(UNKNOWN_BASE_REVISION);
  });

  it("verliert bei einem Fehlschlag keine Fassung und zählt die Versuche", () => {
    const failed = recordFailure([entry("a", 2, 10)], "a", 2, "offline");
    expect(failed[0]).toMatchObject({ key: "a", version: 2, attempts: 1, lastError: "offline" });
    expect(pendingKeys(failed)).toEqual(["a"]);

    let queue = failed;
    for (let attempt = 1; attempt < MAX_AUTOMATIC_ATTEMPTS; attempt += 1) {
      queue = recordFailure(queue, "a", 2, "offline");
    }
    expect(queue[0].attempts).toBe(MAX_AUTOMATIC_ATTEMPTS);
    // Nach den automatischen Versuchen bleibt der Eintrag für manuelles Wiederholen/Neustart.
    expect(shouldRetryAutomatically(queue[0])).toBe(false);
    expect(shouldRetryAutomatically(entry("a", 1, 10))).toBe(true);
  });
});
