import { describe, expect, it } from "vitest";
import { focusSuggestionHint, focusSuggestions, isFocusTargetFilled } from "./focusSuggestions";

describe("Vorschläge für den Abgeordneten-Editor", () => {
  it("schlägt die Ansprechperson nur bei eindeutigem Bezug vor", () => {
    expect(focusSuggestions({ linkedContacts: [{ id: "c1", name: "Dr. Meier" }] })).toEqual([{
      target: "dashboard_contact_id", value: "c1", title: "Ansprechperson", display: "Dr. Meier",
      source: "Termin: verknüpfter Kontakt Dr. Meier",
    }]);
    expect(focusSuggestions({ linkedContacts: [{ id: "c1" }, { id: "c2" }] })).toEqual([]);
  });

  it("Briefing-Kontakt und einzelner Gesprächspartner haben Vorrang", () => {
    const [partner] = focusSuggestions({ preparation: { conversation_partners: [{ contact_id: "p1", name: "Frau Klein" }] } });
    expect(partner).toMatchObject({ target: "dashboard_contact_id", value: "p1", display: "Frau Klein" });
    expect(partner.source).toBe("Briefing: Gesprächspartner Frau Klein");
    const [briefingContact] = focusSuggestions({
      linkedContacts: [{ id: "c1", name: "Dr. Meier" }],
      preparation: { contact_id: "b1", conversation_partners: [{ contact_id: "p1", name: "Frau Klein" }] },
    });
    expect(briefingContact).toMatchObject({ value: "b1", source: "Briefing: hinterlegte Ansprechperson" });
    expect(focusSuggestions({ preparation: { conversation_partners: [{ contact_id: "p1" }, { contact_id: "p2" }] } })).toEqual([]);
  });

  it("schlägt Beitrag und Redezeit nur bei eindeutigen Programmpunkten vor", () => {
    const suggestions = focusSuggestions({ preparation: { program: [
      { time: "14:00", item: "Grußwort", notes: "15 Min." },
      { time: "14:20", item: "Rundgang" },
    ] } });
    expect(suggestions).toContainEqual({
      target: "dashboard_contribution", value: "Grußwort", title: "Beitrag", display: "Grußwort",
      source: "Programm: „Grußwort“ um 14:00",
    });
    expect(suggestions).toContainEqual({
      target: "dashboard_contribution_minutes", value: 15, title: "Redezeit", display: "15 Min.",
      source: "Programm: „Grußwort“ um 14:00",
    });
    expect(focusSuggestions({ preparation: { program: [
      { item: "Grußwort", notes: "10 Min." }, { item: "Impuls", notes: "20 Min." },
    ] } })).toEqual([]);
  });

  it("verwechselt Uhrzeiten nicht mit Redezeit", () => {
    expect(focusSuggestions({ preparation: { program: [{ time: "14:00", item: "Begrüßung" }] } })).toEqual([]);
  });

  it("übernimmt Fahrtzeit aus dem Briefing nur in ein leeres Feld", () => {
    expect(focusSuggestions({ preparation: { travel_time: "ca. 45 Minuten" } })).toEqual([{
      target: "travel_minutes", value: 45, title: "Fahrtzeit", display: "45 Min.",
      source: "Briefing: Fahrtzeit „ca. 45 Minuten“",
    }]);
    expect(focusSuggestions({ preparation: { travel_time: "45 Minuten" }, current: { travel_minutes: 30 } })).toEqual([]);
  });

  it("schätzt die Fahrtzeit für bekannte Orte aus dem Ausgangsort und kennzeichnet sie", () => {
    const travelEstimate = { minutes: 35, distanceKm: 22.4, originLabel: "Büro", destinationLabel: "Stadthalle" };
    expect(focusSuggestions({ travelEstimate })).toEqual([{
      target: "travel_minutes", value: 35, title: "Fahrtzeit", display: "35 Min. (Schätzung)",
      source: "Schätzung aus Luftlinie Büro → Stadthalle: ca. 22.4 km, 35 Min. inkl. Puffer – keine Route.",
      estimated: true,
    }]);
    // Briefing-Angabe und manueller Wert haben Vorrang vor der Schätzung.
    expect(focusSuggestions({ preparation: { travel_time: "45 Minuten" }, travelEstimate })).toHaveLength(1);
    expect(focusSuggestions({ travelEstimate, current: { travel_minutes: 30 } })).toEqual([]);
  });

  it("nennt eingeklappt nur die Anzahl offener Vorschläge", () => {
    expect(focusSuggestionHint(0, true)).toBeNull();
    expect(focusSuggestionHint(2, false)).toBeNull();
    expect(focusSuggestionHint(1, true)).toBe("1 Vorschlag verfügbar");
    expect(focusSuggestionHint(2, true)).toBe("2 Vorschläge verfügbar");
  });

  it("lässt manuelle Angaben unangetastet", () => {
    expect(focusSuggestions({ linkedContacts: [{ id: "c1" }], current: { dashboard_contact_id: "manual" } })).toEqual([]);
    expect(focusSuggestions({
      preparation: { program: [{ item: "Grußwort", notes: "15 Min." }] },
      current: { dashboard_contribution: "Impuls", dashboard_contribution_minutes: 5 },
    })).toEqual([]);
    expect(isFocusTargetFilled({ dashboard_contribution: "  " }, "dashboard_contribution")).toBe(false);
    expect(isFocusTargetFilled({ dashboard_contribution: "Impuls" }, "dashboard_contribution")).toBe(true);
    expect(isFocusTargetFilled({ travel_minutes: 0 }, "travel_minutes")).toBe(true);
    expect(isFocusTargetFilled({}, "dashboard_contact_id")).toBe(false);
  });
});
