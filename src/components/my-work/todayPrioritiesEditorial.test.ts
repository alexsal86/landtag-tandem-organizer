import { describe, expect, it } from "vitest";
import type { MyWorkTask } from "@/hooks/useMyWorkTasksData";
import type { EditorialItem } from "@/features/redaktion/todaySteps";
import { buildTodayPriorities } from "./todayPriorities";

const now = new Date("2026-11-26T10:00:00+01:00");
const context = { userId: "me", tenantId: "office", now, snoozes: {}, profileId: "profil" };
const item = (id: string, fields: Partial<EditorialItem> = {}): EditorialItem => ({
  id, topic: `Thema ${id}`, workflow_status: "draft", approval_state: "draft",
  scheduled_for: null, published_at: null, responsible_user_id: "profil", created_by: "anleger", ...fields,
});
const postTask = (id: string, fields: Partial<MyWorkTask> = {}): MyWorkTask => ({
  id, title: `Aufgabe ${id}`, description: null, priority: "high", status: "todo", due_date: null,
  assigned_to: "me", user_id: "author", tenant_id: "office", created_at: now.toISOString(),
  source_type: "social_content_item", source_id: "beitrag", ball_owner: "office", ball_assignee_id: "me", ...fields,
});

describe("Redaktion in „Heute zuerst“", () => {
  it("empfiehlt die eigene Überarbeitung nach einem Änderungswunsch ohne erfundene Frist", () => {
    const [entry] = buildTodayPriorities({ editorialItems: [item("beitrag", { approval_state: "rejected" })] }, context);
    expect(entry).toMatchObject({
      id: "editorial:beitrag", title: "Thema beitrag", type: "Überarbeitung", rank: 4, group: "additional",
      reason: "Änderungswunsch offen · Beitrag überarbeiten", action: "Beitrag öffnen",
    });
    expect(entry.due).toBeUndefined();
    expect(entry.target.kind === "link" && entry.target.href).toBe("/redaktion?highlight=beitrag");
  });

  it("lässt fremde Zuständigkeiten, Beiträge in Arbeit und veröffentlichte Beiträge außen vor", () => {
    const result = buildTodayPriorities({ editorialItems: [
      item("fremd", { approval_state: "rejected", responsible_user_id: "kollegin" }),
      item("ohne-zuordnung", { approval_state: "rejected", responsible_user_id: null, created_by: "kollegin" }),
      item("entwurf"),
      item("veroeffentlicht", { workflow_status: "published", approval_state: "approved", published_at: "2026-11-20T12:00:00+01:00" }),
    ] }, context);
    expect(result).toEqual([]);
  });

  it("greift ohne verantwortliche Person auf die anlegende Person zurück", () => {
    const [entry] = buildTodayPriorities({ editorialItems: [
      item("anleger", { approval_state: "rejected", responsible_user_id: null, created_by: "profil" }),
    ] }, context);
    expect(entry.id).toBe("editorial:anleger");
  });

  it("zeigt offene Freigaben nur, wer sie entscheiden darf – ohne Termin ohne Zeitdruck", () => {
    const pending = item("freigabe", { workflow_status: "approval", approval_state: "pending_approval", responsible_user_id: "kollegin" });
    expect(buildTodayPriorities({ editorialItems: [pending] }, context)).toEqual([]);

    const [entry] = buildTodayPriorities({ editorialItems: [pending] },
      { ...context, canDecideApprovals: true });
    expect(entry).toMatchObject({
      id: "editorial:freigabe", type: "Freigabe", rank: 5, group: "additional",
      reason: "Offene Freigabe · ohne geplanten Termin",
    });
    expect(entry.due).toBeUndefined();
  });

  it("zieht eine Freigabe mit geplantem Veröffentlichungstermin vor", () => {
    const [entry] = buildTodayPriorities({ editorialItems: [
      item("freigabe", { workflow_status: "approval", approval_state: "pending_approval",
        responsible_user_id: "kollegin", scheduled_for: "2026-11-26T12:00:00+01:00" }),
    ] }, { ...context, canDecideApprovals: true });
    expect(entry).toMatchObject({ id: "editorial:freigabe", type: "Freigabe", rank: 0, group: "today" });
    expect(entry.reason).toContain("Freigabe vor Veröffentlichung");
    expect(entry.due?.day).toBe("2026-11-26");
  });

  it("empfiehlt den Veröffentlichungsschritt am geplanten Termin und erst kurz davor", () => {
    const [today] = buildTodayPriorities({ editorialItems: [
      item("heute", { workflow_status: "scheduled", approval_state: "approved", scheduled_for: "2026-11-26T12:00:00+01:00" }),
    ] }, context);
    expect(today).toMatchObject({ id: "editorial:heute", type: "Veröffentlichung", rank: 0, group: "today" });
    expect(today.reason).toContain("Veröffentlichung heute");

    const [soon] = buildTodayPriorities({ editorialItems: [
      item("morgen", { workflow_status: "scheduled", approval_state: "approved", scheduled_for: "2026-11-27T12:00:00+01:00" }),
    ] }, context);
    expect(soon).toMatchObject({ type: "Veröffentlichung", rank: 4, group: "additional" });

    expect(buildTodayPriorities({ editorialItems: [
      item("spaeter", { workflow_status: "scheduled", approval_state: "approved", scheduled_for: "2026-12-10T12:00:00+01:00" }),
    ] }, context)).toEqual([]);
  });

  it("benennt einen geplanten Beitrag ohne Termin, ohne eine Frist zu erfinden", () => {
    const [entry] = buildTodayPriorities({ editorialItems: [
      item("ohne-termin", { workflow_status: "scheduled", approval_state: "approved" }),
    ] }, context);
    expect(entry).toMatchObject({ type: "Veröffentlichung", rank: 4, reason: "Geplant · Veröffentlichungstermin fehlt" });
    expect(entry.due).toBeUndefined();
  });

  it("zieht eine Überarbeitung auf heute vor, wenn die Veröffentlichung unmittelbar bevorsteht", () => {
    const [entry] = buildTodayPriorities({ editorialItems: [
      item("beitrag", { approval_state: "rejected", scheduled_for: "2026-11-26T12:00:00+01:00" }),
    ] }, context);
    expect(entry).toMatchObject({ id: "editorial:beitrag", type: "Überarbeitung", rank: 0, group: "today" });
    expect(entry.reason).toBe("Änderungswunsch offen · Veröffentlichung heute, 12:00 Uhr");
    expect(entry.due?.day).toBe("2026-11-26");
  });

  it("hebt die verknüpfte Aufgabe auf heute, obwohl ihre eigene Frist später liegt", () => {
    const [entry] = buildTodayPriorities({
      editorialItems: [item("beitrag", { approval_state: "rejected", scheduled_for: "2026-11-26T12:00:00+01:00" })],
      tasks: [postTask("aufgabe", { source_id: "beitrag", next_action: "Änderungswunsch umsetzen", next_action_due: "2026-11-29" })],
    }, context);
    expect(entry).toMatchObject({ id: "task:aufgabe", rank: 0, group: "today" });
    expect(entry.reason).toBe("Änderungswunsch offen · Veröffentlichung heute, 12:00 Uhr");
  });

  it("lässt eine ferne Veröffentlichung die verknüpfte Aufgabe unangetastet", () => {
    const [entry] = buildTodayPriorities({
      editorialItems: [item("beitrag", { approval_state: "rejected", scheduled_for: "2026-12-10T12:00:00+01:00" })],
      tasks: [postTask("aufgabe", { source_id: "beitrag", next_action: "Änderungswunsch umsetzen", next_action_due: "2026-11-29" })],
    }, context);
    expect(entry.id).toBe("task:aufgabe");
    expect(entry.rank).toBe(4);
    expect(entry.reason).not.toContain("Veröffentlichung");
  });

  it("nennt einen Termin in zwei Tagen, ohne den Rang zu überziehen", () => {
    const [entry] = buildTodayPriorities({ editorialItems: [
      item("beitrag", { approval_state: "rejected", scheduled_for: "2026-11-28T12:00:00+01:00" }),
    ] }, context);
    expect(entry).toMatchObject({ type: "Überarbeitung", rank: 4, group: "additional" });
    expect(entry.reason).toBe("Änderungswunsch offen · Veröffentlichung übermorgen, 12:00 Uhr");
    expect(entry.due?.day).toBe("2026-11-28");
  });

  it("macht einen verbindlichen Entwurf mit Termin zur Fertigstellung", () => {
    const [entry] = buildTodayPriorities({ editorialItems: [
      item("entwurf", { workflow_status: "draft", scheduled_for: "2026-11-26T18:00:00+01:00" }),
    ] }, context);
    expect(entry).toMatchObject({ id: "editorial:entwurf", type: "Fertigstellung", rank: 0, group: "today" });
    expect(entry.reason).toBe("Beitrag fertigstellen · Veröffentlichung heute, 18:00 Uhr");
    expect(entry.due?.day).toBe("2026-11-26");
    expect(entry.target.kind === "link" && entry.target.href).toBe("/redaktion?highlight=entwurf");
  });

  it("zeigt einen freigegebenen Entwurf ohne Termin ohne Frist", () => {
    const [entry] = buildTodayPriorities({ editorialItems: [
      item("freigegeben", { workflow_status: "draft", approval_state: "approved" }),
    ] }, context);
    expect(entry).toMatchObject({ type: "Fertigstellung", rank: 4, group: "additional",
      reason: "Freigegeben · Einplanung und Fertigstellung ausstehend" });
    expect(entry.due).toBeUndefined();
  });

  it("lässt unverbindliche Entwürfe, Ideen, ferne Termine und fremde Entwürfe draußen", () => {
    expect(buildTodayPriorities({ editorialItems: [
      item("entwurf"),
      item("idee", { workflow_status: "idea" }),
      item("termin-fern", { workflow_status: "draft", scheduled_for: "2026-12-10T12:00:00+01:00" }),
      item("fremd", { workflow_status: "draft", scheduled_for: "2026-11-26T18:00:00+01:00", responsible_user_id: "kollegin" }),
    ] }, context)).toEqual([]);
  });

  it("lässt eine Aufgabe mit anderer Handlung den notwendigen Schritt am Beitrag nicht verdecken", () => {
    const research = () => postTask("recherche", { title: "Thema recherchieren", next_action: "Recherche abschließen" });
    const revision = buildTodayPriorities({
      editorialItems: [item("beitrag", { approval_state: "rejected" })],
      tasks: [research()],
    }, context);
    expect(revision.map(entry => entry.id).sort()).toEqual(["editorial:beitrag", "task:recherche"]);
    expect(revision.find(entry => entry.id === "editorial:beitrag")?.type).toBe("Überarbeitung");

    const approval = buildTodayPriorities({
      editorialItems: [item("freigabe", { workflow_status: "approval", approval_state: "pending_approval",
        responsible_user_id: "kollegin" })],
      tasks: [postTask("recherche", { source_id: "freigabe", title: "Thema recherchieren", next_action: "Recherche abschließen" })],
    }, { ...context, canDecideApprovals: true });
    expect(approval.map(entry => entry.id).sort()).toEqual(["editorial:freigabe", "task:recherche"]);

    const publication = buildTodayPriorities({
      editorialItems: [item("veroeffentlichung", { workflow_status: "scheduled", approval_state: "approved",
        scheduled_for: "2026-11-26T12:00:00+01:00" })],
      tasks: [postTask("recherche", { source_id: "veroeffentlichung", title: "Thema recherchieren", next_action: "Recherche abschließen" })],
    }, context);
    expect(publication.map(entry => entry.id).sort()).toEqual(["editorial:veroeffentlichung", "task:recherche"]);
  });

  it("zeigt je Beitrag einen Eintrag und überlässt eine verknüpfte Aufgabe der Aufgabenempfehlung", () => {
    const single = buildTodayPriorities({ editorialItems: [
      item("beides", { approval_state: "rejected", workflow_status: "scheduled", scheduled_for: "2026-11-26T12:00:00+01:00" }),
    ] }, context);
    expect(single.map((entry) => entry.id)).toEqual(["editorial:beides"]);
    expect(single[0].type).toBe("Überarbeitung");

    const deduped = buildTodayPriorities({
      editorialItems: [item("beitrag", { approval_state: "rejected" })],
      tasks: [postTask("aufgabe", { next_action: "Änderungswunsch umsetzen", next_action_due: "2026-11-26" })],
    }, context);
    expect(deduped.map((entry) => entry.id)).toEqual(["task:aufgabe"]);
    expect(deduped[0].type).toBe("Handlungsschritt");
  });
});
