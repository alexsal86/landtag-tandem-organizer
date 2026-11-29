import { describe, expect, it } from "vitest";
import { groupByZone, isOnResubmission, stafetteEvents, stepState, taskZone } from "./stafette";

const now = new Date(2026, 10, 7, 12);

describe("stafette rules", () => {
  it("step without text is unset", () => {
    expect(stepState({ next_action: "  " })).toBe("unset");
    expect(stepState({ next_action: "Anrufen" })).toBe("set");
  });

  it("only an explicit future resubmission defers the task", () => {
    expect(isOnResubmission({ next_action: "x", next_action_due: "2026-11-08" }, now)).toBe(false);
    expect(isOnResubmission({ next_action: "x", next_action_due: "2026-11-07" }, now)).toBe(false);
    expect(isOnResubmission({ stafette_resume_on: "2026-11-20" }, now)).toBe(true);
  });

  it("ball with deputy puts task into waiting", () => {
    expect(taskZone({ ball_owner: "deputy" }, "me", now)).toBe("waiting");
    expect(taskZone({ ball_owner: "office", ball_assignee_id: "other" }, "me", now)).toBe("waiting");
    expect(taskZone({ ball_owner: "office", ball_assignee_id: "me" }, "me", now)).toBe("mine");
    expect(taskZone({ stafette_resume_on: "2026-12-01" }, "me", now)).toBe("resubmission")
    expect(taskZone({ ball_owner: "deputy", ball_assignee_id: "me" }, "me", now)).toBe("mine");
  });

  it("completed tasks are not grouped", () => {
    const g = groupByZone([{ status: "completed" }, { status: "todo" }], "me", now);
    expect(g.mine).toHaveLength(1);
  });

  it("handover and step completion are logged", () => {
    const ev = stafetteEvents({ ball_owner: "office", next_action: "Entwurf" }, { ball_owner: "deputy", next_action: null }, { now });
    expect(ev.map((e) => e.text)).toEqual(["Am Zug: Büro → Abgeordnete/r", "Schritt erledigt: „Entwurf“"]);
  });
});

import { isReminderDue as _due, reminderPreset as _preset } from "./stafette";
describe("Erinnerungen", () => {
  const now = new Date(2026, 10, 7, 10, 0);
  it("fällige Erinnerung holt wartende Aufgabe in Mein Zug", () => {
    expect(taskZone({ ball_owner: "deputy", user_id: "me", reminder_at: new Date(2026, 10, 7, 9).toISOString() }, "me", now)).toBe("mine");
  });
  it("künftige Erinnerung lässt Aufgabe wartend", () => {
    expect(taskZone({ ball_owner: "deputy", user_id: "me", reminder_at: new Date(2026, 10, 8, 9).toISOString() }, "me", now)).toBe("waiting");
    expect(_due({ reminder_at: null }, now)).toBe(false);
  });
  it("Nächste Woche = kommender Montag 9 Uhr", () => {
    const d = _preset("nextweek", now);
    expect([d.getDate(), d.getHours()]).toEqual([9, 9]);
  });
});

import { canNudge, checklistEvents, isNudgeActive, shiftDay, batchPreviewSummary, describeBatchItem, groupBatchSkips, parseTaskBatchPreview, taskBatchPreview, ballAssigneeLabel, daysWaiting, describeTaskCommand, escalationFor, isStalledTask, parseTaskCommand, parseQuickCapture, quickCaptureMentionAt, quickCaptureSuggestions, slaLevel, weekReview } from "./stafette";
describe("Anstupsen, Checkliste, Stapel", () => {
  const now = new Date(2026, 10, 7, 10, 0);
  it("Angestupste Aufgabe steht beim Empfänger ganz oben, beim Absender nicht", () => {
    const t = { ball_owner: "office", ball_assignee_id: "me", nudged_by: "kollegin", nudged_at: now.toISOString() };
    expect(taskZone(t, "me", now)).toBe("nudged");
    expect(taskZone({ ...t, ball_assignee_id: "kollegin", nudged_by: "me" }, "me", now)).toBe("waiting");
  });
  it("Gesehen beendet das Anstupsen", () => {
    expect(isNudgeActive({ nudged_at: "2026-11-07T09:00:00Z", nudge_seen_at: "2026-11-07T09:30:00Z" })).toBe(false);
  });
  it("Höchstens einmal pro 24 Stunden, nie bei Extern", () => {
    const t = { ball_owner: "deputy", nudged_by: "me", nudged_at: new Date(2026, 10, 6, 12).toISOString() };
    expect(canNudge(t, "me", now)).toBe(false);
    expect(canNudge(t, "me", new Date(2026, 10, 7, 12, 1))).toBe(true);
    expect(canNudge({ ball_owner: "external" }, "me", now)).toBe(false);
  });
  it("Abgehakter Checkpunkt landet im Verlauf", () => {
    expect(checklistEvents([{ id: "1", text: "Anrufen", done: false }], [{ id: "1", text: "Anrufen", done: true }])).toEqual(["Checkpunkt erledigt: „Anrufen“"]);
  });
  it("Frist +1 Woche", () => {
    expect(shiftDay("2026-11-28", 7)).toBe("2026-12-05");
  });
});

