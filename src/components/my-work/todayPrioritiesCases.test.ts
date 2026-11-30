import { describe, expect, it } from "vitest";
import type { MyWorkTask } from "@/hooks/useMyWorkTasksData";
import { buildTodayPriorities, type TodayPriorityCase } from "./todayPriorities";

const now = new Date("2026-11-26T10:00:00+01:00");
const context = { userId: "me", tenantId: "office", now, snoozes: {} };
const caseItem = (id: string, fields: Partial<TodayPriorityCase> = {}): TodayPriorityCase => ({
  id, subject: `Vorgang ${id}`, status: "in_klaerung", ball_owner: "office", owner_user_id: "me",
  next_action_label: null, next_action_due_at: null, next_action_assignee_id: null, priority: "medium", ...fields,
});
const caseTask = (id: string, fields: Partial<MyWorkTask> = {}): MyWorkTask => ({
  id, title: `Aufgabe ${id}`, description: null, priority: "medium", status: "todo", due_date: null,
  assigned_to: "me", user_id: "author", tenant_id: "office", created_at: now.toISOString(),
  source_type: "case_step", source_id: "fall", ball_owner: "office", ball_assignee_id: "me", ...fields,
});

describe("Vorgänge in „Heute zuerst“", () => {
  it("empfiehlt den eigenen Vorgang am Zug mit festgelegtem Schritt ohne Frist", () => {
    const [entry] = buildTodayPriorities({ caseItems: [caseItem("schritt", { next_action_label: " Rückruf " })] }, context);
    expect(entry).toMatchObject({
      id: "case:schritt", title: "Vorgang schritt", type: "Vorgang", rank: 3, group: "additional",
      reason: "Am Zug · Rückruf", action: "Vorgang öffnen",
    });
    expect(entry.due).toBeUndefined();
    expect(entry.target.kind).toBe("link");
    expect(entry.target.kind === "link" && entry.target.href).toContain("caseItemId=schritt");
  });

  it("weist auf einen fehlenden nächsten Schritt hin, ohne eine Frist zu erfinden", () => {
    const [entry] = buildTodayPriorities({ caseItems: [caseItem("offen")] }, context);
    expect(entry.id).toBe("case:offen");
    expect(entry.rank).toBe(4);
    expect(entry.reason).toBe("Am Zug · nächster Schritt fehlt");
    expect(entry.due).toBeUndefined();
  });

  it("lässt wartende, fremde, wiedervorliegende und abgeschlossene Vorgänge außen vor", () => {
    const result = buildTodayPriorities({ caseItems: [
      caseItem("verwaltung", { ball_owner: "authority" }),
      caseItem("buerger", { ball_owner: "citizen" }),
      caseItem("fremd", { owner_user_id: "kollegin" }),
      caseItem("vertretung", { next_action_assignee_id: "kollegin" }),
      caseItem("wiedervorlage", { next_action_label: "Nachhalten", next_action_due_at: "2026-11-27T12:00:00+01:00" }),
      caseItem("erledigt", { status: "erledigt" }),
      caseItem("archiviert", { status: "archiviert" }),
    ] }, context);
    expect(result).toEqual([]);
  });

  it("empfiehlt das Nachfassen, sobald der gespeicherte Nachfass-Termin erreicht ist", () => {
    const [today] = buildTodayPriorities({ caseItems: [caseItem("ministerium", {
      ball_owner: "ministry", next_action_label: "Antwort des Ministeriums nachhalten",
      next_action_due_at: "2026-11-26T12:00:00+01:00",
    })] }, context);
    expect(today).toMatchObject({
      id: "case:ministerium", type: "Nachfassen", rank: 0, group: "today",
      title: "Antwort des Ministeriums nachhalten · Vorgang ministerium", action: "Vorgang öffnen",
    });
    expect(today.reason).toContain("Wartet auf Ministerium");
    expect(today.reason).toContain("Antwortfrist heute");
    expect(today.due?.day).toBe("2026-11-26");

    const [overdue] = buildTodayPriorities({ caseItems: [caseItem("buerger", {
      ball_owner: "citizen", next_action_due_at: "2026-11-20T12:00:00+01:00",
    })] }, context);
    expect(overdue).toMatchObject({ id: "case:buerger", type: "Nachfassen", rank: 0, title: "Vorgang buerger" });
    expect(overdue.reason).toContain("Wartet auf Bürger");
    expect(overdue.reason).toContain("überfällig");
  });

  it("erzeugt für wartende Vorgänge ohne erreichten Nachfass-Termin keinen Handlungsbedarf", () => {
    const result = buildTodayPriorities({ caseItems: [
      caseItem("spaeter", { ball_owner: "citizen", next_action_due_at: "2026-12-10T12:00:00+01:00" }),
      caseItem("ohne-termin", { ball_owner: "fraction" }),
      caseItem("ruhend", { ball_owner: "snoozed", next_action_due_at: "2026-11-20T12:00:00+01:00" }),
      caseItem("fremd", { ball_owner: "authority", owner_user_id: "kollegin", next_action_due_at: "2026-11-20T12:00:00+01:00" }),
      caseItem("vertretung", { ball_owner: "authority", next_action_assignee_id: "kollegin", next_action_due_at: "2026-11-20T12:00:00+01:00" }),
    ] }, context);
    expect(result).toEqual([]);
  });

  it("zeigt je Vorgang einen Eintrag und überlässt Frist und Aufgabe den bestehenden Empfehlungen", () => {
    const result = buildTodayPriorities({
      caseItems: [caseItem("frist"), caseItem("schritt"), caseItem("aufgabe"), caseItem("eigen")],
      deadlines: [
        { id: "frist", title: "Frist", type: "case", dueDate: "2026-11-29", personalAction: true, canSnooze: true },
        { id: "schritt", title: "Schritt", type: "caseAction", dueDate: "2026-11-26", personalAction: true, canSnooze: true },
      ],
      tasks: [caseTask("aufgabe", { source_id: "aufgabe" })],
    }, context);
    expect(result.map(entry => entry.id).sort()).toEqual([
      "case:eigen", "deadline:case:frist", "deadline:caseAction:schritt", "task:aufgabe",
    ]);
    expect(result.filter(entry => entry.id !== "case:eigen" && entry.id !== "task:aufgabe")
      .every(entry => entry.type === "Frist")).toBe(true);
    expect(result.find(entry => entry.id === "case:eigen")?.rank).toBe(4);
  });

  it("empfiehlt nach der üblichen Wartezeit das Nachfassen ohne gespeicherte Frist", () => {
    const [entry] = buildTodayPriorities({ caseItems: [
      caseItem("verwaltung", { ball_owner: "authority", updated_at: "2026-11-01T09:00:00+01:00" }),
      caseItem("frisch", { ball_owner: "authority", updated_at: "2026-11-25T09:00:00+01:00" }),
    ] }, context);
    expect(entry).toMatchObject({ id: "case:verwaltung", type: "Nachfassen", rank: 4, group: "additional" });
    expect(entry.reason).toBe("Wartet auf Verwaltung · seit 25 Tagen ohne Rückmeldung");
    expect(entry.due).toBeUndefined();
  });

  it("hebt dringende Vorgänge unabhängig von ihrer Frist nach „Heute relevant“", () => {
    const [own] = buildTodayPriorities({ caseItems: [caseItem("eigen", { priority: "urgent", next_action_label: "Rückruf" })] }, context);
    expect(own).toMatchObject({ id: "case:eigen", rank: 2, group: "today", reason: "Dringend · Am Zug · Rückruf" });
    expect(own.due).toBeUndefined();

    const [waiting] = buildTodayPriorities({ caseItems: [caseItem("spaet", { priority: "urgent",
      ball_owner: "authority", next_action_due_at: "2026-12-10T12:00:00+01:00" })] }, context);
    expect(waiting).toMatchObject({ rank: 2, group: "today", due: { day: "2026-12-10" } });

    const [deadline] = buildTodayPriorities({
      caseItems: [caseItem("frist", { priority: "urgent", next_action_label: "Nachhalten" })],
      deadlines: [{ id: "frist", title: "Schritt", type: "caseAction", dueDate: "2026-12-10",
        personalAction: true, canSnooze: true, priority: 3 }],
    }, context);
    expect(deadline).toMatchObject({ id: "deadline:caseAction:frist", rank: 2, group: "today" });
    expect(deadline.reason).toBe("Dringend · Schrittfrist 10.12.");
  });

  it("lässt einen erreichten Nachfass-Termin hinter der bestehenden Fristenempfehlung zurück", () => {
    const result = buildTodayPriorities({
      caseItems: [caseItem("nachfassen", { ball_owner: "authority", next_action_due_at: "2026-11-26T12:00:00+01:00" })],
      deadlines: [{ id: "nachfassen", title: "Schritt", type: "caseAction", dueDate: "2026-11-26", personalAction: true, canSnooze: true }],
    }, context);
    expect(result.map(entry => entry.id)).toEqual(["deadline:caseAction:nachfassen"]);
  });
});
