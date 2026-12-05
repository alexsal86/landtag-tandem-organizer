import { describe, expect, it } from "vitest";
import {
  LAW_READING_DEFAULT_SETTINGS,
  LAW_READING_FONT_SIZE_MAX,
  LAW_READING_FONT_SIZE_MIN,
  LAW_READING_LINE_HEIGHT_MAX,
  LAW_READING_LINE_HEIGHT_MIN,
  clampLawReadingFontSize,
  clampLawReadingLineHeight,
  lawReadingTextWidthCh,
  lawReadingTextWidthLabel,
  lawReadingTextWidthOptions,
  normalizeLawReadingSettings,
  normalizeLawReadingTextWidth,
} from "./readingMode";

describe("Lesemodus-Einstellungen", () => {
  it("begrenzt Schriftgröße und Zeilenabstand statt unlesbare Werte zu übernehmen", () => {
    expect(clampLawReadingFontSize(17.4)).toBe(17);
    expect(clampLawReadingFontSize(2)).toBe(LAW_READING_FONT_SIZE_MIN);
    expect(clampLawReadingFontSize(99)).toBe(LAW_READING_FONT_SIZE_MAX);
    expect(clampLawReadingFontSize(Number.NaN)).toBe(
      LAW_READING_DEFAULT_SETTINGS.fontSize,
    );
    expect(clampLawReadingLineHeight(1.77)).toBe(1.75);
    expect(clampLawReadingLineHeight(0.2)).toBe(LAW_READING_LINE_HEIGHT_MIN);
    expect(clampLawReadingLineHeight(9)).toBe(LAW_READING_LINE_HEIGHT_MAX);
    expect(clampLawReadingLineHeight(Number.POSITIVE_INFINITY)).toBe(
      LAW_READING_DEFAULT_SETTINGS.lineHeight,
    );
  });

  it("normalisiert fehlende und unbekannte Einstellungen auf die Voreinstellung", () => {
    expect(normalizeLawReadingSettings(null)).toEqual(
      LAW_READING_DEFAULT_SETTINGS,
    );
    expect(normalizeLawReadingSettings({})).toEqual(
      LAW_READING_DEFAULT_SETTINGS,
    );
    expect(
      normalizeLawReadingSettings({
        fontSize: "groß",
        lineHeight: null,
        textWidth: "breit",
      }),
    ).toEqual(LAW_READING_DEFAULT_SETTINGS);
    expect(
      normalizeLawReadingSettings({
        fontSize: 21,
        lineHeight: 2.1,
        textWidth: "wide",
      }),
    ).toEqual({ fontSize: 21, lineHeight: 2.1, textWidth: "wide" });
  });

  it("ordnet die Textbreite einer messbaren Zeichenbreite zu", () => {
    expect(normalizeLawReadingTextWidth("narrow")).toBe("narrow");
    expect(normalizeLawReadingTextWidth("wide")).toBe("wide");
    expect(normalizeLawReadingTextWidth("unbekannt")).toBe("normal");
    expect(normalizeLawReadingTextWidth(null)).toBe("normal");
    expect(lawReadingTextWidthCh("narrow")).toBeLessThan(
      lawReadingTextWidthCh("normal"),
    );
    expect(lawReadingTextWidthCh("wide")).toBeGreaterThan(
      lawReadingTextWidthCh("normal"),
    );
    expect(lawReadingTextWidthLabel("narrow")).toBe("Schmal");
    expect(lawReadingTextWidthLabel("normal")).toBe("Normal");
    expect(lawReadingTextWidthLabel("wide")).toBe("Breit");
  });

  it("liefert Auswahloptionen und deutsche Bezeichnungen aus denselben Regeln", () => {
    const options = lawReadingTextWidthOptions();
    expect(options.map((option) => option.value)).toEqual([
      "narrow",
      "normal",
      "wide",
    ]);
    expect(options.map((option) => option.label)).toEqual([
      "Schmal",
      "Normal",
      "Breit",
    ]);
    expect(
      options.every(
        (option) => option.label === lawReadingTextWidthLabel(option.value),
      ),
    ).toBe(true);
  });
});
