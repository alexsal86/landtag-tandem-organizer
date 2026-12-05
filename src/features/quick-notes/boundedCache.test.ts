import { describe, expect, it } from "vitest";
import {
  MAX_REVISIONS_PER_NOTE,
  recordRevision,
  resolveRevision,
  touchBounded,
} from "./boundedCache";

describe("bounded note caches", () => {
  it("hält die Obergrenze ein und entfernt den ältesten Eintrag zuerst", () => {
    const map = new Map<string, number>();
    for (let index = 0; index < 5; index += 1) touchBounded(map, `n${index}`, index, 3);

    expect([...map.keys()]).toEqual(["n2", "n3", "n4"]);
  });

  it("sortiert einen erneut gelesenen Eintrag als jüngsten ein", () => {
    const map = new Map<string, number>();
    touchBounded(map, "a", 1, 2);
    touchBounded(map, "b", 2, 2);
    touchBounded(map, "a", 3, 2);
    touchBounded(map, "c", 4, 2);

    expect([...map.keys()]).toEqual(["a", "c"]);
    expect(map.get("a")).toBe(3);
  });

  it("begrenzt die Revisionskette je Notiz und behält die jüngsten Sprünge", () => {
    const store = new Map<string, Map<number, number>>();
    for (let base = 0; base < MAX_REVISIONS_PER_NOTE + 5; base += 1) {
      recordRevision(store, "note", base, base + 1);
    }

    const lineage = store.get("note")!;
    expect(lineage.size).toBe(MAX_REVISIONS_PER_NOTE);
    expect(lineage.has(0)).toBe(false);
    expect(lineage.get(MAX_REVISIONS_PER_NOTE + 4)).toBe(MAX_REVISIONS_PER_NOTE + 5);
  });

  it("begrenzt die Zahl der Notizen mit eigener Revisionskette", () => {
    const store = new Map<string, Map<number, number>>();
    for (let index = 0; index < 4; index += 1) recordRevision(store, `n${index}`, 1, 2, 2);

    expect([...store.keys()]).toEqual(["n2", "n3"]);
  });

  it("folgt der Kette bis zum letzten eigenen Stand", () => {
    const store = new Map<string, Map<number, number>>();
    recordRevision(store, "note", 4, 5);
    recordRevision(store, "note", 5, 6);

    expect(resolveRevision(store, "note", 4)).toBe(6);
    expect(resolveRevision(store, "note", 5)).toBe(6);
  });

  it("liefert unbekannte Stände unverändert und bricht Zyklen ab", () => {
    const store = new Map<string, Map<number, number>>([[ "note", new Map([[1, 2], [2, 1]]) ]]);

    expect(resolveRevision(store, "note", 9)).toBe(9);
    expect(resolveRevision(store, "note", undefined)).toBeUndefined();
    expect(resolveRevision(new Map(), "note", 3)).toBe(3);
    expect([1, 2]).toContain(resolveRevision(store, "note", 1));
  });
});
