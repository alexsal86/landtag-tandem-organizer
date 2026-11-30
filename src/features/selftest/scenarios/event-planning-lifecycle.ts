import { supabase } from "@/integrations/supabase/client";
import type { TestScenario } from "../types";
import { SELFTEST_MARKER, SELFTEST_PREFIX } from "../runner";
import { describeError, expectFields } from "../verify";
import { buildTodayPriorities } from "@/components/my-work/todayPriorities";
import { isResponsiblePlanningItem, openPlanningSteps } from "@/features/event-planning/todaySteps";

const title = (run: string, label: string) => `${SELFTEST_PREFIX} ${label} (${run})`;

const isoDate = (offsetDays: number): string => {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().slice(0, 10);
};

export const eventPlanningLifecycleScenario: TestScenario = {
  id: "event-planning-lifecycle",
  title: "Event-Planung (komplett: Termine, Speaker, Checkliste, Timeline)",
  description:
    "Erstellt eine Event-Planung mit zwei Terminoptionen, Speakern, Ansprechpartner, Checklisten-Items (inkl. social_media + rsvp) und Timeline-Zuweisung.",
  touches: [
    "event_plannings",
    "event_planning_dates",
    "event_planning_speakers",
    "event_planning_contacts",
    "event_planning_checklist_items",
    "event_planning_timeline_assignments",
  ],
  features: ["event-planning"],
  writes: [
    {
      table: "event_plannings",
      columns: ["title", "description", "location", "background_info", "is_private", "is_digital", "user_id", "tenant_id"],
    },
    { table: "event_planning_dates", columns: ["event_planning_id", "date_time", "is_confirmed"] },
    { table: "event_planning_speakers", columns: ["event_planning_id", "name", "bio", "topic", "order_index"] },
    { table: "event_planning_contacts", columns: ["event_planning_id", "name", "email", "phone", "role"] },
    { table: "event_planning_checklist_items", columns: ["event_planning_id", "title", "is_completed", "order_index", "type"] },
    { table: "event_planning_timeline_assignments", columns: ["event_planning_id", "checklist_item_id", "due_date"] },
  ],
  links: (ctx) => {
    const links: Array<{ label: string; href: string }> = [
      { label: "Planungen-Übersicht", href: "/eventplanning" },
    ];
    if (ctx.data.eventPlanningId) {
      links.push({
        label: "Diese Planung öffnen",
        href: `/eventplanning/${ctx.data.eventPlanningId as string}`,
      });
    }
    return links;
  },
  steps: [
    {
      id: "create-event-planning",
      label: "Event-Planung anlegen",
      run: async (ctx) => {
        const payload = {
          title: title(ctx.runId, "Demo-Veranstaltung"),
          description: `${SELFTEST_MARKER} Großveranstaltung mit Podiumsdiskussion`,
          location: "Stadthalle Karlsruhe",
          background_info: `${SELFTEST_MARKER} Hintergrund zur Veranstaltung`,
          is_private: false,
          is_digital: false,
          user_id: ctx.userId,
          tenant_id: ctx.tenantId,
        };
        const { data, error } = await supabase.from("event_plannings").insert(payload).select("id").single();
        if (error || !data) return { ok: false, message: describeError(error) };
        ctx.trackRecord({ table: "event_plannings", id: data.id });
        ctx.data.eventPlanningId = data.id;
        return expectFields("event_plannings", data.id, payload, "Event-Planung");
      },
    },
    {
      id: "create-dates",
      label: "Zwei Terminoptionen (eine bestätigt)",
      run: async (ctx) => {
        const epId = ctx.data.eventPlanningId as string;
        const dates = [
          { event_planning_id: epId, date_time: new Date(`${isoDate(14)}T18:00:00Z`).toISOString(), is_confirmed: false },
          { event_planning_id: epId, date_time: new Date(`${isoDate(21)}T18:00:00Z`).toISOString(), is_confirmed: true },
        ];
        const { data, error } = await supabase.from("event_planning_dates").insert(dates).select("id");
        if (error || !data) return { ok: false, message: describeError(error) };
        for (const r of data) ctx.trackRecord({ table: "event_planning_dates", id: r.id });
        return { ok: true, message: `${data.length} Terminoptionen angelegt.` };
      },
    },
    {
      id: "create-speakers",
      label: "Speaker (2)",
      critical: false,
      run: async (ctx) => {
        const epId = ctx.data.eventPlanningId as string;
        const speakers = [
          { event_planning_id: epId, name: title(ctx.runId, "Speaker A"), bio: "Expertin Klima", topic: "Klimapolitik", order_index: 0 },
          { event_planning_id: epId, name: title(ctx.runId, "Speaker B"), bio: "Mobilitätsexperte", topic: "Verkehrswende", order_index: 1 },
        ];
        const { data, error } = await supabase.from("event_planning_speakers").insert(speakers).select("id");
        if (error || !data) return { ok: false, message: describeError(error) };
        for (const r of data) ctx.trackRecord({ table: "event_planning_speakers", id: r.id });
        return { ok: true, message: `${data.length} Speaker angelegt.` };
      },
    },
    {
      id: "create-contact",
      label: "Ansprechpartner anlegen",
      critical: false,
      run: async (ctx) => {
        const payload = {
          event_planning_id: ctx.data.eventPlanningId as string,
          name: title(ctx.runId, "Veranstalter"),
          email: "demo@selftest.invalid",
          phone: "+49 721 0000000",
          role: "Hauptansprechpartner",
        };
        const { data, error } = await supabase.from("event_planning_contacts").insert(payload).select("id").single();
        if (error || !data) return { ok: false, message: describeError(error) };
        ctx.trackRecord({ table: "event_planning_contacts", id: data.id });
        return expectFields("event_planning_contacts", data.id, payload, "Ansprechpartner");
      },
    },
    {
      id: "create-checklist",
      label: "Checkliste mit social_media + rsvp Items",
      run: async (ctx) => {
        const epId = ctx.data.eventPlanningId as string;
        const items = [
          { event_planning_id: epId, title: title(ctx.runId, "Raum buchen"), is_completed: true, order_index: 0, type: "default" },
          { event_planning_id: epId, title: title(ctx.runId, "Social-Media planen"), is_completed: false, order_index: 1, type: "social_media" },
          { event_planning_id: epId, title: title(ctx.runId, "RSVP einrichten"), is_completed: false, order_index: 2, type: "rsvp" },
          { event_planning_id: epId, title: title(ctx.runId, "Bühne aufbauen"), is_completed: false, order_index: 3, type: "default" },
        ];
        const { data, error } = await supabase.from("event_planning_checklist_items").insert(items).select("id, type");
        if (error || !data) return { ok: false, message: describeError(error) };
        for (const r of data) ctx.trackRecord({ table: "event_planning_checklist_items", id: r.id });
        ctx.data.firstChecklistId = data[0].id;
        return { ok: true, message: `${data.length} Checklist-Items angelegt.` };
      },
    },
    {
      id: "create-timeline",
      label: "Timeline-Zuweisung für erstes Item",
      critical: false,
      run: async (ctx) => {
        const payload = {
          event_planning_id: ctx.data.eventPlanningId as string,
          checklist_item_id: ctx.data.firstChecklistId as string,
          due_date: isoDate(7),
        };
        const { data, error } = await supabase.from("event_planning_timeline_assignments").insert(payload).select("id").single();
        if (error || !data) return { ok: false, message: describeError(error) };
        ctx.trackRecord({ table: "event_planning_timeline_assignments", id: data.id });
        return expectFields("event_planning_timeline_assignments", data.id, payload, "Timeline");
      },
    },
    {
      id: "deadline-personal-action",
      label: "Checklistenpunkte zählen für Leitung und zugewiesene Personen, nicht für bloßes Bearbeitungsrecht",
      kind: "logic",
      run: async () => {
        const planning = { user_id: "leitung" };
        const assigned = new Set(["technik"]);
        const ok = isResponsiblePlanningItem(planning, "offen", "leitung", assigned)
          && isResponsiblePlanningItem(planning, "technik", "mitarbeit", assigned)
          && !isResponsiblePlanningItem(planning, "offen", "mitarbeit", assigned)
          && !isResponsiblePlanningItem(undefined, "technik", "mitarbeit", assigned)
          && !isResponsiblePlanningItem(planning, null, "mitarbeit", assigned);
        return {
          ok,
          message: ok ? "Verantwortung folgt Leitung oder Punktzuweisung, nicht dem Bearbeitungsrecht." : "Verantwortungsregel weicht ab.",
        };
      },
    },
    {
      id: "today-planning-steps",
      label: "Offene Checklistenpunkte folgen dem Veranstaltungstermin, ohne doppelt zu erscheinen",
      kind: "logic",
      run: async () => {
        const now = new Date("2026-11-26T09:00:00+01:00");
        const planning = {
          id: "planung", title: "Bürgerdialog", user_id: "leitung",
          confirmed_date: "2026-11-26T18:00:00+01:00", is_archived: false, is_completed: false,
          event_planning_checklist_items: [
            { id: "offen", title: "Technik prüfen", is_completed: false, type: "item" },
            { id: "technik", title: "Social-Media planen", is_completed: false, type: "social_media" },
            { id: "fertig", title: "Raum buchen", is_completed: true, type: "item" },
            { id: "phase", title: "Ablauf", is_completed: false, type: "phase_start" },
          ],
        };
        const steps = openPlanningSteps([planning], "leitung");
        const assignedSteps = openPlanningSteps([planning], "mitarbeit", new Set(["offen"]));
        const priorities = buildTodayPriorities({
          planningSteps: steps,
          deadlines: [{ id: "timeline", title: "Social-Media planen · Bürgerdialog", dueDate: "2026-11-28",
            type: "eventPlanning" as const, planningId: "planung", checklistItemId: "technik",
            personalAction: true, canSnooze: true }],
        }, { now, userId: "leitung", tenantId: "office", snoozes: {} });
        const ok = steps.map(step => step.id).join(",") === "offen,technik"
          && assignedSteps.map(step => step.id).join(",") === "offen"
          && openPlanningSteps([planning], "mitarbeit").length === 0
          && priorities.map(entry => entry.id).join(",") === "planning:offen,deadline:eventPlanning:timeline"
          && priorities[0].reason === "Veranstaltung heute, 18:00 Uhr"
          && priorities[0].due?.day === "2026-11-26"
          && openPlanningSteps([planning], "fremd").length === 0
          && openPlanningSteps([{ ...planning, is_archived: true }], "leitung").length === 0;
        return {
          ok,
          message: ok
            ? "Offene Checklistenpunkte folgen Zuständigkeit und Veranstaltungstermin ohne Doppelung."
            : "Checklistenpunkte, Terminbezug oder Zuständigkeit weichen ab.",
        };
      },
    },
    {
      id: "planning-preparation-lead",
      label: "Veranstaltungsvorbereitung: fachliche Vorlaufzeit macht umfangreiche Schritte früher relevant",
      kind: "logic",
      run: async () => {
        const now = new Date("2026-11-26T09:00:00+01:00");
        const context = { now, userId: "leitung", tenantId: "office", snoozes: {} };
        const step = (relativeDueDays: number | null) => ({ id: "frueh", planningId: "planung",
          planningTitle: "Bürgerdialog", title: "Einladungen", eventDate: "2026-12-20T18:00:00+01:00", relativeDueDays });
        const [early] = buildTodayPriorities({ planningSteps: [step(-30)] }, context);
        const [unplanned] = buildTodayPriorities({ planningSteps: [step(null)] }, context);
        const steps = openPlanningSteps([{ id: "planung", title: "Bürgerdialog", user_id: "leitung",
          confirmed_date: "2026-12-20T18:00:00+01:00", is_archived: false, is_completed: false,
          event_planning_checklist_items: [{ id: "frueh", title: "Einladungen", is_completed: false,
            type: "item", relative_due_days: -30 }] }], "leitung");
        const checks = [
          steps[0]?.relativeDueDays === -30,
          early.rank === 0 && early.due?.day === "2026-11-20" && early.due?.label === "Vorbereitung",
          early.reason === "Vorbereitung überfällig · 20.11.",
          unplanned.rank === 7 && unplanned.due?.label === "Veranstaltung",
        ];
        return { ok: checks.every(Boolean), message: `${checks.filter(Boolean).length}/${checks.length} Vorlaufregeln bestanden.` };
      },
    },
    {
      id: "verify",
      label: "Vollständigkeit prüfen",
      run: async (ctx) => {
        const epId = ctx.data.eventPlanningId as string;
        const [dates, speakers, contacts, items, timeline] = await Promise.all([
          supabase.from("event_planning_dates").select("id").eq("event_planning_id", epId),
          supabase.from("event_planning_speakers").select("id").eq("event_planning_id", epId),
          supabase.from("event_planning_contacts").select("id").eq("event_planning_id", epId),
          supabase.from("event_planning_checklist_items").select("id, type").eq("event_planning_id", epId),
          supabase.from("event_planning_timeline_assignments").select("id").eq("event_planning_id", epId),
        ]);
        const types = new Set((items.data ?? []).map((i) => i.type));
        const ok = (dates.data?.length ?? 0) >= 2 &&
          (speakers.data?.length ?? 0) >= 2 &&
          (contacts.data?.length ?? 0) >= 1 &&
          (items.data?.length ?? 0) >= 4 &&
          (timeline.data?.length ?? 0) >= 1 &&
          types.has("social_media") && types.has("rsvp");
        return {
          ok,
          message: ok ? "Alle Bestandteile vorhanden." : "Lücken in Event-Planung.",
          details: {
            dates: dates.data?.length ?? 0,
            speakers: speakers.data?.length ?? 0,
            contacts: contacts.data?.length ?? 0,
            checklist: items.data?.length ?? 0,
            timeline: timeline.data?.length ?? 0,
            checklistTypes: Array.from(types),
          },
        };
      },
    },
  ],
};
