import { canNudgeDecision, DECISION_NUDGE_WINDOW_MS, DECISION_NUDGE_VISIBILITY_MS, decisionNudgeDay, isDecisionNudgeVisible, decisionNudgePriority, decisionNudgeSecondsRemaining, decisionNudgeSummary } from "@/features/decisions/dashboardNudges";
import {
  buildNotificationEffectInsights,
  formatMetricsMinutes,
  formatMetricsPercent,
  metricsShare,
  rankOptOutTypes,
  type NotificationMetrics,
} from "@/features/notification-metrics/decisionNotificationEffect";
import { needsOwnDecision } from "@/components/my-work/decisions/types";
import { getDefaultOptions } from "@/lib/decisionTemplates";
import { resolveEmailVoteIntent } from "@/features/decisions/emailVoteIntent";
import { supabase } from "@/integrations/supabase/client";
import type { TestScenario } from "../types";
import { SELFTEST_MARKER, SELFTEST_PREFIX } from "../runner";
import { describeError, expectFields } from "../verify";

const tag = (run: string, label: string) => `${SELFTEST_PREFIX} ${label} (${run})`;

export const decisionLifecycleScenario: TestScenario = {
  id: "decision-lifecycle",
  title: "Entscheidungs-Lifecycle (active → open → archived)",
  description:
    "Erstellt eine Entscheidung, fügt sich selbst als Teilnehmer hinzu, prüft die Default-Antwortoptionen, archiviert die Entscheidung und liest jedes geschriebene Feld zurück.",
  touches: [
    "task_decisions",
    "decision_archive_settings",
    "audit_log_entries",
    "task_decision_participants",
    "task_decision_responses",
    "task_decision_response_history",
    "task_decision_vote_effects",
    "tasks",
    "task_decision_attachments",
    "task_decision_comments",
    "task_decision_comment_reactions",
    "dashboard_decision_nudges",
    "decision_follow_up_effects",
    "decision_follow_up_jobs",
    "notifications",
    "decision_invitation_dispatches",
    "decision_notification_email_dispatches",
  ],
  features: ["decisions"],
  checks: [
    "Ja, Nein und Rückfrage werden gespeichert und nachweisbar zurückgenommen",
    "Die Rücknahme eines Votums an einer verknüpften Aufgabe gibt Ball und nächsten Schritt zurück und entfernt den Votum-Eintrag",
    "Eine geänderte Antwort schreibt den bisherigen und den neuen Stand in task_decision_response_history",
    "Anhang-Metadaten hängen an der Entscheidung, sind für Teilnehmende lesbar und wieder entfernbar (ohne Datei-Upload)",
    "Kommentar und Antwort werden gespeichert; Emoji-Reaktionen folgen der Allowlist, sind je Person eindeutig und wieder entfernbar",
    "Das Anmahnen speichert den Eintrag mit Absender und Notiz und weist die zweite Mahnung innerhalb von 24 Stunden ab",
    "Anstupsen ist auf die eigene offene Entscheidung beschränkt; ohne wartenden Abgeordneten wird abgewiesen",
    "Beim Abgeordneten erscheinen offene Aufgaben mit nächstem Schritt; eine verknüpfte Entscheidung ersetzt ihre Aufgabe statt sie zu doppeln",
    "Beim Abgeordneten erscheinen Briefe, Pressemitteilungen, Social-Media-Beiträge und Sitzungsprotokolle, die in der Unterschriftenmappe beim Abgeordneten liegen; ein Brief mit Freigabe-Entscheidung erscheint nur einmal",
    "Beim Abgeordneten erscheinen zur Freigabe vorgelegte Terminbriefings mit ihrem bevorstehenden Termin; vergangene Termine und die bloße Freigabe-Aufgabe erscheinen nicht zusätzlich",
    "Beim Abgeordneten erscheinen entscheidungsreife Terminanfragen einmal mit der vorbereiteten Empfehlung und ihrem Termin; Anfragen ohne Empfehlung und solche mit „Rückfrage nötig“ erscheinen nicht",
    "Beim Abgeordneten erscheinen eigene offene Urlaubs- und Abwesenheitsanträge sowie Stornierungswünsche mit ihrem Beginn; genehmigte Anträge und die Anträge anderer Personen erscheinen nicht",
    "Freigaben, Briefings, Terminanfragen und Anträge in „Beim Abgeordneten“ lassen sich anstupsen; die Kachel zeigt die letzte Erinnerung mit Absender, und dieselbe Handlung ist für alle Mitarbeiter 24 Stunden gesperrt",
    "Beim Abgeordneten erscheinen eigene Vorgänge mit einem an einen Abgeordneten übergebenen nächsten Schritt sowie die eigene offene Gesprächsanfrage; Wiedervorlagen und fremde vertrauliche Vorgänge erscheinen nicht",
    "Die Entscheidungsübersicht sucht serverseitig in Titel und Beschreibung und liefert offene wie archivierte Treffer über getrennte, überschneidungsfreie Cursor-Seiten",
    "Endgültig löschen ist nur für archivierte, nie verwendete Entscheidungen erlaubt; Voten, Beschlüsse, Folgeaktionen, Kommentare, Anhänge und Verknüpfungen bleiben geschützt, und Aufbewahrungslöschungen werden auditiert",
    "Anfrage-, Kommentar-, Reaktions-, Ersteller-Antwort- und Abschlussmeldung entstehen im Mandanten der Entscheidung",
    "Der Ersteller erhält vor Ablauf und einmalig bei Überfälligkeit eine Warnung mit der Zahl fehlender Antworten und offener Rückfragen samt Alter der ältesten",
    "Eine verlängerte Frist setzt die gespeicherten Erinnerungsstufen zurück, sodass Teilnehmende und Ersteller erneut erinnert werden; beim Vorziehen entstehen keine Doppelungen",
    "Der E-Mail-Schalter für Entscheidungs-Meldungen stellt eine Outbox-Zeile ein; Frequenz, Ruhezeiten und Verbuchung werden auf demselben Weg geprüft",
    "Die Wirkungsansicht sortiert Abschaltungen nach Quote, erkennt Push-Lücken und stellt Trigger-Alarme nach oben",
    "Der Tagesüberblick nennt offene Rückfragen einer eigenen Entscheidung samt Alter der ältesten",
    "Teilnehmer-Insert stellt genau eine Einladungs-Versandzeile ein, die der Worker übernimmt und verbucht",
  ],
  limitations: [
    "Der Erfolgspfad des Anmahmens läuft über decision_nudge_selftest und wird vollständig zurückgerollt. Er ist nur prüfbar, wenn das Büro ein zweites aktives Abgeordnetenkonto hat und das angemeldete Konto anmahnen darf; sonst belegt der Schritt ausdrücklich nur die Abweisung.",
    "Die Zustellung der Anstups-Benachrichtigung an den Abgeordneten wird nicht geprüft: Sie entsteht im zurückgerollten Prüfpfad und rollt mit zurück.",
    "Offene Aufgaben, Freigaben, Briefings, Terminanfragen, Anträge, Vorgänge und Gesprächsanfragen in „Beim Abgeordneten“ brauchen ein zweites aktives Abgeordnetenkonto, das nicht Ersteller ist; ohne dieses Konto nennt der Schritt die fehlende Prüfbarkeit ausdrücklich.",
    "Die Zustellung der Anstups-Benachrichtigung samt Ziel-Link wird nicht gegen ein laufendes Backend geprüft; der Selbsttest prüft Speicherung, Sperre und Anzeige der Erinnerung, die Zielpfade nur als reine Abbildung.",
  ],
  writes: [
    { table: "task_decisions", columns: ["title", "description", "status", "created_by", "tenant_id", "visible_to_all", "priority", "response_deadline", "archived_at", "archived_by"] },
    { table: "decision_archive_settings", columns: ["user_id", "tenant_id", "auto_archive_on_completion", "auto_delete_after_days"] },
    { table: "audit_log_entries", columns: ["tenant_id", "user_id", "action", "payload"] },
    { table: "task_decision_participants", columns: ["decision_id", "user_id"] },
    { table: "task_decision_responses", columns: ["decision_id", "participant_id", "response_type", "comment"] },
    { table: "task_decision_response_history", columns: ["response_id", "decision_id", "participant_id", "response_type", "comment", "changed_by"] },
    { table: "tasks", columns: ["title", "description", "status", "priority", "user_id", "tenant_id", "ball_owner", "ball_assignee_id", "next_action", "timeline"] },
    { table: "task_decision_attachments", columns: ["decision_id", "file_name", "file_path", "file_size", "file_type", "uploaded_by"] },
    { table: "task_decision_comments", columns: ["decision_id", "user_id", "parent_id", "content"] },
    { table: "task_decision_comment_reactions", columns: ["comment_id", "user_id", "emoji"] },
    { table: "dashboard_decision_nudges", columns: ["decision_id", "tenant_id", "nudged_by", "note"] },
    { table: "decision_follow_up_jobs", columns: ["decision_id", "kind", "status"] },
    { table: "notifications", columns: ["tenant_id", "user_id", "notification_type_id", "title", "message", "data", "priority", "is_read"] },
  ],
  steps: [
    {
      id: "dashboard-nudges", label: "Anstupsen: zehn Sekunden und 24-Stunden-Sperre", kind: "logic",
      run: async () => {
        const now = new Date("2026-11-22T12:00:00+01:00");
        const deadline = now.getTime() + DECISION_NUDGE_WINDOW_MS;
        const checks = [
          canNudgeDecision(null, now),
          !canNudgeDecision(now.toISOString(), now),
          !canNudgeDecision(new Date(now.getTime() - 24 * 3600_000 + 1).toISOString(), now),
          canNudgeDecision(new Date(now.getTime() - 24 * 3600_000).toISOString(), now),
          !canNudgeDecision("invalid", now),
          decisionNudgePriority(now.toISOString(), now) > 0,
          decisionNudgePriority(new Date(now.getTime() - 24 * 3600_000).toISOString(), now) === 0,
          decisionNudgePriority(undefined, now) === 0,
          // Bezugszeit mitgeben, sonst rechnet die Zusammenfassung mit der echten Uhr.
          decisionNudgeSummary("Anna", 1, now.toISOString(), now).startsWith("Angestupst von Anna · heute"),
          decisionNudgeSummary("Anna", 3, now.toISOString(), now).includes("von Anna · 3×"),
          decisionNudgeSummary(null, 0, now.toISOString(), now).startsWith("Angestupst · heute"),
          decisionNudgeSecondsRemaining(deadline, now.getTime()) === 10,
          decisionNudgeSecondsRemaining(deadline, deadline - 1) === 1,
          decisionNudgeSecondsRemaining(deadline, deadline) === 0,
        ];
        return { ok: checks.every(Boolean), message: `${checks.filter(Boolean).length}/${checks.length} Anstupsregeln bestanden.` };
      },
    },
    {
      id: "dashboard-nudge-visibility", label: "Anstups-Hinweis mit relativen Tagen, Ausblenden und Ablauf", kind: "logic",
      run: async () => {
        const sent = "2026-10-24T21:30:00Z";
        const now = new Date("2026-10-27T00:30:00+01:00");
        const expiresAt = Date.parse(sent) + DECISION_NUDGE_VISIBILITY_MS;
        const ok = decisionNudgeDay(sent, now) === "vor 3 Tagen"
          && decisionNudgeSummary("Anna", 1, sent, now, false) === "Angestupst von Anna · vor 3 Tagen"
          && isDecisionNudgeVisible(sent, null, new Date(expiresAt - 1))
          && !isDecisionNudgeVisible(sent, null, new Date(expiresAt))
          && !isDecisionNudgeVisible(sent, sent, now)
          && isDecisionNudgeVisible("2026-10-26T21:30:00Z", sent, now);
        return { ok, message: ok ? "Relative Tage, Wegklicken, neuer Anstupser und Sieben-Tage-Grenze stimmen." : "Die Sichtbarkeit des Hinweises weicht von der Regel ab." };
      },
    },
    {
      id: "dashboard-voting", label: "Dashboard: nur eigene ausstehende Abstimmungen, keine eigenen Anfragen", kind: "logic",
      run: async () => {
        const participant = { status: "open", isCreator: false, isParticipant: true, hasResponded: false };
        const checks = [
          needsOwnDecision(participant),
          !needsOwnDecision({ ...participant, isCreator: true }),
          !needsOwnDecision({ ...participant, isCreator: true }, true),
          !needsOwnDecision({ ...participant, isParticipant: false }),
          !needsOwnDecision({ ...participant, hasResponded: true }),
          needsOwnDecision({ ...participant, hasResponded: true }, true),
          !needsOwnDecision({ ...participant, status: "archived" }, true),
        ];
        return { ok: checks.every(Boolean), message: `${checks.filter(Boolean).length}/${checks.length} Dashboardfilter bestanden.` };
      },
    },
    {
      id: "create",
      label: "Entscheidung anlegen (active)",
      run: async (ctx) => {
        const deadline = new Date();
        deadline.setDate(deadline.getDate() + 3);
        const payload = {
          title: tag(ctx.runId, "Entscheidung"),
          description: `${SELFTEST_MARKER} Beschreibung`,
          status: "active",
          created_by: ctx.userId,
          tenant_id: ctx.tenantId,
          visible_to_all: false,
          priority: 1,
          response_deadline: deadline.toISOString(),
        };
        const { data, error } = await supabase
          .from("task_decisions")
          .insert(payload)
          .select("id, response_options")
          .single();
        if (error || !data) return { ok: false, message: describeError(error) };
        ctx.trackRecord({ table: "task_decisions", id: data.id });
        ctx.data.decisionId = data.id;
        ctx.data.responseOptions = data.response_options;
        return expectFields("task_decisions", data.id, payload, "Entscheidung");
      },
    },
    {
      id: "add-participant",
      label: "Teilnehmer (sich selbst) hinzufügen",
      run: async (ctx) => {
        const { data, error } = await supabase
          .from("task_decision_participants")
          .insert({
            decision_id: ctx.data.decisionId as string,
            user_id: ctx.userId,
          })
          .select("id, token")
          .single();
        if (error || !data) return { ok: false, message: error?.message ?? "Insert leer" };
        ctx.trackRecord({ table: "task_decision_participants", id: data.id });
        ctx.data.participantId = data.id;
        return { ok: true, message: `Teilnehmer angelegt (Token vergeben: ${data.token ? "ja" : "nein"}).` };
      },
    },
    {
      id: "withdraw-responses",
      label: "Ja, Nein und Rückfrage speichern und nachweisbar zurücknehmen",
      kind: "workflow",
      run: async (ctx) => {
        for (const responseType of ["yes", "no", "question"]) {
          const { data: response, error: insertError } = await supabase.from("task_decision_responses")
            .insert({ decision_id: ctx.data.decisionId as string, participant_id: ctx.data.participantId as string,
              response_type: responseType, comment: responseType === "question" ? "Selbsttest-Rückfrage" : null })
            .select("id").single();
          if (insertError || !response) return { ok: false, message: describeError(insertError) };
          ctx.trackRecord({ table: "task_decision_responses", id: response.id });
          const withdrawn = await supabase.rpc("withdraw_decision_response", {
            _decision_id: ctx.data.decisionId as string, _participant_id: ctx.data.participantId as string,
            _tenant_id: ctx.tenantId,
          });
          if (withdrawn.error) return { ok: false, message: describeError(withdrawn.error) };
          const { data: remaining, error: readError } = await supabase.from("task_decision_responses")
            .select("id").eq("participant_id", ctx.data.participantId as string).is("parent_response_id", null);
          if (readError || remaining?.length) return { ok: false, message: readError?.message ?? "Antwort bleibt nach Rücknahme bestehen." };
        }
        return { ok: true, message: "Ja, Nein und Rückfrage jeweils erfolgreich zurückgenommen." };
      },
    },
    {
      id: "withdraw-task-vote",
      label: "Rücknahme eines Votums an einer verknüpften Aufgabe",
      kind: "workflow",
      run: async (ctx) => {
        const task = await supabase.from("tasks").insert({
          title: `${SELFTEST_PREFIX} Rücknahme (${ctx.runId})`,
          description: SELFTEST_MARKER,
          status: "todo",
          priority: "medium",
          user_id: ctx.userId,
          tenant_id: ctx.tenantId,
          ball_owner: "deputy",
          ball_assignee_id: ctx.userId,
          next_action: "Rückmeldung prüfen",
        }).select("id").single();
        if (task.error || !task.data) return { ok: false, message: describeError(task.error) };
        ctx.trackRecord({ table: "tasks", id: task.data.id });

        const linked = await supabase.from("task_decisions").insert({
          title: `${SELFTEST_PREFIX} Verknüpfte Rücknahme (${ctx.runId})`,
          description: SELFTEST_MARKER,
          status: "active",
          created_by: ctx.userId,
          tenant_id: ctx.tenantId,
          task_id: task.data.id,
          visible_to_all: false,
        }).select("id").single();
        if (linked.error || !linked.data) return { ok: false, message: describeError(linked.error) };
        ctx.trackRecord({ table: "task_decisions", id: linked.data.id });
        const participant = await supabase.from("task_decision_participants")
          .insert({ decision_id: linked.data.id, user_id: ctx.userId }).select("id").single();
        if (participant.error || !participant.data) return { ok: false, message: describeError(participant.error) };
        ctx.trackRecord({ table: "task_decision_participants", id: participant.data.id });

        const response = await supabase.from("task_decision_responses")
          .insert({ decision_id: linked.data.id, participant_id: participant.data.id, response_type: "yes", comment: SELFTEST_MARKER })
          .select("id").single();
        if (response.error || !response.data) return { ok: false, message: describeError(response.error) };
        const voted = await supabase.from("tasks")
          .select("ball_owner,next_action,timeline").eq("id", task.data.id).single();

        const withdrawal = await supabase.rpc("withdraw_decision_response", {
          _decision_id: linked.data.id, _participant_id: participant.data.id, _tenant_id: ctx.tenantId,
        });
        if (withdrawal.error) return { ok: false, message: describeError(withdrawal.error) };
        const report = withdrawal.data as { status?: string } | null;
        const restored = await supabase.from("tasks")
          .select("ball_owner,ball_assignee_id,next_action,timeline").eq("id", task.data.id).single();
        const remaining = await supabase.from("task_decision_responses")
          .select("id").eq("participant_id", participant.data.id);
        const timelineTexts = (raw: unknown) => Array.isArray(raw)
          ? raw.map((entry) => String((entry as { text?: unknown }).text ?? ""))
          : [];

        const checks = {
          voteReturnedBall: !voted.error && voted.data?.ball_owner === "office" && voted.data?.next_action === "Freigabe umsetzen",
          rpcRestored: report?.status === "restored",
          taskRestored: !restored.error && restored.data?.ball_owner === "deputy"
            && restored.data?.ball_assignee_id === ctx.userId && restored.data?.next_action === "Rückmeldung prüfen",
          voteNoteGone: !restored.error && !timelineTexts(restored.data?.timeline).some((text) => text.includes("Verknüpfte Rücknahme")),
          responseGone: !remaining.error && (remaining.data ?? []).length === 0,
        };
        const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        return {
          ok: failed.length === 0,
          message: failed.length === 0
            ? "Die Rücknahme des Votums gibt Ball und nächsten Schritt an die Abgeordnete zurück, entfernt den Votum-Eintrag und lässt keine Antwort stehen."
            : `Fehlgeschlagen: ${failed.join(", ")}`,
          details: { ...checks, report, voted: voted.data, restored: restored.data },
        };
      },
    },
    {
      id: "check-options",
      label: "Default-Antwortoptionen prüfen",
      critical: false,
      run: async (ctx) => {
        const opts = ctx.data.responseOptions as Array<{ key: string }> | null;
        const keys = Array.isArray(opts) ? opts.map((o) => o.key) : [];
        const ok = ["yes", "no", "question"].every((k) => keys.includes(k));
        return {
          ok,
          message: ok ? "Default-Optionen yes/no/question vorhanden." : `Optionen: ${keys.join(", ")}`,
          details: keys,
        };
      },
    },
    {
      id: "change-vote-history", label: "Antwort ändern und den bisherigen Stand im Verlauf behalten", kind: "workflow",
      run: async (ctx) => {
        const decisionId = ctx.data.decisionId as string;
        const participantId = ctx.data.participantId as string;
        const first = await supabase.from("task_decision_responses")
          .insert({ decision_id: decisionId, participant_id: participantId, response_type: "yes", comment: "Erste Antwort" })
          .select("id")
          .single();
        if (first.error || !first.data) return { ok: false, message: describeError(first.error) };
        ctx.trackRecord({ table: "task_decision_responses", id: first.data.id });

        const changed = await supabase.from("task_decision_responses")
          .update({ response_type: "no", comment: "Nach Rückfrage geändert" })
          .eq("id", first.data.id)
          .select("response_type,comment")
          .single();
        if (changed.error || !changed.data) return { ok: false, message: describeError(changed.error) };

        const history = await supabase.from("task_decision_response_history")
          .select("response_type,changed_by")
          .eq("response_id", first.data.id)
          .order("created_at");
        if (history.error) return { ok: false, message: describeError(history.error) };
        const rows = history.data ?? [];
        const checks = {
          answerChanged: changed.data.response_type === "no" && changed.data.comment === "Nach Rückfrage geändert",
          firstAnswerLogged: rows.some((row) => row.response_type === "yes"),
          changeLogged: rows.some((row) => row.response_type === "no"),
          appendOnly: rows.length === 2 && rows.every((row) => row.changed_by === ctx.userId),
        };
        const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        return {
          ok: failed.length === 0,
          message: failed.length === 0
            ? "Die Antwort ist geändert; der Verlauf hält beide Stände unveränderlich fest."
            : `Fehlgeschlagen: ${failed.join(", ")}`,
          details: { ...checks, rows: rows.length },
        };
      },
    },
    {
      id: "decision-attachments", label: "Anhang-Metadaten an die Entscheidung hängen, lesen und entfernen", kind: "workflow",
      run: async (ctx) => {
        const decisionId = ctx.data.decisionId as string;
        const attachment = await supabase.from("task_decision_attachments")
          .insert({
            decision_id: decisionId, file_name: "selbsttest-anlage.txt",
            file_path: `selftest/${ctx.runId}/anlage.txt`, file_size: 42, file_type: "text/plain",
            uploaded_by: ctx.userId,
          })
          .select("id,file_name,file_size")
          .single();
        if (attachment.error || !attachment.data) return { ok: false, message: describeError(attachment.error) };
        ctx.trackRecord({ table: "task_decision_attachments", id: attachment.data.id });

        const read = await supabase.from("task_decision_attachments")
          .select("file_path,uploaded_by").eq("id", attachment.data.id).single();
        const removed = await supabase.from("task_decision_attachments")
          .delete().eq("id", attachment.data.id).select("id");
        const after = await supabase.from("task_decision_attachments")
          .select("id").eq("decision_id", decisionId);
        const checks = {
          stored: attachment.data.file_name === "selbsttest-anlage.txt" && attachment.data.file_size === 42,
          readable: !read.error && read.data?.uploaded_by === ctx.userId
            && read.data?.file_path === `selftest/${ctx.runId}/anlage.txt`,
          removed: !removed.error && removed.data?.length === 1 && !after.error && (after.data ?? []).length === 0,
        };
        const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        return {
          ok: failed.length === 0,
          message: failed.length === 0
            ? "Die Anhang-Metadaten sind der Entscheidung zugeordnet, für Teilnehmende lesbar und wieder entfernt; eine Datei wurde nicht übertragen."
            : `Fehlgeschlagen: ${failed.join(", ")}`,
          details: checks,
        };
      },
    },
    {
      id: "comments-and-reactions", label: "Kommentar, Antwort und Emoji-Reaktion speichern und entfernen", kind: "workflow",
      run: async (ctx) => {
        const decisionId = ctx.data.decisionId as string;
        const comment = await supabase.from("task_decision_comments")
          .insert({ decision_id: decisionId, user_id: ctx.userId, content: `${SELFTEST_MARKER} Bitte Frist prüfen.` })
          .select("id,parent_id")
          .single();
        if (comment.error || !comment.data) return { ok: false, message: describeError(comment.error) };
        ctx.trackRecord({ table: "task_decision_comments", id: comment.data.id });

        const reply = await supabase.from("task_decision_comments")
          .insert({ decision_id: decisionId, user_id: ctx.userId, parent_id: comment.data.id, content: `${SELFTEST_MARKER} Frist ist gesetzt.` })
          .select("id,parent_id")
          .single();
        if (reply.error || !reply.data) return { ok: false, message: describeError(reply.error) };
        ctx.trackRecord({ table: "task_decision_comments", id: reply.data.id });

        const reaction = await supabase.from("task_decision_comment_reactions")
          .insert({ comment_id: comment.data.id, user_id: ctx.userId, emoji: "👍" })
          .select("id")
          .single();
        if (reaction.error || !reaction.data) return { ok: false, message: describeError(reaction.error) };
        ctx.trackRecord({ table: "task_decision_comment_reactions", id: reaction.data.id });

        const duplicate = await supabase.from("task_decision_comment_reactions")
          .insert({ comment_id: comment.data.id, user_id: ctx.userId, emoji: "👍" });
        const notAllowed = await supabase.from("task_decision_comment_reactions")
          .insert({ comment_id: comment.data.id, user_id: ctx.userId, emoji: "😀" });
        const visible = await supabase.from("task_decision_comment_reactions")
          .select("emoji").eq("comment_id", comment.data.id);

        const reactionRemoved = await supabase.from("task_decision_comment_reactions")
          .delete().eq("id", reaction.data.id).select("id");
        const reactionsAfter = await supabase.from("task_decision_comment_reactions")
          .select("id").eq("comment_id", comment.data.id);
        const replyRemoved = await supabase.from("task_decision_comments")
          .delete().eq("id", reply.data.id).select("id");
        const commentRemoved = await supabase.from("task_decision_comments")
          .delete().eq("id", comment.data.id).select("id");
        const commentsAfter = await supabase.from("task_decision_comments")
          .select("id").eq("decision_id", decisionId);

        const checks = {
          commentStored: !comment.error && comment.data.parent_id === null,
          replyStored: reply.data.parent_id === comment.data.id,
          reactionStored: !visible.error && visible.data?.length === 1 && visible.data[0].emoji === "👍",
          duplicateReactionBlocked: duplicate.error?.code === "23505",
          emojiAllowlistEnforced: notAllowed.error?.code === "23514",
          reactionRemoved: !reactionRemoved.error && reactionRemoved.data?.length === 1
            && !reactionsAfter.error && (reactionsAfter.data ?? []).length === 0,
          commentsRemoved: !replyRemoved.error && replyRemoved.data?.length === 1
            && !commentRemoved.error && commentRemoved.data?.length === 1
            && !commentsAfter.error && (commentsAfter.data ?? []).length === 0,
        };
        const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        return {
          ok: failed.length === 0,
          message: failed.length === 0
            ? "Kommentar und Antwort sind gespeichert; Reaktionen folgen der Emoji-Allowlist, sind je Person eindeutig und wieder entfernbar."
            : `Fehlgeschlagen: ${failed.join(", ")}`,
          details: { ...checks, codes: { duplicate: duplicate.error?.code, emoji: notAllowed.error?.code } },
        };
      },
    },
    {
      id: "notifications", label: "Meldungen entstehen im Mandanten der Entscheidung", kind: "workflow",
      run: async (ctx) => {
        const { data, error } = await supabase.rpc("decision_notification_selftest", { p_tenant: ctx.tenantId });
        if (error) return { ok: false, message: describeError(error) };
        const result = data as { ok: boolean; skipped?: string; delivered?: Record<string, number>; message?: string };
        if (!result?.ok) return { ok: false, message: result?.message ?? "Selbsttest fehlgeschlagen" };

        // Meldungen aus den Triggern dieses Laufs gehören dem angemeldeten Konto und
        // werden wie die übrigen Testdaten aufgeräumt.
        const { data: created } = await supabase
          .from("notifications")
          .select("id")
          .eq("tenant_id", ctx.tenantId)
          .filter("data->>decision_id", "eq", ctx.data.decisionId as string);
        for (const row of created ?? []) {
          ctx.trackRecord({ table: "notifications", id: row.id });
        }

        return {
          ok: true,
          skipped: result.skipped,
          message: result.skipped ?? `Anfrage, Kommentar, Reaktion, Ersteller-Antwort und Abschluss wurden im Mandanten der Entscheidung zugestellt (${JSON.stringify(result.delivered)}).`,
          details: result.delivered,
        };
      },
    },
    {
      id: "invitation-dispatch", label: "Einladungsversand wird serverseitig eingestellt und übernommen", kind: "workflow",
      run: async (ctx) => {
        const { data, error } = await supabase.rpc("decision_invitation_dispatch_selftest", { p_tenant: ctx.tenantId });
        if (error) return { ok: false, message: describeError(error) };
        const report = data as { ok?: boolean; message?: string; skipped?: string; checks?: Record<string, unknown> } | null;
        return {
          ok: report?.ok === true,
          skipped: report?.skipped,
          message: report?.ok === true
            ? "Der Teilnehmer-Insert stellt eine Versandzeile ein, der Worker übernimmt sie und verbucht den Versand."
            : (report?.message ?? "Einladungs-Selbsttest fehlgeschlagen."),
          details: report?.checks,
        };
      },
    },
    {
      id: "lifecycle-notifications", label: "Frist, Rückzug, Ergebnis und direkte Antwort melden", kind: "workflow",
      run: async (ctx) => {
        const { data, error } = await supabase.rpc("decision_lifecycle_notification_selftest", { p_tenant: ctx.tenantId });
        if (error) return { ok: false, message: describeError(error) };
        const report = data as { ok?: boolean; message?: string; skipped?: string; checks?: Record<string, unknown> } | null;
        return {
          ok: report?.ok === true,
          skipped: report?.skipped,
          message: report?.ok === true
            ? "Friständerung, früher Rückzug, Ergebnis an Teilnehmende, gezielte Antwort und visible_to_all-Anfrage wurden zugestellt."
            : (report?.skipped ?? report?.message ?? "Lebenszyklus-Selbsttest fehlgeschlagen."),
          details: report?.checks,
        };
      },
    },
    {
      id: "delivery-preferences", label: "Persönliche Zustellfrequenz und Ruhezeiten respektieren", kind: "workflow",
      run: async (ctx) => {
        const { data, error } = await supabase.rpc("decision_delivery_preference_selftest", { p_tenant: ctx.tenantId });
        if (error) return { ok: false, message: describeError(error) };
        const report = data as { ok?: boolean; message?: string; skipped?: string; checks?: Record<string, unknown> } | null;
        return {
          ok: report?.ok === true,
          skipped: report?.skipped,
          message: report?.ok === true
            ? "Gebündelt erzeugt einen Digest, aus unterdrückt unkritische Meldungen, Ruhezeiten blockieren den Push und Friständerungen gehen weiterhin sofort durch."
            : (report?.skipped ?? report?.message ?? "Zustellfrequenz-Selbsttest fehlgeschlagen."),
          details: report?.checks,
        };
      },
    },
    {
      id: "digest-items", label: "Digest zeigt Einzelmeldungen mit Person und Sprungziel", kind: "workflow",
      run: async (ctx) => {
        const { data, error } = await supabase.rpc("decision_digest_items_selftest", { p_tenant: ctx.tenantId });
        if (error) return { ok: false, message: describeError(error) };
        const report = data as { ok?: boolean; message?: string; skipped?: string; checks?: Record<string, unknown> } | null;
        return {
          ok: report?.ok === true,
          skipped: report?.skipped,
          message: report?.ok === true
            ? "Der Digest enthält Kommentar, Reaktion und Ergebnis mit Person, Kommentar-ID und Entscheidungsziel."
            : (report?.skipped ?? report?.message ?? "Digest-Inhalts-Selbsttest fehlgeschlagen."),
          details: report?.checks,
        };
      },
    },
    {
      id: "comment-mentions", label: "Direkte Erwähnungen sofort und außerhalb des Digests zustellen", kind: "workflow",
      run: async (ctx) => {
        const { data, error } = await supabase.rpc("decision_mention_notification_selftest", { p_tenant: ctx.tenantId });
        if (error) return { ok: false, message: describeError(error) };
        const report = data as { ok?: boolean; message?: string; skipped?: string; checks?: Record<string, unknown> } | null;
        return {
          ok: report?.ok === true,
          skipped: report?.skipped,
          message: report?.ok === true
            ? "Erwähnungen erreichen die Person auch bei aus, erzeugen keine doppelte Kommentarmeldung und landen nicht im Digest."
            : (report?.skipped ?? report?.message ?? "Erwähnungs-Selbsttest fehlgeschlagen."),
          details: report?.checks,
        };
      },
    },
    {
      id: "deadline-reminders", label: "Frist-Erinnerungen 24 h/2 h einmalig und mit Ruhezeiten", kind: "workflow",
      run: async (ctx) => {
        const { data, error } = await supabase.rpc("decision_deadline_reminder_selftest", { p_tenant: ctx.tenantId });
        if (error) return { ok: false, message: describeError(error) };
        const report = data as { ok?: boolean; message?: string; skipped?: string; checks?: Record<string, unknown> } | null;
        return {
          ok: report?.ok === true,
          skipped: report?.skipped,
          message: report?.ok === true
            ? "24-h- und 2-h-Erinnerung kommen je einmal, Ruhezeiten verschieben den Versand und verhindern keine Erinnerung dauerhaft."
            : (report?.skipped ?? report?.message ?? "Frist-Erinnerungs-Selbsttest fehlgeschlagen."),
          details: report?.checks,
        };
      },
    },
    {
      id: "deadline-rearm", label: "Verlängerte Frist erinnert Teilnehmende und Ersteller erneut", kind: "workflow",
      run: async (ctx) => {
        const { data, error } = await supabase.rpc("decision_deadline_rearm_selftest", { p_tenant: ctx.tenantId });
        if (error) return { ok: false, message: describeError(error) };
        const report = data as { ok?: boolean; message?: string; skipped?: string; checks?: Record<string, unknown> } | null;
        return {
          ok: report?.ok === true,
          skipped: report?.skipped,
          message: report?.ok === true
            ? "Eine spätere Frist setzt die gespeicherten Stufen zurück; 24-h-Erinnerung und Ersteller-Warnung greifen zur neuen Frist erneut, beim Vorziehen entstehen keine Doppelungen."
            : (report?.skipped ?? report?.message ?? "Fristverlängerungs-Selbsttest fehlgeschlagen."),
          details: report?.checks,
        };
      },
    },
    {
      id: "notification-effect-insights", label: "Wirkungsansicht priorisiert Abschaltungen, Push-Lücken und Trigger-Fehler", kind: "logic",
      run: async () => {
        const metrics = (overrides: Partial<NotificationMetrics> = {}): NotificationMetrics => ({
          tenant_id: "t",
          days: 30,
          since: "2026-11-01T00:00:00.000Z",
          deliveries: { in_app: 100, push: 90, email_sent: 1, email_failed: 0, email_notifications_sent: 3, email_notifications_failed: 0 },
          opt_out_by_type: [
            { name: "request", label: "Anfrage", disabled: 6, members: 10, rate: 0.6 },
            { name: "comment", label: "Kommentar", disabled: 2, members: 10, rate: 0.2 },
            { name: "small", label: "Kleines Büro", disabled: 1, members: 2, rate: 0.5 },
          ],
          first_response: { decisions: 4, avg_minutes: 120, median_minutes: 90 },
          nudges: { total: 5, answered_within_24h: 3, rate: 0.6 },
          trigger_errors: { total: 0, last_24h: 0, rate: 0, alarm: false },
          ...overrides,
        });
        const ranked = rankOptOutTypes(metrics().opt_out_by_type);
        const alarm = buildNotificationEffectInsights(metrics({ trigger_errors: { total: 3, last_24h: 2, rate: 0.02, alarm: true } }))[0];
        const quiet = buildNotificationEffectInsights(metrics());
        const healthy = metrics({
          deliveries: { in_app: 50, push: 45, email_sent: 1, email_failed: 0, email_notifications_sent: 2, email_notifications_failed: 0 },
          opt_out_by_type: [{ name: "request", label: "Anfrage", disabled: 1, members: 10, rate: 0.1 }],
        });
        const pending = buildNotificationEffectInsights(metrics({
          first_response: { decisions: 0, avg_minutes: null, median_minutes: null },
          nudges: { total: 0, answered_within_24h: 0, rate: 0 },
        }));
        const checks = [
          ranked.length === 2 && ranked[0].name === "request" && ranked[1].name === "comment",
          alarm.id === "trigger-errors" && alarm.tone === "alert",
          quiet[0].tone === "alert" && quiet.some((insight) => insight.id === "opt-out" && insight.tone === "alert"),
          buildNotificationEffectInsights(metrics({ deliveries: { in_app: 100, push: 10, email_sent: 0, email_failed: 0 } }))
            .some((insight) => insight.id === "push-reach" && insight.tone === "warn"),
          buildNotificationEffectInsights(metrics({ first_response: { decisions: 4, avg_minutes: 4000, median_minutes: 3000 } }))
            .some((insight) => insight.id === "first-response" && insight.tone === "warn"),
          pending.filter((insight) => insight.tone === "neutral").length === 2,
          buildNotificationEffectInsights(healthy).every((insight) => insight.tone === "ok"),
          formatMetricsPercent(0.004) === "<1 %" && formatMetricsPercent(0.12) === "12 %" && formatMetricsPercent(null) === "—",
          formatMetricsMinutes(45) === "45 Min." && formatMetricsMinutes(90) === "1,5 Std." && formatMetricsMinutes(2880) === "2,0 Tage",
          metricsShare(0, 0) === null && metricsShare(1, 4) === 0.25,
        ];
        return { ok: checks.every(Boolean), message: `${checks.filter(Boolean).length}/${checks.length} Wirkungsregeln bestanden.` };
      },
    },
    {
      id: "notification-email", label: "Entscheidungs-Meldungen per E-Mail aus der Outbox", kind: "workflow",
      run: async (ctx) => {
        const { data, error } = await supabase.rpc("decision_notification_email_selftest", { p_tenant: ctx.tenantId });
        if (error) return { ok: false, message: describeError(error) };
        const report = data as { ok?: boolean; message?: string; skipped?: string; checks?: Record<string, unknown> } | null;
        return {
          ok: report?.ok === true,
          skipped: report?.skipped,
          message: report?.ok === true
            ? "Der E-Mail-Schalter stellt eine Outbox-Zeile ein; Frequenz und Ruhezeiten werden beachtet und der Versand als gesendet verbucht."
            : (report?.skipped ?? report?.message ?? "E-Mail-Kanal-Selbsttest fehlgeschlagen."),
          details: report?.checks,
        };
      },
    },
    {
      id: "creator-deadline-warnings", label: "Ersteller-Warnung vor Ablauf, bei Überfälligkeit und zu offenen Rückfragen", kind: "workflow",
      run: async (ctx) => {
        const { data, error } = await supabase.rpc("decision_creator_deadline_warning_selftest", { p_tenant: ctx.tenantId });
        if (error) return { ok: false, message: describeError(error) };
        const report = data as { ok?: boolean; message?: string; skipped?: string; checks?: Record<string, unknown> } | null;
        return {
          ok: report?.ok === true,
          skipped: report?.skipped,
          message: report?.ok === true
            ? "Der Ersteller erhält vor Ablauf und einmal bei Überfälligkeit eine Warnung mit der Zahl fehlender Antworten sowie offenen Rückfragen samt Alter und Antwortbitte; ohne fehlende Antworten und offene Rückfrage bleibt sie aus."
            : (report?.skipped ?? report?.message ?? "Ersteller-Fristwarnungs-Selbsttest fehlgeschlagen."),
          details: report?.checks,
        };
      },
    },
    {
      id: "inbox-hygiene", label: "Anfrage-Meldungen beim Öffnen lesen und beim Archivieren verfallen lassen", kind: "workflow",
      run: async (ctx) => {
        const { data, error } = await supabase.rpc("decision_inbox_hygiene_selftest", { p_tenant: ctx.tenantId });
        if (error) return { ok: false, message: describeError(error) };
        const report = data as { ok?: boolean; message?: string; skipped?: string; checks?: Record<string, unknown> } | null;
        return {
          ok: report?.ok === true,
          skipped: report?.skipped,
          message: report?.ok === true
            ? "Öffnen markiert die Anfrage als gelesen; Archivieren lässt offene Meldungen verfallen, die Rückzugsmeldung bleibt ungelesen."
            : (report?.skipped ?? report?.message ?? "Inbox-Hygiene-Selbsttest fehlgeschlagen."),
          details: report?.checks,
        };
      },
    },
    {
      id: "digest-result-person", label: "Digest-Ergebnis ohne Person, Kommentar und Reaktion mit Person", kind: "workflow",
      run: async (ctx) => {
        const { data, error } = await supabase.rpc("decision_digest_result_actor_selftest", { p_tenant: ctx.tenantId });
        if (error) return { ok: false, message: describeError(error) };
        const report = data as { ok?: boolean; message?: string; skipped?: string; checks?: Record<string, unknown> } | null;
        return {
          ok: report?.ok === true,
          skipped: report?.skipped,
          message: report?.ok === true
            ? "Ergebniseinträge erscheinen ohne Person; Kommentar- und Reaktionseinträge behalten ihre Person."
            : (report?.skipped ?? report?.message ?? "Digest-Personen-Selbsttest fehlgeschlagen."),
          details: report?.checks,
        };
      },
    },
    {
      id: "result-summary", label: "Ergebniszahlen in Meldung und Digest", kind: "workflow",
      run: async (ctx) => {
        const { data, error } = await supabase.rpc("decision_result_summary_selftest", { p_tenant: ctx.tenantId });
        if (error) return { ok: false, message: describeError(error) };
        const report = data as { ok?: boolean; message?: string; skipped?: string; checks?: Record<string, unknown> } | null;
        return {
          ok: report?.ok === true,
          skipped: report?.skipped,
          message: report?.ok === true
            ? "Ergebnis-Meldung und Digest zeigen die aggregierten Antwortzahlen mit den konfigurierten Beschriftungen."
            : (report?.skipped ?? report?.message ?? "Ergebniszahlen-Selbsttest fehlgeschlagen."),
          details: report?.checks,
        };
      },
    },
    {
      id: "quiet-push-catchup", label: "Ruhezeit-Pushes nach Ende der Ruhezeit einmalig nachholen", kind: "workflow",
      run: async (ctx) => {
        const { data, error } = await supabase.rpc("decision_quiet_push_catchup_selftest", { p_tenant: ctx.tenantId });
        if (error) return { ok: false, message: describeError(error) };
        const report = data as { ok?: boolean; message?: string; skipped?: string; checks?: Record<string, unknown> } | null;
        return {
          ok: report?.ok === true,
          skipped: report?.skipped,
          message: report?.ok === true
            ? "Sofortmeldungen und Digests werden während der Ruhezeit gepuffert, nach ihrem Ende genau einmal nachgeholt und nicht doppelt gepusht."
            : (report?.skipped ?? report?.message ?? "Ruhezeit-Catch-up-Selbsttest fehlgeschlagen."),
          details: report?.checks,
        };
      },
    },
    {
      id: "daily-digest", label: "Optionaler Tagesüberblick über mehrere Entscheidungen und eigene Rückfragen", kind: "workflow",
      run: async (ctx) => {
        const { data, error } = await supabase.rpc("decision_daily_digest_selftest", { p_tenant: ctx.tenantId });
        if (error) return { ok: false, message: describeError(error) };
        const report = data as { ok?: boolean; message?: string; skipped?: string; checks?: Record<string, unknown> } | null;
        return {
          ok: report?.ok === true,
          skipped: report?.skipped,
          message: report?.ok === true
            ? "Der Tagesüberblick erscheint einmal pro Tag, nennt offene Rückfragen mit Alter und Antwortbitte, wiederholt sich nicht und bleibt nach dem Abschalten aus."
            : (report?.skipped ?? report?.message ?? "Tagesüberblick-Selbsttest fehlgeschlagen."),
          details: report?.checks,
        };
      },
    },
    {
      id: "notification-metrics", label: "Zustellungen, Abschaltquote, Antwortzeit, Anstupser und Trigger-Fehler messen", kind: "workflow",
      run: async (ctx) => {
        const { data, error } = await supabase.rpc("decision_notification_metrics_selftest", { p_tenant: ctx.tenantId });
        if (error) return { ok: false, message: describeError(error) };
        const report = data as { ok?: boolean; message?: string; skipped?: string; checks?: Record<string, unknown> } | null;
        return {
          ok: report?.ok === true,
          skipped: report?.skipped,
          message: report?.ok === true
            ? "Die Kennzahlen liefern Kanalzustellungen, Abschaltquoten, Antwortzeit, Anstupser-Wirkung; ein protokollierter Trigger-Fehler erhöht die Fehlerquote und setzt den Alarm."
            : (report?.message ?? "Kennzahlen-Selbsttest fehlgeschlagen."),
          details: report?.checks,
        };
      },
    },
    {
      id: "notification-actions", label: "Aus der Meldung abstimmen und Antwort aktualisieren", kind: "workflow",
      run: async (ctx) => {
        const { data, error } = await supabase.rpc("decision_notification_actions_selftest", { p_tenant: ctx.tenantId });
        if (error) return { ok: false, message: describeError(error) };
        const report = data as { ok?: boolean; message?: string; skipped?: string; checks?: Record<string, unknown> } | null;
        return {
          ok: report?.ok === true,
          skipped: report?.skipped,
          message: report?.ok === true
            ? "Antwort aus der Meldung wurde gespeichert, eine zweite Antwort aktualisiert dieselbe Zeile; ungültige Typen und fremde Entscheidungen werden abgewiesen."
            : (report?.message ?? "Aktions-Selbsttest fehlgeschlagen."),
          details: report?.checks,
        };
      },
    },
    {
      id: "single-vote-path", label: "Detailansicht und Link/Matrix schreiben dieselbe Antwortzeile", kind: "workflow",
      run: async (ctx) => {
        const { data, error } = await supabase.rpc("decision_response_write_path_selftest", { p_tenant: ctx.tenantId });
        if (error) return { ok: false, message: describeError(error) };
        const report = data as { ok?: boolean; message?: string; skipped?: string; checks?: Record<string, unknown> } | null;
        return {
          ok: report?.ok === true,
          skipped: report?.skipped,
          message: report?.ok === true
            ? "Angemeldete Person und Token-Weg aktualisieren dieselbe Antwortzeile; unkonfigurierte Option, fehlender Kommentar, Ersteller und geschlossene Entscheidung werden abgewiesen."
            : (report?.skipped ?? report?.message ?? "Abstimmungsweg-Selbsttest fehlgeschlagen."),
          details: report?.checks,
        };
      },
    },
    {
      id: "discussion-write-path", label: "Ersteller-Antwort und Rückfragen laufen serverseitig", kind: "workflow",
      run: async (ctx) => {
        const { data, error } = await supabase.rpc("decision_discussion_write_path_selftest", { p_tenant: ctx.tenantId });
        if (error) return { ok: false, message: describeError(error) };
        const report = data as { ok?: boolean; message?: string; skipped?: string; checks?: Record<string, unknown> } | null;
        return {
          ok: report?.ok === true,
          skipped: report?.skipped,
          message: report?.ok === true
            ? "Der Ersteller antwortet serverseitig auf eine Antwort, Teilnehmende hängen Rückfragen an und ändern nur die eigene; leere und fremde Antworten werden abgewiesen."
            : (report?.skipped ?? report?.message ?? "Antwortweg-Selbsttest fehlgeschlagen."),
          details: report?.checks,
        };
      },
    },
    {
      id: "email-vote-confirmation", label: "E-Mail-Link stimmt nie ohne Bestätigung ab", kind: "logic",
      run: async () => {
        const intent = resolveEmailVoteIntent("yes", getDefaultOptions());
        const unknown = resolveEmailVoteIntent("manipuliert", getDefaultOptions());
        const checks = {
          preselectOnly: intent.preselectedOption?.key === "yes",
          noAutoSubmit: intent.autoSubmit === false,
          confirmationRequired: intent.requiresConfirmation === true,
          unknownIgnored: unknown.preselectedOption === null,
        };
        return {
          ok: Object.values(checks).every(Boolean),
          message: "Der Antwortlink wählt eine Option nur vor; gespeichert wird sie erst nach der bewussten Bestätigung.",
          details: checks,
        };
      },
    },
    {
      id: "token-security", label: "Antwortlinks laufen ab, sind widerrufbar und prüfen die Büromitgliedschaft", kind: "workflow",
      run: async (ctx) => {
        const { data, error } = await supabase.rpc("decision_token_security_selftest", { p_tenant: ctx.tenantId });
        if (error) return { ok: false, message: describeError(error) };
        const report = data as { ok?: boolean; message?: string; skipped?: string; checks?: Record<string, unknown> } | null;
        return {
          ok: report?.ok === true,
          skipped: report?.skipped,
          message: report?.ok === true
            ? "Abgelaufene, widerrufene und gesperrte Links werden mit demselben Fehlertext abgewiesen; eine Neuaustellung ist wieder gültig, und ohne aktuelle Büromitgliedschaft bleibt der Link ungültig."
            : (report?.skipped ?? report?.message ?? "Token-Sicherheits-Selbsttest fehlgeschlagen."),
          details: report?.checks,
        };
      },
    },
    {
      id: "read-access-guards", label: "Lesende Token- und Matrix-Pfade prüfen die zentrale Berechtigung", kind: "workflow",
      run: async (ctx) => {
        const { data, error } = await supabase.rpc("decision_read_access_selftest", { p_tenant: ctx.tenantId });
        if (error) return { ok: false, message: describeError(error) };
        const report = data as { ok?: boolean; message?: string; skipped?: string; checks?: Record<string, unknown> } | null;
        return {
          ok: report?.ok === true,
          skipped: report?.skipped,
          message: report?.ok === true
            ? "Antwortseite und Matrix-Status lesen nur nach der zentralen Zugriffsprüfung; ohne Büromitgliedschaft und für Fremde bleiben beide gesperrt, und der Status liefert nur Summen."
            : (report?.skipped ?? report?.message ?? "Lesepfad-Selbsttest fehlgeschlagen."),
          details: report?.checks,
        };
      },
    },
    {
      id: "server-rules", label: "Frist, Statusübergänge und Antwortoptionen prüft die Datenbank", kind: "workflow",
      run: async (ctx) => {
        const { data, error } = await supabase.rpc("decision_server_rules_selftest", { p_tenant: ctx.tenantId });
        if (error) return { ok: false, message: describeError(error) };
        const report = data as { ok?: boolean; message?: string; skipped?: string; checks?: Record<string, unknown> } | null;
        return {
          ok: report?.ok === true,
          skipped: report?.skipped,
          message: report?.ok === true
            ? "Nach Fristablauf lehnen Detailansicht und Token-Weg die Antwort ab; Statuswechsel laufen nur über set_decision_status mit zulässigen Übergängen, und Antwortoptionen sind nach der ersten Antwort gesperrt."
            : (report?.skipped ?? report?.message ?? "Regel-Selbsttest fehlgeschlagen."),
          details: report?.checks,
        };
      },
    },
    {
      id: "vote-idempotency", label: "Wiederholte Stimmen ändern nichts und erzeugen keine Duplikate", kind: "workflow",
      run: async (ctx) => {
        const { data, error } = await supabase.rpc("decision_vote_idempotency_selftest", { p_tenant: ctx.tenantId });
        if (error) return { ok: false, message: describeError(error) };
        const report = data as { ok?: boolean; message?: string; skipped?: string; checks?: Record<string, unknown> } | null;
        return {
          ok: report?.ok === true,
          skipped: report?.skipped,
          message: report?.ok === true
            ? "Eine identische Wiederholung liefert dieselbe Antwortzeile ohne Schreibvorgang und ohne Verlaufseintrag; ein Typwechsel und eine Kommentaränderung werden übernommen, und ein direkter zweiter Eintrag wird vom Unique-Index abgewiesen."
            : (report?.skipped ?? report?.message ?? "Idempotenz-Selbsttest fehlgeschlagen."),
          details: report?.checks,
        };
      },
    },
    {
      id: "follow-ups", label: "Brief- und Terminfolgen wendet die Datenbank für jeden Kanal an", kind: "workflow",
      run: async (ctx) => {
        const { data, error } = await supabase.rpc("decision_follow_ups_selftest", { p_tenant: ctx.tenantId });
        if (error) return { ok: false, message: describeError(error) };
        const report = data as { ok?: boolean; message?: string; skipped?: string; checks?: Record<string, unknown> } | null;
        return {
          ok: report?.ok === true,
          skipped: report?.skipped,
          message: report?.ok === true
            ? "Eine Zusage auf eine Terminanfrage legt genau einen Termin an; eine Brieffreigabe per Token setzt den Brief auf approved und erzeugt genau eine Versandaufgabe – auch bei Wiederholung und Antwortwechsel."
            : (report?.skipped ?? report?.message ?? "Folgeaktions-Selbsttest fehlgeschlagen."),
          details: report?.checks,
        };
      },
    },
    {
      id: "follow-up-retries", label: "Fehlgeschlagene Folgeaktionen werden persistent und idempotent wiederholt", kind: "workflow",
      run: async (ctx) => {
        const { data, error } = await supabase.rpc("decision_follow_up_retry_selftest", { p_tenant: ctx.tenantId });
        if (error) return { ok: false, message: describeError(error) };
        const report = data as { ok?: boolean; message?: string; skipped?: string; checks?: Record<string, unknown> } | null;
        return {
          ok: report?.ok === true,
          skipped: report?.skipped,
          message: report?.ok === true
            ? "Ein Fehler bei Brief oder Termin bleibt als Auftrag mit Fehlertext sichtbar, wird mit Backoff wiederholt, erzeugt nach der Behebung genau eine Wirkung und lässt sich nach dem Endstatus „fehlgeschlagen“ manuell neu starten."
            : (report?.skipped ?? report?.message ?? "Wiederholungs-Selbsttest fehlgeschlagen."),
          details: report?.checks,
        };
      },
    },
    {
      id: "outcome-rules", label: "Beschlussermittlung wertet alle Antwortoptionen und die Regel aus", kind: "workflow",
      run: async (ctx) => {
        const { data, error } = await supabase.rpc("decision_outcome_selftest", { p_tenant: ctx.tenantId });
        if (error) return { ok: false, message: describeError(error) };
        const report = data as { ok?: boolean; message?: string; skipped?: string; checks?: Record<string, unknown> } | null;
        return {
          ok: report?.ok === true,
          skipped: report?.skipped,
          message: report?.ok === true
            ? "approve/reject und individuelle Optionen zählen als Zustimmung, Ablehnung oder neutral; Mehrheit, Schwelle, Quorum, Einstimmigkeit und die Auswahl der häufigsten Option liefern das erwartete Ergebnis, und decide_decision speichert es mit den Optionszahlen."
            : (report?.skipped ?? report?.message ?? "Beschluss-Selbsttest fehlgeschlagen."),
          details: report?.checks,
        };
      },
    },
    {
      id: "digest", label: "Meldungen werden gebündelt und nur der Digest wird gepusht", kind: "workflow",
      run: async (ctx) => {
        const { data, error } = await supabase.rpc("decision_digest_selftest", { p_tenant: ctx.tenantId });
        if (error) return { ok: false, message: describeError(error) };
        const report = data as { ok?: boolean; message?: string; skipped?: string; checks?: Record<string, unknown> } | null;
        return {
          ok: report?.ok === true,
          skipped: report?.skipped,
          message: report?.ok === true
            ? "Offene Kommentar- und Reaktionsmeldungen wurden zu einem Digest gebündelt, die Einzelmeldungen als ersetzt markiert und das Reaktionsfenster aus der Mandanteneinstellung gelesen."
            : (report?.skipped ?? report?.message ?? "Digest-Selbsttest fehlgeschlagen."),
          details: report?.checks,
        };
      },
    },
    {
      id: "set-open",
      label: "Status auf 'open'",
      run: async (ctx) => {
        const { error } = await supabase
          .from("task_decisions")
          .update({ status: "open" })
          .eq("id", ctx.data.decisionId as string);
        if (error) return { ok: false, message: error.message };
        return { ok: true, message: "Status: open" };
      },
    },
    {
      id: "archive",
      label: "Archivieren",
      run: async (ctx) => {
        const { error } = await supabase
          .from("task_decisions")
          .update({
            status: "archived",
            archived_at: new Date().toISOString(),
            archived_by: ctx.userId,
          })
          .eq("id", ctx.data.decisionId as string);
        if (error) return { ok: false, message: error.message };
        return { ok: true, message: "Archiviert." };
      },
    },
    {
      id: "verify",
      label: "Verifikation",
      run: async (ctx) => {
        const { data, error } = await supabase
          .from("task_decisions")
          .select("status, archived_at")
          .eq("id", ctx.data.decisionId as string)
          .single();
        if (error) return { ok: false, message: error.message };
        const ok = data?.status === "archived" && !!data?.archived_at;
        return { ok, message: ok ? "Entscheidung archiviert." : `Status: ${data?.status}` };
      },
    },
    {
      id: "search-cursor",
      label: "Volltextsuche und Cursor-Seiten für offen und archiviert",
      kind: "workflow",
      run: async (ctx) => {
        const marker = `${SELFTEST_MARKER} suchcursor ${ctx.runId}`;
        const insertDecision = async (suffix: string, description: string) => supabase
          .from("task_decisions")
          .insert({
            title: `${marker} ${suffix}`,
            description,
            status: "active",
            created_by: ctx.userId,
            tenant_id: ctx.tenantId,
            visible_to_all: false,
            priority: 0,
          })
          .select("id")
          .single();

        const firstDecision = await insertDecision("Alpha", `${marker} Beschreibung Alpha`);
        if (firstDecision.error || !firstDecision.data) {
          return { ok: false, message: describeError(firstDecision.error) };
        }
        ctx.trackRecord({ table: "task_decisions", id: firstDecision.data.id });

        const secondDecision = await insertDecision("Beta", `${marker} Beschreibung Beta`);
        if (secondDecision.error || !secondDecision.data) {
          return { ok: false, message: describeError(secondDecision.error) };
        }
        ctx.trackRecord({ table: "task_decisions", id: secondDecision.data.id });

        const firstPage = await supabase.rpc("get_decision_page", {
          p_tenant_id: ctx.tenantId,
          p_bucket: "open",
          p_search: marker,
          p_limit: 1,
        });
        if (firstPage.error) return { ok: false, message: describeError(firstPage.error) };
        const pageOne = firstPage.data as { items?: Array<{ id: string }>; next_cursor?: string | null; has_more?: boolean };
        const firstIds = pageOne.items?.map((item) => item.id) ?? [];
        if (firstIds.length !== 1 || !pageOne.next_cursor || pageOne.has_more !== true) {
          return { ok: false, message: "Die erste Suchseite lieferte nicht genau einen Treffer mit Folgecursor.", details: pageOne };
        }

        const secondPage = await supabase.rpc("get_decision_page", {
          p_tenant_id: ctx.tenantId,
          p_bucket: "open",
          p_search: marker,
          p_cursor: pageOne.next_cursor,
          p_limit: 1,
        });
        if (secondPage.error) return { ok: false, message: describeError(secondPage.error) };
        const pageTwo = secondPage.data as { items?: Array<{ id: string }>; next_cursor?: string | null; has_more?: boolean };
        const secondIds = pageTwo.items?.map((item) => item.id) ?? [];
        const bothSeen = new Set([...firstIds, ...secondIds]);
        if (
          secondIds.length !== 1
          || bothSeen.size !== 2
          || pageTwo.has_more === true
          || pageTwo.next_cursor
        ) {
          return { ok: false, message: "Die zweite Suchseite war nicht überschneidungsfrei oder meldete fälschlich weitere Treffer.", details: pageTwo };
        }

        const archiveFirst = await supabase.rpc("set_decision_status", {
          _decision_id: firstDecision.data.id,
          _status: "archived",
          _tenant_id: ctx.tenantId,
        });
        if (archiveFirst.error) return { ok: false, message: describeError(archiveFirst.error) };

        const archivedPage = await supabase.rpc("get_decision_page", {
          p_tenant_id: ctx.tenantId,
          p_bucket: "archived",
          p_search: marker,
          p_limit: 10,
        });
        const openPage = await supabase.rpc("get_decision_page", {
          p_tenant_id: ctx.tenantId,
          p_bucket: "open",
          p_search: marker,
          p_limit: 10,
        });
        if (archivedPage.error) return { ok: false, message: describeError(archivedPage.error) };
        if (openPage.error) return { ok: false, message: describeError(openPage.error) };
        const archivedIds = ((archivedPage.data as { items?: Array<{ id: string }> })?.items ?? []).map((item) => item.id);
        const openIds = ((openPage.data as { items?: Array<{ id: string }> })?.items ?? []).map((item) => item.id);

        const guards = await supabase.rpc("decision_search_cursor_selftest", { p_tenant: ctx.tenantId });
        if (guards.error) return { ok: false, message: describeError(guards.error) };
        const guardResult = guards.data as {
          invalid_bucket_rejected?: boolean;
          invalid_cursor_rejected?: boolean;
          foreign_tenant_rejected?: boolean;
        };
        const checks = {
          archivedOnly: archivedIds.length === 1 && archivedIds[0] === firstDecision.data.id,
          openWithoutArchived: openIds.length === 1 && openIds[0] === secondDecision.data.id,
          invalidBucketRejected: guardResult.invalid_bucket_rejected === true,
          invalidCursorRejected: guardResult.invalid_cursor_rejected === true,
          foreignTenantRejected: guardResult.foreign_tenant_rejected === true,
        };
        const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        return {
          ok: failed.length === 0,
          message: failed.length === 0
            ? "Volltextsuche, getrennte Open-/Archiv-Seiten, Cursor-Fortsetzung und Cursor-Grenzen bestanden."
            : `Fehlgeschlagen: ${failed.join(", ")}`,
          details: { checks, pageOne, pageTwo, archivedIds, openIds },
        };
      },
    },
    {
      id: "archive-retention-audit",
      label: "Löschsperren, Aufbewahrung und Audit für Entscheidungen",
      kind: "workflow",
      run: async (ctx) => {
        const { data, error } = await supabase.rpc("decision_archive_retention_selftest", {
          p_tenant: ctx.tenantId,
        });
        if (error) return { ok: false, message: describeError(error) };
        const result = data as {
          archived_audit?: boolean;
          delete_audit?: boolean;
          retention_audit?: boolean;
          comment_delete_blocked?: boolean;
          vote_delete_blocked?: boolean;
          empty_archived_deleted?: boolean;
          draft_discarded?: boolean;
          draft_delete_audited?: boolean;
          auto_archive_off_respected?: boolean;
          auto_archive_on_still_works?: boolean;
          retention_deleted?: boolean;
          retention_purge_count?: number;
        };
        const checks = {
          archivedAudit: result.archived_audit === true,
          deleteAudit: result.delete_audit === true,
          retentionAudit: result.retention_audit === true,
          commentBlocked: result.comment_delete_blocked === true,
          voteBlocked: result.vote_delete_blocked === true,
          emptyDeleted: result.empty_archived_deleted === true,
          draftDiscarded: result.draft_discarded === true,
          draftAudited: result.draft_delete_audited === true,
          autoArchiveOffRespected: result.auto_archive_off_respected === true,
          autoArchiveOnWorks: result.auto_archive_on_still_works === true,
          retentionDeleted: result.retention_deleted === true,
          retentionCount: result.retention_purge_count === 1,
        };
        const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        return {
          ok: failed.length === 0,
          message: failed.length === 0
            ? "Löschsperren, Aufbewahrungslöschung, Audit und die Archiv-Einstellung bestanden."
            : `Fehlgeschlagen: ${failed.join(", ")}`,
          details: { checks, result },
        };
      },
    },
    {
      id: "nudge-boundary", label: "Fremde oder unbekannte Entscheidung lässt sich nicht anstupsen", kind: "workflow",
      run: async () => {
        const { data, error } = await supabase.rpc("nudge_dashboard_decision", {
          _decision_id: crypto.randomUUID(), _note: "Selbsttest",
        });
        const blocked = !data && error?.code === "42501";
        if (!blocked) return { ok: false, message: "Anstupsen ohne Zugriff auf die Entscheidung war möglich.", details: { data, error } };
        return { ok: true, message: "Anstupsen einer nicht zugänglichen Entscheidung wird mit 42501 verweigert." };
      },
    },
    {
      id: "deputy-queue-tasks",
      label: "Beim Abgeordneten: offene Aufgaben mit Handlungsschritt, verknüpfte Entscheidung ohne Dopplung",
      kind: "workflow",
      run: async (ctx) => {
        const deputies = await supabase.from("user_tenant_memberships")
          .select("user_id")
          .eq("tenant_id", ctx.tenantId)
          .eq("is_active", true)
          .eq("role", "abgeordneter")
          .neq("user_id", ctx.userId)
          .limit(1);
        if (deputies.error) return { ok: false, message: describeError(deputies.error) };
        const deputyId = deputies.data?.[0]?.user_id;
        if (!deputyId) {
          return {
            ok: true,
            message: "Kein zweites aktives Abgeordnetenkonto im Büro; die Aufgaben-Zuständigkeit in „Beim Abgeordneten“ bleibt ungeprüft.",
          };
        }

        const insertDeputyTask = async (label: string) => supabase.from("tasks").insert({
          title: `${SELFTEST_PREFIX} ${label} (${ctx.runId})`,
          description: SELFTEST_MARKER,
          status: "todo",
          priority: "medium",
          user_id: ctx.userId,
          tenant_id: ctx.tenantId,
          ball_owner: "deputy",
          ball_assignee_id: deputyId,
          next_action: "Freigabe prüfen",
        }).select("id").single();

        const open = await insertDeputyTask("Beim Abgeordneten");
        if (open.error || !open.data) return { ok: false, message: describeError(open.error) };
        ctx.trackRecord({ table: "tasks", id: open.data.id });
        const linked = await insertDeputyTask("Verknüpfte Entscheidung");
        if (linked.error || !linked.data) return { ok: false, message: describeError(linked.error) };
        ctx.trackRecord({ table: "tasks", id: linked.data.id });

        const decision = await supabase.from("task_decisions").insert({
          title: `${SELFTEST_PREFIX} Aufgabenfreigabe (${ctx.runId})`,
          description: SELFTEST_MARKER,
          status: "active",
          created_by: ctx.userId,
          tenant_id: ctx.tenantId,
          task_id: linked.data.id,
          visible_to_all: false,
        }).select("id").single();
        if (decision.error || !decision.data) return { ok: false, message: describeError(decision.error) };
        ctx.trackRecord({ table: "task_decisions", id: decision.data.id });
        const participant = await supabase.from("task_decision_participants")
          .insert({ decision_id: decision.data.id, user_id: deputyId }).select("id").single();
        if (participant.error || !participant.data) return { ok: false, message: describeError(participant.error) };
        ctx.trackRecord({ table: "task_decision_participants", id: participant.data.id });

        const queue = await supabase.rpc("get_deputy_dashboard_queue", { _tenant_id: ctx.tenantId });
        if (queue.error) return { ok: false, message: describeError(queue.error) };
        const rows = (queue.data ?? []) as Array<{
          item_kind: string;
          decision_id: string | null;
          task_id: string | null;
          detail: string | null;
        }>;
        const openTask = rows.find((row) => row.task_id === open.data!.id);
        const linkedTaskRow = rows.find((row) => row.task_id === linked.data!.id);
        const decisionRow = rows.find((row) => row.decision_id === decision.data!.id);
        const keys = rows.map((row) => `${row.item_kind}:${row.task_id ?? row.decision_id}`);
        const checks = {
          openTaskListed: openTask?.item_kind === "task" && openTask.detail === "Freigabe prüfen",
          linkedTaskHidden: !linkedTaskRow,
          decisionListedOnce: decisionRow?.item_kind === "decision"
            && rows.filter((row) => row.decision_id === decision.data!.id).length === 1,
          noDuplicates: new Set(keys).size === keys.length,
        };
        const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        return {
          ok: failed.length === 0,
          message: failed.length === 0
            ? "Die offene Aufgabe steht mit ihrem Handlungsschritt in der Kachel; die verknüpfte Entscheidung erscheint einmal und verdrängt ihre Aufgabe."
            : `Fehlgeschlagen: ${failed.join(", ")}`,
          details: { ...checks, openTask, linkedTask: linkedTaskRow ?? null, decisionRow: decisionRow ?? null, rows: rows.length },
        };
      },
    },
    {
      id: "deputy-queue-approvals",
      label: "Beim Abgeordneten: Briefe, Presse, Social und Protokolle aus der Unterschriftenmappe",
      kind: "workflow",
      run: async (ctx) => {
        const deputies = await supabase.from("user_tenant_memberships")
          .select("user_id")
          .eq("tenant_id", ctx.tenantId)
          .eq("is_active", true)
          .eq("role", "abgeordneter")
          .neq("user_id", ctx.userId)
          .limit(1);
        if (deputies.error) return { ok: false, message: describeError(deputies.error) };
        const deputyId = deputies.data?.[0]?.user_id;
        if (!deputyId) {
          return {
            ok: true,
            message: "Kein zweites aktives Abgeordnetenkonto im Büro; die Freigaben aus der Unterschriftenmappe bleiben ungeprüft.",
          };
        }

        const insertLetter = async (label: string) => supabase.from("letters").insert({
          tenant_id: ctx.tenantId,
          created_by: ctx.userId,
          title: `${SELFTEST_PREFIX} ${label} (${ctx.runId})`,
          subject: `${SELFTEST_PREFIX} ${label}`,
          content: SELFTEST_MARKER,
          content_html: `<p>${SELFTEST_MARKER}</p>`,
          status: "pending_approval",
          submitted_to_user: deputyId,
          submitted_for_review_at: new Date().toISOString(),
        }).select("id").single();

        const letter = await insertLetter("Brief zur Freigabe");
        if (letter.error || !letter.data) return { ok: false, message: describeError(letter.error) };
        ctx.trackRecord({ table: "letters", id: letter.data.id });

        const press = await supabase.from("press_releases").insert({
          tenant_id: ctx.tenantId,
          created_by: ctx.userId,
          title: `${SELFTEST_PREFIX} Pressemitteilung (${ctx.runId})`,
          content: SELFTEST_MARKER,
          status: "pending_approval",
          submitted_at: new Date().toISOString(),
          submitted_by: ctx.userId,
        }).select("id").single();
        if (press.error || !press.data) return { ok: false, message: describeError(press.error) };
        ctx.trackRecord({ table: "press_releases", id: press.data.id });

        const profile = await supabase.from("profiles").select("id").eq("user_id", ctx.userId).maybeSingle();
        if (profile.error || !profile.data) {
          return { ok: false, message: profile.error ? describeError(profile.error) : "Eigenes Profil fehlt." };
        }
        const topic = await supabase.from("topic_backlog").insert({
          tenant_id: ctx.tenantId,
          topic: `${SELFTEST_PREFIX} Social (${ctx.runId})`,
          status: "ready",
          priority: 2,
          created_by: profile.data.id,
        }).select("id").single();
        if (topic.error || !topic.data) return { ok: false, message: describeError(topic.error) };
        ctx.trackRecord({ table: "topic_backlog", id: topic.data.id });
        const scheduled = new Date();
        scheduled.setDate(scheduled.getDate() + 3);
        const social = await supabase.from("social_content_items").insert({
          tenant_id: ctx.tenantId,
          topic_backlog_id: topic.data.id,
          created_by: profile.data.id,
          format: "instagram_post",
          draft_text: SELFTEST_MARKER,
          core_message: "Kernbotschaft aus dem Selbsttest",
          approval_state: "pending_approval",
          workflow_status: "draft",
          scheduled_for: scheduled.toISOString(),
        }).select("id").single();
        if (social.error || !social.data) return { ok: false, message: describeError(social.error) };
        ctx.trackRecord({ table: "social_content_items", id: social.data.id });

        const meeting = await supabase.from("meetings").insert({
          tenant_id: ctx.tenantId,
          user_id: ctx.userId,
          title: `${SELFTEST_PREFIX} Sitzung mit Protokoll (${ctx.runId})`,
          meeting_date: new Date().toISOString().slice(0, 10),
          status: "planned",
          is_public: false,
        }).select("id").single();
        if (meeting.error || !meeting.data) return { ok: false, message: describeError(meeting.error) };
        ctx.trackRecord({ table: "meetings", id: meeting.data.id });
        const archivedMeeting = await supabase.from("meetings").update({ status: "archived" }).eq("id", meeting.data.id);
        if (archivedMeeting.error) return { ok: false, message: describeError(archivedMeeting.error) };
        const protocol = await supabase.rpc("update_meeting_protocol", {
          _meeting_id: meeting.data.id, _action: "details",
          _data: { recorder: "Selbsttest", attendance: {}, guests: "" },
        });
        if (protocol.error) return { ok: false, message: describeError(protocol.error) };

        // Ein Brief, zu dem bereits eine offene Freigabe-Entscheidung beim
        // Abgeordneten liegt, darf nicht zusätzlich als Brief erscheinen.
        const linkedLetter = await insertLetter("Verknüpfter Freigabebrief");
        if (linkedLetter.error || !linkedLetter.data) return { ok: false, message: describeError(linkedLetter.error) };
        ctx.trackRecord({ table: "letters", id: linkedLetter.data.id });
        const linkedDecision = await supabase.from("task_decisions").insert({
          title: `${SELFTEST_PREFIX} Brief freigeben (${ctx.runId})`,
          description: "Der Brief wartet auf die Freigabe des Abgeordneten.",
          letter_id: linkedLetter.data.id,
          status: "active",
          created_by: ctx.userId,
          tenant_id: ctx.tenantId,
          visible_to_all: false,
        }).select("id").single();
        if (linkedDecision.error || !linkedDecision.data) return { ok: false, message: describeError(linkedDecision.error) };
        ctx.trackRecord({ table: "task_decisions", id: linkedDecision.data.id });
        const participant = await supabase.from("task_decision_participants")
          .insert({ decision_id: linkedDecision.data.id, user_id: deputyId }).select("id").single();
        if (participant.error || !participant.data) return { ok: false, message: describeError(participant.error) };
        ctx.trackRecord({ table: "task_decision_participants", id: participant.data.id });

        const queue = await supabase.rpc("get_deputy_dashboard_queue", { _tenant_id: ctx.tenantId });
        if (queue.error) return { ok: false, message: describeError(queue.error) };
        const rows = (queue.data ?? []) as Array<{
          item_kind: string;
          item_id: string;
          decision_id: string | null;
          due_at: string | null;
        }>;
        const byId = new Map(rows.map((row) => [row.item_id, row]));
        const checks = {
          letterListed: byId.get(letter.data.id)?.item_kind === "letter",
          pressListed: byId.get(press.data.id)?.item_kind === "press",
          socialListed: byId.get(social.data.id)?.item_kind === "social"
            && !!byId.get(social.data.id)?.due_at,
          protocolListed: byId.get(meeting.data.id)?.item_kind === "protocol",
          linkedLetterHidden: !byId.get(linkedLetter.data.id),
          linkedDecisionListed: rows.some((row) => row.item_kind === "decision" && row.decision_id === linkedDecision.data!.id),
        };
        const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        return {
          ok: failed.length === 0,
          message: failed.length === 0
            ? "Brief, Pressemitteilung, Social-Beitrag und Sitzungsprotokoll stehen als Freigaben beim Abgeordneten; der verknüpfte Brief erscheint nur über seine Entscheidung."
            : `Fehlgeschlagen: ${failed.join(", ")}`,
          details: { ...checks, rows: rows.map((row) => `${row.item_kind}:${row.item_id}`) },
        };
      },
    },
    {
      id: "deputy-queue-briefing",
      label: "Beim Abgeordneten: Terminbriefing zur Freigabe mit bevorstehendem Termin",
      kind: "workflow",
      run: async (ctx) => {
        const deputies = await supabase.from("user_tenant_memberships")
          .select("user_id")
          .eq("tenant_id", ctx.tenantId)
          .eq("is_active", true)
          .eq("role", "abgeordneter")
          .neq("user_id", ctx.userId)
          .limit(1);
        if (deputies.error) return { ok: false, message: describeError(deputies.error) };
        const deputyId = deputies.data?.[0]?.user_id;
        if (!deputyId) {
          return {
            ok: true,
            message: "Kein zweites aktives Abgeordnetenkonto im Büro; das Briefing zur Freigabe bleibt ungeprüft.",
          };
        }

        const upcomingStart = new Date(Date.now() + 3 * 86400_000);
        const upcoming = await supabase.from("appointments").insert({
          tenant_id: ctx.tenantId,
          user_id: deputyId,
          title: `${SELFTEST_PREFIX} Briefing-Termin (${ctx.runId})`,
          start_time: upcomingStart.toISOString(),
          end_time: new Date(upcomingStart.getTime() + 3600_000).toISOString(),
          status: "planned",
          briefing_status: "in_review",
        }).select("id").single();
        if (upcoming.error || !upcoming.data) return { ok: false, message: describeError(upcoming.error) };
        ctx.trackRecord({ table: "appointments", id: upcoming.data.id });

        // So legt „Vorlegen“ die Aufgabe an: Ball beim Abgeordneten, noch keine Person.
        const task = await supabase.from("tasks").insert({
          title: `${SELFTEST_PREFIX} Briefing freigeben (${ctx.runId})`,
          description: SELFTEST_MARKER,
          status: "todo",
          priority: "medium",
          user_id: ctx.userId,
          tenant_id: ctx.tenantId,
          ball_owner: "deputy",
          ball_assignee_id: null,
          next_action: "Briefing freigeben",
          source_type: "appointment_briefing",
          source_id: upcoming.data.id,
        }).select("id").single();
        if (task.error || !task.data) return { ok: false, message: describeError(task.error) };
        ctx.trackRecord({ table: "tasks", id: task.data.id });
        const linked = await supabase.from("appointments").update({ briefing_task_id: task.data.id }).eq("id", upcoming.data.id);
        if (linked.error) return { ok: false, message: describeError(linked.error) };

        // Ein vergangener Termin verlangt keine Freigabe mehr.
        const pastStart = new Date(Date.now() - 86400_000);
        const past = await supabase.from("appointments").insert({
          tenant_id: ctx.tenantId,
          user_id: deputyId,
          title: `${SELFTEST_PREFIX} Vergangenes Briefing (${ctx.runId})`,
          start_time: pastStart.toISOString(),
          end_time: new Date(pastStart.getTime() + 3600_000).toISOString(),
          status: "planned",
          briefing_status: "in_review",
        }).select("id").single();
        if (past.error || !past.data) return { ok: false, message: describeError(past.error) };
        ctx.trackRecord({ table: "appointments", id: past.data.id });

        const queue = await supabase.rpc("get_deputy_dashboard_queue", { _tenant_id: ctx.tenantId });
        if (queue.error) return { ok: false, message: describeError(queue.error) };
        const rows = (queue.data ?? []) as Array<{ item_kind: string; item_id: string; due_at: string | null }>;
        const byId = new Map(rows.map((row) => [row.item_id, row]));
        const briefing = byId.get(upcoming.data.id);
        const checks = {
          briefingListed: briefing?.item_kind === "briefing",
          appointmentConsidered: !!briefing?.due_at
            && Date.parse(briefing.due_at) === Date.parse(upcomingStart.toISOString()),
          linkedTaskHidden: !byId.get(task.data.id),
          pastBriefingHidden: !byId.get(past.data.id),
        };
        const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        return {
          ok: failed.length === 0,
          message: failed.length === 0
            ? "Das vorgelegte Briefing steht mit seinem bevorstehenden Termin in der Kachel; die bloße Freigabe-Aufgabe und ein vergangener Termin erscheinen nicht zusätzlich."
            : `Fehlgeschlagen: ${failed.join(", ")}`,
          details: { ...checks, briefing: briefing ?? null, rows: rows.map((row) => `${row.item_kind}:${row.item_id}`) },
        };
      },
    },
    {
      id: "deputy-queue-requests",
      label: "Beim Abgeordneten: entscheidungsreife Terminanfragen",
      kind: "workflow",
      run: async (ctx) => {
        const deputies = await supabase.from("user_tenant_memberships")
          .select("user_id")
          .eq("tenant_id", ctx.tenantId)
          .eq("is_active", true)
          .eq("role", "abgeordneter")
          .neq("user_id", ctx.userId)
          .limit(1);
        if (deputies.error) return { ok: false, message: describeError(deputies.error) };
        if (!deputies.data?.[0]?.user_id) {
          return {
            ok: true,
            message: "Kein zweites aktives Abgeordnetenkonto im Büro; entscheidungsreife Terminanfragen bleiben ungeprüft.",
          };
        }

        const day = new Date(Date.now() + 10 * 86400_000);
        const requestedDate = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;
        const createRequest = async (label: string) => {
          const created = await supabase.from("appointment_requests").insert({
            tenant_id: ctx.tenantId,
            created_by: ctx.userId,
            title: `${SELFTEST_PREFIX} ${label} (${ctx.runId})`,
            requester: "Testverband",
            channel: "email",
            requested_date: requestedDate,
            requested_time: "14:30",
            duration_minutes: 45,
          }).select("id").single();
          if (created.data?.id) ctx.trackRecord({ table: "appointment_requests", id: created.data.id });
          return created;
        };

        // Vom Büro vorbereitet: eine Empfehlung liegt vor.
        const prepared = await createRequest("Terminanfrage mit Empfehlung");
        if (prepared.error || !prepared.data) return { ok: false, message: describeError(prepared.error) };
        const recommended = await supabase.from("appointment_requests")
          .update({ recommendation: "accept", recommendation_note: "Vertretung wäre möglich." })
          .eq("id", prepared.data.id);
        if (recommended.error) return { ok: false, message: describeError(recommended.error) };

        // Noch nicht vorbereitet: keine Empfehlung.
        const unprepared = await createRequest("Terminanfrage ohne Empfehlung");
        if (unprepared.error || !unprepared.data) return { ok: false, message: describeError(unprepared.error) };

        // Vorbereitet, aber ausdrücklich nicht entscheidungsreif.
        const question = await createRequest("Terminanfrage mit Rückfrage");
        if (question.error || !question.data) return { ok: false, message: describeError(question.error) };
        const asked = await supabase.from("appointment_requests")
          .update({ recommendation: "question" })
          .eq("id", question.data.id);
        if (asked.error) return { ok: false, message: describeError(asked.error) };

        const queue = await supabase.rpc("get_deputy_dashboard_queue", { _tenant_id: ctx.tenantId });
        if (queue.error) return { ok: false, message: describeError(queue.error) };
        const rows = (queue.data ?? []) as Array<{ item_kind: string; item_id: string; detail: string | null; due_at: string | null }>;
        const byId = new Map(rows.map((row) => [row.item_id, row]));
        const ready = byId.get(prepared.data.id);
        const checks = {
          preparedListed: ready?.item_kind === "appointment_request",
          recommendationShown: !!ready?.detail?.includes("Zusage empfohlen"),
          appointmentConsidered: !!ready?.due_at,
          listedOnce: rows.filter((row) => row.item_id === prepared.data.id).length === 1,
          unpreparedHidden: !byId.get(unprepared.data.id),
          questionHidden: !byId.get(question.data.id),
        };
        const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        return {
          ok: failed.length === 0,
          message: failed.length === 0
            ? "Die vorbereitete Terminanfrage steht einmal mit Empfehlung und Termin in der Kachel; eine Anfrage ohne Empfehlung und eine mit „Rückfrage nötig“ erscheinen nicht."
            : `Fehlgeschlagen: ${failed.join(", ")}`,
          details: { ...checks, ready: ready ?? null, rows: rows.map((row) => `${row.item_kind}:${row.item_id}`) },
        };
      },
    },
    {
      id: "deputy-queue-leave",
      label: "Beim Abgeordneten: eigene Urlaubs- und Stornierungsanträge",
      kind: "workflow",
      run: async (ctx) => {
        const deputies = await supabase.from("user_tenant_memberships")
          .select("user_id")
          .eq("tenant_id", ctx.tenantId)
          .eq("is_active", true)
          .eq("role", "abgeordneter")
          .neq("user_id", ctx.userId)
          .limit(1);
        if (deputies.error) return { ok: false, message: describeError(deputies.error) };
        if (!deputies.data?.[0]?.user_id) {
          return {
            ok: true,
            message: "Kein zweites aktives Abgeordnetenkonto im Büro; eigene Anträge beim Abgeordneten bleiben ungeprüft.",
          };
        }

        const day = (offset: number) => {
          const d = new Date(Date.now() + offset * 86400_000);
          return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        };
        const createLeave = async (fields: {
          type: "vacation" | "other";
          status: "pending" | "cancel_requested" | "approved";
          startOffset: number;
          endOffset: number;
        }) => {
          const created = await supabase.from("leave_requests").insert({
            user_id: ctx.userId,
            type: fields.type,
            status: fields.status,
            start_date: day(fields.startOffset),
            end_date: day(fields.endOffset),
          }).select("id").single();
          if (created.data?.id) ctx.trackRecord({ table: "leave_requests", id: created.data.id });
          return created;
        };

        const vacation = await createLeave({ type: "vacation", status: "pending", startOffset: 12, endOffset: 16 });
        if (vacation.error || !vacation.data) return { ok: false, message: describeError(vacation.error) };
        const cancellation = await createLeave({ type: "other", status: "cancel_requested", startOffset: 20, endOffset: 20 });
        if (cancellation.error || !cancellation.data) return { ok: false, message: describeError(cancellation.error) };
        const approved = await createLeave({ type: "vacation", status: "approved", startOffset: 30, endOffset: 34 });
        if (approved.error || !approved.data) return { ok: false, message: describeError(approved.error) };

        const queue = await supabase.rpc("get_deputy_dashboard_queue", { _tenant_id: ctx.tenantId });
        if (queue.error) return { ok: false, message: describeError(queue.error) };
        const rows = (queue.data ?? []) as Array<{ item_kind: string; item_id: string; title: string; detail: string | null; due_at: string | null }>;
        const byId = new Map(rows.map((row) => [row.item_id, row]));
        const vacationRow = byId.get(vacation.data.id);
        const cancellationRow = byId.get(cancellation.data.id);
        const checks = {
          vacationListed: vacationRow?.item_kind === "leave" && vacationRow.title.startsWith("Urlaubsantrag"),
          appointmentConsidered: !!vacationRow?.due_at,
          cancellationListed: cancellationRow?.item_kind === "leave"
            && cancellationRow.detail === "Stornierung beantragt",
          approvedHidden: !byId.get(approved.data.id),
          listedOnce: rows.filter((row) => row.item_id === vacation.data.id).length === 1,
        };
        const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        return {
          ok: failed.length === 0,
          message: failed.length === 0
            ? "Der eigene offene Urlaubsantrag und der Stornierungswunsch stehen mit ihrem Beginn in der Kachel; ein bereits genehmigter Antrag erscheint nicht."
            : `Fehlgeschlagen: ${failed.join(", ")}`,
          details: {
            ...checks,
            vacation: vacationRow ?? null,
            cancellation: cancellationRow ?? null,
            rows: rows.map((row) => `${row.item_kind}:${row.item_id}`),
          },
        };
      },
    },
    {
      id: "deputy-queue-nudges",
      label: "Beim Abgeordneten: Freigaben anstupsen, letzte Erinnerung und 24-Stunden-Sperre",
      kind: "workflow",
      run: async (ctx) => {
        const deputies = await supabase.from("user_tenant_memberships")
          .select("user_id")
          .eq("tenant_id", ctx.tenantId)
          .eq("is_active", true)
          .eq("role", "abgeordneter")
          .neq("user_id", ctx.userId)
          .limit(1);
        if (deputies.error) return { ok: false, message: describeError(deputies.error) };
        if (!deputies.data?.[0]?.user_id) {
          return {
            ok: true,
            message: "Kein zweites aktives Abgeordnetenkonto im Büro; das Anstupsen neuer Handlungspunkte bleibt ungeprüft.",
          };
        }

        const press = await supabase.from("press_releases").insert({
          tenant_id: ctx.tenantId,
          created_by: ctx.userId,
          title: `${SELFTEST_PREFIX} Anzustupsende Pressemitteilung (${ctx.runId})`,
          content: SELFTEST_MARKER,
          status: "pending_approval",
          submitted_at: new Date().toISOString(),
          submitted_by: ctx.userId,
        }).select("id").single();
        if (press.error || !press.data) return { ok: false, message: describeError(press.error) };
        ctx.trackRecord({ table: "press_releases", id: press.data.id });

        const first = await supabase.rpc("nudge_deputy_dashboard_item", {
          _tenant_id: ctx.tenantId, _item_kind: "press", _item_id: press.data.id,
          _note: "Selbsttest Erinnerung",
        });
        if (first.error) return { ok: false, message: describeError(first.error) };
        // Dieselbe Sperre gilt für jeden Mitarbeiter: ein zweiter Aufruf innerhalb
        // von 24 Stunden wird von der Datenbank abgewiesen.
        const second = await supabase.rpc("nudge_deputy_dashboard_item", {
          _tenant_id: ctx.tenantId, _item_kind: "press", _item_id: press.data.id,
          _note: "Zweite Erinnerung",
        });

        const queue = await supabase.rpc("get_deputy_dashboard_queue", { _tenant_id: ctx.tenantId });
        if (queue.error) return { ok: false, message: describeError(queue.error) };
        const rows = (queue.data ?? []) as Array<{
          item_kind: string;
          item_id: string;
          nudged_at: string | null;
          nudge_note: string | null;
          nudged_by_name: string | null;
          nudge_count: number;
        }>;
        const row = rows.find((entry) => entry.item_kind === "press" && entry.item_id === press.data.id);
        const checks = {
          nudgeReturned: typeof first.data === "string" && !!first.data,
          repeatBlocked: !!second.error && second.error.message.includes("24 Stunden"),
          reminderShown: !!row?.nudged_at,
          noteShown: row?.nudge_note === "Selbsttest Erinnerung",
          senderShown: !!row?.nudged_by_name,
          countedOnce: row?.nudge_count === 1,
        };
        const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        return {
          ok: failed.length === 0,
          message: failed.length === 0
            ? "Die Pressemitteilung lässt sich anstupsen; die Kachel zeigt die letzte Erinnerung mit Absender, und ein zweiter Aufruf innerhalb von 24 Stunden wird abgewiesen."
            : `Fehlgeschlagen: ${failed.join(", ")}`,
          details: { ...checks, row: row ?? null, secondError: second.error?.message ?? null },
        };
      },
    },
    {
      id: "deputy-queue-handovers",
      label: "Beim Abgeordneten: übergebene Vorgangsschritte und Gesprächsanfragen",
      kind: "workflow",
      run: async (ctx) => {
        const deputies = await supabase.from("user_tenant_memberships")
          .select("user_id")
          .eq("tenant_id", ctx.tenantId)
          .eq("is_active", true)
          .eq("role", "abgeordneter")
          .neq("user_id", ctx.userId)
          .limit(1);
        if (deputies.error) return { ok: false, message: describeError(deputies.error) };
        const deputyId = deputies.data?.[0]?.user_id;
        if (!deputyId) {
          return {
            ok: true,
            message: "Kein zweites aktives Abgeordnetenkonto im Büro; übergebene Vorgänge und Gesprächsanfragen bleiben ungeprüft.",
          };
        }

        const createCase = async (label: string, due: string) => {
          const created = await supabase.from("case_items").insert({
            tenant_id: ctx.tenantId,
            user_id: ctx.userId,
            subject: `${SELFTEST_PREFIX} ${label} (${ctx.runId})`,
            status: "in_klaerung",
            ball_owner: "office",
            next_action_label: "Brief freigeben",
            next_action_due_at: due,
            next_action_assignee_id: deputyId,
          }).select("id").single();
          if (created.data?.id) ctx.trackRecord({ table: "case_items", id: created.data.id });
          return created;
        };

        // Fälliger Schritt: liegt beim Abgeordneten.
        const caseItem = await createCase("Vorgang beim Abgeordneten", new Date(Date.now() + 86400_000).toISOString());
        if (caseItem.error || !caseItem.data) return { ok: false, message: describeError(caseItem.error) };
        // Wiedervorlage: Frist liegt in der Zukunft, der Vorgang erscheint noch nicht.
        const later = await createCase("Vorgang mit Wiedervorlage", new Date(Date.now() + 10 * 86400_000).toISOString());
        if (later.error || !later.data) return { ok: false, message: describeError(later.error) };

        const meetingRequest = await supabase.from("employee_meeting_requests").insert({
          tenant_id: ctx.tenantId,
          employee_id: ctx.userId,
          reason: `${SELFTEST_PREFIX} Gesprächswunsch (${ctx.runId})`,
          urgency: "medium",
        }).select("id").single();
        if (meetingRequest.error || !meetingRequest.data) return { ok: false, message: describeError(meetingRequest.error) };
        ctx.trackRecord({ table: "employee_meeting_requests", id: meetingRequest.data.id });

        const queue = await supabase.rpc("get_deputy_dashboard_queue", { _tenant_id: ctx.tenantId });
        if (queue.error) return { ok: false, message: describeError(queue.error) };
        const rows = (queue.data ?? []) as Array<{ item_kind: string; item_id: string; detail: string | null; due_at: string | null }>;
        const byId = new Map(rows.map((row) => [row.item_id, row]));
        const caseRow = byId.get(caseItem.data.id);
        const meetingRow = byId.get(meetingRequest.data.id);
        const checks = {
          caseListed: caseRow?.item_kind === "case_item",
          stepShown: caseRow?.detail === "Brief freigeben",
          dueShown: !!caseRow?.due_at,
          resubmissionHidden: !byId.get(later.data.id),
          meetingListed: meetingRow?.item_kind === "employee_meeting_request"
            && meetingRow.detail === "Wartet auf Terminabstimmung",
          listedOnce: rows.filter((row) => row.item_id === caseItem.data.id).length === 1,
        };
        const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        return {
          ok: failed.length === 0,
          message: failed.length === 0
            ? "Der eigene Vorgang mit übergebenem Schritt und die eigene Gesprächsanfrage stehen beim Abgeordneten; eine Wiedervorlage erscheint noch nicht."
            : `Fehlgeschlagen: ${failed.join(", ")}`,
          details: { ...checks, caseItem: caseRow ?? null, meetingRequest: meetingRow ?? null, rows: rows.map((row) => `${row.item_kind}:${row.item_id}`) },
        };
      },
    },
    {
      id: "outbox-hardening", label: "Outbox: Nachttrag, Doppelversand, Worker-Abbruch und Backoff", kind: "workflow",
      expects: [
        "missing_row_reconciled", "single_row_per_notification", "wrong_token_rejected",
        "retry_deferred", "retry_exhausted_as_failed", "deleted_decision_skipped",
      ],
      run: async (ctx) => {
        const response = await supabase.rpc("decision_outbox_hardening_selftest", { p_tenant: ctx.tenantId });
        if (response.error) return { ok: false, message: describeError(response.error) };
        const report = response.data && typeof response.data === "object" && !Array.isArray(response.data)
          ? response.data as { ok?: boolean; skipped?: string; checks?: Record<string, unknown> }
          : null;
        if (!report) return { ok: false, message: "Der Server-Selbsttest liefert kein Ergebnis." };
        if (report.skipped) return { ok: true, skipped: report.skipped, message: report.skipped, details: report.checks ?? {} };
        return {
          ok: report.ok === true,
          message: report.ok === true
            ? "Verlorene Outbox-Zeilen werden nachgetragen, je Meldung existiert genau eine Zeile, Meldungen gelöschter Entscheidungen werden übersprungen, falsche Versuchskennungen verbuchen nichts, Retries warten mit Backoff und der dritte Fehlversuch schließt endgültig."
            : "Die Outbox-Regeln haben den Selbsttest nicht bestanden.",
          details: report.checks ?? {},
        };
      },
    },
    {
      id: "vote-revision", label: "Rücknahme und Änderung von Voten samt Folgeaktionen", kind: "workflow",
      run: async (ctx) => {
        const response = await supabase.rpc("decision_vote_revision_selftest", { p_tenant: ctx.tenantId });
        if (response.error) return { ok: false, message: describeError(response.error) };
        const report = response.data && typeof response.data === "object" && !Array.isArray(response.data)
          ? response.data as { ok?: boolean; skipped?: string; checks?: Record<string, unknown> }
          : null;
        if (!report) return { ok: false, message: "Der Server-Selbsttest liefert kein Ergebnis." };
        if (report.skipped) return { ok: true, skipped: report.skipped, message: report.skipped, details: report.checks ?? {} };
        return {
          ok: report.ok === true,
          message: report.ok === true
            ? "Nach dem Beschluss und nach der Frist sind Rücknahme und Änderung gesperrt; hat ein Votum bereits Brief oder Termin ausgelöst, bleibt es bestehen und wird im jeweiligen Arbeitsbereich korrigiert. Ohne Folgeaktion nimmt die Rücknahme die Antwort und die Aufgaben-Stafette zurück."
            : "Die Grenzen für Rücknahme und Änderung von Voten haben den Selbsttest nicht bestanden.",
          details: report.checks ?? {},
        };
      },
    },
    {
      id: "phase-model", label: "Statusmodell: Abstimmung, Rückfragen, Beschluss, Umsetzung, Archiv", kind: "workflow",
      run: async (ctx) => {
        const response = await supabase.rpc("decision_phase_model_selftest", { p_tenant: ctx.tenantId });
        if (response.error) return { ok: false, message: describeError(response.error) };
        const report = response.data && typeof response.data === "object" && !Array.isArray(response.data)
          ? response.data as { ok?: boolean; skipped?: string; checks?: Record<string, unknown> }
          : null;
        if (!report) return { ok: false, message: "Der Server-Selbsttest liefert kein Ergebnis." };
        if (report.skipped) return { ok: true, skipped: report.skipped, message: report.skipped, details: report.checks ?? {} };
        return {
          ok: report.ok === true,
          message: report.ok === true
            ? "Die Phase folgt dem Zustand (Abstimmung, offene Rückfrage, Beschluss, Umsetzung, Archiv), offene Rückfragen blockieren den Beschluss, und nach dem Beschluss sind Voten und Inhalte eingefroren."
            : "Das Statusmodell hat den Selbsttest nicht bestanden.",
          details: report.checks ?? {},
        };
      },
    },
    {
      id: "security-boundaries", label: "Sicherheit: Mandantengrenzen, RLS, RPC- und Storage-Rechte", kind: "workflow",
      run: async (ctx) => {
        const response = await supabase.rpc("decision_security_boundaries_selftest", { p_tenant: ctx.tenantId });
        if (response.error) return { ok: false, message: describeError(response.error) };
        const report = response.data && typeof response.data === "object" && !Array.isArray(response.data)
          ? response.data as { ok?: boolean; skipped?: string; checks?: Record<string, unknown> }
          : null;
        if (!report) return { ok: false, message: "Der Server-Selbsttest liefert kein Ergebnis." };
        if (report.skipped) return { ok: true, skipped: report.skipped, message: report.skipped, details: report.checks ?? {} };
        return {
          ok: report.ok === true,
          message: report.ok === true
            ? "Zugriff auf Entscheidungen, Kommentare und Anhänge endet an der Mandantengrenze; Ersteller und Teilnehmende sind nicht fälschbar; anon hat keine Tabellen- oder RPC-Rechte, der Einladungslink bleibt tokenbasiert erreichbar."
            : "Die Mandanten- und Rechteprüfung hat den Selbsttest nicht bestanden.",
          details: report.checks ?? {},
        };
      },
    },
    {
      id: "notification-single-path", label: "Benachrichtigungen: ein E-Mail-Pfad je Ereignis", kind: "workflow",
      expects: [
        "request_notification_created", "invitation_email_created", "no_duplicate_request_email",
        "deadline_updated", "deadline_notification_created", "deadline_email_created",
      ],
      run: async (ctx) => {
        const response = await supabase.rpc("decision_notification_single_path_selftest", { p_tenant: ctx.tenantId });
        if (response.error) return { ok: false, message: describeError(response.error) };
        const report = response.data && typeof response.data === "object" && !Array.isArray(response.data)
          ? response.data as { ok?: boolean; skipped?: string; checks?: Record<string, unknown> }
          : null;
        if (!report) return { ok: false, message: "Der Server-Selbsttest liefert kein Ergebnis." };
        if (report.skipped) return { ok: true, skipped: report.skipped, message: report.skipped, details: report.checks ?? {} };
        return {
          ok: report.ok === true,
          message: report.ok === true
            ? "Eine Einladung erzeugt genau eine Einladungs-E-Mail und keine zusätzliche Meldungs-E-Mail; andere Entscheidungs-Meldungen gehen weiterhin über die zentrale Outbox."
            : "Die Meldungspfade haben den Selbsttest nicht bestanden.",
          details: report.checks ?? {},
        };
      },
    },
    {
      id: "edit-transaction", label: "Bearbeiten als Transaktion: Teilnehmerwechsel und Votenschutz", kind: "workflow",
      expects: [
        "voter_removal_blocked", "atomic_rollback", "title_changed", "vote_preserved",
        "single_removal_blocked", "delete_rolled_back",
      ],
      run: async (ctx) => {
        const response = await supabase.rpc("edit_decision_selftest", { p_tenant: ctx.tenantId });
        if (response.error) return { ok: false, message: describeError(response.error) };
        const report = response.data && typeof response.data === "object" && !Array.isArray(response.data)
          ? response.data as { ok?: boolean; skipped?: string; checks?: Record<string, unknown> }
          : null;
        if (!report) return { ok: false, message: "Der Server-Selbsttest liefert kein Ergebnis." };
        if (report.skipped) return { ok: true, skipped: report.skipped, message: report.skipped, details: report.checks ?? {} };
        return {
          ok: report.ok === true,
          message: report.ok === true
            ? "Kopfdaten und Teilnehmerliste ändern sich in einer Transaktion; bereits abgegebene Stimmen bleiben erhalten und blockieren das Entfernen, ein Fehler nach dem Schreiben rollt zurück."
            : "Die Bearbeitungsregeln haben den Selbsttest nicht bestanden.",
          details: report.checks ?? {},
        };
      },
    },
    {
      id: "typed-references", label: "Typisierte Verknüpfungen: Brief- und Terminbezug ohne Textmarker", kind: "workflow",
      run: async (ctx) => {
        const response = await supabase.rpc("decision_typed_references_selftest", { p_tenant: ctx.tenantId });
        if (response.error) return { ok: false, message: describeError(response.error) };
        const report = response.data && typeof response.data === "object" && !Array.isArray(response.data)
          ? response.data as { ok?: boolean; message?: string; skipped?: string; checks?: Record<string, unknown> }
          : null;
        if (!report) return { ok: false, message: "Der Server-Selbsttest liefert kein Ergebnis." };
        return {
          ok: report.ok === true,
          message: report.ok === true
            ? "Brief und Termin sind über typisierte Spalten mit der Entscheidung verknüpft; Mandantengrenzen und der Marker-Rückfall sind geprüft, alle Schreibzugriffe wurden zurückgerollt."
            : `Typisierte Verknüpfungen fehlgeschlagen: ${report.message ?? "unbekannter Grund"}`,
          details: report.checks ?? {},
        };
      },
    },
    {
      id: "nudge-open-decision", label: "Offene Entscheidung anmahnen: Eintrag, Meldung und 24-Stunden-Sperre", kind: "workflow",
      run: async (ctx) => {
        const response = await supabase.rpc("decision_nudge_selftest", { p_tenant: ctx.tenantId });
        if (response.error) return { ok: false, message: describeError(response.error) };
        const report = response.data && typeof response.data === "object" && !Array.isArray(response.data)
          ? response.data as { ok?: boolean; mode?: string; message?: string; checks?: Record<string, unknown> }
          : null;
        if (!report) return { ok: false, message: "Der Server-Selbsttest liefert kein Ergebnis." };
        const details = report.checks ?? {};
        if (report.mode === "role_denied") {
          return {
            ok: report.ok === true,
            message: "Diese Rolle darf nicht anmahnen; die Abweisung ist geprüft. Der Erfolgspfad bleibt offen.",
            details,
          };
        }
        if (report.mode === "no_deputy") {
          return {
            ok: report.ok === true,
            message: "Ohne zweites Abgeordnetenkonto im Büro ist nur die Abweisung prüfbar; der Erfolgspfad bleibt offen.",
            details,
          };
        }
        return {
          ok: report.ok === true,
          message: report.ok === true
            ? (details.notification_suppressed_by_settings === true
              ? "Der echte Anstups-RPC hat gespeichert und die zweite Mahnung innerhalb von 24 Stunden abgewiesen; die Meldung ist für diese Person abgeschaltet. Alle Schreibzugriffe wurden zurückgerollt."
              : "Der echte Anstups-RPC hat gespeichert, die Meldung im Mandanten der Entscheidung zugestellt und die zweite Mahnung innerhalb von 24 Stunden abgewiesen; alle Schreibzugriffe wurden zurückgerollt.")
            : `Anmahnen fehlgeschlagen: ${report.message ?? "unbekannter Grund"}`,
          details,
        };
      },
    },
  ],
};
