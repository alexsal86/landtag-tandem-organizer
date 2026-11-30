import { describe, expect, it } from "vitest";
import { pendingJourFixePreparations, type JourFixeAgendaItem } from "./todayPreparation";

const now = new Date("2026-11-30T10:00:00+01:00");
const meeting = { id: "m1", meeting_date: "2026-12-04" };
const item = (fields: Partial<JourFixeAgendaItem> = {}): JourFixeAgendaItem => ({
  id: "p1", meeting_id: "m1", title: "Wahlkreisbericht", assigned_to: ["me"],
  is_completed: false, task_id: null, system_type: null, is_visible: true,
  created_at: "2026-11-20T09:00:00+01:00", ...fields,
});

describe("persönliche Jour-fixe-Vorbereitung", () => {
  it("nimmt nur eigene, offene und sichtbare Punkte des nächsten Jour fixe", () => {
    const preparations = pendingJourFixePreparations([
      item(),
      item({ id: "p2", title: "Finanzen", assigned_to: ["kollegin"] }),
      item({ id: "p3", title: "Erledigt", is_completed: true }),
      item({ id: "p4", title: "Verborgen", is_visible: false }),
      item({ id: "p5", title: "System", system_type: "upcoming_appointments" }),
      item({ id: "p6", title: "Anderes Meeting", meeting_id: "m2" }),
    ], meeting, "me", now);
    expect(preparations.map(preparation => preparation.itemId)).toEqual(["p1"]);
    expect(preparations[0]).toMatchObject({ meetingDate: "2026-12-04", taskId: null });
  });

  it("meldet einen vorhandenen Aufgabenbezug und veraltete Termine", () => {
    const [withTask] = pendingJourFixePreparations([item({ task_id: "t1" })], meeting, "me", now);
    expect(withTask.taskId).toBe("t1");
    expect(pendingJourFixePreparations([item()], { id: "m1", meeting_date: "2026-11-27" }, "me", now)).toEqual([]);
    expect(pendingJourFixePreparations([item()], { id: "m1", meeting_date: "offen" }, "me", now)).toEqual([]);
  });

  it("sortiert Punkte ohne Frist alphabetisch", () => {
    const preparations = pendingJourFixePreparations([
      item({ id: "b", title: "Wahlkreis" }),
      item({ id: "a", title: "Anfragen" }),
    ], meeting, "me", now);
    expect(preparations.map(preparation => preparation.title)).toEqual(["Anfragen", "Wahlkreis"]);
  });
});
