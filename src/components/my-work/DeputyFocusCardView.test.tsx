import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { DeputyFocusCardView, type DeputyFocusCardViewProps } from "./DeputyFocusCardView";

const props: DeputyFocusCardViewProps = {
  appointment: {
    id: "a", title: "Ausschuss für Verkehr und Infrastruktur", start_time: "2026-11-30T10:00:00.000Z",
    end_time: "2026-11-30T11:30:00.000Z", category: "extern",
  },
  now: new Date("2026-11-30T08:00:00.000Z"),
  running: false,
  status: "Als Nächstes",
  mode: "detailed",
  ready: true,
  location: "Stadthalle, Sehr-langer-Straßenname 123, 76133 Karlsruhe",
  contribution: "Grußwort",
  departure: { at: new Date("2026-11-30T09:20:00.000Z"), travel: 30 },
  due: 40,
  imminent: false,
  bufferMinutes: 5,
  countdown: "in 2 Std.",
  conflict: { kind: "overlap", minutes: 15 },
  route: "https://www.google.com/maps/dir/?api=1&destination=Stadthalle",
  points: ["Radweg ausbauen"],
  memory: [],
  readingMinutes: 4,
  briefingLabel: "Briefing fertig",
  briefingPath: "/appointment-preparation/1",
  calendarPath: "/calendar?date=2026-11-30",
  details: <p>Details zum Termin</p>,
};

const renderCard = (overrides: Partial<DeputyFocusCardViewProps> = {}) => render(
  <MemoryRouter><DeputyFocusCardView {...props} {...overrides} /></MemoryRouter>,
);

describe("Fokuskarte: kompakte und mobile Darstellung", () => {
  it("stapelt Inhalte ohne feste Breiten und lässt lange Texte umbrechen", () => {
    renderCard();
    const heading = screen.getByRole("heading", { name: /Ausschuss für Verkehr/ });
    expect(heading.className).toContain("break-words");
    expect(screen.getByText(/Sehr-langer-Straßenname/).className).toContain("break-words");
    // Fließendes Container-Layout statt fester Kartenbreite.
    expect(document.querySelector('[class*="@container"]')).not.toBeNull();
    expect(document.querySelector("[class*='w-\\[']")).toBeNull();
    // Eine Abfahrt und ein Konflikt werden auch schmal benannt.
    expect(screen.getByText("Abfahrt")).toBeInTheDocument();
    expect(screen.getByText(/überschneidet sich um 15 Min\./)).toBeInTheDocument();
  });

  it("zeigt im Hinweis-Modus den Konflikt als Badge statt als Detailblock", () => {
    renderCard({ mode: "hint" });
    expect(screen.getByText("Überschneidung")).toBeInTheDocument();
    expect(screen.queryByText("Details zum Termin")).not.toBeInTheDocument();
  });

  it("behält bei einem Ladefehler der Zusatzdaten die bekannten Termindaten", () => {
    renderCard({ dataIncomplete: true });
    expect(screen.getByText(/Zusatzdaten konnten nicht geladen werden/)).toBeInTheDocument();
    expect(screen.getByText(/Termin, Zeit und Ort bleiben sichtbar/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Ausschuss für Verkehr/ })).toBeInTheDocument();
    expect(screen.getByText("11:00")).toBeInTheDocument();
  });
});
