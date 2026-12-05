import { describe, expect, it } from "vitest";
import {
  lawTextKeyboardShortcut,
  lawTextNavigationProvisions,
  lawTextProvisionPosition,
  neighborLawTextProvision,
} from "./lawTextNavigation";
import type { LegalProvisionVersion } from "./types";

function provision(
  id: string,
  options: {
    text?: string;
    paragraphs?: { label: string; text: string; heading?: string | null }[];
  } = {},
): LegalProvisionVersion {
  return {
    id,
    canonical_key: `key-${id}`,
    label: id,
    provision_type: "paragraph",
    text_content: options.text ?? "",
    paragraphs: options.paragraphs ?? [],
  } as unknown as LegalProvisionVersion;
}

const first = provision("eins", { text: "Erster Paragraf." });
const emptyHeading = provision("gliederung");
const second = provision("zwei", {
  paragraphs: [{ label: "(1)", text: "Zweiter Paragraf." }],
});
const third = provision("drei", { text: "Dritter Paragraf." });

describe("Normnavigation", () => {
  it("überspringt Gliederungen ohne sichtbaren Wortlaut", () => {
    expect(lawTextNavigationProvisions([first, emptyHeading, second])).toEqual([
      first,
      second,
    ]);
  });

  it("liefert vorherige und nächste Norm nur innerhalb der Fassung", () => {
    const all = [first, emptyHeading, second, third];
    expect(neighborLawTextProvision(all, first.canonical_key, "previous")).toBeNull();
    expect(neighborLawTextProvision(all, first.canonical_key, "next")).toBe(
      second,
    );
    expect(neighborLawTextProvision(all, second.canonical_key, "previous")).toBe(
      first,
    );
    expect(neighborLawTextProvision(all, third.canonical_key, "next")).toBeNull();
    expect(
      neighborLawTextProvision(all, emptyHeading.canonical_key, "next"),
    ).toBeNull();
    expect(neighborLawTextProvision(all, "fehlt", "next")).toBeNull();
  });

  it("zählt die Position in der sichtbaren Fassung", () => {
    expect(
      lawTextProvisionPosition([first, emptyHeading, second], first.canonical_key),
    ).toEqual({ index: 1, count: 2 });
    expect(
      lawTextProvisionPosition([first, emptyHeading, second], second.canonical_key),
    ).toEqual({ index: 2, count: 2 });
    expect(
      lawTextProvisionPosition([first, emptyHeading], emptyHeading.canonical_key),
    ).toBeNull();
  });
});

describe("Tastaturkürzel", () => {
  const base = {
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    target: null,
  };

  it("bindet J/K und Alt+L", () => {
    expect(lawTextKeyboardShortcut({ ...base, key: "k" })).toBe(
      "previous-norm",
    );
    expect(lawTextKeyboardShortcut({ ...base, key: "j" })).toBe(
      "next-norm",
    );
    expect(lawTextKeyboardShortcut({ ...base, key: "J" })).toBe(
      "next-norm",
    );
    expect(
      lawTextKeyboardShortcut({ ...base, key: "L", altKey: true }),
    ).toBe("toggle-reading");
  });

  it("lässt Eingabefelder, fremde Modifikatoren und Alt+Pfeil unangetastet", () => {
    const input = document.createElement("input");
    const editable = document.createElement("div");
    editable.setAttribute("contenteditable", "true");
    expect(
      lawTextKeyboardShortcut({ ...base, key: "j", target: input }),
    ).toBeNull();
    expect(
      lawTextKeyboardShortcut({ ...base, key: "j", target: editable }),
    ).toBeNull();
    expect(
      lawTextKeyboardShortcut({
        ...base,
        key: "j",
        ctrlKey: true,
      }),
    ).toBeNull();
    expect(
      lawTextKeyboardShortcut({ ...base, key: "j", altKey: true }),
    ).toBeNull();
    expect(
      lawTextKeyboardShortcut({ ...base, key: "ArrowRight", altKey: true }),
    ).toBeNull();
    expect(lawTextKeyboardShortcut({ ...base, key: "x" })).toBeNull();
  });

  it("ignoriert alle Kürzel bei offenem Dialog oder Vergleich", () => {
    expect(
      lawTextKeyboardShortcut(
        { ...base, key: "j" },
        { blocked: true },
      ),
    ).toBeNull();
    expect(
      lawTextKeyboardShortcut(
        { ...base, key: "L", altKey: true },
        { blocked: true },
      ),
    ).toBeNull();
  });
});