describe("Sammelaktionen", () => {
  const items = [
    { task_id: "a", title: "Entwurf", eligible: true, reason: null, before: "28.11.2026", after: "05.12.2026" },
    { task_id: "b", title: "Ohne Frist", eligible: false, reason: "keine Frist gesetzt", before: null, after: null },
    { task_id: "c", title: "Auch ohne Frist", eligible: false, reason: "keine Frist gesetzt", before: null, after: null },
  ];

  it("Vorschau zählt, was passiert und was übersprungen wird", () => {
    const preview = taskBatchPreview("week", items);
    expect([preview.total, preview.affected, preview.skipped]).toEqual([3, 1, 2]);
    expect(batchPreviewSummary(preview)).toBe("3 Aufgaben, 2 werden übersprungen");
  });

  it("Einzahl bleibt lesbar", () => {
    expect(batchPreviewSummary(taskBatchPreview("week", [items[0]]))).toBe("1 Aufgabe wird bearbeitet");
    expect(batchPreviewSummary(taskBatchPreview("week", [items[1]]))).toBe("1 Aufgabe, 1 wird übersprungen");
  });

  it("Übersprungene Aufgaben werden nach Grund gruppiert", () => {
    expect(groupBatchSkips(items)).toEqual([{ reason: "keine Frist gesetzt", count: 2 }]);
  });

  it("Freigabe-Vorschau zeigt erhaltene Schritte statt Überschreiben", () => {
    const kept = describeBatchItem({ ...items[0], before: "Entwurf schreiben", after: "Entwurf schreiben" }, "deputy");
    const fresh = describeBatchItem({ ...items[0], before: null, after: "Freigabe prüfen" }, "deputy");
    expect(kept).toBe("Schritt bleibt: „Entwurf schreiben“");
    expect(fresh).toBe("Nächster Schritt: „Freigabe prüfen“");
    expect(describeBatchItem(items[0], "week")).toBe("Frist 28.11.2026 → 05.12.2026");
  });

  it("Fremde Vorschau-Antworten werden verworfen", () => {
    expect(parseTaskBatchPreview(null)).toBeNull();
    expect(parseTaskBatchPreview({ action: "delete", items: [] })).toBeNull();
    const parsed = parseTaskBatchPreview({ action: "week", items });
    expect(parsed?.items).toHaveLength(3);
    expect(parsed?.skipped).toBe(2);
  });
});

