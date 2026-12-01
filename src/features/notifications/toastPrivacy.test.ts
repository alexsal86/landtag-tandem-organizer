import { describe, expect, it } from "vitest";

import { isPresentationShieldShortcut } from "./toastPrivacy";

const press = (over: Record<string, unknown> = {}) => ({
  key: "p",
  code: "KeyP",
  ctrlKey: true,
  altKey: true,
  ...over,
});

describe("Tastenkürzel des Präsentationsschutzes", () => {
  it("erkennt Strg+Alt+P und Cmd+Alt+P", () => {
    expect(isPresentationShieldShortcut(press())).toBe(true);
    expect(isPresentationShieldShortcut(press({ ctrlKey: false, metaKey: true }))).toBe(true);
  });

  it("ignoriert normales Tippen und andere Kombinationen", () => {
    expect(isPresentationShieldShortcut({ key: "p" })).toBe(false);
    expect(isPresentationShieldShortcut(press({ altKey: false }))).toBe(false);
    expect(isPresentationShieldShortcut(press({ shiftKey: true }))).toBe(false);
    expect(isPresentationShieldShortcut(press({ repeat: true }))).toBe(false);
    expect(isPresentationShieldShortcut(press({ isComposing: true }))).toBe(false);
    expect(isPresentationShieldShortcut(press({ defaultPrevented: true }))).toBe(false);
    expect(isPresentationShieldShortcut(press({ code: "KeyO", key: "o" }))).toBe(false);
  });
});
