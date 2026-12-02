import { supabase } from "@/integrations/supabase/client";
import { ALLOWED_TRANSITIONS, canTransitionStatus, LETTER_STATUSES } from "@/components/letters/types";
import { letterReturnTarget, persistLetterTransition, returnLetterForRevision, uploadLetterAttachment } from "@/services/letterWorkflow";
import { buildTodayPriorities } from "@/components/my-work/todayPriorities";
import { LETTER_SEND_TASK_SOURCE, type PublicationItem } from "@/features/publishing/todaySteps";
import type { ApprovalDocument } from "@/features/approvals/register";
import type { TestScenario, TestStep } from "../types";
import { SELFTEST_MARKER, SELFTEST_PREFIX } from "../runner";
import { describeError, expectFields } from "../verify";

const tag = (run: string, label: string) => `${SELFTEST_PREFIX} ${label} (${run})`;
const transition = (from: string, to: string, label: string): TestStep => ({
  id: to, label, kind: "workflow",
  run: async ctx => {
    await persistLetterTransition(ctx.data.letterId as string, from, to, ctx.userId);
    return expectFields("letters", ctx.data.letterId as string, { status: to }, label);
  },
});

export const letterLifecycleScenario: TestScenario = {
  id: "letter-lifecycle",
  title: "Brief-Lifecycle (Entwurf → Prüfung → Freigabe → Archiv und Folgeaufgabe)",
  description: "Lädt eine echte Testdatei hoch und nutzt die Funktionen des Briefeditors für Statuswechsel und Archivierung. Prüft danach Dokument, PDF und Folgeaufgabe.",
  touches: ["letters", "letter_attachments", "letter_collaborators", "letter_comments", "documents", "tasks"], features: ["letters", "documents", "tasks", "redaktion"],
  checks: ["Datei hochladen und wieder herunterladen", "Prüfung und Freigabe über Anwendungsfunktionen", "Archivfunktion erzeugt PDF, Dokument und Folgeaufgabe", "Prüferzuordnung und Kommentar mit Textstelle werden gespeichert, erledigt markiert und wieder entfernt", "Brief, Pressemitteilung und Redaktionsbeitrag folgen im gemeinsamen Freigabe-Register denselben Schritten, Rängen und Zielen"],
  limitations: ["Kein E-Mail-Versand an einen Empfänger", "Prüfung und Freigabe erfolgen mit dem aktuellen Konto", "Die Bedienung des Briefeditors wird separat getestet"],
  writes: [
    { table: "letters", columns: ["title", "subject", "content", "content_html", "status", "created_by", "tenant_id", "recipient_name", "recipient_address", "letter_date", "expected_response_date", "submitted_for_review_at", "submitted_for_review_by", "approved_at", "approved_by", "sent_at", "sent_by", "sent_date", "workflow_locked", "archived_document_id", "revision_comment", "revision_requested_at", "revision_requested_by"] },
    { table: "letter_attachments", columns: ["letter_id", "file_name", "file_path", "file_type", "file_size", "uploaded_by"] },
    { table: "letter_collaborators", columns: ["letter_id", "user_id", "role", "assigned_by"] },
    { table: "letter_comments", columns: ["letter_id", "user_id", "content", "text_position", "text_length", "comment_type", "resolved"] },
  ],
  collectArtifacts: async ctx => {
    const id = ctx.data.letterId as string | undefined;
    if (!id || !ctx.data.archiveAttempted) return;
    const docs = await supabase.from("documents").select("id, file_path").eq("tenant_id", ctx.tenantId).eq("source_letter_id", id);
    if (docs.error) throw new Error(docs.error.message);
    for (const doc of docs.data ?? []) {
      ctx.trackRecord({ table: "documents", id: doc.id });
      if (doc.file_path) ctx.trackStorage({ bucket: "documents", path: doc.file_path });
    }
    const tasks = await supabase.from("tasks").select("id").eq("tenant_id", ctx.tenantId).eq("user_id", ctx.userId).ilike("title", `%${ctx.runId}%`);
    if (tasks.error) throw new Error(tasks.error.message);
    for (const task of tasks.data ?? []) ctx.trackRecord({ table: "tasks", id: task.id });
    // Auch Uploads vor einem fehlgeschlagenen Dokument-INSERT finden.
    const prefix = `letter_${tag(ctx.runId, "Brief").replace(/[^a-zA-Z0-9]/g, "_")}_`;
    // Die Archivfunktion legt unter <userId>/archived_letters/ ab.
    const folder = `${ctx.userId}/archived_letters`;
    const files = await supabase.storage.from("documents").list(folder, { search: prefix, limit: 100 });
    if (files.error) throw new Error(files.error.message);
    for (const file of files.data ?? []) {
      if (file.name.startsWith(prefix)) ctx.trackStorage({ bucket: "documents", path: `${folder}/${file.name}` });
    }
  },
  steps: [
    {
      id: "create-letter", label: "Briefentwurf mit Empfänger anlegen",
      run: async ctx => {
        const payload = { title: tag(ctx.runId, "Brief"), subject: tag(ctx.runId, "Betreff"),
          content: `${SELFTEST_MARKER} Testinhalt`, content_html: `<p>${SELFTEST_MARKER} Testinhalt</p>`,
          status: "draft", created_by: ctx.userId, tenant_id: ctx.tenantId,
          recipient_name: "Selbsttest Empfaenger", recipient_address: "Teststrasse 1\n76133 Karlsruhe", letter_date: new Date().toISOString().slice(0, 10) };
        const { data, error } = await supabase.from("letters").insert(payload).select("id").single();
        if (error || !data) return { ok: false, message: describeError(error) };
        ctx.data.letterId = data.id;
        ctx.trackRecord({ table: "letters", id: data.id });
        return expectFields("letters", data.id, payload, "Entwurf");
      },
    },
    {
      id: "invalid-transition", label: "Direkter Sprung vom Entwurf zu versendet ist verboten", kind: "logic",
      run: async () => {
        const known = LETTER_STATUSES as readonly string[];
        const unknown = [...new Set(Object.values(ALLOWED_TRANSITIONS).flat())].filter((target) => !known.includes(target));
        const ok = !canTransitionStatus("draft", "sent")
          && !canTransitionStatus("draft", "approved")
          && unknown.length === 0
          && ALLOWED_TRANSITIONS.sent.length === 0
          && ALLOWED_TRANSITIONS.archived.length === 0;
        return {
          ok,
          message: ok ? "Die Freigabekette enthält keine Abkürzung und nur bekannte Zustände." : "Die Freigabekette enthält eine unbekannte oder zu weite Kante.",
          details: ok ? undefined : { unknown },
        };
      },
    },
    {
      id: "db-invalid-transition", label: "Datenbank weist Entwurf → versendet ab", kind: "workflow",
      run: async ctx => {
        const { error } = await supabase.from("letters").update({ status: "sent" }).eq("id", ctx.data.letterId as string);
        return {
          ok: Boolean(error),
          message: error ? "Der Trigger hat den direkten Sprung abgewiesen." : "Die Datenbank hat den direkten Sprung zugelassen.",
          details: error ? { code: error.code, message: error.message } : { status: "sent" },
        };
      },
    },
    {
      id: "attachment", label: "Echte Anlage hochladen und Inhalt zurücklesen", kind: "workflow",
      run: async ctx => {
        const content = `${SELFTEST_MARKER} Anlage ${ctx.runId}`;
        const file = new File([content], "selbsttest.txt", { type: "text/plain" });
        const attachment = await uploadLetterAttachment(file, ctx.data.letterId as string, ctx.userId,
          path => ctx.trackStorage({ bucket: "documents", path }));
        ctx.trackRecord({ table: "letter_attachments", id: attachment.id });
        if (!attachment.file_path) return { ok: false, message: "Gespeicherter Dateipfad fehlt." };
        const download = await supabase.storage.from("documents").download(attachment.file_path);
        if (download.error || !download.data) return { ok: false, message: download.error?.message ?? "Anlage nicht lesbar." };
        const actual = await download.data.text();
        return { ok: actual === content, message: actual === content ? "Anlageninhalt unverändert." : "Anlageninhalt weicht ab.", details: { expected: content, actual } };
      },
    },
    transition("draft", "review", "Zur Kollegenprüfung einreichen"),
    {
      id: "return-targets", label: "Rückgabeziele folgen dem Freigabemodell", kind: "logic",
      run: async () => {
        let draftRejected = false;
        try { letterReturnTarget("draft"); } catch { draftRejected = true; }
        const ok = letterReturnTarget("review") === "draft"
          && letterReturnTarget("pending_approval") === "revision_requested"
          && draftRejected;
        return {
          ok,
          message: ok
            ? "Rückgabe bildet Prüfung auf Entwurf und Freigabe auf Überarbeitung ab."
            : "Die Rückgabeziele weichen vom Freigabemodell ab.",
        };
      },
    },
    {
      id: "today-priorities", label: "Heute zuerst: Freigabe, Versand und Überarbeitung von Briefen und Pressemitteilungen", kind: "logic",
      run: async () => {
        const now = new Date("2026-11-26T10:00:00+01:00");
        const letterId = "11111111-1111-1111-1111-111111111111";
        const context = { userId: "me", tenantId: "office", now, snoozes: {}, canDecideApprovals: true };
        const doc = (kind: PublicationItem["kind"], id: string, fields: Partial<PublicationItem> = {}): PublicationItem =>
          ({ id, kind, title: `Titel ${id}`, status: "draft", created_by: "kollegin", ...fields });
        const vote = { id: "vote", title: "Brief freigeben", description: "Der Brief wartet auf Freigabe.", letter_id: letterId,
          isCreator: false, isParticipant: true, hasResponded: false, status: "active", response_deadline: null, created_by: "chef" };
        const fails: string[] = [];

        const approval = buildTodayPriorities({ publications: [doc("press", "freigabe", { status: "pending_approval" })] }, context);
        if (approval.length !== 1 || approval[0].type !== "Freigabe" || approval[0].rank !== 5) {
          fails.push("Pressefreigabe fehlt oder ist falsch einsortiert");
        }
        const approvalTarget = approval[0]?.target;
        if (approvalTarget?.kind !== "link" || approvalTarget.href !== "/documents?tab=press&press=freigabe") {
          fails.push("Pressefreigabe führt nicht zur Pressemitteilung");
        }
        if (buildTodayPriorities({ publications: [doc("press", "freigabe", { status: "pending_approval" })] },
          { ...context, canDecideApprovals: false }).length) {
          fails.push("Pressefreigabe erscheint ohne Entscheidungsrecht");
        }

        const revision = buildTodayPriorities({ publications: [doc("press", "rueckgabe", { status: "revision_requested", created_by: "me" })] }, context);
        if (revision.length !== 1 || revision[0].type !== "Überarbeitung" || revision[0].due) {
          fails.push("Presserückgabe fehlt oder erfindet eine Frist");
        }

        const voted = buildTodayPriorities({
          publications: [doc("letter", letterId, { status: "pending_approval" })],
          decisions: [vote],
        }, context);
        const votedTarget = voted[0]?.target;
        if (voted.length !== 1 || voted[0].id !== "decision:vote" || voted[0].type !== "Freigabe"
          || voted[0].rank !== 5 || voted[0].title !== `Titel ${letterId}`
          || voted[0].reason !== "Offene Freigabe · ohne geplanten Termin"
          || votedTarget?.kind !== "link" || votedTarget.href !== "/decisions?highlight=vote") {
          fails.push("Brief-Freigabe führt nicht als Freigabe zum Abstimmen");
        }

        const assigned = buildTodayPriorities({
          publications: [doc("letter", letterId, { status: "pending_approval", submitted_to_user: "me" })],
        }, context);
        const assignedTarget = assigned[0]?.target;
        if (assigned.length !== 1 || assignedTarget?.kind !== "link" || assignedTarget.href !== `/letters/${letterId}`) {
          fails.push("Zugewiesene Brief-Freigabe führt nicht zum Brief");
        }

        const publish = buildTodayPriorities({
          publications: [doc("press", "veroeffentlichen", { status: "approved", created_by: "me" })],
        }, context);
        const publishTarget = publish[0]?.target;
        if (publish.length !== 1 || publish[0].type !== "Veröffentlichung" || publish[0].rank !== 4
          || publish[0].reason !== "Freigegeben · Veröffentlichung ausstehend"
          || publishTarget?.kind !== "link" || publishTarget.href !== "/documents?tab=press&press=veroeffentlichen") {
          fails.push("Freigegebene Pressemitteilung erscheint nicht als Veröffentlichung");
        }

        if (buildTodayPriorities({ publications: [doc("letter", letterId, { status: "pending_approval" })] }, context).length) {
          fails.push("Brief-Freigabe erscheint ohne Zuweisung");
        }

        const dispatch = buildTodayPriorities({
          publications: [doc("letter", letterId, { status: "approved", created_by: "me" })],
        }, context);
        const dispatchTarget = dispatch[0]?.target;
        if (dispatch.length !== 1 || dispatch[0].type !== "Versand" || dispatch[0].rank !== 4 || dispatch[0].due
          || dispatch[0].reason !== "Freigegeben · Versand ausstehend"
          || dispatchTarget?.kind !== "link" || dispatchTarget.href !== `/letters/${letterId}`) {
          fails.push("Freigegebener Brief erscheint nicht als Versand bei der anlegenden Person");
        }
        if (buildTodayPriorities({ publications: [doc("letter", letterId, { status: "approved", created_by: "kollegin" })] }, context).length) {
          fails.push("Versand erscheint bei einem fremden Brief");
        }
        if (buildTodayPriorities({ publications: [doc("letter", letterId, { status: "approved", created_by: "me", sent_at: "2026-11-25T09:00:00+01:00" })] }, context).length) {
          fails.push("Bereits versendeter Brief erscheint weiter als Versand");
        }
        const sendTask = {
          id: "send-task", title: "Brief versenden", status: "todo", priority: "medium",
          tenant_id: "office", user_id: "me", assigned_to: "me", task_assignees: [],
          source_type: LETTER_SEND_TASK_SOURCE, source_id: letterId, created_at: "2026-11-26T09:00:00+01:00",
        };
        const withSendTask = buildTodayPriorities({
          publications: [doc("letter", letterId, { status: "approved", created_by: "me" })],
          tasks: [sendTask as never],
        }, context);
        if (withSendTask.some(entry => entry.id === `letter:${letterId}`)) {
          fails.push("Versandschritt erscheint doppelt neben offener Versandaufgabe");
        }

        // Abwesenheitsvertretung: Der abwesende Verantwortliche bekommt keinen
        // Eintrag; genau die eingetragene Vertretung übernimmt, ohne neue Frist.
        const coveredLetter = doc("letter", letterId, {
          status: "approved", created_by: "me",
          dispatch_owner_absent: true, dispatch_cover_user_ids: ["vertretung"],
        });
        if (buildTodayPriorities({ publications: [coveredLetter] }, context).length) {
          fails.push("Versand erscheint trotz Abwesenheit bei der anlegenden Person");
        }
        const coveredDispatch = buildTodayPriorities({ publications: [coveredLetter] }, { ...context, userId: "vertretung" });
        if (coveredDispatch.length !== 1 || coveredDispatch[0].type !== "Versand"
          || coveredDispatch[0].reason !== "Freigegeben · Versand ausstehend · Vertretung" || coveredDispatch[0].due) {
          fails.push("Versand geht nicht als genau ein Eintrag an die Vertretung");
        }
        const noStandIn = { ...coveredLetter, dispatch_cover_user_ids: [] };
        if (buildTodayPriorities({ publications: [noStandIn] }, { ...context, userId: "vertretung" }).length) {
          fails.push("Versand ohne eingetragene Vertretung erscheint trotzdem");
        }

        const coveredApprovalLetter = doc("letter", letterId, {
          status: "pending_approval", submitted_to_user: "chef",
          approval_owner_absent: true, approval_cover_user_ids: ["vertretung"],
        });
        if (buildTodayPriorities({ publications: [coveredApprovalLetter] }, { ...context, userId: "chef" }).length) {
          fails.push("Freigabe erscheint trotz Abwesenheit bei der prüfenden Person");
        }
        if (buildTodayPriorities({ publications: [coveredApprovalLetter] },
          { ...context, userId: "vertretung", canDecideApprovals: false }).length) {
          fails.push("Freigabe geht an eine Vertretung ohne Freigaberecht");
        }
        const coveredApproval = buildTodayPriorities({ publications: [coveredApprovalLetter] }, { ...context, userId: "vertretung" });
        if (coveredApproval.length !== 1 || coveredApproval[0].type !== "Freigabe"
          || coveredApproval[0].reason !== "Offene Freigabe · ohne geplanten Termin · Vertretung" || coveredApproval[0].due) {
          fails.push("Freigabe geht nicht als genau ein Eintrag an die freigabeberechtigte Vertretung");
        }

        return fails.length ? { ok: false, message: fails.join(" · ") }
          : { ok: true, message: "Freigabe, Versand, Überarbeitung, Rang und Ziele stimmen für Briefe und Pressemitteilungen." };
      },
    },
    {
      id: "approval-register", kind: "logic",
      label: "Gemeinsames Freigabe-Register: Brief, Pressemitteilung und Redaktionsbeitrag folgen denselben Schritten",
      run: async () => {
        const now = new Date("2026-11-26T10:00:00+01:00");
        const context = { userId: "me", tenantId: "office", now, snoozes: {}, profileId: "me", canDecideApprovals: true };
        const document = (id: string, kind: ApprovalDocument["kind"], fields: Partial<ApprovalDocument> = {}): ApprovalDocument => ({
          id, kind, title: id, owner_id: "me", ...fields,
        });
        const failing: string[] = [];

        const revisions = buildTodayPriorities({ approvals: [
          document("brief", "letter", { status: "revision_requested" }),
          document("presse", "press", { status: "revision_requested" }),
          document("beitrag", "editorial", { workflow_status: "draft", approval_state: "rejected" }),
        ] }, context);
        if (revisions.length !== 3 || revisions.some(entry => entry.type !== "Überarbeitung" || entry.rank !== 4 || entry.due)) {
          failing.push("Rückgaben erscheinen nicht für alle drei Dokumentarten als ein ranggleicher Schritt ohne erfundene Frist");
        }
        if (revisions.find(entry => entry.id === "letter:brief")?.target.kind !== "link"
          || revisions.find(entry => entry.id === "press:presse")?.target.kind !== "link"
          || revisions.find(entry => entry.id === "editorial:beitrag")?.target.kind !== "link") {
          failing.push("Registereinträge führen nicht auf ihr Dokument");
        }

        const approvals = buildTodayPriorities({ approvals: [
          document("brief", "letter", { status: "pending_approval", submitted_to_user: "me" }),
          document("presse", "press", { status: "pending_approval" }),
          document("beitrag", "editorial", { workflow_status: "approval", approval_state: "pending_approval" }),
        ] }, context);
        if (approvals.length !== 3 || approvals.some(entry => entry.type !== "Freigabe" || entry.rank !== 5 || entry.due)) {
          failing.push("Offene Freigaben erscheinen nicht für alle drei Dokumentarten als ein ranggleicher Schritt ohne erfundene Frist");
        }
        if (buildTodayPriorities({ approvals: [
          document("brief", "letter", { status: "pending_approval", submitted_to_user: "me" }),
        ] }, { ...context, canDecideApprovals: false }).length) {
          failing.push("Freigabe erscheint ohne Freigaberecht");
        }
        if (buildTodayPriorities({ approvals: [
          document("brief", "letter", { status: "pending_approval", submitted_to_user: "me", has_open_approval_decision: true }),
        ] }, context).length) {
          failing.push("Brief-Freigabe erscheint doppelt neben ihrer offenen Entscheidung");
        }

        const dispatch = buildTodayPriorities({ approvals: [
          document("brief", "letter", { status: "approved" }),
          document("presse", "press", { status: "approved" }),
        ] }, context);
        if (dispatch.length !== 2
          || dispatch.find(entry => entry.id === "letter:brief")?.type !== "Versand"
          || dispatch.find(entry => entry.id === "press:presse")?.type !== "Veröffentlichung") {
          failing.push("Freigegebene Dokumente warten nicht auf ihren Versand- bzw. Veröffentlichungsschritt");
        }

        const coveredLetter = document("vertretung", "letter", {
          status: "approved", dispatch_owner_absent: true, dispatch_cover_user_ids: ["vertretung"],
        });
        if (buildTodayPriorities({ approvals: [coveredLetter] }, context).length) {
          failing.push("Versand bleibt bei der abwesenden Person");
        }
        const covered = buildTodayPriorities({ approvals: [coveredLetter] }, { ...context, userId: "vertretung" });
        if (covered.length !== 1 || covered[0].type !== "Versand"
          || covered[0].reason !== "Freigegeben · Versand ausstehend · Vertretung") {
          failing.push("Versand geht nicht als genau ein Eintrag an die Vertretung");
        }

        return failing.length ? { ok: false, message: failing.join(" · ") }
          : { ok: true, message: "Rückgabe, Freigabe, Versand und Veröffentlichung folgen für alle drei Dokumentarten demselben Register." };
      },
    },
    {
      id: "assign-reviewer", label: "Aktuelles Konto als Prüfer zuweisen", kind: "workflow",
      run: async ctx => {
        const { data, error } = await supabase
          .from("letter_collaborators")
          .insert({ letter_id: ctx.data.letterId as string, user_id: ctx.userId, assigned_by: ctx.userId, role: "reviewer" })
          .select("id")
          .single();
        if (error || !data) return { ok: false, message: describeError(error) };
        ctx.trackRecord({ table: "letter_collaborators", id: data.id });
        return expectFields("letter_collaborators", data.id, { user_id: ctx.userId, role: "reviewer" }, "Prüferzuordnung");
      },
    },
    {
      id: "comment-on-passage", label: "Kommentar mit Textstelle anlegen und als erledigt markieren", kind: "workflow",
      run: async ctx => {
        const letterId = ctx.data.letterId as string;
        const comment = await supabase.from("letter_comments")
          .insert({
            letter_id: letterId, user_id: ctx.userId, content: `${SELFTEST_MARKER} Bitte Absatz 2 kürzen.`,
            text_position: 120, text_length: 18, comment_type: "suggestion",
          })
          .select("id,text_position,text_length,comment_type")
          .single();
        if (comment.error || !comment.data) return { ok: false, message: describeError(comment.error) };
        ctx.trackRecord({ table: "letter_comments", id: comment.data.id });

        const resolved = await supabase.from("letter_comments")
          .update({ resolved: true }).eq("id", comment.data.id)
          .select("resolved,content").single();
        if (resolved.error || !resolved.data) return { ok: false, message: describeError(resolved.error) };
        const removed = await supabase.from("letter_comments")
          .delete().eq("id", comment.data.id).select("id");
        const after = await supabase.from("letter_comments").select("id").eq("letter_id", letterId);
        const checks = {
          storedAtPassage: comment.data.text_position === 120 && comment.data.text_length === 18
            && comment.data.comment_type === "suggestion",
          resolved: resolved.data.resolved === true && resolved.data.content.includes("Absatz 2"),
          removed: !removed.error && removed.data?.length === 1 && !after.error && (after.data ?? []).length === 0,
        };
        const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        return {
          ok: failed.length === 0,
          message: failed.length === 0
            ? "Der Kommentar hängt an der Textstelle, ist erledigt markierbar und wieder entfernbar."
            : `Fehlgeschlagen: ${failed.join(", ")}`,
          details: checks,
        };
      },
    },
    {
      id: "return-with-reason", label: "Brief mit Begründung aus der Prüfung zurückgeben", kind: "workflow",
      run: async ctx => {
        const reason = `${SELFTEST_MARKER} Bitte Absatz 2 kürzen.`;
        const result = await returnLetterForRevision({ letterId: ctx.data.letterId as string, from: "review", userId: ctx.userId, reason });
        return expectFields("letters", ctx.data.letterId as string, {
          status: result.target, revision_comment: reason, revision_requested_by: ctx.userId,
        }, "Rückgabe mit Begründung");
      },
    },
    {
      id: "resubmit-after-return", label: "Nach der Rückgabe erneut zur Prüfung einreichen", kind: "workflow",
      run: async ctx => {
        await persistLetterTransition(ctx.data.letterId as string, "draft", "review", ctx.userId);
        return expectFields("letters", ctx.data.letterId as string, { status: "review" }, "Erneute Einreichung");
      },
    },
    transition("review", "pending_approval", "Nach Prüfung zur Freigabe einreichen"),
    {
      id: "approve-by-rpc", label: "Zustimmung schaltet den Brief frei: eine Versandaufgabe, Freigabe-RPC bleibt idempotent", kind: "workflow",
      run: async ctx => {
        const letterId = ctx.data.letterId as string;
        const { createLetterApprovalDecision } = await import("@/utils/letterWorkflowActions");
        const decisionId = await createLetterApprovalDecision(
          letterId, `${SELFTEST_MARKER} Freigabe`, ctx.userId, ctx.userId, ctx.tenantId, { subject: "Selbsttest" },
        );
        if (!decisionId) return { ok: false, message: "Freigabe-Entscheidung konnte nicht angelegt werden." };
        ctx.trackRecord({ table: "task_decisions", id: decisionId });

        const participant = await supabase.from("task_decision_participants")
          .select("id").eq("decision_id", decisionId).eq("user_id", ctx.userId).maybeSingle();
        if (participant.error || !participant.data) {
          return { ok: false, message: participant.error?.message ?? "Freigabe-Teilnahme fehlt." };
        }
        const response = await supabase.from("task_decision_responses")
          .insert({ decision_id: decisionId, participant_id: participant.data.id, response_type: "approve" })
          .select("id").single();
        if (response.error || !response.data) {
          return { ok: false, message: response.error?.message ?? "Zustimmung konnte nicht gespeichert werden." };
        }

        // Die Folge entsteht im Datenbank-Trigger am Antwortvotum; der RPC ist nur
        // der wiederholbare Weg dazu. Der Status muss deshalb schon vor dem RPC
        // stehen, und der RPC darf keine zweite Aufgabe anlegen.
        const afterVote = await supabase.from("letters").select("status").eq("id", letterId).maybeSingle();
        const approvedByVote = !afterVote.error && afterVote.data?.status === "approved";

        const call = (supabase.rpc as unknown as (
          fn: string,
          args?: Record<string, unknown>,
        ) => Promise<{ data: unknown; error: { message?: string } | null }>).bind(supabase);
        const first = await call("record_letter_approval", { _decision_id: decisionId });
        if (first.error) return { ok: false, message: first.error.message ?? "Freigabe-RPC fehlgeschlagen." };
        const second = await call("record_letter_approval", { _decision_id: decisionId });
        if (second.error) return { ok: false, message: second.error.message ?? "Wiederholte Freigabe fehlgeschlagen." };

        const firstReport = first.data as { task_id?: string | null; already_approved?: boolean; status?: string } | null;
        const secondReport = second.data as { task_id?: string | null; already_approved?: boolean; status?: string } | null;
        if (!firstReport?.task_id || !secondReport?.task_id) {
          return { ok: false, message: "Freigabe-RPC hat keine Versandaufgabe geliefert.", details: { first: firstReport, second: secondReport } };
        }
        ctx.trackRecord({ table: "tasks", id: firstReport.task_id });

        const tasks = await supabase.from("tasks")
          .select("id, source_type, source_id")
          .eq("source_type", "letter_send").eq("source_id", letterId);
        const checks = {
          approvedByVote,
          firstRepeatIdempotent: firstReport.already_approved === true,
          secondIdempotent: secondReport.already_approved === true && secondReport.task_id === firstReport.task_id,
          singleTask: !tasks.error && tasks.data?.length === 1,
          taskLinked: tasks.data?.[0]?.source_type === "letter_send" && tasks.data?.[0]?.source_id === letterId,
        };
        const letter = await expectFields("letters", letterId, { status: "approved" }, "Freigabe");
        if (!letter.ok) return letter;
        return {
          ok: Object.values(checks).every(Boolean),
          message: Object.values(checks).every(Boolean)
            ? "Die Zustimmung setzt den Brief über den Antwort-Trigger auf freigegeben, legt genau eine verknüpfte Versandaufgabe an und bleibt bei Wiederholung ohne zweite Aufgabe."
            : "Freigabe-RPC, Versandaufgabe oder Wiederholung weichen von der erwarteten Wirkung ab.",
          details: checks,
        };
      },
    },
    {
      id: "archive", label: "Versandstatus, Archiv-PDF und Folgeaufgabe über Anwendungsfunktion", kind: "workflow",
      run: async ctx => {
        ctx.data.archiveAttempted = true;
        const letterId = ctx.data.letterId as string;
        // Gepflegte Antwortfrist: Sie muss die Wiedervorlage bestimmen, nicht die
        // Vorlagenfrist oder die 21-Tage-Vorgabe.
        const expectedResponseDate = new Date(Date.now() + 9 * 86_400_000).toISOString().slice(0, 10);
        const preset = await supabase.from("letters")
          .update({ expected_response_date: expectedResponseDate }).eq("id", letterId);
        if (preset.error) return { ok: false, message: describeError(preset.error) };
        ctx.data.expectedResponseDate = expectedResponseDate;
        const result = await persistLetterTransition(letterId, "approved", "sent", ctx.userId);
        if (result.archive?.documentId) ctx.trackRecord({ table: "documents", id: result.archive.documentId });
        if (result.archive?.followUpTaskId) ctx.trackRecord({ table: "tasks", id: result.archive.followUpTaskId });
        ctx.data.documentId = result.archive?.documentId;
        ctx.data.followUpTaskId = result.archive?.followUpTaskId;
        if (!result.archive?.documentId || !result.archive.followUpTaskId) return { ok: false, message: "Archivdokument oder Folgeaufgabe fehlt.", details: result.archive };
        return expectFields("letters", ctx.data.letterId as string, { status: "sent", workflow_locked: true, archived_document_id: result.archive.documentId, sent_by: ctx.userId }, "Archivierung");
      },
    },
    {
      id: "verify-archive", label: "Archivdatei und Folgeaufgabe sind tatsächlich vorhanden",
      run: async ctx => {
        const doc = await supabase.from("documents").select("file_path, source_letter_id, tenant_id").eq("id", ctx.data.documentId as string).single();
        if (doc.error || !doc.data?.file_path) return { ok: false, message: describeError(doc.error) };
        ctx.trackStorage({ bucket: "documents", path: doc.data.file_path });
        const download = await supabase.storage.from("documents").download(doc.data.file_path);
        if (download.error || !download.data) return { ok: false, message: download.error?.message ?? "Archiv-PDF fehlt." };
        const signature = new TextDecoder().decode((await download.data.arrayBuffer()).slice(0, 5));
        if (signature !== "%PDF-") return { ok: false, message: "Archivdatei ist kein PDF." };
        const task = await expectFields("tasks", ctx.data.followUpTaskId as string, { tenant_id: ctx.tenantId, user_id: ctx.userId, status: "todo" }, "Folgeaufgabe");
        if (!task.ok) return task;
        const followUp = await supabase.from("tasks").select("due_date")
          .eq("id", ctx.data.followUpTaskId as string).single();
        if (followUp.error || !followUp.data?.due_date) {
          return { ok: false, message: followUp.error?.message ?? "Frist der Folgeaufgabe fehlt." };
        }
        const dueDay = String(followUp.data.due_date).slice(0, 10);
        if (dueDay !== ctx.data.expectedResponseDate) {
          return {
            ok: false,
            message: `Die Folgeaufgabe nutzt nicht die gepflegte Antwortfrist (${dueDay} statt ${String(ctx.data.expectedResponseDate)}).`,
            details: { dueDay, expectedResponseDate: ctx.data.expectedResponseDate },
          };
        }
        return expectFields("documents", ctx.data.documentId as string, { tenant_id: ctx.tenantId, source_letter_id: ctx.data.letterId }, "Archivdokument");
      },
    },
  ],
};
