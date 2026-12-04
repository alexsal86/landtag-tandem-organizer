import { describe, expect, it } from "vitest";
import { parseDaySlipListPrefs, serializeDaySlipListPrefs } from "../daySlipListModel";

describe("gemerkte Listenansicht", () => {
  it("liest Filter und Ansicht", () => {
    expect(parseDaySlipListPrefs('{"filter":"open","grouped":false}')).toEqual({ filter: "open", grouped: false });
  });

  it("fällt bei Unbekanntem einzeln auf den Standard zurück", () => {
    expect(parseDaySlipListPrefs('{"filter":"linked","grouped":"nein"}')).toEqual({ filter: "linked", grouped: true });
    expect(parseDaySlipListPrefs('{"filter":"kaputt"}')).toEqual({ filter: "all", grouped: true });
    expect(parseDaySlipListPrefs("{")).toEqual({ filter: "all", grouped: true });
    expect(parseDaySlipListPrefs(null)).toEqual({ filter: "all", grouped: true });
  });

  it("schreibt und liest denselben Stand", () => {
    const prefs = { filter: "urgent" as const, grouped: false };
    expect(parseDaySlipListPrefs(serializeDaySlipListPrefs(prefs))).toEqual(prefs);
  });
});
