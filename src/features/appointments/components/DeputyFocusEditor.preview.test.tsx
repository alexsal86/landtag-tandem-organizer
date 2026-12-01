import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { DeputyFocusEditor } from "./DashboardFocusContentFields";

vi.mock("@/hooks/useTenant", () => ({
  useTenant: () => ({ currentTenant: { id: "tenant-1" }, tenants: [], memberships: [], loading: false }),
}));

vi.mock("@/features/appointments/departureBuffer", () => ({
  useDepartureBuffer: () => 5,
}));

vi.mock("@/features/appointments/components/FocusTemplatePicker", () => ({
  FocusTemplatePicker: () => null,
}));

vi.mock("@/features/appointments/components/DashboardContactField", () => ({
  DashboardContactField: () => null,
}));

vi.mock("@/components/my-work/DeputyAppointmentDetails", () => ({
  DeputyAppointmentDetails: () => null,
}));

const start = new Date(Date.now() + 3 * 60 * 60_000).toISOString();
const appointment = {
  title: "Ausschusssitzung",
  start_time: start,
  end_time: new Date(Date.parse(start) + 60 * 60_000).toISOString(),
  location: "Landtag",
};

type Value = {
  dashboard_focus: string | null;
  travel_minutes: number | null;
  departure_buffer_minutes?: number | null;
};

function Harness() {
  const [value, setValue] = useState<Value>({ dashboard_focus: "compact", travel_minutes: 20 });
  return (
    <DeputyFocusEditor
      value={value}
      appointment={appointment}
      onChange={patch => setValue(previous => ({ ...previous, ...patch }))}
    />
  );
}

function SavedValueHarness() {
  const [value] = useState<Value>({ dashboard_focus: "compact", travel_minutes: 20 });
  return <DeputyFocusEditor value={value} appointment={appointment} onChange={() => undefined} />;
}

const suggestions = [
  { target: "dashboard_contact_id" as const, value: "c1", title: "Ansprechperson", display: "Dr. Meier",
    source: "Termin: verknüpfter Kontakt Dr. Meier" },
  { target: "dashboard_contribution" as const, value: "Grußwort", title: "Beitrag", display: "Grußwort",
    source: "Programm: „Grußwort“ um 14:00" },
];

describe("DeputyFocusEditor verwaiste Briefing-Markierungen", () => {
  const statements = [{ ref: "talking_point_items:a", text: "Radweg ausbauen", group: "Positionen" }];

  it("kennzeichnet Markierungen ohne Aussage statt „Im Briefing markiert“", () => {
    const onChange = vi.fn();
    render(<MemoryRouter><DeputyFocusEditor
      value={{ dashboard_key_points: [
        { ref: "talking_point_items:a", visible: true },
        { ref: "talking_point_items:weg", visible: true },
        { text: "Manuell", visible: true },
      ] }}
      statements={statements} appointment={appointment} onChange={onChange} /></MemoryRouter>);

    // Der Editor ist wegen des manuellen Stichpunkts bereits aufgeklappt; die
    // gültige Aussage erscheint als Markierung und als Auswahl im Briefing.
    expect(screen.getAllByText("Radweg ausbauen").length).toBeGreaterThan(0);
    expect(screen.getByText("Markierungen ohne Briefing-Aussage")).toBeInTheDocument();
    expect(screen.getByText("Aussage nicht mehr im Briefing")).toBeInTheDocument();
    expect(screen.queryByText("Im Briefing markiert")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Verwaiste Briefing-Markierung entfernen" }));

    expect(onChange).toHaveBeenCalledWith({ dashboard_key_points: [
      { ref: "talking_point_items:a", visible: true },
      { text: "Manuell", visible: true },
    ] });
  });
});

describe("DeputyFocusEditor Vorschlags-Hinweis", () => {
  it("nennt eingeklappt die Anzahl der Vorschläge, ohne etwas zu übernehmen", () => {
    const onChange = vi.fn();
    render(<MemoryRouter><DeputyFocusEditor value={{}} suggestions={suggestions} appointment={appointment} onChange={onChange} /></MemoryRouter>);

    expect(screen.getByText("2 Vorschläge verfügbar")).toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /Für den Abgeordneten/ }));

    expect(screen.queryByText("2 Vorschläge verfügbar")).not.toBeInTheDocument();
    expect(screen.getByText("Vorschläge aus Termin und Briefing")).toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("DeputyFocusEditor live preview", () => {
  it("uses the unsaved display mode", () => {
    render(<MemoryRouter><Harness /></MemoryRouter>);
    expect(screen.getByText("Abfahrt")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Darstellung in „Als Nächstes“/), { target: { value: "hint" } });

    expect(screen.queryByText("Abfahrt")).not.toBeInTheDocument();
    expect(screen.getByLabelText(/Darstellung in „Als Nächstes“/)).toHaveValue("hint");
  });

  it("keeps unsaved values even when the parent still holds the saved state", () => {
    render(<MemoryRouter><SavedValueHarness /></MemoryRouter>);
    expect(screen.getByText(/20 Min\. Fahrt/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Darstellung in „Als Nächstes“/), { target: { value: "hint" } });
    expect(screen.queryByText("Abfahrt")).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Darstellung in „Als Nächstes“/), { target: { value: "compact" } });
    fireEvent.change(screen.getByLabelText(/Fahrtzeit in Minuten/), { target: { value: "45" } });
    expect(screen.queryByText(/20 Min\. Fahrt/)).not.toBeInTheDocument();
    expect(screen.getByText(/45 Min\. Fahrt/)).toBeInTheDocument();
  });

  it("behält den Entwurf, wenn die Terminabfrage denselben Stand neu lädt", () => {
    const onChange = vi.fn();
    const { rerender } = render(<MemoryRouter><DeputyFocusEditor value={{ travel_minutes: 20 }} appointment={appointment} onChange={onChange} /></MemoryRouter>);
    fireEvent.change(screen.getByLabelText(/Fahrtzeit in Minuten/), { target: { value: "45" } });
    expect(screen.getByLabelText(/Fahrtzeit in Minuten/)).toHaveValue(45);

    // Refetch: neues Objekt, gleiche gespeicherte Werte.
    rerender(<MemoryRouter><DeputyFocusEditor value={{ travel_minutes: 20 }} appointment={appointment} onChange={onChange} /></MemoryRouter>);
    expect(screen.getByLabelText(/Fahrtzeit in Minuten/)).toHaveValue(45);

    // Ein inhaltlich neuer Terminstand wird dagegen übernommen.
    rerender(<MemoryRouter><DeputyFocusEditor value={{ travel_minutes: 60 }} appointment={appointment} onChange={onChange} /></MemoryRouter>);
    expect(screen.getByLabelText(/Fahrtzeit in Minuten/)).toHaveValue(60);
  });

  it("uses the unsaved travel time", () => {
    render(<MemoryRouter><Harness /></MemoryRouter>);
    expect(screen.getByText(/20 Min\. Fahrt/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Fahrtzeit in Minuten/), { target: { value: "45" } });

    expect(screen.queryByText(/20 Min\. Fahrt/)).not.toBeInTheDocument();
    expect(screen.getByText(/45 Min\. Fahrt/)).toBeInTheDocument();
  });
});
