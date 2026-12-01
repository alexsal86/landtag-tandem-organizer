import { describe, expect, it } from "vitest";
import { mergeDaySlips } from "../daySlipMerge";
import { extractLinesFromHtml, toParagraphHtml, type DaySlipDayData } from "../dayslipTypes";

const day = (html: string, extra: Partial<DaySlipDayData> = {}): DaySlipDayData => ({
  html,
  plainText: extractLinesFromHtml(html).map(line => line.text).join("\n"),
  ...extra,
});

const lines = (data: DaySlipDayData) => extractLinesFromHtml(data.html);

describe("Tageszettel-Zusammenführung", () => {
  it("behält Zeilen beider Geräte und ordnet lokale Zeilen an ihrer Position ein", () => {
    const local = day(toParagraphHtml({ id: "a", text: "A" }) + toParagraphHtml({ id: "c", text: "C" }));
    const remote = day(toParagraphHtml({ id: "a", text: "A" }) + toParagraphHtml({ id: "b", text: "B" }));

    const { day: merged, stats } = mergeDaySlips(local, remote);

    expect(lines(merged).map(line => line.id)).toEqual(["a", "c", "b"]);
    expect(lines(merged).map(line => line.text)).toEqual(["A", "C", "B"]);
    expect(stats).toEqual({ added: 1, conflicts: 0 });
  });

  it("verliert bei derselben Zeile keine der beiden Fassungen", () => {
    const local = day(toParagraphHtml({ id: "x", text: "Fassung Büro" }));
    const remote = day(toParagraphHtml({ id: "x", text: "Fassung unterwegs" }));

    const { day: merged, stats } = mergeDaySlips(local, remote);

    expect(lines(merged).map(line => line.text)).toEqual(["Fassung Büro", "Fassung unterwegs"]);
    // Die lokale Fassung bleibt an der Zeile, die fremde steht als Kopie daneben.
    expect(lines(merged)[0].id).toBe("x");
    const copy = new DOMParser().parseFromString(merged.html, "text/html").querySelector('p[data-merge-copy="1"]');
    expect(copy?.textContent).toBe("Fassung unterwegs");
    expect(stats.conflicts).toBe(1);
  });

  it("führt Haken, Links und Metadaten beider Stände zusammen", () => {
    const local = day(toParagraphHtml({ id: "a", text: "A" }) + toParagraphHtml({ id: "c", text: "C" }), {
      nodes: "{\"local\":true}",
      struckLineIds: ["c"],
      sources: { c: { type: "note", id: "n1" } },
      dayMood: 3,
      recurringInjected: true,
    });
    const remote = day(toParagraphHtml({ id: "a", text: "A" }) + toParagraphHtml({ id: "b", text: "B" }), {
      struckLineIds: ["a"],
      sources: { a: { type: "task", id: "t1" } },
      resolved: [{ lineId: "b", text: "B", target: "task" }],
      dayMood: 5,
      dayTemplateInjected: true,
    });

    const { day: merged } = mergeDaySlips(local, remote);

    expect(new Set(merged.struckLineIds)).toEqual(new Set(["a", "c"]));
    expect(merged.sources).toEqual({ a: { type: "task", id: "t1" }, c: { type: "note", id: "n1" } });
    expect(merged.resolved?.map(item => item.lineId)).toEqual(["b"]);
    expect(merged.dayMood).toBe(3);
    expect(merged.recurringInjected).toBe(true);
    expect(merged.dayTemplateInjected).toBe(true);
    // Der Editor baut seinen Zustand aus dem vereinigten HTML neu auf.
    expect(merged.nodes).toBeUndefined();
  });

  it("übernimmt einen lokal gesetzten Haken, auch wenn das andere Gerät die Zeile unverändert schrieb", () => {
    const local = day(`<p data-line-id="a" data-done="true">A</p>`);
    const remote = day(toParagraphHtml({ id: "a", text: "A" }));

    const { day: merged } = mergeDaySlips(local, remote);

    const node = new DOMParser().parseFromString(merged.html, "text/html").querySelector('p[data-line-id="a"]');
    expect(node?.getAttribute("data-done")).toBe("true");
  });

  it("ist wiederholbar: erneutes Zusammenführen erzeugt keine Dubletten", () => {
    const local = day(toParagraphHtml({ id: "a", text: "A" }) + toParagraphHtml({ id: "c", text: "C" }));
    const remote = day(toParagraphHtml({ id: "a", text: "A" }) + toParagraphHtml({ id: "b", text: "B" }));

    const first = mergeDaySlips(local, remote);
    const second = mergeDaySlips(first.day, remote);

    expect(second.day.html).toBe(first.day.html);
    expect(second.stats.conflicts).toBe(0);
    expect(lines(second.day).map(line => line.id)).toEqual(["a", "c", "b"]);
  });
});
