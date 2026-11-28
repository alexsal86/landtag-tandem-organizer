import { describe, expect, it } from "vitest";
import { toExpoPriority, toPushPriority, toWebPushUrgency } from "./pushPriority";

describe("toPushPriority", () => {
  it("lässt die internen Werte stehen und normalisiert Schreibweisen", () => {
    expect(toPushPriority("low")).toBe("low");
    expect(toPushPriority("medium")).toBe("medium");
    expect(toPushPriority(" URGENT ")).toBe("urgent");
  });

  it("fällt bei fehlenden oder erfundenen Werten auf medium zurück", () => {
    expect(toPushPriority(undefined)).toBe("medium");
    expect(toPushPriority(null)).toBe("medium");
    expect(toPushPriority(42)).toBe("medium");
    expect(toPushPriority("critical")).toBe("medium");
  });
});

describe("toExpoPriority", () => {
  it("übersetzt medium und urgent in gültige Expo-Werte", () => {
    // Genau diese beiden Werte wurden vorher unübersetzt an Expo geschickt.
    expect(toExpoPriority("medium")).toBe("default");
    expect(toExpoPriority("urgent")).toBe("high");
  });

  it("bildet alle internen Werte auf die zwei Expo-Stufen ab", () => {
    expect(toExpoPriority("low")).toBe("default");
    expect(toExpoPriority("high")).toBe("high");
    expect(toExpoPriority(undefined)).toBe("default");
  });
});

describe("toWebPushUrgency", () => {
  it("nutzt nicht mehr fest normal, sondern die Meldungspriorität", () => {
    expect(toWebPushUrgency("urgent")).toBe("high");
    expect(toWebPushUrgency("high")).toBe("high");
    expect(toWebPushUrgency("medium")).toBe("normal");
    expect(toWebPushUrgency("low")).toBe("low");
  });

  it("bleibt bei unbekannten Werten im Standard", () => {
    expect(toWebPushUrgency(undefined)).toBe("normal");
    expect(toWebPushUrgency("dringend")).toBe("normal");
  });

  it("liefert ausschließlich Werte, die RFC 8030 erlaubt", () => {
    const allowed = new Set(["very-low", "low", "normal", "high"]);
    for (const input of ["low", "medium", "high", "urgent", "", "x"]) {
      expect(allowed.has(toWebPushUrgency(input))).toBe(true);
    }
  });
});
