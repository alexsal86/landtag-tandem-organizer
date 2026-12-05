import { formatDictatedText, parseSpeechInput } from '@/lib/speechCommandUtils';
import { getLoginDestination } from "@/router/loginDestination";
import { buildQuickNoteHref } from "@/lib/appTargets";
import { buildDeepLinkPath } from "@/utils/notificationDeepLinks";
import { LEGACY_TAB_MAP, MY_WORK_TABS } from "@/components/my-work/myWorkTabs";
import type { Notification } from "@/hooks/useNotifications";
import { supabase } from "@/integrations/supabase/client";
import type { TestScenario } from "../types";
import { SELFTEST_MARKER, SELFTEST_PREFIX } from "../runner";
import { describeError, expectFields } from "../verify";
import type { QuickNote } from "@/features/quick-notes/types";
import { chainWrite, normalizeNoteWrites, releasedSuccessors, type NoteWrite } from "@/features/quick-notes/storage";
import { overlayWrites } from "@/features/quick-notes/overlay";
import { chainForWrite, classifyNoteWriteError, describeNoteWrite, failedChainRoots, formatWriteAge, isConfirmedWorkspaceLoss, isSessionError, summarizeNoteSync } from "@/features/quick-notes/syncStatus";
import { OUTBOX_STALLED_AFTER_MS, buildStalledOutboxTelemetry, buildSyncFailureTelemetry, syncAgeBucket } from "@/features/quick-notes/syncTelemetry";
import { LOCAL_DATA_DYNAMIC_KEY_SITES, LOCAL_DATA_RULES, LOCAL_DATA_STORES, classifyLocalDataKey, clearLocalSignOutMarker, countPendingDaySlips, localDataIdentity, localSignOutMarker, markLocalSignOut, matchesLocalDataPattern, matrixCryptoStoreNames, matrixRecoveryConfirmationKey, matrixRecoveryKeyBackupState, planLocalDataPurge, planSignOutWarning, recoveryPassphraseError, storedLocalDataCleanupTargets } from "@/features/privacy/localData";
import { flushLocalChanges, registerLocalFlush } from "@/features/privacy/localSync";
import { readRecoveryBackupFacts, verifyRecoveryBackup } from "@/features/privacy/matrixBackupVerification";
import { buildSignOutCleanupReport, cleanupNeedsAttention, describeCleanupNotice, describeCleanupRemainder, retrySignOutCleanupReport } from "@/features/privacy/signOutCleanupReport";
import { createHandshake, foreignSignOutDecision, prepareForeignSignOut, prunePeers, runSignOutAnnouncement, shouldAdoptSignOut, shouldReleaseLocalWritesAfterSignOut, signOutMessage, signOutResultAction, signOutResultMessage, type SignOutMessage } from "@/features/privacy/signOutCoordination";
import { LocalWritesLockedError, assertLocalWritesAllowed, localWritesAllowed, lockLocalWrites, unlockLocalWrites } from "@/features/privacy/localWriteLock";
import { planSessionEndCleanup, runSessionEndCleanup } from "@/features/privacy/sessionEndCleanup";
import { runSessionMemoryReset } from "@/features/privacy/sessionMemoryReset";
import { assertSyncWriteAllowed, syncWriteAllowed, SyncSessionEndedError } from "@/features/privacy/syncSessionState";
import {
  hasForcedSignOutLoss,
  planForcedSignOutDisposition,
  type ForcedSignOutPending,
} from "@/features/privacy/forcedSignOutPolicy";
import { isCurrentSessionRow, planSessionRemoval, planSessionTracking, readDeviceId, sessionIdFromAccessToken } from "@/features/privacy/sessionIdentity";
import { removeSessionRowAfterSignOut } from "@/features/privacy/sessionRowRemoval";
import { activeCleanupSession, captureCleanupLease, noActiveSessionLease, resetActiveCleanupSession, setActiveCleanupSession } from "@/features/privacy/cleanupSessionBinding";
import { revokeMatrixServerSessionForSignOut } from "@/features/privacy/matrixServerRevocation";
import { assessSignOutRisk, performSignOut, prepareSignOut, verifyLocalCleanup } from "@/features/privacy/signOutSequence";
import { PENDING_CLEANUP_STORAGE_KEY, enqueuePendingCleanup, listPendingCleanups, planPendingCleanups, removePendingCleanup, runPendingCleanupQueue } from "@/features/privacy/pendingCleanup";
import { SIGN_OUT_RECHECK_NOTE, signOutRiskIncreased, signOutRiskOf } from "@/features/privacy/signOutRecheck";
import { QUICK_NOTE_LIMITS, QUICK_NOTE_QUOTAS, QUICK_NOTE_RETENTION, newNoteEmptyError, noteLengthError, planVersionRetention } from "@/features/quick-notes/limits";
import { NOTE_PAGE_SIZE, appendNotePage, noteCursorOf, parseNoteCursor } from "@/features/quick-notes/pagination";
import { NOTE_ARCHIVE_PAGE_SIZE, normalizeNoteArchiveQuery, parseNoteArchiveCursor } from "@/features/quick-notes/archive";
import { mergeLocalSearchResults, noteMatchesSearch, noteSearchSnippet, noteSnippetFor, parseNoteSearchCursor, searchSnippetSegments } from "@/features/quick-notes/search";
import { DRAFT_MAX_AGE_MS, SNAPSHOT_MAX_AGE_MS, createSnapshot, draftStorageKey, isRetentionExpired, parseDraft, parseSnapshot, planEditDraftRemoval, planLocalPurge } from "@/features/quick-notes/localRetention";

