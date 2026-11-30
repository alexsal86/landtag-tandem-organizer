import { describe, expect, it } from "vitest";
import { approvalRecommendation, approvalTitle, type ApprovalDocument } from "./register";

const now = new Date("2026-11-26T10:00:00+01:00");
const context = { actorId: "me", canDecideApprovals: true, now };
const doc = (fields: Partial<ApprovalDocument> = {}): ApprovalDocument => ({
  id: "d1", kind: "editorial", owner_id: "me", title: "Thema", ...fields,
});

describe("gemeinsames Freigabe-Register", () => {
  it("führt Redaktionsbeiträge durch Rückgabe, Freigabe, Veröffentlichung und Fertigstellung", () => {
    const revision = approvalRecommendation(doc({ approval_state: "rejected" }), context);
    expect(revision).toMatchObject({
      step: "revision", type: "Überarbeitung", level: "bald-faellig",
      reason: "Änderungswunsch offen · Beitrag überarbeiten", href: "/redaktion?highlight=d1",
    });
    expect(revision?.due).toBeUndefined();

    const approval = approvalRecommendation(doc({ approval_state: "pending_approval" }), context);
    expect(approval).toMatchObject({ step: "approval", type: "Freigabe", level: "wichtig" });
    expect(approval?.due).toBeUndefined();

    const publish = approvalRecommendation(doc({
      workflow_status: "scheduled", approval_state: "approved", scheduled_for: "2026-11-26T18:00:00+01:00",
    }), context);
    expect(publish).toMatchObject({ step: "publish", type: "Veröffentlichung", level: "heute-faellig" });
    expect(publish?.due?.day).toBe("2026-11-26");

    const finalize = approvalRecommendation(doc({ approval_state: "approved" }), context);
    expect(finalize).toMatchObject({
      step: "finalize", type: "Fertigstellung", level: "bald-faellig",
      reason: "Freigegeben · Einplanung und Fertigstellung ausstehend",
    });
  });

  it("lässt ferne Termine, veröffentlichte Beiträge und fremde Zuständigkeiten ruhen", () => {
    expect(approvalRecommendation(doc({
      workflow_status: "scheduled", approval_state: "approved", scheduled_for: "2026-12-10T12:00:00+01:00",
    }), context)).toBeNull();
    expect(approvalRecommendation(doc({ published_at: "2026-11-20T12:00:00+01:00" }), context)).toBeNull();
    expect(approvalRecommendation(doc({ approval_state: "rejected", owner_id: "other" }), context)).toBeNull();
    expect(approvalRecommendation(doc({ approval_state: "pending_approval" }), {
      ...context, canDecideApprovals: false,
    })).toBeNull();
  });

  it("gibt Presse und Briefen dieselben Rückgabe- und Veröffentlichungsschritte", () => {
    expect(approvalRecommendation({
      id: "p1", kind: "press", owner_id: "me", status: "revision_requested",
    }, context)).toMatchObject({
      step: "revision", reason: "Überarbeitung angefordert · Pressemitteilung überarbeiten",
      href: "/documents?tab=press&press=p1",
    });
    expect(approvalRecommendation({
      id: "p1", kind: "press", owner_id: "me", status: "approved",
    }, context)).toMatchObject({ step: "publish", type: "Veröffentlichung", level: "bald-faellig" });
    expect(approvalRecommendation({
      id: "l1", kind: "letter", owner_id: "me", status: "approved",
    }, context)).toMatchObject({
      step: "dispatch", type: "Versand", reason: "Freigegeben · Versand ausstehend",
      href: "/letters/l1",
    });
  });

  it("zeigt eine Brief-Freigabe nur der zugewiesenen oder vertretenden Person ohne offene Entscheidung", () => {
    const assigned = { id: "l1", kind: "letter" as const, owner_id: "author", status: "pending_approval", submitted_to_user: "me" };
    expect(approvalRecommendation(assigned, context)).toMatchObject({ step: "approval", level: "wichtig" });
    expect(approvalRecommendation({ ...assigned, submitted_to_user: "other" }, context)).toBeNull();
    expect(approvalRecommendation({ ...assigned, has_open_approval_decision: true }, context)).toBeNull();

    const covered = { ...assigned, submitted_to_user: "absent", approval_owner_absent: true, approval_cover_user_ids: ["me"] };
    expect(approvalRecommendation(covered, context)).toMatchObject({
      step: "approval", reason: "Offene Freigabe · ohne geplanten Termin · Vertretung",
    });
  });

  it("hängt den Versand an die Vertretung, wenn die zuständige Person abwesend ist", () => {
    const letter = {
      id: "l1", kind: "letter" as const, owner_id: "author", status: "approved",
      dispatch_owner_absent: true, dispatch_cover_user_ids: ["vertretung"],
    };
    expect(approvalRecommendation(letter, context)).toBeNull();
    expect(approvalRecommendation(letter, { ...context, actorId: "vertretung" })).toMatchObject({
      step: "dispatch", reason: "Freigegeben · Versand ausstehend · Vertretung",
    });
  });

  it("benennt fehlende Titel je Dokumentart und führt auf das Dokument", () => {
    expect(approvalTitle({ kind: "letter", title: null })).toBe("Brief");
    expect(approvalTitle({ kind: "press", title: " " })).toBe("Pressemitteilung");
    expect(approvalTitle({ kind: "editorial", title: null })).toBe("Social-Media-Beitrag");
  });
});
