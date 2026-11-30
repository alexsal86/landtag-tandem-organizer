import { agendaSubpointNumber, orderSystemSubpoints, wasReservedForMeeting } from "@/components/meetings/agenda-editor/systemSubpoints";
import { parseMeetingResults } from "@/components/meetings/platformAgendaRules";
import { flattenLiveAgenda, generatedAgendaKey, liveAgendaPosition } from "@/components/meetings/agenda-editor/liveAgenda";
import { resolveAgendaDrop } from "@/components/meetings/agenda-editor/agendaDrop";
import { protocolTaskProgress, protocolTaskStatus } from "@/features/meetings/protocolTasks";
import { pendingJourFixePreparations } from "@/features/meetings/todayPreparation";
import { buildTodayPriorities } from "@/components/my-work/todayPriorities";
import { SYSTEM_AGENDA_OPTIONS } from "@/components/meetings/systemAgendaRegistry";
import { supabase } from "@/integrations/supabase/client";
import type { TestScenario } from "../types";
import { SELFTEST_MARKER, SELFTEST_PREFIX } from "../runner";
import { describeError, expectFields } from "../verify";
import { getSystemItemIcon } from "@/components/my-work/jour-fixe/utils";

const title = (run: string, label: string) => `${SELFTEST_PREFIX} ${label} (${run})`;

const SYSTEM_TYPES = SYSTEM_AGENDA_OPTIONS.map(option => option.type);

