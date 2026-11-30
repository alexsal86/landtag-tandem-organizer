import { describe, expect, it } from "vitest";
import type { PublicationItem } from "@/features/publishing/todaySteps";
import { buildTodayPriorities } from "./todayPriorities";

const now = new Date("2026-11-26T10:00:00+01:00");
const context = { userId: "me", tenantId: "office", now, snoozes: {} };
const decider = { ...context, canDecideApprovals: true };
const letterId = "11111111-1111-1111-1111-111111111111";

const doc = (kind: PublicationItem["kind"], id: string, fields: Partial<PublicationItem> = {}): PublicationItem =>
  ({ id, kind, title: `Titel ${id}`, status: "draft", created_by: "kollegin", ...fields });

const vote = (fields: Record<string, unknown> = {}) => ({
  id: "vote", title: "Brief freigeben", description: `letter_approval_letter_id:${letterId}`,
  isCreator: false, isParticipant: true, hasResponded: false, status: "active",
  response_deadline: null, created_by: "chef", ...fields,
});

describe("Briefe und Pressemitteilungen in „Heute zuerst“", () => {
  it("zeigt eine offene Pressefreigabe nur Entscheidungsberechtigten, ohne Frist zu erfinden", () => {
    const pending = doc("press", "meldung", { status: "pending_approval" });
    expect(buildTodayPriorities({ publications: [pending] }, context)).toEqual([]);

    const [entry] = buildTodayPriorities({ publications: [pending] }, decider);
    expect(entry).toMatchObject({
      id: "press:meldung", title: "Titel meldung", type: "Freigabe", rank: 5, group: "additional",
      reason: "Offene Freigabe · ohne geplanten Termin", action: "Öffnen",
    });
    expect(entry.due).toBeUndefined();
    expect(entry.target.kind === "link" && entry.target.href).toBe("/documents?tab=press&press=meldung");
  });

  it("empfiehlt die Überarbeitung einer zurückgegebenen Pressemitteilung der anlegenden Person", () => {
    const [entry] = buildTodayPriorities({
      publications: [doc("press", "rueckgabe", { status: "revision_requested", created_by: "me" })],
    }, context);
    expect(entry).toMatchObject({
      id: "press:rueckgabe", type: "Überarbeitung", rank: 4,
      reason: "Überarbeitung angefordert · Pressemitteilung überarbeiten",
    });
    expect(entry.due).toBeUndefined();

    expect(buildTodayPriorities({
      publications: [doc("press", "fremd", { status: "revision_requested", created_by: "kollegin" })],
    }, context)).toEqual([]);
  });

  it("zeigt die Veröffentlichung einer freigegebenen Pressemitteilung der anlegenden Person", () => {
    const [entry] = buildTodayPriorities({
      publications: [doc("press", "freigegeben", { status: "approved", created_by: "me" })],
    }, context);
    expect(entry).toMatchObject({
      id: "press:freigegeben", type: "Veröffentlichung", rank: 4, group: "additional",
      reason: "Freigegeben · Veröffentlichung ausstehend", action: "Öffnen",
    });
    expect(entry.due).toBeUndefined();
    expect(entry.target.kind === "link" && entry.target.href).toBe("/documents?tab=press&press=freigegeben");

    expect(buildTodayPriorities({
      publications: [doc("press", "fremd", { status: "approved", created_by: "kollegin" })],
    }, decider)).toEqual([]);
    expect(buildTodayPriorities({
      publications: [doc("press", "erschienen", { status: "approved", created_by: "me", published_at: "2026-11-26T09:00:00+01:00" })],
    }, context)).toEqual([]);
  });

  it("führt die Briefrückgabe auf den Brief selbst", () => {
    const [entry] = buildTodayPriorities({
      publications: [doc("letter", letterId, { status: "revision_requested", created_by: "me" })],
    }, context);
    expect(entry).toMatchObject({ id: `letter:${letterId}`, type: "Überarbeitung", rank: 4,
      reason: "Überarbeitung angefordert · Brief überarbeiten" });
    expect(entry.target.kind === "link" && entry.target.href).toBe(`/letters/${letterId}`);
  });

  it("zeigt eine zugewiesene Brief-Freigabe nur, solange keine Entscheidung darüber läuft", () => {
    const pending = doc("letter", letterId, { status: "pending_approval" });
    expect(buildTodayPriorities({ publications: [pending] }, decider)).toEqual([]);

    const [assigned] = buildTodayPriorities({
      publications: [{ ...pending, submitted_to_user: "me" }],
    }, decider);
    expect(assigned).toMatchObject({ id: `letter:${letterId}`, type: "Freigabe", rank: 5 });
    expect(assigned.target.kind === "link" && assigned.target.href).toBe(`/letters/${letterId}`);

    expect(buildTodayPriorities({
      publications: [{ ...pending, submitted_to_user: "kollegin" }],
    }, decider)).toEqual([]);

    // Läuft eine Entscheidung, bleibt sie der einzige Eintrag – sie führt zum Abstimmen.
    expect(buildTodayPriorities({
      publications: [{ ...pending, submitted_to_user: "me" }],
      decisions: [vote()],
    }, decider).map((entry) => entry.id)).toEqual(["decision:vote"]);
  });

  it("gibt dem Entscheidungseintrag Rang, Titel und Grund der Brief-Freigabe an und führt zum Abstimmen", () => {
    const entries = buildTodayPriorities({
      publications: [doc("letter", letterId, { status: "pending_approval" })],
      decisions: [vote()],
    }, decider);
    expect(entries.map((entry) => entry.id)).toEqual(["decision:vote"]);
    expect(entries[0]).toMatchObject({
      title: `Titel ${letterId}`, type: "Freigabe", rank: 5, group: "additional",
      reason: "Offene Freigabe · ohne geplanten Termin", action: "Entscheidung öffnen",
    });
    expect(entries[0].due).toBeUndefined();
    expect(entries[0].target.kind === "link" && entries[0].target.href).toBe("/decisions?highlight=vote");
  });

  it("bleibt bei der allgemeinen Entscheidung, wenn der Brief nicht mehr auf Freigabe wartet", () => {
    const entries = buildTodayPriorities({
      publications: [doc("letter", letterId, { status: "revision_requested", created_by: "kollegin" })],
      decisions: [vote()],
    }, decider);
    expect(entries.map((entry) => entry.id)).toEqual(["decision:vote"]);
    expect(entries[0]).toMatchObject({ type: "Entscheidung", title: "Brief freigeben", reason: "Andere warten auf deine Antwort" });
  });

  it("lässt die Entscheidung stehen, wenn die Person sie nicht entscheiden darf", () => {
    const entries = buildTodayPriorities({
      publications: [doc("letter", letterId, { status: "pending_approval" })],
      decisions: [vote()],
    }, context);
    expect(entries.map((entry) => entry.id)).toEqual(["decision:vote"]);
  });

  it("erzeugt keinen Eintrag für eine bereits beantwortete Freigabe", () => {
    expect(buildTodayPriorities({
      publications: [doc("letter", letterId, { status: "pending_approval" })],
      decisions: [vote({ hasResponded: true })],
    }, decider)).toEqual([]);
  });

  it("führt je Dokument genau einen Eintrag, auch bei offener Freigabe und späterer Rückgabe", () => {
    const entries = buildTodayPriorities({
      publications: [
        doc("letter", letterId, { status: "pending_approval" }),
        doc("press", "meldung", { status: "revision_requested", created_by: "me" }),
      ],
      decisions: [vote()],
    }, decider);
    expect(entries.map((entry) => entry.id).sort()).toEqual(["decision:vote", "press:meldung"]);
    expect(entries.find((entry) => entry.id === "press:meldung")?.type).toBe("Überarbeitung");
    expect(entries.find((entry) => entry.id === "decision:vote")?.type).toBe("Freigabe");
  });
});
