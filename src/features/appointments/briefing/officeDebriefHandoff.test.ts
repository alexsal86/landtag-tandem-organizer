import { describe, expect, it } from "vitest";
import { handoffBlockedReason, insightHandoff, promiseHandoff } from "./officeDebriefHandoff";

const target = { appointmentId: "11111111-1111-4111-8111-111111111111", contactId: "contact-1", contactName: "Bürgermeister Müller" };

describe("Nachbereitung ins Kontaktgedächtnis", () => {
  it("legt Zusage, Gedächtnis-Eintrag und Frist in einem Schritt an", () => {
    const handoff = promiseHandoff({ promise: " Beim Ministerium nachhaken ", due: "2026-12-04", target });
    expect(handoff?._task_title).toBe("Zusage: Beim Ministerium nachhaken");
    expect(handoff?._task_description).toContain("Bürgermeister Müller");
    expect(handoff?._content).toBe("Zusage an Bürgermeister Müller: Beim Ministerium nachhaken – Frist 2026-12-04");
    expect(handoff?._due).toBe("2026-12-04");
  });

  it("verlangt Terminbezug und Kontakt", () => {
    expect(promiseHandoff({ promise: "Rückruf", target: { ...target, appointmentId: null } })).toBeNull();
    expect(promiseHandoff({ promise: "Rückruf", target: { ...target, contactId: null } })).toBeNull();
    expect(handoffBlockedReason({ appointmentId: null, contactId: "contact-1" })).toMatch(/Externe Termine/);
    expect(handoffBlockedReason({ appointmentId: target.appointmentId, contactId: null })).toMatch(/Kontakt am Termin/);
    expect(handoffBlockedReason(target)).toBeNull();
  });

  it("übernimmt Erkenntnisse ohne Aufgabe und ohne leeren Text", () => {
    const insight = insightHandoff({ text: "  Legt Wert auf einen Anruf vor Pressemitteilungen.  ", target });
    expect(insight).toEqual({
      _content: "Legt Wert auf einen Anruf vor Pressemitteilungen.",
      _task_title: null,
      _task_description: null,
      _due: null,
    });
    expect(insightHandoff({ text: "   ", target })).toBeNull();
    expect(promiseHandoff({ promise: "   ", target })).toBeNull();
  });
});