export const quickNoteLifecycleScenario: TestScenario = {
  id: "quick-note-lifecycle",
  title: "Notizen-Lifecycle (Anlegen → Priorität → Anheften → Aufgabe → Archiv)",
  description: "Legt eine Notiz mit Priorität, Farbe und Schlagworten an, heftet sie an, macht daraus eine Aufgabe und archiviert sie. Jeder Schritt liest seine Felder zurück.",
  touches: ["quick_notes", "tasks", "task_decisions", "task_decision_participants"],
  features: ["quick-notes", "tasks"],
  writes: [
    { table: "quick_notes", columns: ["title", "content", "user_id", "tenant_id", "priority_level", "color", "category", "tags", "is_pinned", "task_id", "is_archived", "archived_at"] },
    { table: "tasks", columns: ["title", "description", "user_id", "tenant_id", "status", "priority"] },
  ],
  links: () => [{ label: "Notizen öffnen", href: "/notes" }],
  steps: [
    {
      id: "login-destination", label: "Anmeldung: interne Rücksprungziele prüfen", kind: "logic",
      run: async () => {
        const internal = "/notes?filter=offen#notiz";
        const blocked = ["https://example.org", "//example.org", "/%2Fexample.org", "/auth", "/%61uth", "/a/..//example.org"];
        const ok = getLoginDestination(internal) === internal
          && getLoginDestination(null) === "/"
          && blocked.every((target) => getLoginDestination(target) === "/");
        return { ok, message: ok ? "Interner Deep Link erhalten und fremde Ziele verworfen." : "Rücksprungziel falsch ausgewertet." };
      },
    },
    {
      id: "dictation-commands", label: "Notizen: Diktatbefehle und Rechtszitate erkennen", kind: "logic",
      run: async () => {
        const commands = [
          ["Letzten Satz markieren", "select-last-sentence"],
          ["Ans Ende springen", "go-to-end"],
          ["Notiz speichern", "save-note"],
          ["Checkliste starten", "insert-checklist"],
          ["Auswahl als Aufgabe übernehmen", "draft-task-from-selection"],
        ];
        const missed = commands.filter(([phrase, type]) => parseSpeechInput(phrase).command?.type !== type);
        const citation = formatDictatedText("nach paragraf 3 absatz zwei");
        const quote = formatDictatedText("anführungszeichen unten ja anführungszeichen oben");
        const ok = missed.length === 0 && citation === "Nach § 3 Abs. 2" && quote === "„Ja“";
        return { ok, message: ok ? "Diktatbefehle, Rechtszitat und Anführungszeichen erkannt." : "Diktatphrase falsch verarbeitet.", details: { missed, citation, quote } };
      },
    },
    {
      id: "note-deep-links", label: "Notizen: Deep Links zeigen auf die eigene Notizseite", kind: "logic",
      run: async () => {
        const asNotification = (typeName: string) => ({
          id: "selftest-deep-link",
          notification_types: { name: typeName },
          data: { noteId: "note-1", note_id: "note-1" },
        }) as unknown as Notification;
        const paths = ["note_follow_up", "quick_note_shared", "topic_mention"].map((typeName) => buildDeepLinkPath(asNotification(typeName)));
        const expected = "/notes?highlight=note-1";
        const captureTabStays = MY_WORK_TABS.some((tab) => tab.value === "capture");
        const legacyTabMapsToCapture = LEGACY_TAB_MAP.notes === "capture";
        const ok = buildQuickNoteHref("note-1") === expected
          && buildQuickNoteHref() === "/notes"
          && paths.every((path) => path === expected)
          && captureTabStays
          && legacyTabMapsToCapture;
        return {
          ok,
          message: ok
            ? "Benachrichtigungen verlinken auf /notes; der Quick-Notes-Reiter in Meine Arbeit bleibt erreichbar."
            : "Notiz-Deep-Link oder Quick-Notes-Einstieg weicht von /notes ab.",
          details: { paths, expected, captureTabStays, legacyTabMapsToCapture },
        };
      },
    },
    {
      id: "offline-metadata", label: "Notizen: Metadaten offline vormerken, Status sauber trennen", kind: "logic",
      run: async () => {
        const createdAt = "2026-11-28T10:00:00.000Z";
        const scope = { userId: "u1", tenantId: "t1" };
        const note = {
          id: "n1", tenant_id: "t1", user_id: "u1", revision: 4, title: "Titel", content: "<p>Inhalt</p>",
          color: null, color_full_card: false, is_pinned: false, priority_level: 0, is_archived: false,
          created_at: createdAt, updated_at: createdAt,
        } as unknown as QuickNote;
        const write = (status: NoteWrite["status"], patch: Record<string, unknown>, error?: string) => ({
          id: "w1", scope: "u1:t1", noteId: "n1", kind: "patch" as const, title: null, content: "",
          patch, createdAt, status, error,
        }) as NoteWrite;
        const overlaid = overlayWrites([note], [write("pending", { is_pinned: true, priority_level: 3 })], scope);
        const archived = overlayWrites([note], [write("pending", { is_archived: true })], scope);
        const pending = summarizeNoteSync([write("pending", { is_pinned: true })], true, false);
        const offline = summarizeNoteSync([write("pending", { is_pinned: true })], false, false);
        const failed = summarizeNoteSync([write("error", { is_pinned: true }, "Keine Berechtigung")], true, false);
        const conflict = summarizeNoteSync([write("conflict", {})], true, false);
        const checks = {
          metadataApplied: overlaid[0]?.is_pinned === true && overlaid[0]?.priority_level === 3,
          contentUntouched: overlaid[0]?.content === "<p>Inhalt</p>" && overlaid[0]?.title === "Titel",
          archivedHidden: archived.length === 0,
          offlineIsNormal: offline.state === "offline" && offline.problemCount === 0,
          pendingIsNotProblem: pending.state === "pending" && pending.problemCount === 0 && pending.label.includes("wartend"),
          errorIsSeparate: failed.state === "error" && failed.errors.length === 1 && failed.conflicts.length === 0
            && failed.label.includes("fehlgeschlagen"),
          conflictIsSeparate: conflict.state === "conflict" && conflict.conflicts.length === 1 && conflict.errors.length === 0
            && conflict.label.includes("Konflikt"),
        };
        const failedChecks = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        const ok = failedChecks.length === 0;
        return {
          ok,
          message: ok
            ? "Metadaten wirken lokal, ändern den Text nicht, und der Status unterscheidet wartend, fehlgeschlagen und Konflikt."
            : `Offline-Metadaten oder Statusanzeige weichen ab: ${failedChecks.join(", ")}.`,
          details: { checks, labels: { pending: pending.label, offline: offline.label, failed: failed.label, conflict: conflict.label } },
        };
      },
    },
    {
      id: "offline-conflict-repair", label: "Notizen: Metadatenkonflikte bleiben wiederholbar, verwaiste Nachfolger werden frei", kind: "logic",
      run: async () => {
        const createdAt = "2026-11-28T10:00:00.000Z";
        const base = { scope: "u1:t1", noteId: "n1", title: "Titel", content: "<p>Inhalt</p>", createdAt };
        const patch: NoteWrite = { ...base, id: "w-patch", kind: "patch", patch: { is_pinned: true }, baseRevision: 4, status: "error" };
        const edit: NoteWrite = { ...base, id: "w-edit", kind: "edit", dependsOn: "w-patch", status: "pending" };
        const released = releasedSuccessors([patch, edit], patch);
        const orphan = normalizeNoteWrites([edit])[0];
        const legacy = normalizeNoteWrites([{ ...patch, status: "conflict" }])[0];
        // Ein verworfener Create hat keinen Serverstand erzeugt: Sein Text wird
        // als Create derselben Notiz weitergeführt statt in einem Fehler zu enden.
        const create: NoteWrite = { ...base, id: "w-create", kind: "create", content: "<p>Offline</p>", color: "#3b82f6", isPinned: true, status: "pending" };
        const createEdit: NoteWrite = { ...base, id: "w-create-edit", kind: "edit", dependsOn: "w-create", content: "<p>Neuer Text</p>", status: "pending" };
        const rescued = releasedSuccessors([create, createEdit], create)[0];
        // Eine eigene Basisrevision wird nie auf den Stand des verworfenen Vorgangs gehoben.
        const ownBase: NoteWrite = { ...base, id: "w-own", kind: "edit", dependsOn: "w-patch", baseRevision: 5, status: "pending" };
        const keptBase = releasedSuccessors([patch, ownBase], patch)[0];
        // Ein neuer Vorgang hängt sich an die Spitze seiner Notiz an; ein Konflikt
        // dieser Notiz blockiert die Einreihung, statt eine Waise zu erzeugen.
        const tip: NoteWrite = { ...base, id: "w-tip", kind: "edit", baseRevision: 4, status: "pending" };
        const chainedOntoTip = chainWrite({ ...tip, id: "w-next", createdAt: "2026-11-28T10:05:00.000Z" }, [tip]);
        let conflictBlocksEnqueue = false;
        try { chainWrite({ ...tip, id: "w-blocked" }, [{ ...tip, status: "conflict" }]); } catch { conflictBlocksEnqueue = true; }
        const checks = {
          successorReleased: released.length === 1 && released[0].dependsOn === undefined && released[0].baseRevision === 4,
          discardedCreateRescued: rescued.kind === "create" && rescued.content === "<p>Neuer Text</p>"
            && rescued.baseRevision === undefined && rescued.color === "#3b82f6" && rescued.isPinned === true,
          ownBaseKept: keptBase.baseRevision === 5,
          chainedOntoTip: chainedOntoTip.dependsOn === "w-tip" && chainedOntoTip.baseRevision === undefined,
          conflictBlocksEnqueue,
          orphanReleased: orphan.dependsOn === undefined,
          metadataConflictRetryable: legacy.status === "error" && describeNoteWrite(legacy).action === "retry",
          textConflictRescued: describeNoteWrite({ ...legacy, kind: "edit", status: "conflict" }).action === "rescue",
        };
        const failedChecks = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        const ok = failedChecks.length === 0;
        return {
          ok,
          message: ok
            ? "Verworfene Vorgänge geben Nachfolger frei; ein verworfener Create führt seinen Text als Create derselben Notiz weiter, eine eigene Basisrevision bleibt erhalten, und Metadatenkonflikte bleiben wiederholbar statt als Textkopie gesichert."
            : `Outbox-Reparatur oder Konfliktbehandlung weicht ab: ${failedChecks.join(", ")}.`,
          details: { checks },
        };
      },
    },
    {
      id: "offline-outbox-diagnostics", label: "Notizen: Outbox nennt Art, Alter, Fehlerklasse und blockierte Kette", kind: "logic",
      run: async () => {
        const createdAt = "2026-12-05T10:00:00.000Z";
        const base = { scope: "u1:t1", noteId: "n1", title: "Titel", content: "<p>Inhalt</p>", createdAt };
        const root: NoteWrite = { ...base, id: "w-root", kind: "create", status: "error", error: "network timeout" };
        const child: NoteWrite = { ...base, id: "w-child", kind: "edit", dependsOn: root.id, status: "pending" };
        const independent: NoteWrite = { ...base, id: "w-independent", kind: "patch", status: "error", error: "23514 check constraint" };
        const roots = failedChainRoots([child, root, independent]).map(write => write.id);
        const chain = chainForWrite([child, root, independent], root).map(write => write.id);
        const rootError = classifyNoteWriteError(root);
        const independentError = classifyNoteWriteError(independent);
        const rootDescription = describeNoteWrite(root);
        const checks = {
          rootsOnce: roots.length === 2 && roots.includes(root.id) && roots.includes(independent.id) && !roots.includes(child.id),
          chainVisible: chain.length === 2 && chain[0] === root.id && chain[1] === child.id,
          kindNamed: rootDescription.kindLabel === "Neue Notiz" && describeNoteWrite(child).kindLabel === "Textänderung",
          ageNamed: formatWriteAge(createdAt, Date.parse("2026-12-05T12:00:00.000Z")) === "vor 2 Std.",
          errorsClassified: rootError.code === "network" && rootError.retryable
            && independentError.code === "validation" && !independentError.retryable,
        };
        const failedChecks = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        const ok = failedChecks.length === 0;
        return {
          ok,
          message: ok
            ? "Die Outbox zeigt je Kette eine Wurzel, benennt Vorgangsart und Alter und trennt Verbindungs- von Datenfehlern; Nachfolger bleiben als blockiert sichtbar."
            : `Outbox-Diagnose weicht ab: ${failedChecks.join(", ")}.`,
          details: { checks, roots, chain, rootError, independentError },
        };
      },
    },
    {
      id: "offline-sync-telemetry", label: "Notizen: Sync-Telemetrie bleibt ohne Inhalte und IDs", kind: "logic",
      run: async () => {
        const now = Date.parse("2026-12-05T12:00:00.000Z");
        const base = { scope: "u1:t1", noteId: "geheime-notiz", title: "Geheimer Titel", content: "Geheimer Inhalt", createdAt: "2026-12-05T10:00:00.000Z" };
        const failed: NoteWrite = { ...base, id: "geheime-vorgangs-id", kind: "edit", status: "conflict", error: "NOTE_CONFLICT: interner Fehlertext" };
        const child: NoteWrite = { ...base, id: "kind-id", kind: "patch", status: "pending", dependsOn: failed.id };
        const event = buildSyncFailureTelemetry(failed, [failed, child], true, now);
        const serialized = JSON.stringify(event);
        const oldPending: NoteWrite = { ...base, id: "alte-id", kind: "create", status: "pending", title: null, content: "" };
        const justBelow = buildStalledOutboxTelemetry([
          { ...oldPending, createdAt: new Date(now - OUTBOX_STALLED_AFTER_MS + 1).toISOString() },
        ], false, now);
        const atThreshold = buildStalledOutboxTelemetry([
          { ...oldPending, createdAt: new Date(now - OUTBOX_STALLED_AFTER_MS).toISOString() },
        ], false, now);
        const checks = {
          failureClassified: event?.event === "quick_note.sync_conflict" && event.kind === "edit"
            && event.errorClass === "conflict" && event.blocked === 1 && event.pending === 1,
          noContentOrIds: !serialized.includes("Geheimer") && !serialized.includes("geheime")
            && !serialized.includes("interner Fehlertext") && !serialized.includes("u1:t1"),
          ageBucketed: event?.age === "1_bis_6_h" && syncAgeBucket("2026-12-05T11:50:00.000Z", now) === "5_bis_15_min",
          onlyAfterThreshold: justBelow === null && atThreshold?.event === "quick_note.outbox_stalled"
            && atThreshold.waiting === 1 && atThreshold.oldestAge === "15_bis_60_min",
        };
        const failedChecks = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        const ok = failedChecks.length === 0;
        return {
          ok,
          message: ok
            ? "Sync-Telemetrie nennt nur Vorgangsart, Fehlerklasse, Altersstufe und Zähler; Inhalte, Titel, IDs und rohe Fehlertexte bleiben draußen, und Stau wird erst ab 15 Minuten gemeldet."
            : `Sync-Telemetrie weicht ab: ${failedChecks.join(", ")}.`,
          details: { checks, event, stalled: atThreshold },
        };
      },
    },
    {
      id: "quick-note-retention", label: "Notizen: Aufbewahrung und Längen sind begrenzt", kind: "logic",
      run: async () => {
        const day = 24 * 60 * 60 * 1000;
        const now = Date.parse("2026-11-28T12:00:00.000Z");
        const old = Array.from({ length: 25 }, (_, index) => ({ id: `alt-${index}`, createdAt: now - (100 + index) * day }));
        const recent = Array.from({ length: 25 }, (_, index) => ({ id: `neu-${index}`, createdAt: now - index * day }));
        const oldPlan = planVersionRetention(old, { now });
        const recentPlan = planVersionRetention(recent, { now });
        const onlyOld = planVersionRetention([{ id: "einzige", createdAt: now - 400 * day }], { now });
        const checks = {
          newestAlwaysKept: onlyOld.kept.includes("einzige") && onlyOld.dropped.length === 0,
          oldBeyondTwentyDropped: oldPlan.dropped.length === 5 && oldPlan.kept.length === 20
            && !oldPlan.dropped.includes("alt-0"),
          recentKept: recentPlan.dropped.length === 0 && recentPlan.kept.length === 25,
          titleBoundary: noteLengthError("T".repeat(QUICK_NOTE_LIMITS.title), "x") === null
            && noteLengthError("T".repeat(QUICK_NOTE_LIMITS.title + 1), "x") !== null,
          contentBoundary: noteLengthError("Titel", "x".repeat(QUICK_NOTE_LIMITS.content)) === null
            && noteLengthError("Titel", "x".repeat(QUICK_NOTE_LIMITS.content + 1)) !== null,
          // Eine Neuanlage ohne sichtbaren Text wird schon vor dem Ausgangskorb abgelehnt.
          emptyNewNoteRejected: newNoteEmptyError("  ", "<p>&nbsp;</p><p><br></p>") !== null
            && newNoteEmptyError(null, "") !== null,
          textAloneAccepted: newNoteEmptyError("Nur Titel", "") === null
            && newNoteEmptyError(null, "Nur Inhalt") === null,
        };
        const failedChecks = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        const ok = failedChecks.length === 0;
        return {
          ok,
          message: ok
            ? "Versionen bleiben auf 20 bzw. 90 Tage begrenzt (neueste immer), Titel und Inhalt haben feste Obergrenzen, und eine Neuanlage ohne sichtbaren Text wird abgelehnt."
            : `Aufbewahrung oder Längen weichen ab: ${failedChecks.join(", ")}.`,
          details: { checks, oldPlan, recentPlan },
        };
      },
    },
    {
      id: "quick-note-quotas", label: "Notizen: Quoten begrenzen Schreibvorgänge, Versionen und Quittungen", kind: "logic",
      run: async () => {
        const message = "QUOTA_EXCEEDED: Schreiblimit erreicht – erneut in 12 s";
        const write: NoteWrite = {
          id: "w-quota", scope: "u1:t1", noteId: "n1", kind: "edit", title: "Titel",
          content: "<p>Inhalt</p>", createdAt: "2026-12-05T10:00:00.000Z",
          status: "error", error: message,
        };
        const errorInfo = classifyNoteWriteError(write);
        const checks = {
          quotaClassified: errorInfo.code === "quota" && errorInfo.retryable
            && errorInfo.label === "Auslastung",
          notValidation: errorInfo.label !== "Datenfehler",
          versionsBounded: QUICK_NOTE_QUOTAS.versionsPerNote >= QUICK_NOTE_RETENTION.keepVersions,
          receiptsBounded: QUICK_NOTE_QUOTAS.receiptsPerNote >= QUICK_NOTE_QUOTAS.versionsPerNote,
          windowBounded: QUICK_NOTE_QUOTAS.windowMinutes > 0 && QUICK_NOTE_QUOTAS.writesPerWindow > 0,
        };
        const failedChecks = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        const ok = failedChecks.length === 0;
        return {
          ok,
          message: ok
            ? "Die erschöpfte Serverquote bleibt von Datenfehlern getrennt und wiederholbar; Versionen und Quittungen sind je Notiz begrenzt, das Schreibfenster ist gesetzt."
            : `Quotenprüfung weicht ab: ${failedChecks.join(", ")}.`,
          details: { checks, errorInfo },
        };
      },
    },
    {
      id: "quick-note-pagination", label: "Notizen: Seiten folgen dem Keyset-Cursor ohne Lücken", kind: "logic",
      run: async () => {
        // Dieselbe Reihenfolge wie list_quick_notes_page: angeheftet, dann neueste, dann ID.
        const order = (left: { id: string; is_pinned: boolean; created_at: string }, right: typeof left) =>
          Number(right.is_pinned) - Number(left.is_pinned)
          || Date.parse(right.created_at) - Date.parse(left.created_at)
          || right.id.localeCompare(left.id);
        const notes = [
          { id: "a1", is_pinned: false, created_at: "2026-11-20T10:00:00.000Z" },
          { id: "p1", is_pinned: true, created_at: "2026-11-01T10:00:00.000Z" },
          { id: "p2", is_pinned: true, created_at: "2026-11-05T10:00:00.000Z" },
          { id: "a2", is_pinned: false, created_at: "2026-11-25T10:00:00.000Z" },
          { id: "a3", is_pinned: false, created_at: "2026-11-22T10:00:00.000Z" },
          { id: "p3", is_pinned: true, created_at: "2026-11-10T10:00:00.000Z" },
          { id: "a4", is_pinned: false, created_at: "2026-11-18T10:00:00.000Z" },
        ];
        const ordered = [...notes].sort(order);
        const first = ordered.slice(0, 3);
        const cursor = noteCursorOf(first[first.length - 1]);
        const second = ordered.filter(note => order(note, cursor) > 0).slice(0, 3);
        const third = ordered.filter(note => order(note, second[2] ?? cursor) > 0);
        const asNotes = (rows: typeof notes) => rows.map(row => ({
          id: row.id, created_at: row.created_at, is_pinned: row.is_pinned,
        })) as unknown as QuickNote[];
        const merged = appendNotePage(asNotes(first), [...asNotes(first), ...asNotes(second)]);
        const checks = {
          pageSizeIsFifty: NOTE_PAGE_SIZE === 50,
          pinnedFirst: first.map(note => note.id).join(",") === "p3,p2,p1",
          cursorIsLastRow: cursor.id === "p1" && cursor.is_pinned === true
            && cursor.created_at === "2026-11-01T10:00:00.000Z",
          nextPageContinues: second.map(note => note.id).join(",") === "a2,a3,a1",
          noOverlap: second.every(note => !first.some(previous => previous.id === note.id)),
          allPagesCoverAll: [...first, ...second, ...third].map(note => note.id).sort().join(",") === notes.map(note => note.id).sort().join(","),
          duplicateDropped: merged.length === first.length + second.length
            && merged.map(note => note.id).join(",") === "p3,p2,p1,a2,a3,a1",
          cursorRoundTrip: JSON.stringify(parseNoteCursor(noteCursorOf(first[0]))) === JSON.stringify(noteCursorOf(first[0])),
          invalidCursorsRejected: parseNoteCursor(null) === null
            && parseNoteCursor("p1") === null
            && parseNoteCursor({ id: "p1", is_pinned: true }) === null
            && parseNoteCursor({ id: "p1", is_pinned: "true", created_at: "2026-11-01T10:00:00.000Z" }) === null
            && parseNoteCursor({ id: "p1", is_pinned: true, created_at: "kein Datum" }) === null,
          lastPageHasNoCursor: parseNoteCursor(undefined) === null,
        };
        const failedChecks = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        const ok = failedChecks.length === 0;
        return {
          ok,
          message: ok
            ? "Seiten folgen dem Cursor aus Anheftung, Zeitpunkt und ID: keine Lücken, keine Doppelten, ungültige Cursor werden abgewiesen."
            : `Keyset-Pagination weicht ab: ${failedChecks.join(", ")}.`,
          details: { checks, first, second, third, cursor },
        };
      },
    },
    {
      id: "quick-note-storage-pages", label: "Archiv/Papierkorb: Cursor bleibt an Sicht, Suche und Filter gebunden", kind: "logic",
      run: async () => {
        const cursor = {
          version: 1 as const, bucket: "archive" as const, q: "Plan", filter: "pinned" as const,
          at: "2026-12-04T10:00:00.000Z", id: "11111111-1111-4111-8111-111111111111",
        };
        const context = { bucket: "archive" as const, query: "  Plan  ", filter: "pinned" as const };
        const checks = {
          pageSizeIsFifty: NOTE_ARCHIVE_PAGE_SIZE === 50,
          queryIsNormalized: normalizeNoteArchiveQuery("  Plan  ") === "Plan",
          sameContextAccepted: JSON.stringify(parseNoteArchiveCursor(cursor, context)) === JSON.stringify(cursor),
          foreignQueryRejected: parseNoteArchiveCursor(cursor, { ...context, query: "Schule" }) === null,
          foreignFilterRejected: parseNoteArchiveCursor(cursor, { ...context, filter: "all" }) === null,
          foreignBucketRejected: parseNoteArchiveCursor(cursor, { ...context, bucket: "trash" }) === null,
          invalidTimestampRejected: parseNoteArchiveCursor({ ...cursor, at: "kein Datum" }, context) === null,
          invalidVersionRejected: parseNoteArchiveCursor({ ...cursor, version: 2 }, context) === null,
          emptyIdRejected: parseNoteArchiveCursor({ ...cursor, id: "" }, context) === null,
        };
        const failedChecks = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        const ok = failedChecks.length === 0;
        return {
          ok,
          message: ok
            ? "Archiv und Papierkorb laden 50er-Seiten; ein Cursor aus einer anderen Sicht, Suche oder einem anderen Filter wird verworfen."
            : `Archiv-/Papierkorb-Cursor weicht ab: ${failedChecks.join(", ")}.`,
          details: { checks, cursor, context },
        };
      },
    },
    {
      id: "quick-note-search", label: "Notizen: Volltextsuche bleibt beim Cursor und beim Offline-Stand", kind: "logic",
      run: async () => {
        const createdAt = "2026-11-20T10:00:00.000Z";
        const note = (id: string, title: string, content: string) => ({
          id, tenant_id: "t1", user_id: "u1", revision: 1, title, content,
          color: null, is_pinned: false, created_at: createdAt, updated_at: createdAt,
        }) as unknown as QuickNote;
        const server = [note("s1", "Haushaltsplan", "<p>Der <b>Haushaltsplan</b> 2027</p>")];
        const local = [note("lokal", "Haushaltsplan offline", "<p>Haushaltsplan offline</p>"), note("unrelated", "Schule", "Schulgesetz")];
        const cursor = { version: 1 as const, q: "Haushaltsplan", rank: 0.4, created_at: createdAt, id: "s1" };
        const merged = mergeLocalSearchResults(server, local, "Haushaltsplan");
        const checks = {
          cursorRoundTrip: JSON.stringify(parseNoteSearchCursor(cursor, "Haushaltsplan")) === JSON.stringify(cursor),
          foreignCursorRejected: parseNoteSearchCursor(cursor, "Schule") === null
            && parseNoteSearchCursor({ ...cursor, rank: Number.NaN }, "Haushaltsplan") === null
            && parseNoteSearchCursor({ ...cursor, version: 2 }, "Haushaltsplan") === null,
          localCreateFirstAndUnique: merged.map(entry => entry.id).join(",") === "lokal,s1",
          unrelatedLocalExcluded: !merged.some(entry => entry.id === "unrelated"),
          localEditMatches: noteMatchesSearch(local[0], "HAUSHALT") && !noteMatchesSearch(local[1], "Haushalt"),
          snippetMarked: noteSearchSnippet(server[0], "Haushaltsplan").includes("[[[Haushaltsplan]]]"),
          // Die Oberfläche zerlegt die Marker in markierte und unmarkierte Stücke.
          snippetSegmentsMarked: searchSnippetSegments("Der [[[Haushaltsplan]]] 2027")
            .some(segment => segment.marked && segment.text === "Haushaltsplan"),
          snippetServerPreferred: noteSnippetFor({ ...server[0], search_snippet: "[[[Server]]]" }, "Haushaltsplan") === "[[[Server]]]"
            && noteSnippetFor(local[0], "Haushaltsplan").includes("[[[Haushaltsplan]]]"),
        };
        const failedChecks = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        const ok = failedChecks.length === 0;
        return {
          ok,
          message: ok
            ? "Die Suche bindet ihren Cursor an den Begriff, ergänzt passende lokale Notizen einmalig und zeigt den markierten Ausschnitt mit Vorrang für den Serverausschnitt."
            : `Volltextsuche oder Offline-Zusammenführung weicht ab: ${failedChecks.join(", ")}.`,
          details: { checks, merged: merged.map(entry => entry.id) },
        };
      },
    },
    {
      id: "local-data-cleanup", label: "Lokale Daten: sensible Bestände verlassen das Gerät bei Abmeldung", kind: "logic",
      run: async () => {
        // Matrix-Geheimnisse tragen die Matrix-ID; die Bereinigung arbeitet mit der Supabase-ID.
        const user = "8a1c6f6e-5b2d-4f1e-9a3c-7d4b2e1f0c3a";
        const matrixId = "@anna:matrix.org";
        const foreignUser = "1f2e3d4c-9b8a-4b2e-8d1c-0a2b4c6d8e0f";
        const foreignMatrixId = "@bob:matrix.org";
        const owner = `matrix_owner:${matrixId}:${user}`;
        const foreignOwner = `matrix_owner:${foreignMatrixId}:${foreignUser}`;
        const recovery = `matrix_recovery_key:${matrixId}`;
        const confirmation = matrixRecoveryConfirmationKey(matrixId);
        const foreignConfirmation = matrixRecoveryConfirmationKey(foreignMatrixId);
        const ownDaySlip = `day-slip-v2:${user}:t1`;
        const keys = [
          recovery, `matrix_device_id:${matrixId}`, owner, confirmation,
          `matrix_recovery_key:${foreignMatrixId}`, foreignOwner, foreignConfirmation,
          ownDaySlip, `day-slip-v2:${foreignUser}:t1`, "day-slip-v2", "day-slip-recurring-v2",
          "global-search-recent", "nav-recently-visited", "custom_notification_sound",
          `selftest:runs:v2:t1:${user}`, `selftest:runs:v2:t1:${foreignUser}`,
          `quick-note-draft:${user}:t1:capture`, "theme",
        ];
        const identity = localDataIdentity(user, keys);
        const planned = planLocalDataPurge(keys, user).map(entry => entry.key);
        const plannedSet = new Set(planned);
        const pendingDaySlips = countPendingDaySlips(user, [ownDaySlip, `day-slip-v2:${foreignUser}:t1`], key => (
          key === ownDaySlip
            ? JSON.stringify({ dirtyDays: ["2026-11-28", "2026-11-29"], settingsDirty: true })
            : JSON.stringify({ dirtyDays: ["2026-11-27"], settingsDirty: true })
        ));
        const checks = {
          matrixIdentityBound: identity.matrixUserIds.length === 1 && identity.matrixUserIds[0] === matrixId,
          recoveryKeyIsSecret: classifyLocalDataKey(recovery, identity)?.category === "secret"
            && plannedSet.has(recovery) && plannedSet.has(`matrix_device_id:${matrixId}`)
            && plannedSet.has(owner)
            && plannedSet.has(confirmation)
            && !plannedSet.has(foreignConfirmation),
          // ohne Zuordnung bleibt ein Altbestand liegen, statt fremde Geheimnisse zu löschen
          matrixKeyWithoutOwnerUnplanned: planLocalDataPurge([`matrix_recovery_key:${matrixId}`], user).length === 0,
          ownDaySlipCovered: plannedSet.has(ownDaySlip) && plannedSet.has("day-slip-v2")
            && plannedSet.has("day-slip-recurring-v2"),
          activityAndSoundCovered: plannedSet.has("global-search-recent") && plannedSet.has("nav-recently-visited")
            && plannedSet.has("custom_notification_sound") && plannedSet.has(`selftest:runs:v2:t1:${user}`),
          foreignUserUntouched: !plannedSet.has(`matrix_recovery_key:${foreignMatrixId}`)
            && !plannedSet.has(foreignOwner) && !plannedSet.has(`day-slip-v2:${foreignUser}:t1`)
            && !plannedSet.has(`selftest:runs:v2:t1:${foreignUser}`),
          draftsNotDoubleCounted: !plannedSet.has(`quick-note-draft:${user}:t1:capture`)
            && !plannedSet.has("theme"),
          matrixStoresAreReal: matrixCryptoStoreNames().length === 2
            && matrixCryptoStoreNames().includes("matrix-js-sdk::matrix-sdk-crypto")
            && matrixCryptoStoreNames().includes("matrix-js-sdk::matrix-sdk-crypto-meta"),
          pendingDaySlipsCounted: pendingDaySlips.days === 2 && pendingDaySlips.settingsDirty,
          noDuplicates: planned.length === plannedSet.size,
        };
        const failedChecks = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        const ok = failedChecks.length === 0;
        return {
          ok,
          message: ok
            ? "Wiederherstellungsschlüssel, Tageszettel, Verläufe und Ton sind der Bereinigung zugeordnet; fremde Benutzer bleiben unberührt."
            : `Lokale Bereinigung lässt Bestände liegen: ${failedChecks.join(", ")}.`,
          details: { planned, checks, pendingDaySlips },
        };
      },
    },
    {
      id: "local-data-registry", label: "Lokale Daten: ein Register für alle Bestände, Wächter gegen Lücken", kind: "logic",
      run: async () => {
        const user = "8a1c6f6e-5b2d-4f1e-9a3c-7d4b2e1f0c3a";
        const foreignUser = "1f2e3d4c-9b8a-4b2e-8d1c-0a2b4c6d8e0f";
        const ids = LOCAL_DATA_RULES.map(rule => rule.id);
        const patterns = LOCAL_DATA_RULES.flatMap(rule => rule.patterns);
        const office = `office-feedback-draft:t1:${user}:event-1`;
        const election = `election-editor-drafts:v1:${user}`;
        const followUp = `quick-note-follow-ups:${user}:t1:2026-11-29`;
        const identity = localDataIdentity(user, []);
        const planned = planLocalDataPurge(
          [office, `office-feedback-draft:t1:${foreignUser}:event-1`, election, `election-editor-drafts:v1:${foreignUser}`, followUp, "theme", "featureFlags", "pref_x", `quick-note-draft:${user}:t1:capture`],
          user,
        ).map(entry => entry.key);
        const plannedSet = new Set(planned);
        const mismatched = LOCAL_DATA_RULES.flatMap(rule => rule.patterns
          .filter(pattern => !pattern.includes("*"))
          .filter(pattern => classifyLocalDataKey(pattern, identity)?.id !== rule.id));
        const checks = {
          uniqueRules: new Set(ids).size === ids.length,
          uniquePatterns: new Set(patterns).size === patterns.length,
          everyRuleDeclaresKeys: LOCAL_DATA_RULES.every(rule => rule.patterns.length > 0),
          dispositionsValid: LOCAL_DATA_RULES.every(rule => ["purge", "keep", "other-cleanup"].includes(rule.disposition)),
          exactPatternsMatchTheirRule: mismatched.length === 0,
          dynamicSitesResolve: LOCAL_DATA_DYNAMIC_KEY_SITES.every(site => ids.includes(site.ruleId) && site.reason.length > 10),
          missingDraftsDeclared: classifyLocalDataKey(office, identity)?.id === "office-feedback-draft"
            && classifyLocalDataKey(election, identity)?.id === "election-editor-drafts",
          draftsArePurged: plannedSet.has(office) && plannedSet.has(election) && plannedSet.has(followUp),
          foreignDraftsKept: !plannedSet.has(`office-feedback-draft:t1:${foreignUser}:event-1`)
            && !plannedSet.has(`election-editor-drafts:v1:${foreignUser}`),
          preferencesKept: !plannedSet.has("theme") && !plannedSet.has("featureFlags") && !plannedSet.has("pref_x"),
          notesDraftsOwnedElsewhere: !plannedSet.has(`quick-note-draft:${user}:t1:capture`),
          storesDeclared: LOCAL_DATA_STORES.some(store => store.databases.includes("landtagsos-quick-notes") && store.disposition === "other-cleanup")
            && LOCAL_DATA_STORES.some(store => store.disposition === "purge" && store.databases.length === matrixCryptoStoreNames().length)
            && storedLocalDataCleanupTargets().length === 1,
          wildcardsBounded: matchesLocalDataPattern(office, "office-feedback-draft:*:*:*")
            && !matchesLocalDataPattern("office-feedback-draft", "office-feedback-draft:*:*:*")
            && !matchesLocalDataPattern("office-note:t1:u:e", "office-feedback-draft:*:*:*")
            && !matchesLocalDataPattern("day-slip-v2", "day-slip-v2:*")
            && matchesLocalDataPattern("sb-ref-auth-token", "sb-*") && !matchesLocalDataPattern("other", "sb-*"),
        };
        const failedChecks = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        const ok = failedChecks.length === 0;
        return {
          ok,
          message: ok
            ? `Alle lokalen Bestände stehen in einem Register (${ids.length} Regeln, ${patterns.length} Schlüsselformen, ${LOCAL_DATA_STORES.length} Datenbanken); fehlende Entwürfe sind deklariert, Einstellungen bleiben, fremde Konten unberührt.`
            : `Register oder Abdeckung weichen ab: ${failedChecks.join(", ")}.`,
          details: { checks, planned, rules: ids, mismatched },
        };
      },
    },
    {
      id: "local-retention", label: "Notizen: lokale Kopien und Entwürfe verfallen nach fester Frist", kind: "logic",
      run: async () => {
        const day = 24 * 60 * 60 * 1000;
        const now = Date.UTC(2026, 10, 28, 12);
        const envelope = createSnapshot([], now);
        const parsed = parseSnapshot(envelope);
        const legacy = parseSnapshot([{ id: "alt" }]);
        const checks = {
          snapshotFresh: !isRetentionExpired(now - 13 * day, SNAPSHOT_MAX_AGE_MS, now),
          snapshotExpired: isRetentionExpired(now - 15 * day, SNAPSHOT_MAX_AGE_MS, now),
          draftFresh: !isRetentionExpired(now - 29 * day, DRAFT_MAX_AGE_MS, now),
          draftExpired: isRetentionExpired(now - 31 * day, DRAFT_MAX_AGE_MS, now),
          untouchedLegacySurvives: !isRetentionExpired(undefined, SNAPSHOT_MAX_AGE_MS, now),
          envelopeRoundTrip: parsed?.storedAt === now && parsed.notes.length === 0,
          legacyListReadable: legacy?.notes.length === 1 && legacy.storedAt === undefined,
          draftShape: parseDraft({ title: "T", content: "<p>C</p>", updatedAt: now })?.updatedAt === now
            && parseDraft({ title: "T" }) === null,
        };
        const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        const ok = failed.length === 0;
        return {
          ok,
          message: ok
            ? "Offline-Kopien verfallen nach 14 Tagen, Entwürfe nach 30 Tagen; Altbestand bleibt lesbar und altert ab der ersten Lesung."
            : `Aufbewahrungsfrist weicht ab: ${failed.join(", ")}.`,
          details: { checks, snapshotDays: SNAPSHOT_MAX_AGE_MS / day, draftDays: DRAFT_MAX_AGE_MS / day },
        };
      },
    },
    {
      id: "orphan-draft-cleanup", label: "Notizen: verwaiste Entwürfe bleiben auf Notiz und Arbeitsbereich begrenzt", kind: "logic",
      run: async (ctx) => {
        const user = ctx.userId;
        const tenant = ctx.tenantId;
        const foreignUser = "selftest-fremdes-konto";
        const noteId = "__selftest_orphan_note__";
        const otherId = "__selftest_orphan_other__";
        const key = (id: string, owner = user, workspace = tenant) => draftStorageKey(owner, workspace, `edit:${id}`);
        const otherWorkspace = key(noteId, user, "__selftest_other_tenant__");
        const capture = draftStorageKey(user, tenant, "capture");
        const foreign = key(noteId, foreignUser, tenant);
        const keys = [key(noteId), key(otherId), otherWorkspace, capture, foreign, "theme"];
        // Nur die Auswahl prüfen: Der Schritt schreibt nichts in den Speicher.
        const exact = planEditDraftRemoval({ userId: user, tenantId: tenant, noteId, draftKeys: keys });
        const workspace = planEditDraftRemoval({ userId: user, tenantId: tenant, draftKeys: keys });
        const unknownNote = planEditDraftRemoval({ userId: user, tenantId: tenant, noteId: "nie-gesehen", draftKeys: keys });
        const incomplete = planEditDraftRemoval({ userId: user, tenantId: "", draftKeys: keys });
        const checks = {
          exactOnlyConfirmedNote: exact.length === 1 && exact[0] === key(noteId),
          workspaceCoversItsEditorDrafts: workspace.length === 2
            && workspace.includes(key(noteId)) && workspace.includes(key(otherId)),
          captureAndForeignKept: !workspace.includes(capture)
            && !workspace.includes(foreign) && !workspace.includes(otherWorkspace)
            && !workspace.includes("theme"),
          unknownNoteUntouched: unknownNote.length === 0,
          incompleteIdentityDoesNothing: incomplete.length === 0,
          // Ein abgelaufenes JWT oder die generische Mandanten-Ablehnung der
          // Liste darf nicht alle Entwürfe des Arbeitsbereichs verwerfen.
          sessionErrorKeepsWorkspaceDrafts: isSessionError("JWT expired")
            && !isConfirmedWorkspaceLoss("JWT expired"),
          tenantDenialKeepsWorkspaceDrafts: !isConfirmedWorkspaceLoss("Kein Zugriff auf diesen Mandanten (42501)"),
          explicitWorkspaceLossCoversAll: isConfirmedWorkspaceLoss("Arbeitsbereich gesperrt: Mitgliedschaft beendet")
            && workspace.length === 2,
        };
        const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        const ok = failed.length === 0;
        return {
          ok,
          message: ok
            ? "Die Entwurfsentwertung trifft genau die bestätigte Notiz bzw. den ausdrücklich verlorenen Arbeitsbereich; ein abgelaufenes JWT und die generische Mandanten-Ablehnung lassen alle Entwürfe stehen."
            : `Entwurfsentwertung greift falsch: ${failed.join(", ")}.`,
          details: { checks, exact, workspace },
        };
      },
    },
    {
      id: "signout-warning", label: "Abmelden: Warnung vor Matrix-Schlüssel, Notizen und Tageszetteln", kind: "logic",
      run: async () => {
        const user = "8a1c6f6e-5b2d-4f1e-9a3c-7d4b2e1f0c3a";
        const matrixId = "@anna:matrix.org";
        const foreignUser = "1f2e3d4c-9b8a-4b2e-8d1c-0a2b4c6d8e0f";
        const foreignMatrixId = "@bob:matrix.org";
        const key = `matrix_recovery_key:${matrixId}`;
        const owner = `matrix_owner:${matrixId}:${user}`;
        const withKey = planSignOutWarning({ keys: [key, owner, "theme"], userId: user, pendingWrites: 0 });
        const quiet = planSignOutWarning({ keys: ["theme", "nav-recently-visited"], userId: user, pendingWrites: 0 });
        const foreign = planSignOutWarning({
          keys: [`matrix_recovery_key:${foreignMatrixId}`, `matrix_owner:${foreignMatrixId}:${foreignUser}`],
          userId: user,
          pendingWrites: 0,
        });
        const pendingOnly = planSignOutWarning({ keys: [], userId: user, pendingWrites: 2 });
        const both = planSignOutWarning({ keys: [key, owner], userId: user, pendingWrites: 1 });
        const daySlips = planSignOutWarning({ keys: [], userId: user, pendingWrites: 0, pendingDaySlipDays: 3 });
        const daySlipSettings = planSignOutWarning({ keys: [], userId: user, pendingWrites: 0, pendingDaySlipSettings: true });
        // Eine gescheiterte Zählung ist kein leerer Ausgangskorb: eigener Warnfall.
        const unknownCount = planSignOutWarning({ keys: [], userId: user, pendingWrites: null });
        const checks = {
          recoveryKeyBlocksSignOut: withKey.required && withKey.losesRecoveryKey,
          titleNamesKey: withKey.title.includes("Matrix") && withKey.confirmLabel === "Trotzdem abmelden",
          explainsIrreversibility: /zweite Kopie/.test(withKey.description)
            && /unwiederbringlich/.test(withKey.description)
            && /Schlüsselspeicher/.test(withKey.description),
          noWarningWithoutRisk: !quiet.required && quiet.description === "",
          foreignKeyDoesNotWarn: !foreign.required,
          pendingStillWarns: pendingOnly.required && !pendingOnly.losesRecoveryKey
            && pendingOnly.description.includes("2 Notizänderungen"),
          daySlipsWarn: daySlips.required && !daySlips.losesRecoveryKey
            && daySlips.title.includes("Tageszettel") && daySlips.description.includes("3 Tageszettel"),
          daySlipSettingsWarn: daySlipSettings.required && daySlipSettings.description.includes("Einstellungen"),
          bothReasonsCombined: both.required && both.title.includes("Notizen")
            && both.description.includes("Matrix-Wiederherstellungsschlüssel")
            && both.description.includes("eine Notizänderung"),
          unknownCountWarns: unknownCount.required && unknownCount.pendingWritesUnknown
            && unknownCount.pendingWrites === null,
          unknownCountNamed: unknownCount.title.includes("unklar")
            && unknownCount.description.includes("nicht geprüft")
            && !unknownCount.description.includes("0 Notizänderungen"),
        };
        const failedChecks = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        const ok = failedChecks.length === 0;
        return {
          ok,
          message: ok
            ? "Die Abmeldung verlangt eine Bestätigung, solange der Matrix-Wiederherstellungsschlüssel auf dem Gerät liegt oder Notiz- bzw. Tageszetteländerungen warten; der Hinweis nennt die Folgen ohne zweite Kopie."
            : `Abmelde-Warnung weicht ab: ${failedChecks.join(", ")}.`,
          details: { checks, withKey, quiet, pendingOnly, both, daySlips, unknownCount },
        };
      },
    },
    {
      id: "signout-recheck", label: "Abmelden: nach der Bestätigung erneut prüfen und erneut warnen", kind: "logic",
      run: async () => {
        const user = "8a1c6f6e-5b2d-4f1e-9a3c-7d4b2e1f0c3a";
        // 1. Nach der Bestätigung werden die Schreiber gesperrt, dann wird der
        //    Bestand erneut gezählt – ohne erneute Synchronisation.
        lockLocalWrites(user, "Selbsttest Abmeldung bestätigt");
        const blockedAfterConfirm = !localWritesAllowed();
        const afterConfirm = await assessSignOutRisk({
          userId: user,
          countPendingWrites: async () => 2,
          keys: () => [],
        });
        unlockLocalWrites();
        const shown = afterConfirm.warning;
        // 2. Zunahme löst die zweite Warnung aus; Gleichstand oder Rückgang nicht.
        const grown = planSignOutWarning({ keys: [], userId: user, pendingWrites: 3 });
        const same = planSignOutWarning({ keys: [], userId: user, pendingWrites: 2 });
        const fewer = planSignOutWarning({ keys: [], userId: user, pendingWrites: 1 });
        const newKey = planSignOutWarning({
          keys: [`matrix_recovery_key:@anna:matrix.org`, `matrix_owner:@anna:matrix.org:${user}`],
          userId: user,
          pendingWrites: 2,
        });
        const unknown = await assessSignOutRisk({
          userId: user,
          countPendingWrites: async () => { throw new Error("IndexedDB gesperrt"); },
          keys: () => [],
        });
        const checks = {
          lockedBeforeRecheck: blockedAfterConfirm,
          countedAfterConfirm: afterConfirm.warning.pendingWrites === 2 && afterConfirm.warning.required,
          warnsOnGrowth: signOutRiskIncreased(signOutRiskOf(shown), signOutRiskOf(grown)),
          noRepeatForSame: !signOutRiskIncreased(signOutRiskOf(shown), signOutRiskOf(same)),
          noRepeatForLess: !signOutRiskIncreased(signOutRiskOf(shown), signOutRiskOf(fewer)),
          warnsWithoutPrevious: signOutRiskIncreased(null, signOutRiskOf(shown)),
          warnsOnNewKey: signOutRiskIncreased(signOutRiskOf(shown), signOutRiskOf(newKey)),
          unknownCountIsOwnWarning: unknown.warning.required && unknown.warning.pendingWritesUnknown
            && unknown.warning.pendingWrites === null && unknown.warning.title.includes("unklar"),
          warnsWhenCountBecomesUnknown: signOutRiskIncreased(signOutRiskOf(shown), signOutRiskOf(unknown.warning)),
          noRepeatWhileStillUnknown: !signOutRiskIncreased(signOutRiskOf(unknown.warning), signOutRiskOf(unknown.warning)),
          locksAgainReleased: localWritesAllowed(),
          noteExplainsRecheck: SIGN_OUT_RECHECK_NOTE.includes("erneut geprüft")
            && SIGN_OUT_RECHECK_NOTE.includes("weitere Änderungen"),
        };
        const failedChecks = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        const ok = failedChecks.length === 0;
        return {
          ok,
          message: ok
            ? "Nach der Bestätigung werden die lokalen Schreiber gesperrt und der Bestand erneut geprüft: Sind seit der Anzeige weitere Änderungen entstanden, erscheint ein aktualisierter Hinweis; bei Gleichstand oder Rückgang meldet die App ohne erneute Warnung ab, und ein Abbruch gibt die Sperre wieder frei."
            : `Erneute Prüfung vor der Abmeldung weicht ab: ${failedChecks.join(", ")}.`,
          details: { checks, afterConfirm, grown, same, fewer, newKey },
        };
      },
    },
    {
      id: "multi-tab-signout", label: "Mehr-Tab-Abmeldung: Handshake, Sperrflag und Nachbereitung", kind: "logic",
      run: async () => {
        const user = "7c9d1e2f-selftest-tabs";
        // 1. Meldungen: nur vollständige, an Konto, Sitzung und Vorgang
        //    gebundene fremde Meldungen zählen.
        const validBegin = {
          type: "signout-begin", tabId: "tab-fremd", userId: user,
          sessionId: "sitzung-fremd", operationId: "vorgang-1", at: 1000,
        } as const;
        const messages = {
          beginAccepted: signOutMessage(validBegin)?.type === "signout-begin",
          helloAccepted: signOutMessage({ type: "signout-hello", tabId: "tab-fremd", at: 1000 })?.type === "signout-hello",
          junkRejected: signOutMessage(null) === null
            && signOutMessage("signout-begin") === null
            && signOutMessage({ type: "signout-begin", tabId: "tab-fremd", at: 1000 }) === null
            && signOutMessage({ type: "signout-begin", tabId: "tab-fremd", userId: user, at: "jetzt" }) === null
            && signOutMessage({ ...validBegin, operationId: undefined }) === null
            && signOutMessage({ ...validBegin, sessionId: undefined }) === null,
          peersPruned: Object.keys(prunePeers({ alt: 1000, frisch: 9000 }, 10_000, 5_000)).join(",") === "frisch",
          resultAccepted: signOutMessage(signOutResultMessage(user, "tab-selbst", "vorgang", true))?.type === "signout-result",
          resultWithoutSessionStateRejected: signOutMessage({
            type: "signout-result", tabId: "tab-selbst", userId: user, operationId: "vorgang", at: 1000, outcome: "ok",
          }) === null,
          resultAdoptsOnlyEndedSession: signOutResultAction(signOutResultMessage(user, "tab-selbst", "vorgang", true)) === "adopt"
            && signOutResultAction(signOutResultMessage(user, "tab-selbst", "vorgang", false, "failed")) === "release",
        };
        // 2. Handshake: eigene und unbekannte Antworten zählen nicht, Zeitlimit greift.
        const handshake = createHandshake({ tabId: "tab-selbst", peers: ["tab-a", "tab-b"], timeoutMs: 100, startedAt: 0 });
        const selfIgnored = handshake.ack("tab-selbst") === false && handshake.ack("tab-x") === false;
        handshake.ack("tab-a", 10);
        const partial = !handshake.complete() && handshake.missing().join(",") === "tab-b";
        const timeoutAt = handshake.timedOut(99) === false && handshake.timedOut(100) === true;
        handshake.ack("tab-b", 50);
        const complete = handshake.complete();
        // 3. Ein stummer Tab blockiert nicht: nach dem Budget geht es weiter.
        let clock = 0;
        const silent = await runSignOutAnnouncement({
          tabId: "tab-selbst", userId: user, peers: ["tab-stumm"], timeoutMs: 60, stepMs: 20,
          post: () => {}, subscribe: () => () => {}, sleep: async ms => { clock += ms; }, now: () => clock,
        });
        let confirmingClock = 0;
        let listener: ((message: SignOutMessage) => void) | null = null;
        const confirmed = await runSignOutAnnouncement({
          tabId: "tab-selbst", userId: user, operationId: "vorgang-bestaetigt",
          sessionId: "sitzung-selbst", peers: ["tab-a"], timeoutMs: 300, stepMs: 10,
          post: () => {},
          subscribe: handler => { listener = handler; return () => { listener = null; }; },
          sleep: async ms => {
            confirmingClock += ms;
            listener?.({ type: "signout-ack", tabId: "tab-a", userId: user, operationId: "vorgang-bestaetigt", at: confirmingClock, outcome: "locked" });
          },
          now: () => confirmingClock,
        });
        // Eine Antwort auf einen anderen Vorgang bestätigt diesen nicht.
        let wrongClock = 0;
        const wrongOperation = await runSignOutAnnouncement({
          tabId: "tab-selbst", userId: user, operationId: "vorgang-richtig",
          peers: ["tab-a"], timeoutMs: 20, stepMs: 10,
          post: () => {},
          subscribe: handler => {
            const unsubscribe = handler;
            const timer = setTimeout(() => unsubscribe({
              type: "signout-ack", tabId: "tab-a", userId: user, operationId: "vorgang-falsch", at: 1, outcome: "ok",
            }), 0);
            return () => clearTimeout(timer);
          },
          sleep: async ms => { wrongClock += ms; await new Promise<void>(resolve => { setTimeout(resolve, 0); }); },
          now: () => wrongClock,
        });
        // 4. Verpasste Abmeldung nur aus dieser Sitzung nachholen.
        const adopt = {
          fromThisSession: shouldAdoptSignOut({ markerAt: 5000, sessionStartedAt: 1000 }),
          fromBeforeSession: !shouldAdoptSignOut({ markerAt: 900, sessionStartedAt: 1000 }),
          withoutMarker: !shouldAdoptSignOut({ markerAt: null, sessionStartedAt: 1000 }),
          // Keine Zeitgrenze mehr: Ein lange schlafender Tab holt die Abmeldung nach.
          afterLongSleep: shouldAdoptSignOut({ markerAt: 5000, sessionStartedAt: 1000 }),
        };
        // 4b. Fremde Abmeldung: nur das eigene Konto wird gesperrt; Matrix,
        //     Bestände und gemeinsame Sitzung bleiben beim verantwortlichen
        //     Tab. Ein anderes Konto bleibt unangetastet.
        const foreignCalls: string[] = [];
        const foreignOwn = prepareForeignSignOut({
          messageUserId: user, ownUserId: user,
          lockWrites: () => { foreignCalls.push("lock"); },
        });
        const lockFailure = prepareForeignSignOut({
          messageUserId: user, ownUserId: user,
          lockWrites: () => { throw new Error("Speicher blockiert"); },
        });
        const foreignOtherCalls: string[] = [];
        const foreignOther = prepareForeignSignOut({
          messageUserId: user, ownUserId: "02b1c4f2-selbsttest-anderes",
          lockWrites: () => { foreignOtherCalls.push("lock"); },
        });
        const accountRules = {
          ownOnlyLocks: foreignOwn.handled && foreignOwn.locked && foreignOwn.ack === "locked"
            && foreignCalls.join(",") === "lock",
          lockFailureReported: lockFailure.handled && !lockFailure.locked
            && lockFailure.ack === "failed" && lockFailure.error === "Speicher blockiert",
          otherAccountUntouched: !foreignOther.handled && foreignOther.reason === "different-account"
            && foreignOther.ack === "skipped" && foreignOtherCalls.length === 0,
          withoutSessionSkipped: !foreignSignOutDecision({ messageUserId: user, ownUserId: null }).handle,
          otherSessionSkipped: !foreignSignOutDecision({
            messageUserId: user, ownUserId: user, messageSessionId: "sitzung-a", ownSessionId: "sitzung-b",
          }).handle,
          sameSessionHandled: foreignSignOutDecision({
            messageUserId: user, ownUserId: user, messageSessionId: "sitzung-a", ownSessionId: "sitzung-a",
          }).handle,
          unknownSessionHandled: foreignSignOutDecision({
            messageUserId: user, ownUserId: user, messageSessionId: null, ownSessionId: "sitzung-b",
          }).handle,
        };
        // 5. Sperrflag: Schreiben blockiert, bis es ausdrücklich aufgehoben wird.
        const allowedBefore = localWritesAllowed();
        lockLocalWrites(user, "Selbsttest Mehr-Tab");
        const blockedWhileLocked = !localWritesAllowed();
        // Ein lokaler Schreibversuch während der Sperre ist ein Fehler, kein
        // stiller Erfolg: Der Editor leert seinen Entwurf erst nach bestätigtem
        // IndexedDB-Commit.
        let lockedWriteRejected = false;
        try { assertLocalWritesAllowed(); } catch (error) {
          lockedWriteRejected = error instanceof LocalWritesLockedError && /Abmeldung/.test(error.message);
        }
        unlockLocalWrites();
        const allowedAfter = localWritesAllowed();
        let unlockedWriteAccepted = true;
        try { assertLocalWritesAllowed(); } catch { unlockedWriteAccepted = false; }
        // 6. Gescheiterte Abmeldung: Die Sitzung lebt weiter, also fallen Sperre
        //    und Merker dieses Tabs wieder; eine beendete Sitzung behält sie.
        lockLocalWrites(user, "Selbsttest gescheiterte Abmeldung");
        markLocalSignOut(user, 4711);
        const releaseRules = {
          keepWhenEnded: !shouldReleaseLocalWritesAfterSignOut({ sessionEnded: true, signOutFailed: false }),
          keepWhenUnknown: !shouldReleaseLocalWritesAfterSignOut({ sessionEnded: false, signOutFailed: false }),
          releaseWhenFailed: shouldReleaseLocalWritesAfterSignOut({ sessionEnded: false, signOutFailed: true }),
        };
        if (releaseRules.releaseWhenFailed) {
          clearLocalSignOutMarker(user);
          unlockLocalWrites();
        }
        const lockReleasedAfterFailure = localWritesAllowed() && localSignOutMarker(user) === null;
        unlockLocalWrites();
        clearLocalSignOutMarker(user);
        const checks = {
          ...messages,
          selfIgnored,
          partialAck: partial,
          timeoutBoundary: timeoutAt,
          completeAfterAllAcks: complete,
          silentTabTimesOut: silent.timedOut.join(",") === "tab-stumm" && silent.waitedMs >= 60,
          confirmationEndsWait: confirmed.locked.join(",") === "tab-a"
            && confirmed.acknowledged.join(",") === "tab-a"
            && confirmed.timedOut.length === 0 && confirmed.operationId === "vorgang-bestaetigt"
            && listener === null,
          operationBinding: wrongOperation.acknowledged.length === 0
            && wrongOperation.timedOut.join(",") === "tab-a",
          adoptRules: adopt.fromThisSession && adopt.fromBeforeSession && adopt.withoutMarker && adopt.afterLongSleep,
          accountRules: accountRules.ownOnlyLocks && accountRules.lockFailureReported
            && accountRules.otherAccountUntouched
            && accountRules.withoutSessionSkipped && accountRules.otherSessionSkipped
            && accountRules.sameSessionHandled && accountRules.unknownSessionHandled,
          lockBlocksWrites: allowedBefore && blockedWhileLocked && allowedAfter,
          localWriteFailsLoudly: lockedWriteRejected && unlockedWriteAccepted,
          failedSignOutReleasesLock: releaseRules.keepWhenEnded && releaseRules.keepWhenUnknown
            && releaseRules.releaseWhenFailed && lockReleasedAfterFailure,
        };
        const failedChecks = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        const ok = failedChecks.length === 0;
        return {
          ok,
          message: ok
            ? "Die Mehr-Tab-Abmeldung lässt nur den verantwortlichen Tab aufräumen und die Sitzung beenden; alle anderen sperren ihre Schreiber, bestätigen `locked` und übernehmen das Ergebnis. Sie übernimmt nur das eigene Konto und dieselbe Sitzung, verlangt je Abmeldung eine Vorgangskennung, zählt nur passende Bestätigungen, fährt bei stummen Tabs fort und gibt die Sperre nach einer gescheiterten Abmeldung wieder frei."
            : `Mehr-Tab-Abmeldung weicht ab: ${failedChecks.join(", ")}.`,
          details: { checks, silent, confirmed, wrongOperation, foreignOwn, accountRules },
        };
      },
    },
    {
      id: "pending-cleanup", label: "Ausstehende Nachbereinigung: ohne Anmeldung beim Start abschließen", kind: "logic",
      run: async () => {
        const userA = "pending-selftest-a";
        const userB = "pending-selftest-b";
        const saved = localStorage.getItem(PENDING_CLEANUP_STORAGE_KEY);
        try {
          removePendingCleanup(userA);
          removePendingCleanup(userB);
          const queued = enqueuePendingCleanup(userA, "signout", 1000)
            && enqueuePendingCleanup(userA, "session-ended", 900)
            && enqueuePendingCleanup(userB, "signout", 2000);
          const stored = listPendingCleanups();
          const checks = {
            queuedAndPersisted: queued && localStorage.getItem(PENDING_CLEANUP_STORAGE_KEY) !== null,
            oneEntryPerAccountKeepsReason: stored.length === 2
              && stored[0]?.userId === userA && stored[0]?.at === 900
              && stored[0]?.reason === "session-ended",
            skipsSignedInAccount: planPendingCleanups({
              entries: stored, activeUserId: userA, attempted: new Set(),
            }).map(entry => entry.userId).join(",") === userB,
          };
          const calls: Array<{ userId: string; matrix: boolean }> = [];
          const run = await runPendingCleanupQueue({
            activeUserId: null,
            entries: stored,
            purge: async (userId, includeMatrixStores) => {
              calls.push({ userId, matrix: includeMatrixStores });
              return userId === userA ? [] : ["Lokale Notizen konnten nicht vollständig gelöscht werden"];
            },
          });
          const remaining = listPendingCleanups();
          const failed = remaining.find(entry => entry.userId === userB);
          const runRules = {
            runsWithoutSessionInOrder: calls.map(call => call.userId).join(",") === `${userA},${userB}`
              && calls.every(call => call.matrix),
            removesOnlyClean: !remaining.some(entry => entry.userId === userA)
              && run.ran[0]?.removed === true && run.ran[1]?.removed === false,
            keepsFailureWithAttempt: failed?.attempts === 1
              && failed.lastProblems[0] === "Lokale Notizen konnten nicht vollständig gelöscht werden",
          };
          const all = { ...checks, ...runRules };
          const failedChecks = Object.entries(all).filter(([, ok]) => !ok).map(([name]) => name);
          const ok = failedChecks.length === 0;
          return {
            ok,
            message: ok
              ? "Die Nachbereinigung liegt als auftragsbezogene Warteschlange ohne Anmeldung vor, überspringt das aktive Konto, löscht nur mit sauberer Prüfung und hält Fehlversuche für den nächsten Start fest."
              : `Ausstehende Nachbereinigung weicht ab: ${failedChecks.join(", ")}.`,
            details: { checks: all, run },
          };
        } finally {
          removePendingCleanup(userA);
          removePendingCleanup(userB);
          if (saved === null) localStorage.removeItem(PENDING_CLEANUP_STORAGE_KEY);
          else localStorage.setItem(PENDING_CLEANUP_STORAGE_KEY, saved);
        }
      },
    },
    {
      id: "session-end-cleanup", label: "Sitzungsende ohne Abmeldung: Ablauf und Widerruf räumen auf", kind: "logic",
      run: async () => {
        const user = "5d2e8b7a-selftest-session-end";
        const now = 1_800_000_000_000;
        // 1. Wann räumt ein Sitzungsende auf? Nicht während der regulären
        //    Abmeldung, nicht ohne Benutzer, nicht doppelt – aber immer bei
        //    abgelaufener (Sekunden!) oder anderweitig beendeter Sitzung.
        const plans = {
          deliberateSkips: !planSessionEndCleanup({ userId: user, deliberate: true, now }).run,
          withoutUserSkips: !planSessionEndCleanup({ userId: null, deliberate: false, now }).run,
          expiredRuns: planSessionEndCleanup({ userId: user, deliberate: false, expiresAtSeconds: now / 1000 - 60, now }).reason === "expired",
          revokedRuns: planSessionEndCleanup({ userId: user, deliberate: false, expiresAtSeconds: now / 1000 + 3600, now }).reason === "ended-elsewhere",
          unknownExpiryRuns: planSessionEndCleanup({ userId: user, deliberate: false, expiresAtSeconds: null, now }).run,
          deduped: !planSessionEndCleanup({ userId: user, deliberate: false, now, handledAt: now - 1000 }).run
            && planSessionEndCleanup({ userId: user, deliberate: false, now, handledAt: now - 60_000 }).run,
        };
        // 2. Der Ablauf ist derselbe wie nach einer bestätigten Abmeldung:
        //    Merker und Sperre vor jedem await, dann Matrix, Löschen, Prüfen.
        const calls: string[] = [];
        const result = await runSessionEndCleanup({
          userId: user,
          before: ["global-search-recent", "theme"],
          markSignOut: () => { calls.push("mark"); },
          lockWrites: () => { calls.push("lock"); },
          disconnectMatrix: async () => { calls.push("matrix"); },
          purge: async () => { calls.push("purge"); return { matrixStores: 0 }; },
          after: () => { calls.push("after"); return ["theme"]; },
        });
        // 3. Ungesendete Änderungen werden vor dem Löschen gezählt und nach
        //    der Richtlinie verworfen: kein Upload ohne Sitzung, Verlust benannt.
        const countCalls: string[] = [];
        const unsent: ForcedSignOutPending = {
          noteWrites: 2, daySlipDays: 1, daySlipSettings: false, drafts: 3, recoveryKeyUnconfirmed: false,
        };
        const withPending = await runSessionEndCleanup({
          userId: user,
          before: ["global-search-recent", "theme"],
          reason: "expired",
          markSignOut: () => { countCalls.push("mark"); },
          lockWrites: () => { countCalls.push("lock"); },
          countPending: async () => { countCalls.push("count"); return unsent; },
          disconnectMatrix: async () => { countCalls.push("matrix"); },
          purge: async () => { countCalls.push("purge"); return { matrixStores: 0 }; },
          after: () => { countCalls.push("after"); return ["theme"]; },
        });
        const policyInput = { reason: "ended-elsewhere" as const, pending: { ...unsent, recoveryKeyUnconfirmed: true } };
        const policyFirst = planForcedSignOutDisposition(policyInput);
        const policySecond = planForcedSignOutDisposition(policyInput);
        // 4. Ein Matrixfehler hält das Löschen nicht auf und wird gemeldet.
        const matrixFailed = await runSessionEndCleanup({
          userId: user,
          before: ["theme"],
          markSignOut: () => {},
          lockWrites: () => {},
          disconnectMatrix: async () => { throw new Error("kein Netz"); },
          purge: async () => ({ matrixStores: 0 }),
          after: () => ["theme"],
        });
        const checks = {
          ...plans,
          order: calls.join(",") === "mark,lock,matrix,purge,after",
          clean: result.problems.length === 0 && result.matrixError === undefined
            && result.marked && result.locked && result.matrixDisconnected,
          unsentCountedBeforePurge: countCalls.join(",") === "mark,lock,count,matrix,purge,after",
          unsentDiscarded: withPending.loss?.discard.total === 6
            && withPending.loss?.recoveryKeyLost === false
            && withPending.problems.length === 0,
          noUploadWithoutSession: withPending.loss?.uploadAttempted === false
            && policyFirst.uploadAttempted === false,
          lossReported: hasForcedSignOutLoss(withPending.loss)
            && Boolean(withPending.loss?.description.includes("sofort gelöscht"))
            && Boolean(policyFirst.description.includes("Matrix-Wiederherstellungsschlüssel")),
          policyIdempotent: JSON.stringify(policySecond) === JSON.stringify(policyFirst),
          matrixErrorDoesNotStopPurge: matrixFailed.cleanup !== undefined
            && matrixFailed.matrixError === "kein Netz" && matrixFailed.problems.length === 0,
        };
        const failedChecks = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        const ok = failedChecks.length === 0;
        return {
          ok,
          message: ok
            ? "Ein Sitzungsende ohne Abmeldung (abgelaufenes Token, widerrufene Sitzung) setzt Merker und Schreibsperre, zählt ungesendete Änderungen vor dem Löschen und verwirft sie nach der Richtlinie (kein Upload ohne Sitzung, sofortiges Löschen, Verlust gemeldet), trennt Matrix, löscht die lokalen Bestände, prüft sie und meldet Reste; die reguläre Abmeldung und ein bereits aufgeräumtes Ende lösen keinen zweiten Lauf aus."
            : `Sitzungsende-Aufräumen weicht ab: ${failedChecks.join(", ")}.`,
          details: { checks, result, withPending, matrixFailed, policyFirst },
        };
      },
    },
    {
      id: "session-memory-reset", label: "Abmelden: Arbeitsspeicher ohne fremde Kontodaten", kind: "logic",
      run: async () => {
        // 1. Verbindliche Reihenfolge: Abfragen abbrechen, Realtime beenden,
        //    Cache leeren, globale Zustände zurücksetzen. Realtime endet vor
        //    dem Leeren, damit kein spätes Ereignis den Cache neu füllt.
        const calls: string[] = [];
        const clean = await runSessionMemoryReset({
          cancelQueries: async () => { calls.push("cancel"); },
          stopRealtime: async () => { calls.push(`realtime:${calls.includes("clear") ? "nach-clear" : "vor-clear"}`); },
          clearCache: () => { calls.push("clear"); },
          resetGlobalState: () => { calls.push("global"); },
        });
        // 2. Ein Fehlschlag hält die restlichen Schritte nicht auf; die Gründe
        //    werden gesammelt, und gemeldete Zustandsprobleme kommen dazu.
        const failingCalls: string[] = [];
        const failing = await runSessionMemoryReset({
          cancelQueries: async () => { failingCalls.push("cancel"); throw new Error("Abbruch fehlgeschlagen"); },
          stopRealtime: async () => { failingCalls.push("realtime"); throw new Error("Kanal bleibt offen"); },
          clearCache: () => { failingCalls.push("clear"); },
          resetGlobalState: () => { failingCalls.push("global"); return ["Meldungsliste nicht zurückgesetzt"]; },
        });
        // 3. Ohne registrierten globalen Zustand ist der letzte Schritt
        //    optional, und ein zweiter Lauf auf geleertem Stand ist folgenlos.
        const minimalCalls: string[] = [];
        const minimalInput = {
          cancelQueries: async () => { minimalCalls.push("cancel"); },
          stopRealtime: async () => { minimalCalls.push("realtime"); },
          clearCache: () => { minimalCalls.push("clear"); },
        };
        const minimal = await runSessionMemoryReset(minimalInput);
        // Aufrufe des ersten Laufs festhalten; der zweite Lauf kommt gleich dazu.
        const minimalFirstRunCalls = minimalCalls.join(",");
        const repeated = await runSessionMemoryReset(minimalInput);
        const checks = {
          order: calls.join(",") === "cancel,realtime:vor-clear,clear,global",
          allStepsReported: clean.canceledQueries && clean.realtimeEnded
            && clean.cacheCleared && clean.globalStateReset && clean.problems.length === 0,
          failuresDoNotStop: failingCalls.join(",") === "cancel,realtime,clear,global"
            && !failing.canceledQueries && !failing.realtimeEnded
            && failing.cacheCleared && failing.globalStateReset,
          problemsNamed: failing.problems.length === 3
            && failing.problems.some(problem => problem.includes("Abbruch fehlgeschlagen"))
            && failing.problems.some(problem => problem.includes("Kanal bleibt offen"))
            && failing.problems.some(problem => problem.includes("Meldungsliste")),
          optionalGlobalReset: minimalFirstRunCalls === "cancel,realtime,clear"
            && minimal.globalStateReset === false && minimal.problems.length === 0,
          repeatable: repeated.problems.length === 0 && repeated.cacheCleared
            && minimalCalls.length === 6,
        };
        const failedChecks = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        const ok = failedChecks.length === 0;
        return {
          ok,
          message: ok
            ? "Bei jeder Abmeldung werden laufende Abfragen abgebrochen, Realtime-Verbindungen vor dem Leeren des Caches beendet, der gesamte Query-Cache geleert und registrierte globale Zustände zurückgesetzt; Fehler eines Schritts halten die übrigen nicht auf, werden benannt und ein zweiter Lauf ist folgenlos."
            : `Arbeitsspeicher-Reset weicht ab: ${failedChecks.join(", ")}.`,
          details: { checks, clean, failing, minimal, repeated },
        };
      },
    },
    {
      id: "session-identity", label: "Sitzungen je Supabase-Sitzung statt je User-Agent", kind: "logic",
      run: async () => {
        const user = "8a1c6f6e-selftest-session-id";
        const sessionA: string = "1f0c3a7d-selftest-sitzung-a";
        const sessionB: string = "2a3b4c5d-selftest-sitzung-b";
        const b64 = (value: string): string => btoa(value).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
        const token = (payload: unknown): string => `kopf.${b64(JSON.stringify(payload))}.signatur`;
        // 1. Die Sitzungskennung kommt aus dem Token; ohne sie wird nicht geraten.
        const parsed = {
          fromClaim: sessionIdFromAccessToken(token({ sub: user, session_id: sessionA })) === sessionA,
          fromShortClaim: sessionIdFromAccessToken(token({ sid: sessionB })) === sessionB,
          withoutClaim: sessionIdFromAccessToken(token({ sub: user })) === null,
          brokenToken: sessionIdFromAccessToken("kein.jwt") === null && sessionIdFromAccessToken(null) === null,
        };
        // 2. Eine Gerätekennung entsteht einmal je Browser und bleibt stabil.
        const memory: Record<string, string> = {};
        const storage = { getItem: (key: string) => memory[key] ?? null, setItem: (key: string, value: string) => { memory[key] = value; } };
        const first = readDeviceId(storage);
        const second = readDeviceId(storage);
        // 3. Zwei Rechner mit gleichem User-Agent bleiben zwei Sitzungen: Die
        //    Zeile trägt die Sitzungskennung, gelöscht wird nur die eigene.
        const planA = planSessionTracking({ userId: user, sessionId: sessionA, deviceId: first });
        const planB = planSessionTracking({ userId: user, sessionId: sessionB, deviceId: second });
        const checks = {
          ...parsed,
          deviceIdStable: Boolean(first) && first === second && Boolean(memory.device_id),
          separateRows: planA.track && planB.track
            && planA.row?.session_id === sessionA && planB.row?.session_id === sessionB
            && planA.row?.session_id !== planB.row?.session_id,
          noRowWithoutSessionId: !planSessionTracking({ userId: user, sessionId: null, deviceId: first }).track,
          removalScopedToSession: planSessionRemoval({ userId: user, sessionId: sessionA, deviceId: first }).by === "session"
            && JSON.stringify(planSessionRemoval({ userId: user, sessionId: null, deviceId: first })) === JSON.stringify({ by: "device", deviceId: first }),
          currentOnlyOwnSession: isCurrentSessionRow({ session_id: sessionA }, { sessionId: sessionA })
            && !isCurrentSessionRow({ session_id: sessionB }, { sessionId: sessionA }),
        };
        const failedChecks = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        const ok = failedChecks.length === 0;
        return {
          ok,
          message: ok
            ? "Jede Anmeldung ist eine eigene Sitzungszeile über die Supabase-Sitzungskennung; zwei Rechner mit gleichem User-Agent bleiben getrennt, beim Abmelden wird nur die eigene Zeile gelöscht, und nur die laufende Sitzung gilt als aktuell."
            : `Sitzungsidentität weicht ab: ${failedChecks.join(", ")}.`,
          details: { checks, planA, planB },
        };
      },
    },
    {
      id: "session-row-after-signout", label: "Sitzungszeile erst nach bestätigtem Sitzungsende löschen", kind: "logic",
      run: async () => {
        const user = "8a1c6f6e-5b2d-4f1e-9a3c-7d4b2e1f0c3a";
        const sessionId = "selbsttest-sitzung";
        const calls: Array<{ userId: string; accessToken: string; scope: { by: string; sessionId?: string } }> = [];
        const deleteRow = async (request: { userId: string; accessToken: string; scope: { by: string; sessionId?: string } }) => {
          calls.push(request);
          return { ok: true, status: 204 };
        };
        const base = {
          userId: user, sessionId, deviceId: "selbsttest-geraet", accessToken: "selbsttest-token", deleteRow,
        } as const;
        // Vor dem bestätigten Ende: kein DELETE, die Zeile bleibt sichtbar.
        const before = await removeSessionRowAfterSignOut({ ...base, sessionEnded: false });
        const callsBeforeEnd = calls.length;
        // Erst danach genau die eigene Zeile mit dem alten Token löschen.
        const after = await removeSessionRowAfterSignOut({ ...base, sessionEnded: true });
        const rejected = await removeSessionRowAfterSignOut({
          ...base, sessionEnded: true,
          deleteRow: async () => ({ ok: false, status: 401 }),
        });
        const checks = {
          noDeleteBeforeConfirmedEnd: !before.attempted && callsBeforeEnd === 0,
          deletesOwnSessionAfterEnd: after.removed && calls.length === 1
            && calls[0]?.userId === user
            && calls[0]?.scope.by === "session"
            && calls[0]?.scope.sessionId === sessionId
            && calls[0]?.accessToken === "selbsttest-token",
          rejectionReported: !rejected.removed && rejected.problem?.includes("HTTP 401") === true,
          noDeleteWithoutToken: !(await removeSessionRowAfterSignOut({ ...base, sessionEnded: true, accessToken: null })).removed,
        };
        const failedChecks = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        const ok = failedChecks.length === 0;
        return {
          ok,
          message: ok
            ? "Die eigene Sitzungszeile bleibt während der Abmeldung bestehen und wird erst nach bestätigtem Sitzungsende mit dem noch gültigen Access-Token gelöscht; scheitert die Abmeldung, bleibt sie sichtbar."
            : `Sitzungszeile weicht ab: ${failedChecks.join(", ")}.`,
          details: { checks, calls, before, after, rejected },
        };
      },
    },
    {
      id: "signout-sequence", label: "Abmelden: erst begrenzt synchronisieren, dann zählen, dann Matrix trennen und immer abmelden", kind: "logic",
      run: async () => {
        const user = "8a1c6f6e-5b2d-4f1e-9a3c-7d4b2e1f0c3a";
        const matrixId = "@anna:matrix.org";
        const owner = `matrix_owner:${matrixId}:${user}`;
        // 1. Der Sync läuft vor dem Zählen.
        let synced = false;
        let countedAfterSync = false;
        const preparation = await prepareSignOut({
          userId: user,
          budgetMs: 50,
          sync: async () => { synced = true; return { budgetMs: 50, outcomes: [], note: "Wartende Änderungen wurden vor der Abmeldung übertragen." }; },
          countPendingWrites: async () => { countedAfterSync = synced; return 0; },
          keys: () => [owner, `quick-note-draft:${user}:t1:capture`, `office-feedback-draft:t1:${user}:e1`],
        });
        // 2. Ein hängender Flush blockiert die Abmeldung nicht (Budget 30 ms).
        const unregisterHang = registerLocalFlush({ id: "selftest-hang", label: "Hänger", flush: () => new Promise<void>(() => {}) });
        const unregisterOk = registerLocalFlush({ id: "selftest-ok", label: "Notizen", flush: async () => undefined });
        const syncStarted = Date.now();
        const bounded = await flushLocalChanges({ budgetMs: 30 });
        const syncElapsed = Date.now() - syncStarted;
        unregisterHang(); unregisterOk();
        // 2b. Ein Flush, der `false` zurückgibt, hat nichts übertragen und darf nicht als Erfolg gelten.
        const unregisterFalse = registerLocalFlush({ id: "selftest-false", label: "Tageszettel", flush: async () => false });
        const refused = await flushLocalChanges({ budgetMs: 200 });
        unregisterFalse();
        // 2c. Der unbestätigte Sync ist selbst ein Warnfall – auch wenn der lokale
        //     Zähler nichts Offenes mehr findet. Sonst sähe die Abmeldung wie ein Erfolg aus.
        const failedSyncWarning = (await prepareSignOut({
          userId: user,
          sync: async () => refused,
          countPendingWrites: async () => 0,
          keys: () => [],
        })).warning;
        // 3. Reihenfolge: Matrix awaited trennen, löschen, prüfen, Sitzung beenden.
        const calls: string[] = [];
        const ordered = await performSignOut({
          userId: user,
          before: [owner, `matrix_recovery_key:${matrixId}`],
          disconnectMatrix: async () => { calls.push("matrix"); },
          purge: async () => { calls.push("purge"); return { matrixStores: 2 }; },
          after: () => [],
          expectedMatrixStores: 2,
          endSession: async () => { calls.push("session"); },
        });
        // 4. Auch bei Fehlern endet die Sitzung; Restbestände werden gemeldet.
        const callsOnFailure: string[] = [];
        const failed = await performSignOut({
          userId: user,
          before: [],
          disconnectMatrix: async () => { callsOnFailure.push("matrix"); },
          purge: async () => { throw new Error("Speicher blockiert"); },
          endSession: async () => { callsOnFailure.push("session"); },
        });
        const leftovers = verifyLocalCleanup({
          before: [`quick-note-draft:${user}:t1:capture`],
          after: [`quick-note-draft:${user}:t1:capture`],
          userId: user,
          cleanup: { matrixStores: 1 },
          expectedMatrixStores: 2,
        });
        const checks = {
          syncRunsFirst: synced && countedAfterSync,
          draftsCountedAfterSync: preparation.pendingDrafts === 2
            && preparation.warning.required
            && preparation.warning.description.includes("Entwürfe"),
          boundedSync: bounded.outcomes.some(outcome => outcome.id === "selftest-hang" && outcome.status === "timeout")
            && bounded.outcomes.some(outcome => outcome.id === "selftest-ok" && outcome.status === "synced")
            && syncElapsed < 1500,
          falseFlushIsNotSuccess: refused.outcomes.find(outcome => outcome.id === "selftest-false")?.status === "failed"
            && !refused.note.includes("wurden vor der Abmeldung übertragen")
            && refused.note.includes("Tageszettel"),
          failedSyncWarnsWithoutCounters: failedSyncWarning.required
            && failedSyncWarning.syncIncomplete
            && failedSyncWarning.syncTargets.includes("Tageszettel")
            && failedSyncWarning.description.includes("nicht bestätigt"),
          orderMatrixPurgeSession: calls.join(",") === "matrix,purge,session",
          sessionAlwaysEnds: callsOnFailure.join(",") === "matrix,session"
            && failed.sessionEnded && failed.problems.join(" ").includes("Speicher blockiert"),
          leftoversReported: leftovers.join(" ").includes("blieben nach der Abmeldung liegen")
            && leftovers.join(" ").includes("Schlüsselspeicher blieb belegt"),
          cleanRunHasNoProblems: ordered.problems.length === 0 && ordered.sessionEnded,
        };
        const failedChecks = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        const ok = failedChecks.length === 0;
        return {
          ok,
          message: ok
            ? "Die Abmeldung überträgt zuerst begrenzt, zählt danach den verbleibenden Verlust samt Entwürfen, trennt Matrix awaited, prüft das Löschen und beendet die Sitzung in jedem Fall."
            : `Abmeldereihenfolge weicht ab: ${failedChecks.join(", ")}.`,
          details: { checks, calls, callsOnFailure, bounded, leftovers },
        };
      },
    },
    {
      id: "abortable-sync", label: "Abmelden: laufende Synchronisation wirklich abbrechen", kind: "logic",
      run: async () => {
        const user = "8a1c6f6e-5b2d-4f1e-9a3c-7d4b2e1f0c3a";
        // 1. Das Zeitlimit löst das AbortSignal aus; der Flush beendet sich,
        //    statt im Hintergrund weiterzuschreiben.
        const signals: AbortSignal[] = [];
        let stopped = false;
        const unregister = registerLocalFlush({
          id: "selftest-abortable",
          label: "Abbrechbar",
          flush: signal => new Promise<void>(resolve => {
            signals.push(signal);
            signal.addEventListener("abort", () => { stopped = true; resolve(); }, { once: true });
          }),
        });
        const timed = await flushLocalChanges({ budgetMs: 25 });
        unregister();
        const seen = signals[0];
        // 2. Vor jedem weiteren Schreibvorgang wird der Sitzungszustand geprüft:
        //    Abbruch, Schreibsperre, fremdes Konto oder fehlendes Konto stoppen.
        const gate = {
          noSessionYetAllowed: syncWriteAllowed({ aborted: false, writesLocked: false, sessionUserId: null, expectedUserId: user }),
          sameSessionAllowed: syncWriteAllowed({ aborted: false, writesLocked: false, sessionUserId: user, expectedUserId: user }),
          otherAccountBlocked: !syncWriteAllowed({ aborted: false, writesLocked: false, sessionUserId: "02b1c4f2-andere", expectedUserId: user }),
          abortBlocked: !syncWriteAllowed({ aborted: true, writesLocked: false, sessionUserId: user, expectedUserId: user }),
          lockBlocked: !syncWriteAllowed({ aborted: false, writesLocked: true, sessionUserId: user, expectedUserId: user }),
          missingAccountBlocked: !syncWriteAllowed({ aborted: false, writesLocked: false, sessionUserId: null, expectedUserId: "" }),
        };
        const controller = new AbortController();
        controller.abort("Zeitlimit");
        let assertStops = false;
        try {
          assertSyncWriteAllowed(user, controller.signal);
        } catch (error) {
          assertStops = error instanceof SyncSessionEndedError;
        }
        // Die Abmeldung meldet alle im Browser angemeldeten Flushes (z. B. Notizen
        // und Tageszettel). Der Prüfpunkt darf deshalb nicht den ersten Eintrag
        // nehmen, sondern muss sein eigenes Ziel über die ID suchen.
        const timedOut = timed.outcomes.find(outcome => outcome.id === "selftest-abortable")?.status === "timeout";
        const checks = {
          timedOut,
          signalDelivered: seen?.aborted === true,
          flushStopped: stopped,
          noteNamesTimeout: timed.note.includes("Zeitlimit"),
          gate: gate.noSessionYetAllowed && gate.sameSessionAllowed && gate.otherAccountBlocked
            && gate.abortBlocked && gate.lockBlocked && gate.missingAccountBlocked,
          assertStops,
        };
        const failedChecks = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        const ok = failedChecks.length === 0;
        return {
          ok,
          message: ok
            ? "Das Abmelde-Zeitlimit bricht die laufende Synchronisation über ein AbortSignal wirklich ab; vor jedem weiteren Schreibvorgang prüft sie Abbruch, Schreibsperre und aktuelles Konto und endet sonst, statt nach der Bereinigung weiterzuschreiben."
            : `Abbrechbare Synchronisation weicht ab: ${failedChecks.join(", ")}.`,
          details: { checks, timed, gate },
        };
      },
    },
    {
      id: "signout-cleanup-notice", label: "Abmelden: Reste ausdrücklich melden und erneut bereinigen", kind: "logic",
      run: async () => {
        const user = "8a1c6f6e-5b2d-4f1e-9a3c-7d4b2e1f0c3a";
        const before = [
          `matrix_owner:@anna:matrix.org:${user}`,
          `quick-note-draft:${user}:tenant-a:note-1`,
          `local_data_signout:${user}`,
        ];
        const leftover = buildSignOutCleanupReport({
          userId: user, before, after: [`quick-note-draft:${user}:tenant-a:note-1`], at: 1000,
        });
        const clean = buildSignOutCleanupReport({ userId: user, before, after: [], at: 1000 });
        const blocked = buildSignOutCleanupReport({
          userId: user, before, after: [], problems: ["Lokale Notizen konnten nicht vollständig gelöscht werden: blockiert"], at: 1000,
        });
        const retried = retrySignOutCleanupReport(leftover, {
          after: [], results: { "local-data": { ok: true } }, at: 2000,
        });
        const split = buildSignOutCleanupReport({
          userId: user, before, after: [], at: 1000,
          failures: [
            { step: "push", message: "Push-Zustellung nicht freigegeben" },
            { step: "memory", message: "Arbeitsspeicher nicht zurückgesetzt" },
          ],
        });
        const localOnly = retrySignOutCleanupReport(split, {
          after: [], results: { "local-data": { ok: true } }, at: 2000,
        });
        const pushRetried = retrySignOutCleanupReport(localOnly, {
          after: [], results: { push: { ok: true } }, at: 3000,
        });
        const splitNotice = describeCleanupNotice(split);
        const leftoverNotice = describeCleanupNotice(leftover);
        const checks = {
          leftoverNeedsAttention: !leftover.resolved && cleanupNeedsAttention(leftover)
            && leftover.remaining.length === 1 && describeCleanupRemainder(leftover).includes("1 lokaler Bestand"),
          noticeSeparatesStepsFromLeftovers: splitNotice.title === "Offene Schritte bei der Abmeldung"
            && !/lokal|Bestände/i.test(splitNotice.description)
            && splitNotice.description.includes("Teilschritte")
            && leftoverNotice.title === "Lokale Daten blieben zurück"
            && leftoverNotice.description.includes("lokalen Bestände"),
          cleanIsQuiet: clean.resolved && !cleanupNeedsAttention(clean) && describeCleanupRemainder(clean) === "",
          deleteErrorNeedsAttention: cleanupNeedsAttention(blocked) && describeCleanupRemainder(blocked).includes("offener Schritt"),
          retrySettles: retried.attempts === 2 && retried.resolved && retried.remaining.length === 0
            && retried.plannedKeys.join(",") === leftover.plannedKeys.join(","),
          failuresStaySeparate: localOnly.failures.length === 2 && localOnly.resolved === false
            && pushRetried.failures.length === 1 && pushRetried.failures[0].step === "memory",
          scopeStaysOwn: leftover.plannedKeys.includes(`matrix_owner:@anna:matrix.org:${user}`)
            && !leftover.plannedKeys.includes(`matrix_owner:@bea:matrix.org:${user}`),
        };
        const failedChecks = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        const ok = failedChecks.length === 0;
        return {
          ok,
          message: ok
            ? "Reste der Abmeldung werden dem Nutzer gemeldet, jeder fehlgeschlagene Teilschritt bleibt einzeln gespeichert, und eine Wiederholung ersetzt nur den tatsächlich wiederholten Schritt; Erfolg gilt erst ohne Reste und ohne offene Schritte."
            : `Bereinigungsmeldung weicht ab: ${failedChecks.join(", ")}.`,
          details: { checks, leftover, clean, blocked, retried, split, localOnly, pushRetried, splitNotice, leftoverNotice },
        };
      },
    },
    {
      id: "cleanup-session-binding", label: "Schneller Kontowechsel: Bereinigung bleibt an die alte Sitzung gebunden", kind: "logic",
      run: async () => {
        const anna = "8a1c6f6e-5b2d-4f1e-9a3c-7d4b2e1f0c3a";
        const bea = "b1c2d3e4-5f60-4718-9a2b-3c4d5e6f7a8b";
        const previousBinding = activeCleanupSession();
        resetActiveCleanupSession();
        setActiveCleanupSession({ userId: anna, sessionKey: "sid-anna" });
        const lease = captureCleanupLease(anna);
        const validDuringOldSession = lease.isCurrent();
        setActiveCleanupSession({ userId: bea, sessionKey: "sid-bea" });
        const blockedByOtherAccount = !lease.isCurrent();
        setActiveCleanupSession({ userId: anna, sessionKey: "sid-anna-neu" });
        const blockedByNewSession = !lease.isCurrent();
        resetActiveCleanupSession();
        const noSessionLease = noActiveSessionLease();
        const allowedWithoutLogin = noSessionLease.isCurrent();
        setActiveCleanupSession({ userId: bea, sessionKey: "sid-bea" });
        const blockedAfterLogin = !noSessionLease.isCurrent();
        resetActiveCleanupSession();
        // Der Selbsttest läuft in der echten Anwendung: die aktive Sitzung
        // wiederherstellen, damit spätere Bereinigungen nicht entwaffnet sind.
        setActiveCleanupSession(previousBinding);
        const checks = {
          validDuringOldSession,
          blockedByOtherAccount,
          blockedByNewSession,
          allowedWithoutLogin,
          blockedAfterLogin,
        };
        const failedChecks = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        const ok = failedChecks.length === 0;
        return {
          ok,
          message: ok
            ? "Asynchrone Bereinigungen tragen eine Lease auf Konto und Sitzungskennung: Nach dem Sitzungsende dürfen sie ohne Anmeldung weiterlaufen, eine neue Anmeldung – auch dieselbe Person in einer neuen Sitzung – macht sie ungültig, und Hintergrundarbeit ohne Sitzung stoppt beim ersten Login."
            : `Sitzungsbindung der Bereinigung weicht ab: ${failedChecks.join(", ")}.`,
          details: { checks },
        };
      },
    },
    {
      id: "matrix-server-revocation", label: "Abmelden entwertet den Matrix-Zugang am Homeserver", kind: "logic",
      run: async () => {
        const revoked = await revokeMatrixServerSessionForSignOut({
          invoke: async () => ({ data: { report: { revoked: 1, alreadyInvalid: 0, failed: 0, keptRows: 0, outcomes: [] } } }),
        });
        const alreadyInvalid = await revokeMatrixServerSessionForSignOut({
          invoke: async () => ({ data: { report: { revoked: 0, alreadyInvalid: 1, failed: 0, keptRows: 0, outcomes: [] } } }),
        });
        const failed = await revokeMatrixServerSessionForSignOut({
          invoke: async () => ({
            data: { report: { revoked: 0, alreadyInvalid: 0, failed: 1, keptRows: 1, outcomes: [{ tenantId: "t1", status: "failed", error: "Homeserver nicht erreichbar" }] } },
          }),
        });
        const skipped = await revokeMatrixServerSessionForSignOut({
          invoke: async () => { throw new Error("darf nicht aufgerufen werden"); },
          shouldContinue: () => false,
        });
        const checks = {
          revoked: revoked.status === "revoked" && revoked.problems.length === 0,
          alreadyInvalid: alreadyInvalid.status === "already-invalid" && alreadyInvalid.problems.length === 0,
          failureIsVisible: failed.status === "failed" && failed.problems.join(" ").includes("Homeserver nicht erreichbar"),
          abortBeforeCall: skipped.status === "skipped" && skipped.problems.length === 0,
        };
        const failedChecks = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        const ok = failedChecks.length === 0;
        return {
          ok,
          message: ok
            ? "Die Abmeldung entwertet den Matrix-Zugang best-effort am Homeserver: bestätigte Abmeldung und bereits ungültiger Token gelten als erledigt, ein Fehlschlag bleibt mit Arbeitsbereich und Grund im Abmeldebericht, und eine neue Sitzung verhindert den Aufruf."
            : `Matrix-Server-Entwertung weicht ab: ${failedChecks.join(", ")}.`,
          details: { checks, revoked, alreadyInvalid, failed, skipped },
        };
      },
    },
    {
      id: "recovery-key-backup", label: "Matrix-Schlüssel: einmal anzeigen, Kopie bestätigen, sonst warnen", kind: "logic",
      run: async () => {
        const user = "8a1c6f6e-5b2d-4f1e-9a3c-7d4b2e1f0c3a";
        const matrixId = "@anna:matrix.org";
        const owner = `matrix_owner:${matrixId}:${user}`;
        const recovery = `matrix_recovery_key:${matrixId}`;
        const confirmation = matrixRecoveryConfirmationKey(matrixId);
        const unconfirmed = planSignOutWarning({ keys: [owner, recovery], userId: user, pendingWrites: 0 });
        const confirmed = planSignOutWarning({ keys: [owner, recovery, confirmation], userId: user, pendingWrites: 0 });
        const checks = {
          noKeyNoState: matrixRecoveryKeyBackupState([owner], user) === "none",
          generatedButUnconfirmed: matrixRecoveryKeyBackupState([owner, recovery], user) === "unconfirmed",
          confirmedCopy: matrixRecoveryKeyBackupState([owner, recovery, confirmation], user) === "confirmed",
          confirmationIsOwned: classifyLocalDataKey(confirmation, localDataIdentity(user, [owner]))?.id
            === "matrix-recovery-key-confirmation",
          warnsWithoutCopy: unconfirmed.required && unconfirmed.losesRecoveryKey
            && unconfirmed.description.includes("keine zweite Kopie bestätigt"),
          quietWithCopy: !confirmed.required && !confirmed.losesRecoveryKey && confirmed.description === "",
          passphraseRule: recoveryPassphraseError("") !== null
            && recoveryPassphraseError("zu-kurz") !== null
            && recoveryPassphraseError("eine ausreichend lange passphrase") === null,
        };
        const failedChecks = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        const ok = failedChecks.length === 0;
        return {
          ok,
          message: ok
            ? "Der Schlüssel wird erst nach der Wahl erzeugt, die Kopie ausdrücklich bestätigt; ohne Bestätigung warnt die Abmeldung, mit Bestätigung nicht."
            : `Schlüssel-Sicherung weicht ab: ${failedChecks.join(", ")}.`,
          details: { checks, unconfirmed, confirmed },
        };
      },
    },
    {
      id: "recovery-key-backup-verification", label: "Schlüsselsicherung: technisch geprüft statt bestätigt", kind: "logic",
      run: async () => {
        const goodFacts = {
          secretStorage: { ready: true, defaultKeyId: "key-1", secretStorageKeyValidityMap: { "m.cross_signing.master": true, "m.megolm_backup.v1": true } },
          activeBackupVersion: "7",
          backupTrust: { trusted: true, matchesDecryptionKey: true },
        };
        const ready = verifyRecoveryBackup(goodFacts);
        const noSecretStorage = verifyRecoveryBackup({ ...goodFacts, secretStorage: { ready: false } });
        const unreadableSecrets = verifyRecoveryBackup({
          ...goodFacts,
          secretStorage: { ...goodFacts.secretStorage, secretStorageKeyValidityMap: { "m.cross_signing.master": true, "m.megolm_backup.v1": false } },
        });
        const noBackup = verifyRecoveryBackup({ ...goodFacts, activeBackupVersion: null, backupTrust: null });
        const untrusted = verifyRecoveryBackup({ ...goodFacts, backupTrust: { trusted: false, matchesDecryptionKey: true } });
        const wrongKey = verifyRecoveryBackup({ ...goodFacts, backupTrust: { trusted: true, matchesDecryptionKey: false } });
        const apiFailure = await readRecoveryBackupFacts({
          getSecretStorageStatus: async () => { throw new Error("kaputt"); },
          getActiveSessionBackupVersion: async () => { throw new Error("kaputt"); },
          getKeyBackupInfo: async () => ({ version: "7" }),
          isKeyBackupTrusted: async () => { throw new Error("kaputt"); },
        });
        const checks = {
          readyNeedsEverything: ready.ok && ready.problems.length === 0 && ready.verified.storedSecretsReadable,
          withoutSecretStorageBlocked: !noSecretStorage.ok
            && noSecretStorage.problems.includes("Secret Storage ist nicht eingerichtet oder nicht entsperrt."),
          unreadableSecretBlocked: !unreadableSecrets.ok && !unreadableSecrets.verified.storedSecretsReadable,
          withoutBackupBlocked: !noBackup.ok
            && noBackup.problems.includes("Es ist keine aktive Schlüsselsicherung eingerichtet."),
          untrustedBlocked: !untrusted.ok && untrusted.problems.some(problem => problem.includes("vertrauenswürdigen Gerät")),
          wrongKeyBlocked: !wrongKey.ok && wrongKey.problems.some(problem => problem.includes("passt nicht")),
          readErrorsNeverSucceed: verifyRecoveryBackup(apiFailure).ok === false && apiFailure.secretStorage === null,
        };
        const failedChecks = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        const ok = failedChecks.length === 0;
        return {
          ok,
          message: ok
            ? "Die Sicherung gilt nur als bestätigt, wenn Secret Storage bereit ist, die gespeicherten Geheimnisse mit dem Schlüssel lesbar sind und eine vertrauenswürdige Schlüsselsicherung passt; Lesefehler sind Fehlschläge."
            : `Sicherungsprüfung weicht ab: ${failedChecks.join(", ")}.`,
          details: { checks, ready, noSecretStorage, unreadableSecrets, noBackup, untrusted, wrongKey },
        };
      },
    },
    {
      id: "local-purge-scope", label: "Notizen: lokale Bereinigung trifft nur den abgemeldeten Benutzer", kind: "logic",
      run: async () => {
        const plan = planLocalPurge({
          userId: "alice",
          snapshotScopes: ["alice:tenant-a", "alice:tenant-b", "alicia:tenant-a"],
          outboxScopes: ["alice:tenant-a", "alice:tenant-c", "bob:tenant-a"],
          draftKeys: [
            draftStorageKey("alice", "tenant-a", "capture"),
            draftStorageKey("alice", "tenant-b", "edit:1"),
            draftStorageKey("alicia", "tenant-a", "capture"),
            "theme",
          ],
        });
        const checks = {
          snapshots: plan.snapshotScopes.join(",") === "alice:tenant-a,alice:tenant-b",
          outbox: plan.outboxScopes.join(",") === "alice:tenant-a,alice:tenant-c",
          drafts: plan.draftKeys.length === 2
            && plan.draftKeys.every(key => key.startsWith("quick-note-draft:alice:")),
          foreignUserKept: !plan.snapshotScopes.some(scope => scope.startsWith("alicia:"))
            && !plan.outboxScopes.includes("bob:tenant-a"),
          unrelatedStorageKept: !plan.draftKeys.includes("theme"),
        };
        const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        const ok = failed.length === 0;
        return {
          ok,
          message: ok
            ? "Abmeldung löscht alle Arbeitsbereiche des Benutzers, aber keine fremden Profile und keine fremden Speicherbereiche."
            : `Bereinigung greift falsch: ${failed.join(", ")}.`,
          details: { checks, plan },
        };
      },
    },
    {
      id: "notification-types", label: "Notiz-Meldungstypen sind für den Mandanten geseedet",
      run: async (ctx) => {
        const required = ["note_follow_up", "quick_note_shared"];
        // Die SELECT-Policy zeigt nur aktive Typen des eigenen Mandanten; ein fehlender
        // Treffer bedeutet daher „nicht vorhanden oder inaktiv“.
        const { data, error } = await supabase
          .from("notification_types")
          .select("name")
          .eq("tenant_id", ctx.tenantId)
          .in("name", required);
        if (error) return { ok: false, message: describeError(error) };
        const rows = data ?? [];
        const missing = required.filter((name) => !rows.some((row) => row.name === name));
        const ok = missing.length === 0;
        return {
          ok,
          message: ok
            ? "Wiedervorlage- und Freigabe-Meldungen haben je Mandant einen aktiven Typ."
            : "Meldungstypen fehlen oder sind inaktiv; create_notification würde NULL liefern und der /notes-Deep-Link liefe ins Leere.",
          details: { required, missing },
        };
      },
    },
    {
      id: "share-notification-tenant", label: "Notiz-Freigabe meldet im Mandanten der Notiz",
      run: async (ctx) => {
        const { data, error } = await supabase.rpc("quick_note_share_notification_selftest", { p_tenant: ctx.tenantId });
        if (error) return { ok: false, message: describeError(error) };
        const result = data as { ok?: boolean; skipped?: string; message?: string; delivered?: number } | null;
        if (result?.skipped) return { ok: true, skipped: result.skipped, message: result.skipped };
        const ok = result?.ok === true;
        return {
          ok,
          message: ok
            ? "Freigabe-Meldung landet genau einmal im Mandanten der Notiz."
            : result?.message ?? `Freigabe-Meldung fehlt oder liegt im falschen Mandanten (${result?.delivered ?? 0} Treffer).`,
          details: { delivered: result?.delivered },
        };
      },
    },
    {
      id: "create", label: "Notiz mit Priorität, Farbe und Schlagworten anlegen", critical: true,
      run: async (ctx) => {
        const title = `${SELFTEST_PREFIX} Notiz (${ctx.runId})`;
        const content = `<p>${SELFTEST_MARKER} Rückruf Bürgerin wegen Lärmschutz</p>`;
        const noteId = crypto.randomUUID();
        // Clients haben seit dem Entzug des INSERT-Rechts (Audit QN-14) keine
        // Tabellenrechte mehr: Neuanlage ausschließlich über die Speicher-RPC.
        const created = await supabase.rpc("save_quick_note", {
          p_tenant_id: ctx.tenantId,
          p_note_id: noteId,
          p_operation_id: crypto.randomUUID(),
          p_actor_id: ctx.userId,
          p_title: title,
          p_content: content,
          // Ein Create hat keinen Basisstand; die generierten Typen führen die Nullability nicht.
          p_base_revision: null as unknown as number,
          p_create: true,
          p_color: "#f59e0b",
          p_is_pinned: false,
        });
        if (created.error) return { ok: false, message: describeError(created.error) };
        const revision = (created.data as { revision?: number } | null)?.revision ?? 1;
        // Priorität, Kategorie und Schlagworte sind Metadaten und laufen wie in
        // der Oberfläche über update_quick_note mit Revisionsvergleich.
        const patched = await supabase.rpc("update_quick_note", {
          p_tenant_id: ctx.tenantId,
          p_note_id: noteId,
          p_operation_id: crypto.randomUUID(),
          p_actor_id: ctx.userId,
          // Die generierten RPC-Typen führen die SQL-Nullability nicht.
          p_base_revision: revision as unknown as number,
          p_patch: { priority_level: 2, category: "general", tags: ["selbsttest", "lärmschutz"] },
        });
        if (patched.error) return { ok: false, message: describeError(patched.error) };
        ctx.trackRecord({ table: "quick_notes", id: noteId });
        ctx.data.noteId = noteId;
        return expectFields("quick_notes", noteId, {
          title, content, color: "#f59e0b", priority_level: 2, category: "general",
          tags: ["selbsttest", "lärmschutz"], is_pinned: false, is_archived: false,
        }, "Notiz");
      },
    },
    {
      id: "tenant-boundary", label: "Mandantengrenze und Schreibrechte: keine fremde Zeile, kein direktes INSERT", kind: "workflow",
      run: async (ctx) => {
        const id = ctx.data.noteId as string;
        const foreignTenant = crypto.randomUUID();
        // Auch im eigenen Mandanten darf die Tabelle nicht direkt beschrieben
        // werden; das Recht ist entzogen, die Anlage läuft über save_quick_note.
        const ownInsert = await supabase.from("quick_notes").insert({
          title: `${SELFTEST_PREFIX} Direkt (${ctx.runId})`,
          content: `<p>${SELFTEST_MARKER} darf nicht entstehen</p>`,
          user_id: ctx.userId,
          tenant_id: ctx.tenantId,
        }).select("id");
        const foreignInsert = await supabase.from("quick_notes").insert({
          title: `${SELFTEST_PREFIX} Fremd (${ctx.runId})`,
          content: `<p>${SELFTEST_MARKER} darf nicht entstehen</p>`,
          user_id: ctx.userId,
          tenant_id: foreignTenant,
        }).select("id");
        const foreignUpdate = await supabase
          .from("quick_notes")
          .update({ is_pinned: true })
          .eq("id", id)
          .eq("tenant_id", foreignTenant)
          .select("id");
        const rlsDenied = (result: { error: { code?: string; message: string } | null }) =>
          Boolean(result.error) && (result.error?.code === "42501" || /row-level security|Kein Zugriff/i.test(result.error?.message ?? ""));
        const checks = {
          ownInsertDenied: rlsDenied(ownInsert),
          foreignInsertDenied: rlsDenied(foreignInsert),
          foreignUpdateInvisible: !foreignUpdate.error && (foreignUpdate.data ?? []).length === 0,
        };
        const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        const ok = failed.length === 0;
        return {
          ok,
          message: ok
            ? "Ein direktes INSERT scheitert am entzogenen Tabellenrecht; die Mandantengrenze weist Notizen in fremden Mandanten ab und macht Zeilen außerhalb der eigenen Mitgliedschaft unsichtbar."
            : `Mandantengrenze oder Schreibrecht greift nicht: ${failed.join(", ")}. Ein direktes INSERT muss mit 42501 scheitern, fremde Mandanten müssen unsichtbar bleiben.`,
          details: {
            checks,
            errors: {
              ownInsert: ownInsert.error?.message,
              foreignInsert: foreignInsert.error?.message,
              foreignUpdate: foreignUpdate.error?.message,
            },
          },
        };
      },
    },
    {
      id: "single-write-path", label: "Notizen: Inhalt nur über die Speicher-RPC, Historie und Quittungen gesperrt", kind: "workflow",
      run: async (ctx) => {
        const id = ctx.data.noteId as string;
        const { data: current, error: readError } = await supabase.from("quick_notes").select("revision, title").eq("id", id).single();
        if (readError || !current) return { ok: false, message: describeError(readError) };
        const denied = (result: { error: { code?: string; message: string } | null }) =>
          Boolean(result.error) && (result.error?.code === "42501" || /permission denied/i.test(result.error?.message ?? ""));
        const title = current.title ?? "";
        const directContent = await supabase.from("quick_notes").update({ content: "<p>direkt geschrieben</p>" }).eq("id", id).select();
        const directVersion = await supabase.from("quick_note_versions").insert({ note_id: id, tenant_id: ctx.tenantId, user_id: ctx.userId, content: "gefälschte Version" });
        const directReceipt = await supabase.from("quick_note_write_receipts").insert({
          operation_id: crypto.randomUUID(), user_id: ctx.userId, tenant_id: ctx.tenantId, note_id: id, result: { forged: true },
        });
        const stale = await supabase.rpc("save_quick_note", {
          p_tenant_id: ctx.tenantId, p_note_id: id, p_operation_id: crypto.randomUUID(), p_actor_id: ctx.userId,
          p_title: title, p_content: "<p>veralteter Stand</p>", p_base_revision: (current.revision ?? 0) - 1,
          p_create: false, p_color: "", p_is_pinned: false,
        });
        const purgeActive = await supabase.rpc("purge_quick_note_with_links", { p_note_id: id });
        const hardDelete = await supabase.from("quick_notes").delete().eq("id", id).select();
        const checks = {
          contentDirectDenied: denied(directContent),
          versionInsertDenied: denied(directVersion),
          receiptInsertDenied: denied(directReceipt),
          staleRevisionRejected: stale.error?.code === "PT409",
          purgeOnlyTrash: Boolean(purgeActive.error) && /Papierkorb/.test(purgeActive.error?.message ?? ""),
          hardDeleteDenied: denied(hardDelete),
        };
        const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        const ok = failed.length === 0;
        return {
          ok,
          message: ok
            ? "Inhalte sind nur über save_quick_note schreibbar; Historie und Quittungen sind für Clients gesperrt, veraltete Stände werden als Konflikt abgewiesen. Endgültig löscht nur die RPC, und nur Notizen im Papierkorb."
            : `Schreibpfad weicht ab: ${failed.join(", ")}.`,
          details: {
            checks,
            errors: {
              directContent: directContent.error?.message,
              directVersion: directVersion.error?.message,
              directReceipt: directReceipt.error?.message,
              stale: stale.error?.message,
              purgeActive: purgeActive.error?.message,
              hardDelete: hardDelete.error?.message,
            },
          },
        };
      },
    },
    {
      id: "pin", label: "Anheften + Priorität erhöhen",
      run: async (ctx) => {
        const id = ctx.data.noteId as string;
        const update = { is_pinned: true, priority_level: 3 };
        const { error } = await supabase.from("quick_notes").update(update).eq("id", id);
        if (error) return { ok: false, message: describeError(error) };
        return expectFields("quick_notes", id, update, "Anheften");
      },
    },
    {
      id: "to-task", label: "Aus Notiz eine Aufgabe machen (verknüpft)",
      run: async (ctx) => {
        const id = ctx.data.noteId as string;
        const { data: taskId, error } = await supabase.rpc("create_note_work", { p_note_id: id, p_kind: "task" });
        if (error || !taskId) return { ok: false, message: describeError(error) };
        ctx.trackRecord({ table: "tasks", id: taskId });
        const retry = await supabase.rpc("create_note_work", { p_note_id: id, p_kind: "task" });
        if (retry.error || retry.data !== taskId) return { ok: false, message: "Wiederholung erzeugt eine andere Aufgabe" };
        const result = await expectFields("quick_notes", id, { task_id: taskId }, "Atomare Verknüpfung");
        const unlink = await supabase.from("quick_notes").update({ task_id: null }).eq("id", id);
        if (unlink.error) return { ok: false, message: describeError(unlink.error) };
        const preserved = await expectFields("tasks", taskId, { source_id: id, source_type: "quick_note" }, "Aufgabe nach Entknüpfen erhalten");
        return result.ok ? preserved : result;
      },
    },
    {
      id: "decision-links", label: "Entscheidung atomar verknüpfen und Folgeaufgabe mit Herkunft erzeugen", kind: "workflow",
      run: async ctx => {
        const id = crypto.randomUUID();
        const result = await supabase.rpc("create_work_decision", { p_id: id, p_data: { title: `${SELFTEST_PREFIX} Entscheidung`, tenant_id: ctx.tenantId }, p_participants: [ctx.userId], p_tenant_id: ctx.tenantId, p_note_id: ctx.data.noteId as string });
        if (result.error) return { ok: false, message: describeError(result.error) };
        ctx.trackRecord({ table: "task_decisions", id });
        const task = await supabase.rpc("create_decision_task", { _decision_id: id, _tenant_id: ctx.tenantId });
        if (task.error || !task.data) return { ok: false, message: describeError(task.error) };
        ctx.trackRecord({ table: "tasks", id: task.data });
        const retry = await supabase.rpc("create_decision_task", { _decision_id: id, _tenant_id: ctx.tenantId });
        if (retry.error || retry.data !== task.data) return { ok: false, message: "Folgeaufgabe nicht idempotent" };
        const unlink = await supabase.from("quick_notes").update({ decision_id: null }).eq("id", ctx.data.noteId as string);
        if (unlink.error) return { ok: false, message: describeError(unlink.error) };
        return expectFields("tasks", task.data, { source_type: "decision", source_id: id }, "Herkunft erhalten");
      },
    },
    {
      id: "archive", label: "Archivieren",
      run: async (ctx) => {
        const id = ctx.data.noteId as string;
        const update = { is_archived: true, archived_at: new Date().toISOString(), is_pinned: false };
        const { error } = await supabase.from("quick_notes").update(update).eq("id", id);
        if (error) return { ok: false, message: describeError(error) };
        return expectFields("quick_notes", id, update, "Archiv");
      },
    },
  ],
};
