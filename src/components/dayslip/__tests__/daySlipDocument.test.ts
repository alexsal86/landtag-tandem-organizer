import { describe, expect, it } from "vitest";
import { DAY_SLIP_SCHEMA_VERSION, linesFromNodes, normalizeDaySlipDay, normalizeDaySlipStore, plainTextFromHtml } from "../daySlipDocument";
import { extractLinesFromHtml, toParagraphHtml } from "../dayslipTypes";

const p = (id: string, text: string, done = false) =>
  toParagraphHtml({ id, text }).replace("<p ", `<p${done ? ' data-done="true"' : ""} `);

const nodesFor = (lines: Array<{ id: string; text: string; done?: boolean }>) => JSON.stringify({
  root: {
    type: "root",
    children: lines.map(line => ({
      type: "dayslip-line",
      version: 1,
      lineId: line.id,
      ...(line.done === undefined ? {} : { done: line.done }),
      children: [{ type: "text", text: line.text, format: 0, detail: 0, mode: "normal", style: "", version: 1 }],
      direction: null,
      format: "",
      indent: 0,
      textFormat: 0,
      textStyle: "",
    })),
  },
});

const day = (overrides: Record<string, unknown> = {}) => ({ html: p("a", "Erste Zeile"), plainText: "", struckLineIds: [], ...overrides });

/** Liest die im HTML markierten erledigten Zeilen – Attributreihenfolge ist bedeutungslos. */
const doneInHtml = (html: string) => Array.from(
  new DOMParser().parseFromString(html, "text/html").querySelectorAll<HTMLParagraphElement>('p[data-done="true"]'),
  paragraph => paragraph.dataset.lineId,
);

describe("kanonisches Tageszettel-Dokument", () => {
  it("leitet Klartext immer aus dem HTML ab, auch wenn er vorher anders gespeichert war", () => {
    const doc = normalizeDaySlipDay(day({
      html: p("a", "Erste Zeile") + p("b", "Zweite Zeile"),
      plainText: "veralteter Klartext",
    }))!;

    expect(doc.plainText).toBe("Erste Zeile\nZweite Zeile");
    expect(doc.plainText).toBe(plainTextFromHtml(doc.html));
    expect(doc.schemaVersion).toBe(DAY_SLIP_SCHEMA_VERSION);
  });

  it("übernimmt die alte Erledigungsliste und spiegelt sie nur noch als data-done", () => {
    const doc = normalizeDaySlipDay({ html: p("a", "Offen") + p("b", "Alt erledigt"), plainText: "", struckLines: ["b"] })!;

    expect(doc.struckLineIds).toEqual(["b"]);
    expect(doc.struckLines).toBeUndefined();
    expect(doneInHtml(doc.html)).toEqual(["b"]);
  });

  it("vereint HTML-Häkchen und Liste, damit Anzeige und Randspalte nie auseinanderlaufen", () => {
    const doc = normalizeDaySlipDay({
      html: p("a", "Im HTML erledigt", true) + p("b", "Nur in der Liste"),
      plainText: "",
      struckLineIds: ["b"],
    })!;

    expect(doc.struckLineIds.sort()).toEqual(["a", "b"]);
    expect(doneInHtml(doc.html).sort()).toEqual(["a", "b"]);
  });

  it("behält den Editorstand nur, wenn er zeilengleich zum HTML ist", () => {
    const html = p("a", "Erste Zeile") + p("b", "Zweite Zeile");
    const matching = normalizeDaySlipDay(day({ html, nodes: nodesFor([{ id: "a", text: "Erste Zeile" }, { id: "b", text: "Zweite Zeile" }]) }))!;
    expect(matching.nodes).toBeDefined();

    const stale = normalizeDaySlipDay(day({ html, nodes: nodesFor([{ id: "a", text: "Alte Fassung" }]) }))!;
    // Der Cache widerspricht dem Inhalt: Er wird verworfen, statt eine zweite Wahrheit zu transportieren.
    expect(stale.nodes).toBeUndefined();
    expect(extractLinesFromHtml(stale.html).map(line => line.text)).toEqual(["Erste Zeile", "Zweite Zeile"]);
  });

  it("gleicht das done im Editorstand an die Erledigungsliste an", () => {
    const html = p("a", "Erledigt", true) + p("b", "Offen");
    const doc = normalizeDaySlipDay(day({
      html,
      nodes: nodesFor([{ id: "a", text: "Erledigt" }, { id: "b", text: "Offen", done: true }]),
    }))!;

    const lines = linesFromNodes(doc.nodes)!;
    expect(lines.map(line => [line.id, line.done])).toEqual([["a", true], ["b", undefined]]);
  });

  it("rekonstruiert fehlendes HTML aus dem Editorstand, ohne Zeilen zu verlieren", () => {
    const doc = normalizeDaySlipDay({
      html: "",
      plainText: "",
      struckLineIds: [],
      nodes: nodesFor([{ id: "a", text: "Aus dem Editor" }, { id: "b", text: "Auch erledigt", done: true }]),
    })!;

    expect(extractLinesFromHtml(doc.html).map(line => [line.id, line.text])).toEqual([["a", "Aus dem Editor"], ["b", "Auch erledigt"]]);
    expect(doc.struckLineIds).toEqual(["b"]);
    expect(doc.plainText).toBe("Aus dem Editor\nAuch erledigt");
  });

  it("erhält unbekannte Felder und das Auflösungsjournal, entfernt aber Metadaten gelöschter Zeilen", () => {
    const doc = normalizeDaySlipDay(day({
      html: p("a", "Geblieben"),
      completedAt: "2026-12-01T18:00:00.000Z",
      dayMood: 4,
      sources: { a: { type: "task", id: "t1" }, gone: { type: "task", id: "t2" } },
      lineTimestamps: { a: { addedAt: "2026-12-01T08:00:00.000Z" }, gone: { addedAt: "2026-12-01T08:00:00.000Z" } },
      resolved: [{ lineId: "gone", text: "Exportiert", target: "task", persisted: true }],
      unknownFutureField: "bleibt",
    }))!;

    expect(doc.completedAt).toBe("2026-12-01T18:00:00.000Z");
    expect(doc.dayMood).toBe(4);
    expect(doc.sources).toEqual({ a: { type: "task", id: "t1" } });
    expect(doc.lineTimestamps).toEqual({ a: { addedAt: "2026-12-01T08:00:00.000Z" } });
    expect(doc.resolved).toHaveLength(1);
    expect((doc as unknown as { unknownFutureField: string }).unknownFutureField).toBe("bleibt");
  });

  it("ist idempotent: zweimal normalisieren ändert nichts mehr", () => {
    const once = normalizeDaySlipDay(day({
      html: p("a", "Erste", true) + p("b", "Zweite"),
      plainText: "falsch",
      struckLines: ["a"],
      nodes: nodesFor([{ id: "a", text: "Erste", done: true }, { id: "b", text: "Zweite" }]),
    }))!;
    expect(normalizeDaySlipDay(once)).toEqual(once);
  });

  it("migriert einen Bestand vollständig und überspringt nur ungültige Tage", () => {
    const store = normalizeDaySlipStore({
      "2026-12-01": { html: p("a", "Tag"), plainText: "alt" },
      "kein-tag": { html: p("b", "Ignoriert") },
    });

    expect(Object.keys(store)).toEqual(["2026-12-01"]);
    expect(store["2026-12-01"]).toMatchObject({ plainText: "Tag", schemaVersion: DAY_SLIP_SCHEMA_VERSION });
  });
});
