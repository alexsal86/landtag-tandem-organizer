import { describe, expect, it } from "vitest";
import { briefingStatements, resolveBriefingKeyPoint, toggleBriefingKeyPoint } from "./briefingKeyPoints";
import { resolveDashboardKeyPoints } from "./dashboardFocus";

const preparation = {
  talking_point_items: [{ id: "a", point: "Radweg ausbauen" }, { id: "b", point: "Fördermittel sichern" }],
  facts_figures: "2 Mio. Euro\nBaustart 2027",
  qa_pairs: [{ id: "q1", question: "Kosten?", answer: "2 Mio." }],
};

describe("Das Wichtigste aus dem Briefing", () => {
  it("listet markierbare Aussagen mit stabilen Referenzen", () => {
    const statements = briefingStatements(preparation);
    expect(statements.map(statement => statement.ref)).toEqual([
      "talking_point_items:a", "talking_point_items:b", "facts:0", "facts:1", "qa_pairs:q1",
    ]);
    expect(statements.find(statement => statement.ref === "qa_pairs:q1")?.text).toBe("Kosten? → 2 Mio.");
    expect(briefingStatements({ talking_point_items: [{ id: "a", point: "X" }], talking_points: "X" }))
      .toHaveLength(1);
  });

  it("markiert nur Referenzen, ohne Text zu kopieren", () => {
    const entries = toggleBriefingKeyPoint([], "talking_point_items:a");
    expect(entries).toEqual([{ ref: "talking_point_items:a", visible: true }]);
    expect(Object.keys(entries[0])).toEqual(["ref", "visible"]);
    expect(toggleBriefingKeyPoint(entries, "talking_point_items:a")).toEqual([]);
  });

  it("begrenzt auf fünf Markierungen", () => {
    let entries = [];
    for (const ref of ["a", "b", "c", "d", "e"]) entries = toggleBriefingKeyPoint(entries, `talking_point_items:${ref}`);
    expect(entries).toHaveLength(5);
    expect(toggleBriefingKeyPoint(entries, "talking_point_items:f")).toHaveLength(5);
  });

  it("löst markierte Aussagen erst mit dem freigegebenen Briefing auf", () => {
    const marked = toggleBriefingKeyPoint([], "talking_point_items:a");
    const approved = resolveDashboardKeyPoints(marked, [], ref => resolveBriefingKeyPoint(ref, preparation));
    expect(approved).toEqual({ value: ["Radweg ausbauen"], source: "briefing" });
    expect(resolveDashboardKeyPoints(marked, [], ref => resolveBriefingKeyPoint(ref, null)))
      .toEqual({ value: [], source: "hidden" });
    expect(resolveBriefingKeyPoint("talking_point_items:fehlt", preparation)).toBeNull();
  });

  it("lässt manuelle Stichpunkte neben Markierungen bestehen", () => {
    const marked = toggleBriefingKeyPoint([{ text: "Manuell", visible: true }], "facts:0");
    const resolved = resolveDashboardKeyPoints(marked, [], ref => resolveBriefingKeyPoint(ref, preparation));
    expect(resolved.value).toEqual(["Manuell", "2 Mio. Euro"]);
    expect(resolveDashboardKeyPoints(marked, [], ref => resolveBriefingKeyPoint(ref, null)).value)
      .toEqual(["Manuell"]);
  });

  it("beachtet ausgeblendete Markierungen", () => {
    const hidden = [{ ref: "facts:0", visible: false }];
    expect(resolveDashboardKeyPoints(hidden, [], ref => resolveBriefingKeyPoint(ref, preparation)))
      .toEqual({ value: [], source: "hidden" });
  });
});