export const meetingLifecycleScenario: TestScenario = {
  id: "meeting-lifecycle",
  title: "Meeting-Lifecycle (vollständig + Field-Verifikation)",
  description:
    "Erstellt ein Meeting mit Termin, Teilnehmer, regulären und allen System-Agenda-Punkten (Geburtstage, Termine, Quick-Notes, Aufgaben, Vorgänge, Entscheidungen), Sub-Item, Dokument, Aufgabe, Carry-Over und Folge-Meeting. Liest jedes geschriebene Feld zurück und vergleicht — inkl. Renderer-Sanity (utils.tsx-Mapping).",
  touches: [
    "meetings",
    "meeting_templates",
    "meeting_protocol_details",
    "meeting_protocol_addenda",
    "meeting_agenda_items",
    "meeting_agenda_documents",
    "meeting_participants",
    "appointments",
    "tasks",
  ],
  features: ["meetings", "appointments", "tasks"],
  writes: [
    { table: "meetings", columns: ["title", "description", "meeting_date", "meeting_time", "status", "user_id", "tenant_id", "is_public", "parent_meeting_id", "is_recurring_instance"] },
    { table: "meeting_agenda_items", columns: ["meeting_id", "title", "description", "order_index", "is_completed", "is_recurring", "system_type", "is_visible", "is_optional", "parent_id", "task_id", "notes", "result_text", "carry_over_to_next", "carryover_notes", "carried_over_from", "original_meeting_date", "original_meeting_title"] },
    { table: "meeting_agenda_documents", columns: ["meeting_agenda_item_id", "user_id", "file_name", "file_path", "file_type", "file_size"] },
    { table: "meeting_participants", columns: ["meeting_id", "user_id", "role", "status"] },
    { table: "appointments", columns: ["title", "description", "start_time", "end_time", "category", "status", "user_id", "tenant_id", "meeting_id"] },
    { table: "tasks", columns: ["title", "description", "status", "priority", "user_id", "tenant_id"] },
  ],
  steps: [
    {
      id: "create-meeting",
      label: "Meeting anlegen",
      run: async (ctx) => {
        const payload = {
          title: title(ctx.runId, "Meeting"),
          description: SELFTEST_MARKER,
          meeting_date: new Date().toISOString().slice(0, 10),
          meeting_time: "10:00",
          status: "planned",
          user_id: ctx.userId,
          tenant_id: ctx.tenantId,
          is_public: false,
        };
        const { data, error } = await supabase.from("meetings").insert(payload).select("id").single();
        if (error || !data) return { ok: false, message: describeError(error) };
        ctx.trackRecord({ table: "meetings", id: data.id });
        ctx.data.meetingId = data.id;
        return expectFields("meetings", data.id, payload, "Meeting");
      },
    },
    {
      id: "create-appointment",
      label: "Verknüpften Kalender-Termin erzeugen",
      run: async (ctx) => {
        const start = new Date();
        start.setHours(10, 0, 0, 0);
        const end = new Date(start.getTime() + 60 * 60 * 1000);
        const payload = {
          title: title(ctx.runId, "Termin"),
          description: SELFTEST_MARKER,
          start_time: start.toISOString(),
          end_time: end.toISOString(),
          category: "meeting",
          status: "planned",
          user_id: ctx.userId,
          tenant_id: ctx.tenantId,
          meeting_id: ctx.data.meetingId as string,
        };
        const { data, error } = await supabase.from("appointments").insert(payload).select("id").single();
        if (error || !data) return { ok: false, message: describeError(error) };
        ctx.trackRecord({ table: "appointments", id: data.id });
        ctx.data.appointmentId = data.id;
        return expectFields("appointments", data.id, payload, "Termin");
      },
    },
    {
      id: "add-participant",
      label: "Teilnehmer (sich selbst) hinzufügen",
      run: async (ctx) => {
        const { data, error } = await supabase
          .from("meeting_participants")
          .insert({
            meeting_id: ctx.data.meetingId as string,
            user_id: ctx.userId,
            role: "organizer",
            status: "confirmed",
          })
          .select("id")
          .single();
        if (error || !data) return { ok: false, message: error?.message ?? "Insert lieferte keine Daten" };
        ctx.trackRecord({ table: "meeting_participants", id: data.id });
        return { ok: true, message: "Teilnehmer ergänzt." };
      },
    },
    {
      id: "add-regular-agenda",
      label: "Reguläre Agenda-Punkte (3) anlegen",
      run: async (ctx) => {
        const meetingId = ctx.data.meetingId as string;
        const items = [0, 1, 2].map((i) => ({
          meeting_id: meetingId,
          title: title(ctx.runId, `Agenda ${i + 1}`),
          description: SELFTEST_MARKER,
          order_index: i,
          is_completed: false,
          is_recurring: false,
        }));
        const { data, error } = await supabase
          .from("meeting_agenda_items")
          .insert(items)
          .select("id");
        if (error || !data) return { ok: false, message: error?.message ?? "Insert lieferte keine Daten" };
        for (const row of data) ctx.trackRecord({ table: "meeting_agenda_items", id: row.id });
        ctx.data.firstAgendaId = data[0].id;
        return { ok: true, message: `${data.length} Agenda-Punkte angelegt.` };
      },
    },
    {
      id: "add-system-agenda",
      label: "System-Agenda-Punkte (Geburtstage, Termine, Notes, Aufgaben, Vorgänge, Entscheidungen)",
      critical: false,
      run: async (ctx) => {
        const meetingId = ctx.data.meetingId as string;
        const rows = SYSTEM_TYPES.map((type, idx) => ({
          meeting_id: meetingId,
          title: title(ctx.runId, `System ${type}`),
          description: SELFTEST_MARKER,
          order_index: 10 + idx,
          is_completed: false,
          is_recurring: false,
          system_type: type,
          is_visible: true,
          is_optional: true,
        }));
        const { data, error } = await supabase
          .from("meeting_agenda_items")
          .insert(rows)
          .select("id, system_type");
        if (error || !data) return { ok: false, message: describeError(error) };
        for (const row of data) ctx.trackRecord({ table: "meeting_agenda_items", id: row.id });
        if (data.length !== SYSTEM_TYPES.length) {
          return { ok: false, message: `Nur ${data.length}/${SYSTEM_TYPES.length} System-Punkte angelegt.` };
        }

        // Field-by-Field Verifikation pro System-Typ + Renderer-Sanity (utils.tsx).
        const issues: string[] = [];
        for (const row of data) {
          const expected = rows.find((r) => r.system_type === row.system_type);
          if (!expected) {
            issues.push(`Unerwarteter system_type: ${row.system_type}`);
            continue;
          }
          const verify = await expectFields(
            "meeting_agenda_items",
            row.id,
            expected,
            `System '${row.system_type}'`,
          );
          if (!verify.ok) issues.push(verify.message);

          // Renderer-Drift-Check: jeder eingetragene System-Typ muss vom UI-Mapping erkannt werden.
          if (!getSystemItemIcon(row.system_type)) {
            issues.push(`Renderer kennt system_type '${row.system_type}' nicht (utils.tsx).`);
          }
        }
        return {
          ok: issues.length === 0,
          message:
            issues.length === 0
              ? `${data.length} System-Punkte verifiziert + Renderer-Mapping ok.`
              : `${issues.length} Probleme.`,
          details: issues.length ? issues : data.map((d) => d.system_type),
        };
      },
    },
    {
      id: "add-sub-agenda",
      label: "Sub-Agenda-Punkt mit parent_id anlegen",
      critical: false,
      run: async (ctx) => {
        const { data, error } = await supabase
          .from("meeting_agenda_items")
          .insert({
            meeting_id: ctx.data.meetingId as string,
            parent_id: ctx.data.firstAgendaId as string,
            title: title(ctx.runId, "Unterpunkt"),
            description: SELFTEST_MARKER,
            order_index: 0,
            is_completed: false,
            is_recurring: false,
          })
          .select("id")
          .single();
        if (error || !data) return { ok: false, message: error?.message ?? "Insert lieferte keine Daten" };
        ctx.trackRecord({ table: "meeting_agenda_items", id: data.id });
        ctx.data.subAgendaId = data.id;
        return { ok: true, message: "Hierarchie ok." };
      },
    },
    {
      id: "add-agenda-document",
      label: "Agenda-Dokument anhängen",
      critical: false,
      run: async (ctx) => {
        const { data, error } = await supabase
          .from("meeting_agenda_documents")
          .insert({
            meeting_agenda_item_id: ctx.data.firstAgendaId as string,
            user_id: ctx.userId,
            file_name: title(ctx.runId, "Dokument") + ".pdf",
            file_path: `${ctx.userId}/selftest/${ctx.runId}.pdf`,
            file_type: "application/pdf",
            file_size: 1024,
          })
          .select("id")
          .single();
        if (error || !data) return { ok: false, message: error?.message ?? "Insert lieferte keine Daten" };
        ctx.trackRecord({ table: "meeting_agenda_documents", id: data.id });
        return { ok: true, message: "Dokument verknüpft." };
      },
    },
    {
      id: "create-task-link",
      label: "Aufgabe erzeugen und mit Sub-Agenda verknüpfen",
      run: async (ctx) => {
        const { data, error } = await supabase
          .from("tasks")
          .insert({
            title: title(ctx.runId, "Aufgabe"),
            description: SELFTEST_MARKER,
            status: "todo",
            priority: "medium",
            user_id: ctx.userId,
            tenant_id: ctx.tenantId,
          })
          .select("id")
          .single();
        if (error || !data) return { ok: false, message: error?.message ?? "Insert lieferte keine Daten" };
        ctx.trackRecord({ table: "tasks", id: data.id });
        ctx.data.taskId = data.id;

        if (ctx.data.subAgendaId) {
          const { error: linkErr } = await supabase
            .from("meeting_agenda_items")
            .update({ task_id: data.id })
            .eq("id", ctx.data.subAgendaId as string);
          if (linkErr) return { ok: false, message: `Aufgabe angelegt, Verknüpfung fehlgeschlagen: ${linkErr.message}` };
        }
        return { ok: true, message: "Aufgabe erstellt und verknüpft." };
      },
    },
    {
      id: "complete-agenda-item",
      label: "Agenda-Punkt abschließen (notes + result)",
      critical: false,
      run: async (ctx) => {
        const { error } = await supabase
          .from("meeting_agenda_items")
          .update({
            is_completed: true,
            notes: `${SELFTEST_MARKER} Notizen`,
            result_text: `${SELFTEST_MARKER} Ergebnis`,
          })
          .eq("id", ctx.data.firstAgendaId as string);
        if (error) return { ok: false, message: error.message };
        return { ok: true, message: "Agenda-Punkt abgeschlossen." };
      },
    },
    {
      id: "mark-carryover",
      label: "Carry-Over markieren",
      critical: false,
      run: async (ctx) => {
        const agendaItems = ctx.created.filter((c) => c.table === "meeting_agenda_items");
        const carryId = agendaItems[1]?.id;
        if (!carryId) return { ok: false, message: "Kein Agenda-Punkt für Carry-Over verfügbar." };
        const { error } = await supabase
          .from("meeting_agenda_items")
          .update({
            carry_over_to_next: true,
            carryover_notes: `${SELFTEST_MARKER} Bitte nächstes Mal besprechen`,
          })
          .eq("id", carryId);
        if (error) return { ok: false, message: error.message };
        ctx.data.carryoverSourceId = carryId;
        return { ok: true, message: "Carry-Over markiert." };
      },
    },
    {
      id: "create-followup-meeting",
      label: "Folge-Meeting (rekursiv) mit Carry-Over anlegen",
      critical: false,
      run: async (ctx) => {
        const meetingId = ctx.data.meetingId as string;
        const next = new Date();
        next.setDate(next.getDate() + 7);
        const { data: m, error } = await supabase
          .from("meetings")
          .insert({
            title: title(ctx.runId, "Folge-Meeting"),
            description: SELFTEST_MARKER,
            meeting_date: next.toISOString().slice(0, 10),
            meeting_time: "10:00",
            status: "planned",
            user_id: ctx.userId,
            tenant_id: ctx.tenantId,
            is_public: false,
            parent_meeting_id: meetingId,
            is_recurring_instance: true,
          })
          .select("id")
          .single();
        if (error || !m) return { ok: false, message: error?.message ?? "Insert lieferte keine Daten" };
        ctx.trackRecord({ table: "meetings", id: m.id });
        ctx.data.followupMeetingId = m.id;

        const { data: ag, error: agErr } = await supabase
          .from("meeting_agenda_items")
          .insert({
            meeting_id: m.id,
            title: title(ctx.runId, "Carry-Over"),
            description: SELFTEST_MARKER,
            order_index: 0,
            is_completed: false,
            is_recurring: false,
            carried_over_from: ctx.data.carryoverSourceId as string,
            original_meeting_date: new Date().toISOString().slice(0, 10),
            original_meeting_title: title(ctx.runId, "Meeting"),
          })
          .select("id")
          .single();
        if (agErr || !ag) return { ok: false, message: agErr?.message ?? "Carry-Over Insert fehlgeschlagen" };
        ctx.trackRecord({ table: "meeting_agenda_items", id: ag.id });
        return { ok: true, message: "Folge-Meeting + Carry-Over angelegt." };
      },
    },
    {
      id: "verify-links",
      label: "Verknüpfungen vollständig prüfen",
      run: async (ctx) => {
        const meetingId = ctx.data.meetingId as string;
        const [appt, agenda, parts, docs, followup] = await Promise.all([
          supabase.from("appointments").select("id").eq("meeting_id", meetingId),
          supabase.from("meeting_agenda_items").select("id, system_type, parent_id, task_id").eq("meeting_id", meetingId),
          supabase.from("meeting_participants").select("id").eq("meeting_id", meetingId),
          supabase.from("meeting_agenda_documents").select("id").eq("meeting_agenda_item_id", ctx.data.firstAgendaId as string),
          supabase.from("meetings").select("id").eq("parent_meeting_id", meetingId),
        ]);

        const systemFound = new Set(
          (agenda.data ?? []).map((a) => a.system_type).filter(Boolean) as string[],
        );
        const missingSystem = SYSTEM_TYPES.filter((t) => !systemFound.has(t));
        const hasSub = (agenda.data ?? []).some((a) => a.parent_id);
        const hasTaskLink = (agenda.data ?? []).some((a) => a.task_id);

        const ok =
          (appt.data?.length ?? 0) >= 1 &&
          (parts.data?.length ?? 0) >= 1 &&
          (docs.data?.length ?? 0) >= 1 &&
          (followup.data?.length ?? 0) >= 1 &&
          hasSub &&
          hasTaskLink &&
          missingSystem.length === 0;

        return {
          ok,
          message: ok
            ? "Alle Verknüpfungen vorhanden."
            : `Lücken: ${missingSystem.length ? `Sys=${missingSystem.join(",")} ` : ""}${hasSub ? "" : "Sub fehlt "}${hasTaskLink ? "" : "TaskLink fehlt"}`,
          details: {
            appointments: appt.data?.length ?? 0,
            participants: parts.data?.length ?? 0,
            agendaItems: agenda.data?.length ?? 0,
            documents: docs.data?.length ?? 0,
            followups: followup.data?.length ?? 0,
            systemTypes: Array.from(systemFound),
          },
        };
      },
    },
    {
      id: "complete-task",
      label: "Aufgabe abschließen",
      run: async (ctx) => {
        const taskId = ctx.data.taskId as string;
        const { error } = await supabase.from("tasks").update({ status: "completed" }).eq("id", taskId);
        if (error) return { ok: false, message: error.message };
        return { ok: true, message: "Aufgabe completed." };
      },
    },
    {
      id: "archive-meetings",
      label: "Meetings archivieren",
      run: async (ctx) => {
        const ids = [ctx.data.meetingId, ctx.data.followupMeetingId].filter(Boolean) as string[];
        const { error } = await supabase.from("meetings").update({ status: "archived" }).in("id", ids);
        if (error) return { ok: false, message: error.message };
        return { ok: true, message: `${ids.length} Meeting(s) archiviert.` };
      },
    },
    {
      id: "protocol-record",
      label: "Anwesenheit, Protokollführung und Nachtrag dokumentieren",
      kind: "workflow",
      run: async (ctx) => {
        const meetingId = ctx.data.meetingId as string;
        const details = await supabase.rpc("update_meeting_protocol", {
          _meeting_id: meetingId,
          _action: "details",
          _data: { recorder: SELFTEST_MARKER, attendance: { [ctx.userId]: "present" }, guests: "Gast" },
        });
        if (details.error) return { ok: false, message: details.error.message };

        const addendum = await supabase.rpc("update_meeting_protocol", {
          _meeting_id: meetingId, _action: "addendum", _data: { body: SELFTEST_MARKER },
        });
        if (addendum.error) return { ok: false, message: addendum.error.message };

        const isLead = await supabase.rpc("has_active_tenant_role", {
          _tenant_id: ctx.tenantId, _user_id: ctx.userId, _roles: ["abgeordneter", "bueroleitung"],
        });
        if (isLead.error) return { ok: false, message: isLead.error.message };
        const approval = await supabase.rpc("update_meeting_protocol", { _meeting_id: meetingId, _action: "approve" });
        if (isLead.data ? approval.error : approval.error?.code !== "42501") {
          return { ok: false, message: "Die Freigabe entspricht nicht der Sitzungsrolle." };
        }

        const [record, entry] = await Promise.all([
          supabase.from("meeting_protocol_details").select("*").eq("meeting_id", meetingId).single(),
          supabase.from("meeting_protocol_addenda").select("*").eq("meeting_id", meetingId).single(),
        ]);
        if (record.error || entry.error) return { ok: false, message: describeError(record.error ?? entry.error) };
        const ok = record.data.recorder_name === SELFTEST_MARKER &&
          JSON.stringify(record.data.attendance) === JSON.stringify({ [ctx.userId]: "present" }) &&
          record.data.guests === "Gast" && entry.data.author_id === ctx.userId && entry.data.body === SELFTEST_MARKER &&
          Boolean(entry.data.created_at) &&
          (isLead.data ? record.data.approved_by === ctx.userId && Boolean(record.data.approved_at) : !record.data.approved_at);
        return { ok, message: ok ? "Protokollangaben und Freigaberecht verifiziert." : "Protokollangaben sind unvollständig." };
      },
    },
    {
      id: "agenda-template-icon",
      label: "Symbole aus der Meeting-Vorlage übernehmen",
      kind: "workflow",
      run: async (ctx) => {
        const icon = { name: "hand", color: "#166534" };
        const template = await supabase.from("meeting_templates").insert({
          name: title(ctx.runId, "Symbolvorlage"),
          description: SELFTEST_MARKER,
          user_id: ctx.userId,
          tenant_id: ctx.tenantId,
          template_items: [
            { title: "Begrüßung", order_index: 0, icon_config: icon, children: [{ title: "Unterpunkt", icon_config: icon }] },
            { title: "Meine Notizen", order_index: 1, type: "system", system_type: "quick_notes", icon_config: icon },
          ],
        }).select("id").single();
        if (template.error) return { ok: false, message: template.error.message };
        ctx.trackRecord({ table: "meeting_templates", id: template.data.id });

        const meeting = await supabase.from("meetings").insert({
          title: title(ctx.runId, "Meeting mit Symbolen"),
          description: SELFTEST_MARKER,
          user_id: ctx.userId,
          tenant_id: ctx.tenantId,
          meeting_date: new Date().toISOString().slice(0, 10),
          template_id: template.data.id,
          status: "planned",
          is_public: false,
        }).select("id").single();
        if (meeting.error) return { ok: false, message: meeting.error.message };
        ctx.trackRecord({ table: "meetings", id: meeting.data.id });

        const agenda = await supabase.from("meeting_agenda_items")
          .select("title, parent_id, system_type, icon_config").eq("meeting_id", meeting.data.id);
        if (agenda.error) return { ok: false, message: agenda.error.message };
        const main = agenda.data.find((item) => item.title === "Begrüßung");
        const config = main?.icon_config;
        const ok = Boolean(config && typeof config === "object" && !Array.isArray(config) &&
          config.name === icon.name && config.color === icon.color &&
          agenda.data.some((item) => item.parent_id && item.icon_config === null) &&
          agenda.data.some((item) => item.system_type === "quick_notes" && item.icon_config === null));
        return { ok, message: ok ? "Nur der freie Hauptpunkt übernimmt das Symbol." : "Die Symbolübernahme stimmt nicht." };
      },
    },
    {
      id: "jour-fixe-reservations",
      label: "Vormerkungen ausschließlich im übernommenen Jour fixe kennzeichnen",
      kind: "workflow",
      run: async (ctx) => {
        const archivedId = ctx.data.meetingId as string;
        const { data, error } = await supabase.rpc("claim_jour_fixe_reservations", { _meeting_id: archivedId });
        if (error) return { ok: false, message: error.message };
        const ok = data === 0 && wasReservedForMeeting(archivedId, archivedId) &&
          !wasReservedForMeeting(archivedId, ctx.data.followupMeetingId as string) &&
          !wasReservedForMeeting(archivedId, null);
        return { ok, message: ok ? "Archiv bleibt unverändert, Kennzeichnung ist sitzungsbezogen." : "Vormerkungslogik weicht ab." };
      },
    },
    {
      id: "system-agenda-subpoints",
      label: "System-Unterpunkte nummerieren und Reihenfolge erhalten",
      kind: "logic",
      run: async () => {
        const entries = [{ id: "a" }, { id: "b" }, { id: "new" }];
        const results = parseMeetingResults(JSON.stringify({
          a: { result: "Beschluss", completed: true, order_index: 1 },
          b: { result: "", order_index: 0 },
          outside: { result: "", order_index: 0 },
        }));
        const ok = orderSystemSubpoints(entries, results).map(({ id }) => id).join() === "b,a,new" &&
          results.a.result === "Beschluss" && results.a.completed === true &&
          agendaSubpointNumber("1.", 0) === "1.1" && agendaSubpointNumber("1.1", 0) === "1.1.1";
        return { ok, message: ok ? "Nummern und Reihenfolge stimmen." : "Nummern oder Reihenfolge weichen ab." };
      },
    },
    {
      id: "live-agenda-position",
      label: "Position der laufenden Tagesordnung bestimmen",
      kind: "logic",
      run: async () => {
        const items = [
          { id: "a", title: "Begrüßung", is_completed: true },
          { id: "b", title: "Rückblick", is_completed: false },
          { id: "c", title: "Planung", is_completed: false },
        ].map((item, order_index) => ({ ...item, order_index, is_recurring: false }));
        const child = { ...items[1], id: "child", parent_id: "b" };
        const steps = flattenLiveAgenda(items, [...items, child], { child: [{ id: "linked", title: "Termin" }] });
        const linkedKey = generatedAgendaKey("child", "linked");
        const ok = liveAgendaPosition(items) === 1 &&
          liveAgendaPosition(items, "c") === 2 &&
          liveAgendaPosition(items, "a") === 0 &&
          liveAgendaPosition([]) === -1 &&
          steps.map(({ key }) => key).join() === `a,b,child,${linkedKey},c` &&
          steps[3].rootKey === "b" && steps[3].parentKey === "child";
        return { ok, message: ok ? "Start und Navigation liefern die erwarteten Hauptpunkte." : "Die Live-Position stimmt nicht." };
      },
    },
    {
      id: "agenda-drop-level",
      label: "Agenda-Punkte per Ziehen hoch- und herunterstufen",
      kind: "logic",
      run: async () => {
        const items = [
          { id: "a", title: "Vorbereitung" },
          { id: "b", title: "Unterpunkt", parent_id: "a" },
          { id: "c", title: "Rückblick" },
        ].map((item, order_index) => ({ ...item, order_index, is_completed: false, is_recurring: false }));
        const source = { droppableId: "agenda-items", index: 1 };
        const drag = { draggableId: "b", type: "DEFAULT", mode: "FLUID" as const, source };
        const promoted = resolveAgendaDrop(items, { ...drag, destination: { ...source, index: 2 }, combine: null });
        const reparented = resolveAgendaDrop(items, { ...drag, destination: null, combine: { droppableId: source.droppableId, draggableId: "c" } });
        const ok = promoted?.items[2]?.parent_id === null &&
          reparented?.items[2]?.parent_id === "c";
        return { ok, message: ok ? "Beide Ablagearten setzen die erwartete Hierarchie." : "Die Hierarchie nach dem Ablegen stimmt nicht." };
      },
    },
    {
      id: "jour-fixe-preparation",
      label: "Persönliche Jour-fixe-Vorbereitung ohne doppelte Aufgabenempfehlung",
      kind: "logic",
      run: async () => {
        const now = new Date("2026-11-30T10:00:00+01:00");
        const meeting = { id: "m1", meeting_date: "2026-12-04" };
        const items = [
          { id: "p1", meeting_id: "m1", title: "Wahlkreisbericht", assigned_to: ["ich"], is_completed: false, task_id: null, system_type: null, is_visible: true, created_at: "2026-11-20T09:00:00+01:00" },
          { id: "p2", meeting_id: "m1", title: "Finanzen", assigned_to: ["kollegin"], is_completed: false, task_id: null, system_type: null, is_visible: true, created_at: null },
          { id: "p3", meeting_id: "m1", title: "Erledigt", assigned_to: ["ich"], is_completed: true, task_id: null, system_type: null, is_visible: true, created_at: null },
          { id: "p4", meeting_id: "m1", title: "Mit Aufgabe", assigned_to: ["ich"], is_completed: false, task_id: "t1", system_type: null, is_visible: true, created_at: null },
          { id: "p5", meeting_id: "m1", title: "Termine", assigned_to: ["ich"], is_completed: false, task_id: null, system_type: "upcoming_appointments", is_visible: true, created_at: null },
        ];
        const preparations = pendingJourFixePreparations(items, meeting, "ich", now);
        const context = { userId: "ich", tenantId: "office", now, snoozes: {} };
        const [entry] = buildTodayPriorities({ jourFixePreparations: preparations }, context);
        const [onMeetingDay] = buildTodayPriorities({ jourFixePreparations: preparations },
          { ...context, now: new Date("2026-12-04T09:00:00+01:00") });
        const preparationWithTask = [{ itemId: "p4", meetingId: "m1", title: "Mit Aufgabe",
          meetingDate: "2026-12-04", createdAt: null, taskId: "t1" }];
        const linkedTask = { id: "t1", title: "Mit Aufgabe", description: null, priority: "medium",
          status: "todo", due_date: "2026-12-04", assigned_to: "ich", user_id: "ich",
          tenant_id: "office", created_at: "2026-11-20T09:00:00+01:00" } as never;
        const withOpenTask = buildTodayPriorities({ jourFixePreparations: preparationWithTask,
          tasks: [linkedTask] }, context);
        const withCompletedTask = buildTodayPriorities({ jourFixePreparations: preparationWithTask,
          tasks: [{ ...(linkedTask as object), status: "completed" } as never] }, context);
        const checks = {
          onlyPersonalOpenPoints: preparations.length === 2
            && preparations.some(preparation => preparation.itemId === "p1" && !preparation.taskId)
            && preparations.some(preparation => preparation.itemId === "p4" && preparation.taskId === "t1"),
          personalAction: entry?.id === "jour-fixe-prep:p1" && entry.type === "Jour fixe" && entry.rank === 4
            && entry.reason === "Vorbereitung · Jour fixe 04.12." && entry.due?.day === "2026-12-04",
          meetingDayRelevant: onMeetingDay?.rank === 0,
          noDuplicateForExistingTask: withOpenTask.every(entry => entry.id !== "jour-fixe-prep:p4"),
          completedTaskKeepsPreparation: withCompletedTask.some(entry => entry.id === "jour-fixe-prep:p4"
            && entry.type === "Jour fixe"),
        };
        const ok = Object.values(checks).every(Boolean);
        return { ok, message: ok
          ? "Offene eigene Punkte des nächsten Jour fixe werden empfohlen; Punkte mit vorhandener Aufgabe nicht doppelt."
          : "Vorbereitungen des nächsten Jour fixe werden nicht wie erwartet abgebildet.", details: checks };
      },
    },
    {
      id: "protocol-task-status",
      label: "Aufgabenstatus und Rückblickquote berechnen",
      kind: "logic",
      run: async () => {
        const tasks = [
          { id: "1", title: "Erledigt", status: "completed", due_date: "2026-11-17" },
          { id: "2", title: "In Bearbeitung", status: "in_progress", due_date: "2026-11-19" },
          { id: "3", title: "In Verzug", status: "todo", due_date: "2026-11-17" },
        ];
        const states = tasks.map((task) => protocolTaskStatus(task, new Date("2026-11-19T10:00:00Z")));
        const { completed, total } = protocolTaskProgress(tasks);
        const ok = states.join(",") === "completed,in-progress,overdue" && completed === 1 && total === 3;
        return { ok, message: ok ? "Status und Erledigungsquote stimmen." : "Status oder Erledigungsquote weicht ab." };
      },
    },
  ],
};
