import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { LawTextHighlightMarks } from "./LawTextHighlightMarks";
import type { LawTextHighlightLike } from "../lawTextHighlights";

function highlight(
  id: string,
  quote: string,
  overrides: Partial<LawTextHighlightLike> = {},
): LawTextHighlightLike {
  return {
    id,
    quote,
    context_before: "",
    context_after: "",
    paragraph_label: null,
    version_id: "version-1",
    quote_start: null,
    quote_end: null,
    ...overrides,
  };
}

it("zeichnet nur die exakt gespeicherte wiederholte Textstelle", () => {
  const text = "Schulrecht gilt. Schulrecht gilt.";
  const { container } = render(
    <LawTextHighlightMarks
      text={text}
      versionId="version-1"
      highlights={[
        highlight("eins", "Schulrecht", {
          quote_start: 17,
          quote_end: 27,
        }),
      ]}
    />,
  );

  const marks = container.querySelectorAll("mark");
  expect(marks).toHaveLength(1);
  expect(marks[0]).toHaveAttribute("data-highlight-id", "eins");
  expect(marks[0]).toHaveTextContent("Schulrecht");
  expect(marks[0]?.previousSibling?.textContent).toBe(
    "Schulrecht gilt. ",
  );
  expect(marks[0]?.nextSibling?.textContent).toBe(" gilt.");
});

it("blendet Markierungen anderer Fassungen aus", () => {
  const { container } = render(
    <LawTextHighlightMarks
      text="Schulrecht"
      versionId="version-1"
      highlights={[
        highlight("alte-fassung", "Schulrecht", {
          version_id: "version-2",
          quote_start: 0,
          quote_end: 10,
        }),
      ]}
    />,
  );

  expect(container.querySelectorAll("mark")).toHaveLength(0);
  expect(screen.getByText("Schulrecht")).toBeInTheDocument();
});

it("lässt mehrdeutige Markierungen ohne Offsets ungefärbt", () => {
  const { container } = render(
    <LawTextHighlightMarks
      text="Schulrecht gilt. Schulrecht gilt."
      versionId="version-1"
      highlights={[highlight("unklar", "Schulrecht")]}
    />,
  );

  expect(container.querySelectorAll("mark")).toHaveLength(0);
});
