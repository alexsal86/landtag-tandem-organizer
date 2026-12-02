import { describe, expect, it } from "vitest";
import { DEFAULT_DAY_TEMPLATES, type DaySlipSettings, type DaySlipStore } from "../dayslipTypes";
import { clearLegacyDaySlipData, hasLegacyDaySlipData, LEGACY_DAY_SLIP_KEYS, planLegacyMigration, readLegacyDaySlipData } from "../daySlipLegacyMigration";

const memoryStorage = (entries: Record<string, string> = {}) => {
  const map = new Map(Object.entries(entries));
  return {
    getItem: (key: string) => map.get(key) ?? null,
    removeItem: (key: string) => { map.delete(key); },
    has: (key: string) => map.has(key),
  };
};

const settings = (overrides: Partial<DaySlipSettings> = {}): DaySlipSettings => ({
  recurringItems: [],
  dayTemplates: DEFAULT_DAY_TEMPLATES,
  weekdayTemplates: {},
  weekPlan: null,
  ...overrides,
});

const day = (text: string) => ({ html: `<p data-line-id="a">${text}</p>`, plainText: text });

describe("kontoungebundene Altkopie", () => {
  it("liest nur gültige Tage, Routinen und Vorlagen", () => {
    const storage = memoryStorage({
      "day-slip-v2": JSON.stringify({ "2026-01-05": day("Alter Zettel"), kaputt: 42 }),
      "day-slip-recurring-v2": JSON.stringify(["Postfach leeren", { id: "r1", text: "Jour fixe", weekday: "monday" }, "  "]),
      "day-slip-day-templates-v1": "kein JSON",
    });

    const legacy = readLegacyDaySlipData(storage);

    expect(Object.keys(legacy.days)).toEqual(["2026-01-05"]);
    expect(legacy.recurringItems).toEqual([
      { id: "legacy-0", text: "Postfach leeren", weekday: "all" },
      { id: "r1", text: "Jour fixe", weekday: "monday" },
    ]);
    // Ungültige Vorlagen erfinden keine Standardvorlagen.
    expect(legacy.dayTemplates).toBeUndefined();
    expect(hasLegacyDaySlipData(legacy)).toBe(true);
  });

  it("meldet keinen Altbestand, wenn nichts Verwertbares vorliegt", () => {
    const legacy = readLegacyDaySlipData(memoryStorage({ "day-slip-v2": "{}" }));
    expect(hasLegacyDaySlipData(legacy)).toBe(false);
  });

  it("übernimmt nur fehlende Tage und lässt vorhandene gewinnen", () => {
    const legacy = { days: { "2026-01-05": day("Alt"), "2026-01-06": day("Nur alt") }, recurringItems: [], dayTemplates: undefined } as const;
    const store: DaySlipStore = { "2026-01-05": day("Eigener Stand") };

    const plan = planLegacyMigration({ legacy, store, settings: settings() });

    expect(plan.importedDays).toBe(1);
    expect(plan.store["2026-01-05"].plainText).toBe("Eigener Stand");
    expect(plan.store["2026-01-06"].plainText).toBe("Nur alt");
  });

  it("übernimmt Einstellungen nur in ein noch leeres Konto", () => {
    const legacy = { days: {}, recurringItems: [{ id: "legacy-0", text: "Postfach leeren", weekday: "all" as const }], dayTemplates: undefined };
    const empty = planLegacyMigration({ legacy, store: {}, settings: settings() });
    expect(empty.settings.recurringItems).toEqual(legacy.recurringItems);
    expect(empty.importedDays).toBe(0);

    const own = settings({ recurringItems: [{ id: "own", text: "Eigene Routine", weekday: "friday" }] });
    expect(planLegacyMigration({ legacy, store: {}, settings: own }).settings.recurringItems).toEqual(own.recurringItems);
  });

  it("löscht ausschließlich die kontoungebundenen Schlüssel", () => {
    const storage = memoryStorage({
      "day-slip-v2": "{}",
      "day-slip-recurring-v2": "[]",
      "day-slip-day-templates-v1": "[]",
      "day-slip-v2:user-a:tenant": "{}",
    });

    const removed = clearLegacyDaySlipData(storage);

    expect(removed).toBe(LEGACY_DAY_SLIP_KEYS.length);
    for (const key of LEGACY_DAY_SLIP_KEYS) expect(storage.has(key)).toBe(false);
    // Kontogebundene Kopien bleiben unberührt.
    expect(storage.has("day-slip-v2:user-a:tenant")).toBe(true);
  });
});
