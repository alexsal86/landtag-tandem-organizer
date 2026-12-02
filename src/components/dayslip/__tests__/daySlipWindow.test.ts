import { describe, expect, it } from "vitest";
import {
  archivePageHasMore,
  DAY_SLIP_ARCHIVE_PAGE_SIZE,
  DAY_SLIP_LOAD_WINDOW_DAYS,
  dayKeyDaysBefore,
  daySlipWindowStart,
  isInDaySlipWindow,
  oldestCompletedDayKey,
  pruneDaySlipStore,
} from "../daySlipWindow";
import { toParagraphHtml, type DaySlipStore } from "../dayslipTypes";

const text = (value: string) => ({ html: toParagraphHtml({ id: "a", text: value }), plainText: value, struckLineIds: [] });

describe("mehrjähriger Ladeumfang", () => {
  it("beginnt das Arbeitsfenster feste 45 Tage vor heute und enthält Zukunftstage", () => {
    expect(daySlipWindowStart("2026-12-01")).toBe(dayKeyDaysBefore("2026-12-01", DAY_SLIP_LOAD_WINDOW_DAYS));
    expect(daySlipWindowStart("2026-12-01")).toBe("2026-10-17");
    expect(isInDaySlipWindow("2026-10-17", "2026-12-01")).toBe(true);
    expect(isInDaySlipWindow("2026-10-16", "2026-12-01")).toBe(false);
    expect(isInDaySlipWindow("2027-01-05", "2026-12-01")).toBe(true);
  });

  it("begrenzt die lokale Kopie auf das Fenster, behält aber ungespeicherte Tage", () => {
    const store: DaySlipStore = {
      "2019-03-04": text("Alt und gespeichert"),
      "2026-10-17": text("Fenstergrenze"),
      "2026-12-01": text("Heute"),
      "2027-01-02": text("Vorplanung"),
    };

    const pruned = pruneDaySlipStore(store, { todayKey: "2026-12-01" });
    expect(Object.keys(pruned.store).sort()).toEqual(["2026-10-17", "2026-12-01", "2027-01-02"]);
    expect(pruned.removed).toBe(1);

    const withDirty = pruneDaySlipStore(store, { todayKey: "2026-12-01", keep: ["2019-03-04"] });
    expect(Object.keys(withDirty.store)).toContain("2019-03-04");
  });

  it("nimmt den ältesten abgeschlossenen Tag als Anker für die nächste Seite", () => {
    const store: DaySlipStore = {
      "2026-10-01": { ...text("A"), completedAt: "2026-10-01T18:00:00.000Z" },
      "2026-09-01": { ...text("B"), completedAt: "2026-09-01T18:00:00.000Z" },
      "2026-11-30": text("Offen"),
    };

    expect(oldestCompletedDayKey(store)).toBe("2026-09-01");
    expect(oldestCompletedDayKey({ "2026-11-30": text("Offen") })).toBeUndefined();
  });

  it("erkennt weitere Seiten nur bei voller Seite", () => {
    expect(archivePageHasMore(DAY_SLIP_ARCHIVE_PAGE_SIZE)).toBe(true);
    expect(archivePageHasMore(DAY_SLIP_ARCHIVE_PAGE_SIZE - 1)).toBe(false);
    expect(archivePageHasMore(3, 10)).toBe(false);
  });
});
