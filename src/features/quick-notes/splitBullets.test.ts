import { describe, expect, it } from "vitest";
import { extractBulletItems, splitNoteTitle } from "./splitBullets";

describe("extractBulletItems", () => {
  it("liest Listeneinträge aus HTML und verwirft leere", () => {
    const content = "<ul><li>Erster</li><li><strong>Zweiter</strong> Punkt</li><li> </li></ul>";
    expect(extractBulletItems(content)).toEqual(["Erster", "Zweiter Punkt"]);
  });

  it("fällt auf Zeilen mit Gedankenstrich, Punkt oder Stern zurück", () => {
    expect(extractBulletItems("- Eins\n• Zwei\n* Drei")).toEqual(["Eins", "Zwei", "Drei"]);
  });

  it("teilt mehrzeilige Absätze ohne Aufzählungszeichen", () => {
    expect(extractBulletItems("Erste Zeile lang\nZweite Zeile lang")).toEqual(["Erste Zeile lang", "Zweite Zeile lang"]);
  });

  it("liefert nichts für einen einzelnen kurzen Absatz", () => {
    expect(extractBulletItems("Nur ein Satz")).toEqual([]);
    expect(extractBulletItems("<p>Nur ein Satz</p>")).toEqual([]);
  });
});

describe("splitNoteTitle", () => {
  it("lässt kurze Inhalte unverändert", () => {
    expect(splitNoteTitle("Kurzer Punkt")).toBe("Kurzer Punkt");
    expect(splitNoteTitle("x".repeat(30))).toBe("x".repeat(30));
  });

  it("kürzt auf 30 Zeichen und markiert die Kürzung", () => {
    const title = splitNoteTitle("x".repeat(31));
    expect(title).toBe(`${"x".repeat(30)}...`);
  });

  it("zerschneidet keine Emoji-Familie am Rand", () => {
    const family = "👨‍👩‍👧‍👦";
    const title = splitNoteTitle(`${"a".repeat(29)}${family}b`);
    expect(title).toBe(`${"a".repeat(29)}${family}...`);
    expect(title).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/);
  });

  it("trennt kombinierende Akzente nicht vom Buchstaben", () => {
    const title = splitNoteTitle(`e\u0301${"x".repeat(30)}`);
    expect(title).toBe(`e\u0301${"x".repeat(29)}...`);
  });
});
