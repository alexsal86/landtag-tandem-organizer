import { describe, expect, it } from "vitest";
import { editorialTaskAction, planEditorialPriority } from "./todayPriorityPlan";
import { editorialToApprovalDocument, type EditorialItem } from "./todaySteps";

const now = new Date("2026-11-26T10:00:00+01:00");
const base = { profileId: "profil", canDecideApprovals: true, now, entryExists: false, linkedTasks: [] };

const plan = (fields: Partial<EditorialItem>, extra: Partial<Parameters<typeof planEditorialPriority>[1]> = {}) =>
  planEditorialPriority(editorialToApprovalDocument({
    id: "beitrag", topic: "Thema", workflow_status: "draft", approval_state: "draft",
    scheduled_for: null, published_at: null, responsible_user_id: "profil", created_by: "anleger", ...fields,
  }), { ...base, ...extra });

describe("Redaktionslogik als Planungsfunktion", () => {
  it("erzeugt ohne verknüpfte Aufgabe den eigenen Eintrag aus dem Freigabe-Register", () => {
    expect(plan({ approval_state: "rejected" })).toMatchObject({
      kind: "recommendation",
      entryId: "editorial:beitrag",
      recommendation: { step: "revision", type: "Überarbeitung", level: "bald-faellig", blocksOthers: true },
    });
  });

  it("tritt zurück, wenn für den Beitrag schon ein Eintrag besteht", () => {
    expect(plan({ approval_state: "rejected" }, { entryExists: true })).toEqual({ kind: "skip" });
  });

  it("lässt unverbindliche Entwürfe und fremde Zuständigkeiten aus", () => {
    expect(plan({})).toEqual({ kind: "skip" });
    expect(plan({ approval_state: "rejected", responsible_user_id: "kollegin" })).toEqual({ kind: "skip" });
  });

  it("überlässt einer Aufgabe mit derselben Handlung den Eintrag und gibt ihr nur den Termin mit", () => {
    const revision = [{ id: "aufgabe", next_action: "Änderungswunsch umsetzen", title: "Änderung gewünscht: Thema" }];
    expect(plan({ approval_state: "rejected", scheduled_for: "2026-11-26T12:00:00+01:00" }, { linkedTasks: revision }))
      .toMatchObject({ kind: "linkedTasks", taskIds: ["aufgabe"], label: "Änderungswunsch offen",
        due: { day: "2026-11-26", timed: true } });
    expect(plan({ workflow_status: "draft", scheduled_for: "2026-11-27T18:00:00+01:00" },
      { linkedTasks: [{ id: "aufgabe", next_action: "Beitrag fertigstellen" }] }))
      .toMatchObject({ kind: "linkedTasks", label: "Beitrag fertigstellen", due: { day: "2026-11-27" } });
  });

  it("lässt die Aufgabe mit derselben Handlung ohne Termin und außerhalb von Überarbeitung und Fertigstellung unangetastet", () => {
    expect(plan({ approval_state: "rejected" },
      { linkedTasks: [{ id: "aufgabe", next_action: "Änderungswunsch umsetzen" }] })).toEqual({ kind: "skip" });
    expect(plan({ workflow_status: "scheduled", approval_state: "approved", scheduled_for: "2026-11-26T12:00:00+01:00" },
      { linkedTasks: [{ id: "aufgabe", next_action: "Beitrag veröffentlichen" }] })).toEqual({ kind: "skip" });
  });

  it("verdeckt mit einer anderen Handlung am selben Beitrag keinen notwendigen Schritt", () => {
    const research = [{ id: "recherche", next_action: "Recherche abschließen", title: "Thema recherchieren" }];
    expect(plan({ approval_state: "rejected", scheduled_for: "2026-11-26T12:00:00+01:00" }, { linkedTasks: research }))
      .toMatchObject({ kind: "recommendation", entryId: "editorial:beitrag",
        recommendation: { step: "revision", level: "heute-faellig", due: { day: "2026-11-26" } } });
    expect(plan({ workflow_status: "approval", approval_state: "pending_approval", responsible_user_id: "kollegin",
      scheduled_for: "2026-11-26T12:00:00+01:00" }, { linkedTasks: research }))
      .toMatchObject({ kind: "recommendation", recommendation: { step: "approval" } });
    // Eine Aufgabe ohne erkennbare Handlung gilt nicht als dieselbe Arbeit.
    expect(plan({ approval_state: "rejected" }, { linkedTasks: [{ id: "leer", next_action: null, title: "Beitrag" }] }))
      .toMatchObject({ kind: "recommendation", recommendation: { step: "revision" } });
  });

  it("erkennt die Handlung einer Aufgabe an ihrem nächsten Schritt und Titel", () => {
    expect(editorialTaskAction({ next_action: "Änderungswunsch umsetzen" })).toBe("revision");
    expect(editorialTaskAction({ title: "Freigabe erneut nötig: Thema" })).toBe("approval");
    expect(editorialTaskAction({ next_action: "Freigabe erneut einholen" })).toBe("approval");
    expect(editorialTaskAction({ next_action: "Beitrag veröffentlichen" })).toBe("publish");
    expect(editorialTaskAction({ next_action: "Beitrag fertigstellen" })).toBe("finalize");
    expect(editorialTaskAction({ next_action: "Recherche abschließen", title: "Thema recherchieren" })).toBeNull();
    expect(editorialTaskAction({ next_action: "", title: "" })).toBeNull();
  });
});