describe("Wochenreview, Eskalation und Befehle", () => {
  const now = new Date(2026, 10, 7, 12);
  const old = new Date(2026, 9, 1, 9).toISOString();
  const fresh = new Date(2026, 10, 5, 9).toISOString();

  it("Büro ohne Person wird benannt statt persönlich zugerechnet", () => {
    expect(ballAssigneeLabel({ ball_owner: "office" })).toEqual({ owner: "office", label: "Büro (keine Person)", needsPerson: true });
    expect(ballAssigneeLabel({ ball_owner: "office", ball_assignee_id: "a" }, () => "Anna").label).toBe("Anna");
    expect(ballAssigneeLabel({ ball_owner: "external", ball_external_label: "Ministerium" }).label).toBe("Ministerium");
    expect(ballAssigneeLabel({ ball_owner: "deputy" }, () => undefined).needsPerson).toBe(false);
  });

  it("Stille Aufgaben und Eskalationsgrund", () => {
    expect(daysWaiting({ created_at: old }, now)).toBe(37);
    expect(isStalledTask({ created_at: old }, now)).toBe(true);
    expect(isStalledTask({ created_at: fresh }, now)).toBe(false);
    expect(escalationFor({ nudge_count: 2, nudged_at: now.toISOString() }, now)).toBe("2× angestupst, keine Reaktion");
    expect(escalationFor({ status: "completed", created_at: old }, now)).toBeNull();
    expect(escalationFor({ created_at: fresh }, now)).toBeNull();
  });

  it("Wochenreview sammelt fehlende Schritte, namenlose Bälle, Duplikate, Stille", () => {
    const tasks = [
      { id: "1", title: "Antrag zur Schulpolitik prüfen", next_action: null, created_at: old },
      { id: "2", title: "Antrag zur Schulpolitik prüfen", next_action: "Entwurf schreiben", created_at: old },
      { id: "3", title: "Kurz", next_action: "Anrufen", created_at: fresh, ball_owner: "office", ball_assignee_id: "a" },
      { id: "4", title: "Erledigte Sache", status: "completed", created_at: old },
    ];
    const review = weekReview(tasks, now);
    expect(review.noNextStep.map((task) => task.id)).toEqual(["1"]);
    expect(review.noBallPerson.map((task) => task.id)).toEqual(["1", "2"]);
    expect(review.stalled.map((task) => task.id)).toEqual(["1", "2"]);
    expect(review.duplicates).toHaveLength(1);
    expect(review.duplicates[0].tasks.map((task) => task.id)).toEqual(["1", "2"]);
    expect(review.escalate.map((entry) => entry.task.id)).toEqual(["1", "2"]);
  });

  it("SLA-Stufen: drei Tage fallen auf, sieben sind der Engpass", () => {
    expect([slaLevel(0), slaLevel(2), slaLevel(3), slaLevel(6), slaLevel(7)]).toEqual(["ok", "ok", "warn", "warn", "critical"]);
  });

  it("Einzeiler-Erfassung: Kürzel werden zu Chips und verlassen den Titel", () => {
    const people = [{ id: "u1", name: "Lena Fischer" }];
    const draft = parseQuickCapture("Rückruf @Lena #Ausschuss !hoch morgen 45min", { now, people });
    expect(draft.title).toBe("Rückruf");
    expect(draft.dueDate).toBe("2026-11-08");
    expect(draft.priority).toBe("high");
    expect(draft.assigneeId).toBe("u1");
    expect(draft.category).toBe("committee");
    expect(draft.minutes).toBe(45);
    expect(draft.chips.map((chip) => chip.kind)).toEqual(["assignee", "category", "priority", "due", "minutes"]);
    expect(draft.chips.every((chip) => chip.resolved)).toBe(true);
    expect(draft.canCreate).toBe(true);
  });

  it("Einzeiler-Erfassung: @-Vorschläge melden Mehrdeutigkeit statt zu raten", () => {
    const people = [
      { id: "u1", name: "Max Müller" },
      { id: "u2", name: "Max Mustermann" },
      { id: "u3", name: "Lena Fischer" },
    ];
    const input = "Rückruf @Ma";
    const ambiguous = quickCaptureSuggestions(input, people, input.length);
    expect(ambiguous?.query).toBe("Ma");
    expect(ambiguous?.ambiguous).toBe(true);
    expect(ambiguous?.matches.map((person) => person.name)).toEqual(["Max Müller", "Max Mustermann"]);

    const single = "@Le";
    expect(quickCaptureSuggestions(single, people, single.length)).toMatchObject({ ambiguous: false, exact: false });
    expect(quickCaptureSuggestions(single, people, single.length)?.matches.map((p) => p.name)).toEqual(["Lena Fischer"]);

    const exact = "@Lena Fischer";
    expect(quickCaptureSuggestions(exact, people, exact.length)?.exact).toBe(true);
    expect(quickCaptureSuggestions(exact, people, exact.length)?.matches).toHaveLength(1);

    expect(quickCaptureSuggestions("@Unbekannt", people, 11)?.matches).toEqual([]);
    expect(quickCaptureSuggestions("@Lena Rückruf", people, 13)).toBeNull();
    expect(quickCaptureSuggestions("@Lena Fi", people, 8)?.query).toBe("Lena Fi");
    expect(quickCaptureMentionAt("@Lena", 5)).toMatchObject({ query: "Lena", start: 0, end: 5 });
    expect(quickCaptureMentionAt("@Lena Fischer", 13, people)).toMatchObject({ query: "Lena Fischer", start: 0, end: 13 });
    expect(quickCaptureMentionAt("@Lena Rückruf", 5)).toBeNull();
    expect(quickCaptureMentionAt("ohne Namen", 10)).toBeNull();
  });

  it("Einzeiler-Erfassung: Namen mit Leerzeichen bleiben ein Token", () => {
    const people = [{ id: "u1", name: "Lena Fischer" }];
    const draft = parseQuickCapture("@Lena Fischer Rückruf", { now, people });
    expect(draft.title).toBe("Rückruf");
    expect(draft.assigneeId).toBe("u1");
    expect(draft.chips).toHaveLength(1);
    expect(draft.chips[0].raw).toBe("@Lena Fischer");
  });

  it("Einzeiler-Erfassung: *Paket löst Aufgabenpakete auf und nennt die Unteraufgaben", () => {
    const templates = [
      { id: "t1", title: "Redeentwurf", dueInDays: 7, subtaskCount: 4 },
      { id: "t2", title: "Redeentwurf Landtag", dueInDays: 3, subtaskCount: 2 },
    ];
    const draft = parseQuickCapture("*Redeentwurf @Lena morgen", {
      now,
      people: [{ id: "u1", name: "Lena Fischer" }],
      templates,
    });
    expect(draft.templateId).toBe("t1");
    expect(draft.templateTitle).toBe("Redeentwurf");
    expect(draft.templateSubtaskCount).toBe(4);
    expect(draft.title).toBe("");
    expect(draft.chips.map((chip) => chip.kind)).toEqual(["template", "assignee", "due"]);
    expect(parseQuickCapture("*Landtag", { now, templates }).templateId).toBe("t2");
    expect(parseQuickCapture("*Rede", { now, templates }).templateId).toBeNull();
    const unknown = parseQuickCapture("*Unbekannt", { now, templates });
    expect(unknown.templateId).toBeNull();
    expect(unknown.title).toBe("*Unbekannt");
    expect(unknown.chips[0].resolved).toBe(false);
  });

  it("Einzeiler-Erfassung: Kategorien kommen aus dem Mandanten und behalten ihre Farbe", () => {
    const categories = [
      { id: "presse", label: "Presse", color: "#e11d48" },
      { id: "personal", label: "Persönlich", color: "#6b7280" },
    ];
    const byName = parseQuickCapture("#presse Termin vorbereiten", { now, people: [], categories });
    expect(byName.title).toBe("Termin vorbereiten");
    expect(byName.category).toBe("presse");
    expect(byName.categoryLabel).toBe("Presse");
    expect(byName.chips[0].color).toBe("#e11d48");
    const byLabel = parseQuickCapture("Termin vorbereiten #Persönlich", { now, people: [], categories });
    expect(byLabel.category).toBe("personal");
    const unknown = parseQuickCapture("Termin vorbereiten #Wissen", { now, people: [], categories });
    expect(unknown.category).toBeNull();
    expect(unknown.title).toBe("Termin vorbereiten #Wissen");
    expect(unknown.chips[0].resolved).toBe(false);
  });

  it("Einzeiler-Erfassung: Unbekanntes bleibt im Titel und ist als offen markiert", () => {
    const draft = parseQuickCapture("Termin @Unbekannt #Wissen", { now, people: [] });
    expect(draft.title).toBe("Termin @Unbekannt #Wissen");
    expect(draft.assigneeId).toBeNull();
    expect(draft.category).toBeNull();
    expect(draft.chips.map((chip) => chip.resolved)).toEqual([false, false]);
  });

  it("Einzeiler-Erfassung: mehrdeutige Namen bleiben offen, Kürzel brauchen einen Titel", () => {
    const people = [{ id: "u1", name: "Max Müller" }, { id: "u2", name: "Max Mustermann" }];
    expect(parseQuickCapture("@Max", { now, people }).assigneeId).toBeNull();
    expect(parseQuickCapture("@Müller", { now, people }).assigneeId).toBe("u1");
    expect(parseQuickCapture("#ausschuss", { now, people }).category).toBe("committee");
    expect(parseQuickCapture("Anruf 45m", { now, people }).minutes).toBe(45);
    expect(parseQuickCapture("morgen !hoch", { now, people }).canCreate).toBe(false);
  });

  it("Einzeiler-Befehle werden erkannt", () => {
    expect(parseTaskCommand("frist +1w")).toEqual({ kind: "due", days: 7 });
    expect(parseTaskCommand("frist 3 Tage")).toEqual({ kind: "due", days: 3 });
    expect(parseTaskCommand("frist morgen")).toEqual({ kind: "due", days: 1 });
    expect(parseTaskCommand("an Max Mustermann")).toEqual({ kind: "assign", query: "Max Mustermann" });
    expect(parseTaskCommand("wartet auf Ministerium")).toEqual({ kind: "wait", text: "Ministerium" });
    expect(parseTaskCommand("prio hoch")).toEqual({ kind: "priority", priority: "high" });
    expect(parseTaskCommand("erledigt")).toEqual({ kind: "complete" });
    expect(parseTaskCommand("bitte irgendwas")).toBeNull();
    expect(parseTaskCommand("frist +500w")).toBeNull();
    expect(describeTaskCommand({ kind: "due", days: 7 })).toBe("Frist in 7 Tagen setzen");
    expect(describeTaskCommand({ kind: "assign", query: "Max" })).toBe("Ball an Max übergeben");
  });
});
