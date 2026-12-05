import { expect, it } from "vitest";
import {
  buildLawSelectionExcerpt,
  lawSelectionActionsAvailable,
  lawSelectionReference,
} from "./selection";

it("hängt eine Auswahl an Paragraph und Absatz, ohne die Absatznummer zu verdoppeln", () => {
  expect(lawSelectionReference("§ 7", "(2)")).toBe("§ 7 Abs. 2");
  expect(lawSelectionReference("§ 7", "Abs. 3")).toBe("§ 7 Abs. 3");
  expect(lawSelectionReference("§ 7", "")).toBe("§ 7");
});

it("nimmt markierten Text mit begrenztem Kontext vorher und nachher auf", () => {
  const excerpt = buildLawSelectionExcerpt({
    text: "  Die Schule   fördert  ",
    before: "§ 7 Abs. 2 " + "vorher ".repeat(40),
    after: " nachher ".repeat(40),
    provisionLabel: "§ 7",
    paragraphLabel: "(2)",
    paragraphAnchorId: "law-abs-2~2",
  });

  expect(excerpt?.text).toBe("Die Schule fördert");
  expect(excerpt?.provisionReference).toBe("§ 7 Abs. 2");
  expect(excerpt?.paragraphAnchorId).toBe("law-abs-2~2");
  expect(excerpt?.excerpt).toContain("[Die Schule fördert]");
  expect(excerpt?.excerpt.startsWith("…")).toBe(true);
  expect(excerpt?.excerpt.endsWith("…")).toBe(true);
});

it("speichert rohen Wortlaut und exakte Zeichenposition für wiederholte Stellen", () => {
  const excerpt = buildLawSelectionExcerpt({
    text: " Schulrecht ",
    quoteText: " Schulrecht ",
    before: "",
    after: "",
    provisionLabel: "§ 3",
    contextBefore: "",
    contextAfter: " gilt.",
    quoteStart: 10,
    quoteEnd: 22,
  });

  expect(excerpt?.quoteText).toBe("Schulrecht");
  expect(excerpt?.quoteStart).toBe(11);
  expect(excerpt?.quoteEnd).toBe(21);
  expect(excerpt?.contextAfter).toBe(" gilt.");
});

it("zeigt das Markierungsmenü bei Aufgaben- oder Wissensberechtigung", () => {
  expect(
    lawSelectionActionsAvailable({ canWrite: true, canCreateTask: false }),
  ).toBe(true);
  expect(
    lawSelectionActionsAvailable({ canWrite: false, canCreateTask: true }),
  ).toBe(true);
  expect(
    lawSelectionActionsAvailable({
      canWrite: false,
      canCreateTask: false,
    }),
  ).toBe(false);
  expect(
    lawSelectionActionsAvailable({
      canWrite: true,
      canCreateTask: false,
      knowledgeEnabled: false,
    }),
  ).toBe(false);
});

it("erzeugt ohne markierten Text keinen Bezug", () => {
  expect(
    buildLawSelectionExcerpt({
      text: "   ",
      before: "vorher",
      after: "nachher",
      provisionLabel: "§ 7",
    }),
  ).toBeNull();
});
