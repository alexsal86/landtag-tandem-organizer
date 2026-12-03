import { describe, expect, it } from "vitest";
import { applyOutlineAction, MAX_DAY_SLIP_INDENT, type DaySlipOutlineLine } from "../daySlipOutline";
import { extractLinesFromHtml, toParagraphHtml } from "../dayslipTypes";

const line = (id: string, indent = 0): DaySlipOutlineLine => ({ id, indent });
const ids = (lines: DaySlipOutlineLine[]) => lines.map(entry => entry.id).join();
const levels = (lines: DaySlipOutlineLine[]) => lines.map(entry => entry.indent).join();

describe("Tageszettel-Gliederung", () => {
  it("rückt Teilschritte mit Tab unter die Pressemitteilung ein", () => {
    const draft: DaySlipOutlineLine[] = [line("pm"), line("s1"), line("s2"), line("s3")];
    let outline = applyOutlineAction(draft, 1, "indent");
    outline = applyOutlineAction(outline, 2, "indent");
    outline = applyOutlineAction(outline, 3, "indent");
    expect(ids(outline)).toBe("pm,s1,s2,s3");
    expect(levels(outline)).toBe("0,1,1,1");
    // Die Entwurfsliste bleibt unverändert; der Editor bekommt eine neue Liste.
    expect(levels(draft)).toBe("0,0,0,0");
    // Ein zweites Tab macht den Teilschritt zum Unterpunkt des vorigen Teilschritts.
    expect(levels(applyOutlineAction(outline, 2, "indent"))).toBe("0,1,2,1");
    expect(MAX_DAY_SLIP_INDENT).toBe(3);
  });

  it("lässt die erste Zeile ohne Elternzeile und über drei Ebenen hinaus unangetastet", () => {
    const first: DaySlipOutlineLine[] = [line("pm"), line("s1")];
    expect(applyOutlineAction(first, 0, "indent")).toBe(first);
    // Der Vorgänger ist eine flache Zeile, die Zeile selbst ein Unterpunkt: keine Elternzeile.
    const childWithoutParent = [line("pm"), line("s1", 1)];
    expect(applyOutlineAction(childWithoutParent, 1, "indent")).toEqual(childWithoutParent);
    const deepest = [line("a"), line("b", 3)];
    expect(applyOutlineAction(deepest, 1, "indent")).toBe(deepest);
    const flat = [line("a"), line("b")];
    expect(applyOutlineAction(flat, 1, "outdent")).toBe(flat);
    expect(applyOutlineAction(flat, 0, "outdent")).toBe(flat);
  });

  it("rückt mit Shift+Tab samt Unterpunkten wieder aus", () => {
    const outline = [line("pm"), line("s1", 1), line("s1a", 2), line("s1b", 2), line("s2", 1)];
    const flat = applyOutlineAction(outline, 1, "outdent");
    expect(levels(flat)).toBe("0,0,1,1,1");
    expect(ids(flat)).toBe("pm,s1,s1a,s1b,s2");
    // Die oberste Zeile lässt sich nicht weiter ausrücken.
    expect(applyOutlineAction(flat, 0, "outdent")).toBe(flat);
  });

  it("verschiebt mit Alt+↑/↓ die Zeile samt ihren Unterpunkten", () => {
    const outline = [line("pm"), line("s1"), line("s1a", 1), line("s2")];
    const down = applyOutlineAction(outline, 1, "down");
    expect(ids(down)).toBe("pm,s2,s1,s1a");
    expect(levels(down)).toBe("0,0,0,1");
    expect(ids(applyOutlineAction(down, 2, "up"))).toBe("pm,s1,s1a,s2");
    // Ohne Geschwisterzeile bleibt die Zeile stehen: erste Zeile und letzter Teilschritt.
    expect(applyOutlineAction(outline, 0, "up")).toBe(outline);
    expect(applyOutlineAction(outline, 3, "down")).toBe(outline);
    // Vor der Elternzeile gibt es keine Geschwisterzeile zum Tauschen.
    expect(applyOutlineAction(outline, 2, "up")).toBe(outline);
    const topLevel = [line("a"), line("b")];
    expect(ids(applyOutlineAction(topLevel, 1, "up"))).toBe("b,a");
    expect(ids(applyOutlineAction(topLevel, 0, "down"))).toBe("b,a");
  });

  it("behält die Einrückung im gespeicherten HTML", () => {
    const html = toParagraphHtml({ id: "step", text: "Teilschritt", indent: 2 });
    expect(html).toContain('data-indent="2"');
    expect(extractLinesFromHtml(html)[0]).toMatchObject({ id: "step", text: "Teilschritt", indent: 2 });
    expect(toParagraphHtml({ id: "top", text: "Pressemitteilung" })).not.toContain("data-indent");
  });
});
