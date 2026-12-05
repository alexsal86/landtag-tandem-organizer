import { supabase } from "@/integrations/supabase/client";
import { asJson } from "@/lib/json";
import type { Json } from "@/integrations/supabase/types";
import type { TestScenario } from "../types";
import { describeError } from "../verify";
import { appendEntries, attachLineToAppointment, carryLines, collectCarryLines, completedArchiveDays, decideDayStart, exportId, legacyExportId, missingDaySlipLines, moveLineToDay, normalizeStore, removeLineFromDay, reopenDaySlip, restoreLineToDay, setLineChecked, sourcePath } from "@/components/dayslip/daySlipState";
import { mergeDaySlips, mergeDaySlipsWithBase } from "@/components/dayslip/daySlipMerge";
import { reconcileDaySlip } from "@/components/dayslip/daySlipReconcile";
import { linkedEntityStatus } from "@/components/dayslip/daySlipLinkStatus";
import { caseStepReleased } from "@/components/dayslip/daySlipWriteGuard";
import { acknowledgeWrite, enqueueWrite, MAX_AUTOMATIC_ATTEMPTS, pendingKeys, recordFailure, shouldRetryAutomatically, writeBaseRevision, UNKNOWN_BASE_REVISION } from "@/components/dayslip/offline/changeQueue";
import { clearLegacyDaySlipData, LEGACY_DAY_SLIP_KEYS, planLegacyMigration, readLegacyDaySlipData } from "@/components/dayslip/daySlipLegacyMigration";
import { DAY_SLIP_SCHEMA_VERSION, normalizeDaySlipDay } from "@/components/dayslip/daySlipDocument";
import { archivePageHasMore, pruneDaySlipStore } from "@/components/dayslip/daySlipWindow";
import { daySlipCacheKey } from "@/components/dayslip/hooks/useDaySlipPersistence";
import { createExportTarget } from "@/components/dayslip/daySlipExport";
import { openLineCount, openPastDays, resolveDayView, shiftDayKey, snoozePresets } from "@/components/dayslip/daySlipNavigation";
import { applyLocalUndo, localUndoBetween } from "@/components/dayslip/daySlipLocalUndo";
import { nextWeekdayKey, parseDaySlipLine } from "@/components/dayslip/daySlipShorthand";
import { applyOutlineAction, type DaySlipOutlineLine } from "@/components/dayslip/daySlipOutline";
import { summarizeDaySlipSync } from "@/components/dayslip/daySlipSyncStatus";
import { buildDaySlipWeekReview } from "@/components/dayslip/daySlipWeekReview";
import { daySlipLineHistory } from "@/components/dayslip/daySlipLineHistory";
import { STALE_CARRY_THRESHOLD, carryAgesForDay, isStaleCarry, staleCarryAgeLines, staleCarryLines } from "@/components/dayslip/daySlipCarryAge";
import { shortcutPreview } from "@/components/dayslip/daySlipShortcutPreview";
import type { PendingWrite } from "@/components/dayslip/offline/changeQueue";
import { archiveNeighbours, buildArchiveEntry, matchesArchiveQuery } from "@/components/dayslip/daySlipArchive";
import { groupSearchHits, lineMatchesQuery, searchDayLines, searchLineStatus } from "@/components/dayslip/daySlipSearch";
import { getDaySlipList, matchesDaySlipFilter } from "@/components/dayslip/daySlipListModel";
import { buildDaySlipCloseOverview } from "@/components/dayslip/daySlipCloseOverview";
import type { DaySlipDayData, DaySlipSource, DaySlipStore } from "@/components/dayslip/dayslipTypes";
import { appointmentTypeLabelsForDay } from "@/components/calendar/appointmentTypes";
import { appointmentTypeLabels, DEFAULT_DAY_TEMPLATES, DEFAULT_WEEKDAY_TEMPLATES, extractLinesFromHtml, templateForDayKey, toDayKey, toParagraphHtml, toRuleHtml } from "@/components/dayslip/dayslipTypes";
import { completeDaySlipTask } from "@/components/dayslip/daySlipTaskCompletion";
import { readSourceFromDataset } from "@/components/lexical/DaySlipLineNode";
import { newDemoEntityId } from "@/features/test-data/catalog";
import { testDay } from "../fixtures";

export const daySlipLifecycleScenario: TestScenario = {
  id: "day-slip-lifecycle",
  title: "Tageszettel-Lifecycle (Links → Neuladen → Übernahme auf Folgetag)",
  description: "Schreibt einen Tageszettel mit verlinkten Zeilen (Notiz, Aufgabe, Vorgang, Entscheidung), lädt ihn neu, prüft Vorlagen-, Wochenplan- und Routinenentscheidung, die Übernahme auf den Folgetag und den Export ohne Dublette. Prüft zudem den Abschluss einer übernommenen Originalaufgabe und das begrenzte lokale Rückgängig.",
  touches: ["day_slips", "tasks", "quick_notes"],
  features: ["dayslip"],
  checks: ["Speichern und erneutes Laden", "Fremder Mandant wird beim Speichern abgewiesen", "Export-Ziele und lokaler Cache sind je Mandant getrennt", "Parallele Bearbeitung wird dreiseitig über stabile Zeilen-IDs zusammengeführt (Löschung, Formatierung, Reihenfolge, Wiedereröffnung, Metadaten)", "Zustandsabgleich verknüpfter Zeilen (erledigt, wieder geöffnet, Frist, gelöscht)", "Link-Erhalt bei Übernahme", "Keine doppelte Übernahme", "Abschluss der verknüpften Originalaufgabe", "Wochentag-Vorlage, Wochenplan und Routinen entscheiden einmal pro Tag; nur leere Zettel erhalten Vorlage und Plan", "Ausschuss-Vorlage aus den heutigen Terminarten (Kategorie, auch wiederkehrend)", "Archivierte Vorlagenentscheidung übersteht Speichern und Neuladen", "Export trifft dasselbe Ziel ohne Dublette (Aufgabe und Notiz)", "Schreiben in einen fremden Zettel wird verweigert, fremde Zettel bleiben unlesbar", "Stimmung übersteht Speichern und Neuladen", "Archiv trennt abgeschlossene und offene Tage nach dem Neuladen", "Frühere Tage ohne Abschluss bleiben lesbar", "Snooze-Vorschläge ohne doppeltes Ziel",         "Löschen mit Rückgängig",
        "Abhaken und Tagesabschluss lassen sich zurücknehmen",
        "Lokales Rückgängig nimmt nur unveränderte Übernahme, Vorlage und Verschiebung zurück; bearbeitete Zeile bleibt", "Offline: wartende Tage, Versuchsgrenze, Wochenrückblick, Zeilenverlauf und Wiedervorlage-Grund", "Alte Punkte: Alter aus Vortagen abgeleitet, dritte Mitnahme, Alterszeichen, dauerhafte Antwort „Noch aktuell?“, Rückgängig und Zusammenführung", "Getippte Kürzel ohne Automatik", "Outliner: Alt+↑/↓ verschiebt Zeilen mit Unterpunkten, Tab rückt Unterpunkte ein, Shift+Tab aus", "Archiv: erledigt/zugewiesen/offen, Suche, Datumsnachbarn", "Volltextsuche über alle Tage mit Datums-, Status- und Entitätsfiltern und Zeilensprung", "Tagesabschluss bündelt Fristen, Zusagen, Aufgaben, Unzugeordnetes, Wiedervorlagen und verlangt eine Bestätigung für offene Vortage"],
  limitations: [
    "Der Abschluss prüft die gespeicherte Originalaufgabe. Die Bedienung im Browser wird dabei nicht geprüft.",
    "Kürzel belegen die Zuordnung nur vor; erstellt wird erst mit dem Abschluss, und Mehrdeutiges bleibt Text.",
    "Frühere Tage werden nur gelesen; abgeschlossen werden kann weiterhin ausschließlich der aktuelle Tag.",
    "Die Startentscheidung wird als Regel und über den gespeicherten Zettel geprüft; das automatische Einfügen beim ersten Öffnen im Browser beobachtet der Selbsttest nicht.",
    "Die Lesesperre fremder Zettel wird mit einer erfundenen Nutzer-ID geprüft, nicht mit einem zweiten angemeldeten Konto.",
    "Die Abschlussübersicht wird als Regel geprüft; das Setzen der Bestätigung im Browser beobachtet der Selbsttest nicht.",
    "Offene Vortagspunkte werden aus den geladenen Tagen geprüft; ältere, nie abgeschlossene Tage erscheinen erst nach dem Nachladen.",
  ],
  writes: [
    { table: "day_slips", columns: ["user_id", "tenant_id", "day_key", "data"] },
    { table: "tasks", columns: ["id", "user_id", "tenant_id", "title", "description", "status", "priority", "category", "assigned_to", "due_date", "progress"] },
    { table: "quick_notes", columns: ["id", "user_id", "tenant_id", "title", "content"] },
  ],
  steps: [
    {
      id: "list-filters", label: "Tageszettel nach Dringlichkeit, Verknüpfung und offenen Zeilen filtern", kind: "logic",
      run: async () => {
        const entries = getDaySlipList([
          { id: "urgent", text: "!! Rückruf" },
          { id: "linked", text: "Aufgabe" },
          { id: "other", text: "Notiz" },
        ], { urgent: { type: "task", id: "a" }, linked: { type: "task", id: "b" } }, new Set(["urgent", "other"]), new Set(["linked"]));
        const count = (filter: "urgent" | "linked" | "open") => entries.filter(entry => matchesDaySlipFilter(entry, filter)).length;
        const ok = entries.map(entry => entry.group).join(",") === "urgent,linked,other"
          && count("urgent") === 1 && count("linked") === 2 && count("open") === 2 && entries[1].done;
        return { ok, message: ok ? "Gruppen und Filter zählen jede passende Zeile." : "Gruppenzuordnung oder Filterzählung weicht ab." };
      },
    },
    {
      id: "write", label: "Tageszettel mit 4 verlinkten Zeilen speichern", critical: true,
      run: async (ctx) => {
        const DAY1 = testDay(ctx.runId);
        const sources: DaySlipSource[] = (["note", "task", "case", "decision"] as const).map((type) => ({ type, id: crypto.randomUUID() }));
        ctx.data.sources = sources;
        const day = appendEntries({ html: "", plainText: "" }, sources.map((s) => ({ id: crypto.randomUUID(), text: `Zeile ${s.type}`, source: s })));
        const { data, error } = await supabase.from("day_slips").insert({ user_id: ctx.userId, tenant_id: ctx.tenantId, day_key: DAY1, data: asJson(day) }).select("id").single();
        if (error || !data) return { ok: false, message: describeError(error) };
        ctx.trackRecord({ table: "day_slips", id: data.id });
        return { ok: true, message: "Gespeichert." };
      },
    },
    {
      id: "reload", label: "Neuladen: alle Links + Sprungziele vorhanden",
      run: async (ctx) => {
        const DAY1 = testDay(ctx.runId);
        const { data, error } = await supabase.from("day_slips").select("data").eq("id", ctx.created.find(r => r.table === "day_slips")!.id).single();
        if (error) return { ok: false, message: describeError(error) };
        const store = normalizeStore({ [DAY1]: data?.data });
        ctx.data.store = store;
        const kept = Object.values(store[DAY1]?.sources ?? {});
        const want = ctx.data.sources as DaySlipSource[];
        const missing = want.filter((w) => !kept.some((k) => k.type === w.type && k.id === w.id));
        if (missing.length) return { ok: false, message: `Verloren: ${missing.map((m) => m.type).join(", ")}` };
        const noPath = kept.filter((k) => !sourcePath(k));
        return noPath.length ? { ok: false, message: "Sprungziel fehlt." } : { ok: true, message: "4 Links mit Sprungziel." };
      },
    },
    {
      id: "carry", label: "Offene Zeilen auf Folgetag übernehmen (Links bleiben)",
      run: async (ctx) => {
        const DAY2 = testDay(ctx.runId, 1);
        const store = ctx.data.store as DaySlipStore;
        const lines = collectCarryLines(store, DAY2);
        const next = carryLines(store, DAY2, lines);
        ctx.data.carriedStore = next;
        const { data, error } = await supabase.from("day_slips").insert({ user_id: ctx.userId, tenant_id: ctx.tenantId, day_key: DAY2, data: asJson(next[DAY2]) }).select("id").single();
        if (error || !data) return { ok: false, message: describeError(error) };
        ctx.trackRecord({ table: "day_slips", id: data.id });
        const { data: back } = await supabase.from("day_slips").select("data").eq("id", data.id).single();
        const kept = Object.values(normalizeStore({ [DAY2]: back?.data })[DAY2]?.sources ?? {});
        return kept.length === 4 ? { ok: true, message: `${lines.length} Zeilen übernommen, 4 Links erhalten.` } : { ok: false, message: `Nur ${kept.length}/4 Links am Folgetag.` };
      },
    },
    {
      id: "no-duplicate-carry", label: "Erneute Übernahme erzeugt keine doppelten Zeilen", kind: "logic",
      run: async (ctx) => {
        const lines = collectCarryLines(ctx.data.carriedStore as DaySlipStore, testDay(ctx.runId, 1));
        return { ok: lines.length === 0, message: `${lines.length} bereits übernommene Zeilen erneut angeboten.`, details: { expected: 0, actual: lines.length } };
      },
    },
    {
      id: "foreign-tenant-blocked", label: "Schreiben in einen fremden Mandanten wird serverseitig verweigert",
      run: async (ctx) => {
        const foreignTenant = crypto.randomUUID();
        // Der Client-Guard fängt fremde Mandantenargumente ab, bevor eine
        // Anfrage den Server erreicht. Beide Grenzen werden geprüft: der Guard
        // fail-closed und die Serverentscheidung in der Datenbank.
        const client = await supabase.rpc("save_day_slip", {
          p_day_key: testDay(ctx.runId, 7),
          p_data: { html: "", plainText: "" } as unknown as Json,
          p_base_revision: 0,
          p_tenant_id: foreignTenant,
        });
        const clientBlocked = client.error?.code === "TENANT_SCOPE_CONFLICT";
        const { data, error } = await supabase.rpc("day_slip_tenant_guard_selftest", { p_tenant: ctx.tenantId });
        if (error) return { ok: false, message: describeError(error) };
        const report = data as { ok?: boolean; code?: string | null; message?: string } | null;
        return {
          ok: clientBlocked && report?.ok === true,
          message: clientBlocked && report?.ok === true
            ? "Der Client-Guard weist den fremden Mandanten ab, und auch der Server antwortet mit 42501."
            : `Client-Guard: ${client.error?.code ?? "nicht ausgelöst"} · Server: ${report?.message ?? report?.code ?? "keine Antwort"}`,
          details: { clientGuard: client.error?.code ?? null, serverCode: report?.code ?? null },
        };
      },
    },
    {
      id: "tenant-scoped-ids", label: "Export-Schlüssel und lokaler Cache sind am Mandanten getrennt", kind: "logic",
      run: async () => {
        const shared = ["user-a", "2026-11-04", "line", "task"] as const;
        const firstOffice = await exportId(shared[0], "tenant-a", shared[1], shared[2], shared[3]);
        const secondOffice = await exportId(shared[0], "tenant-b", shared[1], shared[2], shared[3]);
        const checks = {
          gleicherTagZweiBueroZweiZiele: firstOffice !== secondOffice,
          stabilInnerhalbDesBuero: firstOffice === await exportId("user-a", "tenant-a", "2026-11-04", "line", "task"),
          altSchluesselBleibtAuffindbar: await legacyExportId("user-a", "2026-11-04", "line", "task") !== firstOffice,
          cacheProBuero: daySlipCacheKey("user-a", "tenant-a") !== daySlipCacheKey("user-a", "tenant-b"),
        };
        const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        return failed.length
          ? { ok: false, message: `Fehler: ${failed.join(", ")}`, details: checks }
          : { ok: true, message: "Derselbe Tag in zwei Büros ergibt getrennte Ziele und getrennte lokale Kopien.", details: checks };
      },
    },
    {
      id: "merge-parallel-edits", label: "Parallele Änderungen werden über die Zeilen-IDs zusammengeführt", kind: "logic",
      run: async () => {
        const local: DaySlipDayData = {
          html: toParagraphHtml({ id: "geteilt", text: "Büro" })
            + toParagraphHtml({ id: "nur-lokal", text: "im Büro ergänzt" })
            + toParagraphHtml({ id: "streit", text: "Fassung Büro" }),
          plainText: "Büro\nim Büro ergänzt\nFassung Büro",
          struckLineIds: ["nur-lokal"],
        };
        const remote: DaySlipDayData = {
          html: toParagraphHtml({ id: "geteilt", text: "Büro" })
            + toParagraphHtml({ id: "nur-remote", text: "von unterwegs" })
            + toParagraphHtml({ id: "streit", text: "Fassung unterwegs" }),
          plainText: "Büro\nvon unterwegs\nFassung unterwegs",
        };
        const { day, stats } = mergeDaySlips(local, remote);
        const texts = extractLinesFromHtml(day.html).map(line => line.text);
        const checks = {
          beideGeraeteErhalten: ["im Büro ergänzt", "von unterwegs"].every(text => texts.includes(text)),
          streitfallBeideFassungen: texts.includes("Fassung Büro") && texts.includes("Fassung unterwegs"),
          keineDublette: texts.filter(text => text === "Büro").length === 1,
          hakenErhalten: (day.struckLineIds ?? []).includes("nur-lokal"),
          editorKopieVerworfen: day.nodes === undefined,
          konfliktGezaehlt: stats.conflicts === 1,
        };
        const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        return failed.length
          ? { ok: false, message: `Fehler: ${failed.join(", ")}`, details: checks }
          : { ok: true, message: "Beide Geräte behalten ihre Zeilen; derselbe Text bleibt an der Zeile, die fremde Fassung steht als Kopie daneben.", details: checks };
      },
    },
    {
      id: "merge-three-way", label: "Dreiseitige Zusammenführung: Löschung, Formatierung, Reihenfolge, Wiedereröffnung und Metadaten", kind: "logic",
      run: async () => {
        const line = (id: string, text: string) => toParagraphHtml({ id, text });
        const base: DaySlipDayData = {
          html: line("a", "A") + line("b", "B"),
          plainText: "A\nB",
          struckLineIds: ["b"],
          linkSyncedDone: ["b"],
          completedAt: "2026-12-01T18:00:00.000Z",
          dayMood: 3,
          sources: { b: { type: "task", id: "t1" } },
          lineTimestamps: { b: { addedAt: "2026-12-01T08:00:00.000Z", checkedAt: "2026-12-01T18:00:00.000Z" } },
        };
        const reopened: DaySlipDayData = { html: line("a", "A") + line("b", "B"), plainText: "A\nB", dayMood: 4 };
        const withoutB: DaySlipDayData = { html: line("a", "A"), plainText: "A" };
        const reordered: DaySlipDayData = { html: line("b", "B") + line("a", "A"), plainText: "B\nA" };
        const bold: DaySlipDayData = { html: '<p data-line-id="a"><strong>A</strong></p>' + line("b", "B"), plainText: "A\nB" };
        const remoteChanged: DaySlipDayData = { html: line("a", "A") + line("b", "B remote"), plainText: "A\nB remote" };

        const deleted = mergeDaySlipsWithBase(base, withoutB, base).day;
        const reopenedDay = mergeDaySlipsWithBase(base, reopened, base).day;
        const order = mergeDaySlipsWithBase(base, base, reordered).day;
        const formatted = mergeDaySlipsWithBase(base, bold, base).day;
        const changed = mergeDaySlipsWithBase(base, base, remoteChanged).day;
        const checks = {
          loeschungBleibt: extractLinesFromHtml(deleted.html).map(entry => entry.id).join() === "a",
          formatierungBleibt: formatted.html.includes("<strong>A</strong>"),
          reihenfolgeBleibt: extractLinesFromHtml(order.html).map(entry => entry.id).join() === "b,a",
          wiedereroeffnungBleibt: (reopenedDay.struckLineIds ?? []).length === 0
            && reopenedDay.completedAt === undefined
            && reopenedDay.linkSyncedDone === undefined
            && !reopenedDay.html.includes("data-done"),
          serveraenderungNichtUeberschrieben: extractLinesFromHtml(changed.html).map(entry => entry.text).includes("B remote"),
          metadatenDreiseitig: reopenedDay.dayMood === 4
            && changed.sources?.b === undefined,
        };
        const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        return failed.length
          ? { ok: false, message: `Fehler: ${failed.join(", ")}`, details: checks }
          : { ok: true, message: "Löschung, Formatierung, Reihenfolge, Wiedereröffnung und Metadaten folgen dem dreiseitigen Ausgangsstand.", details: checks };
      },
    },
    {
      id: "template-flag-persisted", label: "Vorlagenentscheidung bleibt nach Speichern und Neuladen erhalten",
      run: async (ctx) => {
        const DAY3 = testDay(ctx.runId, 2);
        const day: DaySlipDayData = { html: "", plainText: "", struckLineIds: [], dayTemplateInjected: true };
        const { data, error } = await supabase.from("day_slips").insert({ user_id: ctx.userId, tenant_id: ctx.tenantId, day_key: DAY3, data: asJson(day) }).select("id").single();
        if (error || !data) return { ok: false, message: describeError(error) };
        ctx.trackRecord({ table: "day_slips", id: data.id });
        const { data: back, error: readError } = await supabase.from("day_slips").select("data").eq("id", data.id).single();
        if (readError) return { ok: false, message: describeError(readError) };
        const reloaded = normalizeStore({ [DAY3]: back?.data })[DAY3];
        const decision = decideDayStart(reloaded, { templateLines: ["Plenartag", "Fraktionssitzung"], weekPlanLines: [], recurringLines: [] });
        const checks = {
          entscheidungGespeichert: reloaded?.dayTemplateInjected === true,
          keineVorlageNachher: !decision.templateApplied,
          geleerterZettelBleibtLeer: decision.day.html === "" && extractLinesFromHtml(decision.day.html).length === 0,
          entscheidungBleibt: decision.day.dayTemplateInjected === true,
        };
        const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        return failed.length
          ? { ok: false, message: `Fehler: ${failed.join(", ")}`, details: checks }
          : { ok: true, message: "Gespeicherte Vorlagenentscheidung bleibt nach dem Neuladen erhalten; der geleerte Zettel bekommt keine Vorlage.", details: checks };
      },
    },
    {
      id: "link-state-reconcile", label: "Verknüpfte Zeilen folgen Erledigung, Wiedereröffnung, Frist und Löschung", kind: "logic",
      run: async () => {
        const key = "2026-12-01";
        const linked = (source: DaySlipSource, text: string): DaySlipDayData =>
          appendEntries({ html: "", plainText: "", struckLineIds: [] }, [{ id: "zeile", text, source }]);
        const states = (...items: Array<{ type: DaySlipSource["type"]; id: string; state: "open" | "done" | "deleted"; nextActionLabel?: string | null; dueDay?: string | null }>) =>
          new Map(items.map(item => [`${item.type}:${item.id}`, item]));
        const done = reconcileDaySlip(linked({ type: "task", id: "t1" }, "Anrufen"), states({ type: "task", id: "t1", state: "done" }), key);
        const reopened = reconcileDaySlip(done.day, states({ type: "task", id: "t1", state: "open" }), key);
        const manual = reconcileDaySlip({ ...done.day, linkSyncedDone: undefined }, states({ type: "task", id: "t1", state: "open" }), key);
        const deleted = reconcileDaySlip(linked({ type: "note", id: "n1" }, "📝 Notiz"), states({ type: "note", id: "n1", state: "deleted" }), key);
        const reminder = linked({ type: "task", id: "t2", reminderDay: key, reminderText: "📋 Frist" }, "📋 Frist");
        const moved = reconcileDaySlip(reminder, states({ type: "task", id: "t2", state: "open", dueDay: "2026-12-02" }), key);
        const carried = reconcileDaySlip(reminder, states({ type: "task", id: "t2", state: "open", dueDay: "2026-12-05" }), "2026-12-02");
        const step = linked({ type: "case", id: "c1", nextActionLabel: "Alter Schritt" }, "📁 Vorgang");
        const relabeled = reconcileDaySlip(step, states({ type: "case", id: "c1", state: "open", nextActionLabel: "Neuer Schritt" }), key);
        // Dieselbe Statusregel trägt Live-Ereignis und nachgeholten Abgleich; die Prüfung hält
        // fest, dass gelöschte, archivierte und abgeschlossene Objekte eindeutig bleiben.
        const statusRules = {
          geloeschteNotiz: linkedEntityStatus("note", { deleted_at: "2026-12-01T10:00:00Z" }) === "deleted",
          archivierteNotiz: linkedEntityStatus("note", { deleted_at: null, is_archived: true }) === "done",
          abgeschlosseneEntscheidung: linkedEntityStatus("decision", { status: "open", archived_at: "2026-12-01T10:00:00Z" }) === "done",
          wiederOffeneEntscheidung: linkedEntityStatus("decision", { status: "open", archived_at: null }) === "open",
          nurErledigteAufgabe: linkedEntityStatus("task", { status: "completed" }) === "done"
            && linkedEntityStatus("task", { status: "cancelled" }) === "open",
          entscheidungNurPerArchiv: linkedEntityStatus("decision", { status: "archived" }) === "done"
            && linkedEntityStatus("decision", { status: "approved" }) === "open",
          notizArchivPerArchiviertAm: linkedEntityStatus("note", { deleted_at: null, is_archived: false, archived_at: "2026-12-01T10:00:00Z" }) === "done",
          // Ein Häkchen gilt nur, wenn die Schreiboperation bestätigt wurde.
          hakenNurBestaetigt: caseStepReleased({ matched: true })
            && !caseStepReleased({ error: { message: "offline" }, matched: true })
            && !caseStepReleased({ matched: false, remainingLabel: "Nachfassen" })
            && caseStepReleased({ matched: false, remainingLabel: null }),
        };
        // Offline-first: Die Warteschlange behält je Tag genau eine Fassung, bestätigt nur
        // die übertragene und verliert bei Fehlschlägen nichts.
        const wartend = enqueueWrite([], { key, version: 1, enqueuedAt: 10, attempts: 0 });
        const aktualisiert = enqueueWrite(wartend, { key, version: 2, enqueuedAt: 20, attempts: 0 });
        const bestaetigt = acknowledgeWrite(aktualisiert, key, 2);
        const fehlgeschlagen = recordFailure(aktualisiert, key, 2, "offline");
        // Kontoungebundene Altkopie: nur fehlende Tage übernehmen, eigene gewinnen lassen und
        // die Altkopie erst nach bestätigter Speicherung löschen.
        const legacyEntries = new Map<string, string>([
          ["day-slip-v2", JSON.stringify({ [key]: { html: toParagraphHtml({ id: "alt", text: "Alt" }), plainText: "Alt" }, "2026-11-30": { html: toParagraphHtml({ id: "nur", text: "Nur alt" }), plainText: "Nur alt" } })],
          ["day-slip-recurring-v2", JSON.stringify(["Postfach leeren"])],
          [`day-slip-v2:user:tenant`, "{}"] as [string, string],
        ]);
        const legacyStorage = {
          getItem: (storageKey: string) => legacyEntries.get(storageKey) ?? null,
          removeItem: (storageKey: string) => { legacyEntries.delete(storageKey); },
        };
        const legacy = readLegacyDaySlipData(legacyStorage);
        const legacyPlan = planLegacyMigration({
          legacy,
          store: { [key]: { html: toParagraphHtml({ id: "eigen", text: "Eigener Stand" }), plainText: "Eigener Stand" } },
          settings: { recurringItems: [], dayTemplates: [], weekdayTemplates: {}, weekPlan: null },
        });
        clearLegacyDaySlipData(legacyStorage);
        const checks = {
          altkopieNurFehlendeTage: legacyPlan.importedDays === 1
            && legacyPlan.store[key].plainText === "Eigener Stand"
            && legacyPlan.store["2026-11-30"].plainText === "Nur alt"
            && legacyPlan.settings.recurringItems.length === 1,
          altkopieGeloescht: LEGACY_DAY_SLIP_KEYS.every(storageKey => !legacyEntries.has(storageKey))
            && legacyEntries.has(`day-slip-v2:user:tenant`),
          // Mehrjährige Nutzung: nur das Arbeitsfenster laden und lokal halten;
          // ungespeicherte Tage bleiben unabhängig vom Alter erhalten.
          ladefensterUndArchiv: (() => {
            const store = {
              "2026-12-01": { html: toParagraphHtml({ id: "heute", text: "Heute" }), plainText: "Heute", struckLineIds: [] },
              "2026-06-01": { html: toParagraphHtml({ id: "alt", text: "Alt" }), plainText: "Alt", struckLineIds: [], completedAt: "2026-06-01T18:00:00.000Z" },
              "2025-01-02": { html: toParagraphHtml({ id: "dirty", text: "Ungespeichert" }), plainText: "Ungespeichert", struckLineIds: [] },
            };
            const pruned = pruneDaySlipStore(store, { todayKey: "2026-12-01", keep: ["2025-01-02"] });
            return Object.keys(pruned.store).sort().join() === "2025-01-02,2026-12-01"
              && pruned.removed === 1
              && archivePageHasMore(3, 3)
              && !archivePageHasMore(2, 3);
          })(),
          // Ein Dokumentmodell: Klartext und Erledigt-Zustand stammen aus dem HTML,
          // ein widersprechender Editor-Cache wird verworfen statt mitgeschleppt.
          dokumentEinKlarText: (() => {
            const doc = normalizeDaySlipDay({
              html: toParagraphHtml({ id: "zeile", text: "Nur im HTML" }),
              plainText: "veraltet",
              struckLines: ["zeile"],
              nodes: JSON.stringify({ root: { type: "root", children: [{ type: "dayslip-line", lineId: "fremd", children: [{ type: "text", text: "Andere Fassung" }] }] } }),
            });
            return doc?.plainText === "Nur im HTML"
              && doc?.struckLineIds?.join() === "zeile"
              && doc?.struckLines === undefined
              && doc?.nodes === undefined
              && doc?.schemaVersion === DAY_SLIP_SCHEMA_VERSION;
          })(),
          offlineWarteschlange: aktualisiert.length === 1
            && pendingKeys(aktualisiert).includes(key)
            && bestaetigt.length === 0
            && fehlgeschlagen[0].attempts === 1
            && fehlgeschlagen[0].lastError === "offline"
            && shouldRetryAutomatically(fehlgeschlagen[0])
            && !shouldRetryAutomatically({ ...fehlgeschlagen[0], attempts: MAX_AUTOMATIC_ATTEMPTS }),
          // Neustart-Grundlage: Die echte Basisrevision bleibt erhalten; eine unbekannte
          // Grundlage erzwingt einen Konflikt, und veraltete Zeilen werden nicht als
          // Kopie neben den neueren Serverstand gespeichert.
          revisionsgrundlageUeberlebtNeustart: (() => {
            const entry = { key, version: 2, enqueuedAt: 10, attempts: 0 };
            const base: DaySlipDayData = { html: toParagraphHtml({ id: "a", text: "A" }), plainText: "A" };
            const local: DaySlipDayData = {
              html: toParagraphHtml({ id: "a", text: "A" }) + toParagraphHtml({ id: "c", text: "C" }),
              plainText: "A\nC",
            };
            const remote: DaySlipDayData = {
              html: toParagraphHtml({ id: "a", text: "A neu" }) + toParagraphHtml({ id: "b", text: "B" }),
              plainText: "A neu\nB",
            };
            const merged = mergeDaySlipsWithBase(base, local, remote);
            const texts = extractLinesFromHtml(merged.day.html).map(line => line.text);
            return writeBaseRevision({ ...entry, baseRevision: 4 }) === 4
              && writeBaseRevision({ ...entry, baseRevision: null }) === null
              && writeBaseRevision(entry) === UNKNOWN_BASE_REVISION
              && texts.length === 3
              && texts.filter(text => text === "A neu").length === 1
              && ["B", "C"].every(text => texts.includes(text))
              && merged.stats.conflicts === 0;
          })(),
          erledigtHaktAb: done.changes.checked.includes("zeile") && done.day.struckLineIds?.includes("zeile") === true,
          wiedereroeffnetNimmtZurueck: reopened.changes.reopened.includes("zeile") && (reopened.day.struckLineIds ?? []).length === 0,
          handhakenBleibt: !manual.changed,
          geloeschtLoestVerknuepfungUndBehaeltText: deleted.changes.unlinked.includes("zeile")
            && !deleted.day.sources?.zeile && deleted.day.html.includes("📝 Notiz"),
          fristWechselEntferntErinnerung: moved.changes.removed.includes("zeile") && moved.day.html === "",
          uebernommeneErinnerungBleibt: !carried.changed,
          fremderSchrittWirdGeloest: relabeled.changes.relabeled.includes("zeile")
            && !relabeled.day.html.includes("data-source-label") && relabeled.day.html.includes('data-source-id="c1"'),
          ...statusRules,
        };
        const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        return failed.length
          ? { ok: false, message: `Zustandsabgleich weicht ab: ${failed.join(", ")}.`, details: checks }
          : { ok: true, message: "Erledigung hakt ab, Wiedereröffnung nimmt nur automatische Häkchen zurück, Löschung löst die Verknüpfung, Fristwechsel räumt nur die eigene Erinnerung, ein fremder Schritt wird gelöst.", details: checks };
      },
    },
    {
      id: "local-undo", label: "Lokales Rückgängig: Übernahme, Vorlage und Verschiebung nur unverändert, bearbeitete Zeile bleibt", kind: "logic",
      run: async () => {
        const today = toDayKey(new Date());
        const yesterday = shiftDayKey(today, -1);
        const targetDay = shiftDayKey(today, 3);
        const empty = (): DaySlipDayData => ({ html: "", plainText: "" });
        const withLine = (id: string, text: string): DaySlipDayData => appendEntries(empty(), [{ id, text }]);
        const texts = (day: DaySlipDayData | undefined) => extractLinesFromHtml(day?.html ?? "").map(line => line.text);

        // Unveränderte Übernahme: Zeile und Vermerk am Vortag gehen zusammen zurück.
        const carryBefore: DaySlipStore = {
          [yesterday]: withLine("carry", "Alter Punkt"),
          [today]: empty(),
        };
        const carryAfter = carryLines(carryBefore, today, [{ id: "carry", text: "Alter Punkt", sourceDayKey: yesterday }]);
        const carryUndo = localUndoBetween(carryBefore, carryAfter);
        const carryRestored = carryUndo ? applyLocalUndo(carryAfter, carryUndo) : null;

        // Automatische Vorlage: Die Zeile geht zurück, die Entscheidung für heute bleibt.
        const templateBefore: DaySlipStore = { [today]: empty() };
        const templateDecision = decideDayStart(templateBefore[today], {
          templateLines: ["Plenartag"], recurringLines: [], weekPlanLines: [],
        });
        const templateAfter: DaySlipStore = { [today]: templateDecision.day };
        const templateUndo = localUndoBetween(templateBefore, templateAfter);
        const templateRestored = templateUndo ? applyLocalUndo(templateAfter, templateUndo) : null;

        // Unveränderte Verschiebung: Zeile und Zieltag kehren an ihren Platz zurück.
        const moveBefore: DaySlipStore = { [today]: withLine("move", "Bericht") };
        const moveAfter = moveLineToDay(moveBefore, today, "move", "Bericht", undefined, targetDay);
        const moveUndo = localUndoBetween(moveBefore, moveAfter);
        const moveRestored = moveUndo ? applyLocalUndo(moveAfter, moveUndo) : null;

        // Eine bearbeitete Zeile bleibt stehen; der ganze Vorgang wird nicht halb zurückgenommen.
        const editedAfter: DaySlipStore = {
          ...carryAfter,
          [today]: { ...carryAfter[today], html: toParagraphHtml({ id: "carry", text: "Alter Punkt geändert" }), plainText: "Alter Punkt geändert" },
        };
        const editedRestored = carryUndo ? applyLocalUndo(editedAfter, carryUndo) : null;

        const checks = {
          uebernahmeZurueck: carryRestored !== null
            && texts(carryRestored[today]).length === 0
            && carryRestored[yesterday].carriedTo === undefined,
          vorlageZurueck: templateRestored !== null
            && texts(templateRestored[today]).length === 0
            && templateRestored[today].dayTemplateInjected === true,
          verschiebungZurueck: moveRestored !== null
            && texts(moveRestored[today]).join() === "Bericht"
            && moveRestored[today].carriedTo === undefined
            && texts(moveRestored[targetDay]).length === 0,
          bearbeitetBleibt: editedRestored === null
            && texts(editedAfter[today]).join() === "Alter Punkt geändert",
        };
        const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        return failed.length
          ? { ok: false, message: `Lokales Rückgängig weicht ab: ${failed.join(", ")}.`, details: checks }
          : { ok: true, message: "Unveränderte Übernahme, automatische Vorlage und Verschiebung werden zurückgenommen; eine bearbeitete Zeile bleibt stehen.", details: checks };
      },
    },
    {
      id: "template-from-appointment", label: "Ausschuss-Vorlage zählt nur die Terminkategorie, nie den Titel", kind: "logic",
      run: async () => {
        // Der 1. Dezember 2026 ist ein Dienstag (Plenartag-Zuordnung), der 3. ein Donnerstag.
        const tuesday = "2026-12-01";
        const byWeekday = templateForDayKey(tuesday, DEFAULT_DAY_TEMPLATES, DEFAULT_WEEKDAY_TEMPLATES);
        const committee = templateForDayKey(tuesday, DEFAULT_DAY_TEMPLATES, DEFAULT_WEEKDAY_TEMPLATES,
          appointmentTypeLabels([{ type: "ausschuss", categoryLabel: "Ausschuss" }]));
        const byLabel = templateForDayKey(tuesday, DEFAULT_DAY_TEMPLATES, DEFAULT_WEEKDAY_TEMPLATES,
          appointmentTypeLabels([{ type: "committee", categoryLabel: "Ausschuss" }]));
        const meeting = { type: "meeting", categoryLabel: "Besprechung", title: "Rücksprache Ausschuss" };
        const meetingOnly = templateForDayKey(tuesday, DEFAULT_DAY_TEMPLATES, DEFAULT_WEEKDAY_TEMPLATES,
          appointmentTypeLabels([meeting]));
        const plenary = { type: "session", categoryLabel: "Plenartag", title: "Plenartag mit Ausschussvorlage" };
        const plenaryTitle = templateForDayKey(tuesday, DEFAULT_DAY_TEMPLATES, DEFAULT_WEEKDAY_TEMPLATES,
          appointmentTypeLabels([plenary]));
        // Nur die Terminarten des Tages zählen; der Abruf dafür bleibt auf Kategorien beschränkt.
        const dayStart = new Date(`${tuesday}T00:00:00`);
        const dayEnd = new Date(`${tuesday}T23:59:59`);
        const kategorien = [{ name: "ausschuss", label: "Ausschuss" }, { name: "meeting", label: "Besprechung" }];
        const dayLabels = appointmentTypeLabelsForDay(
          [{ id: "heute", category: "ausschuss", start_time: `${tuesday}T14:00:00`, end_time: `${tuesday}T16:00:00` }],
          kategorien, dayStart, dayEnd);
        const recurringLabels = appointmentTypeLabelsForDay(
          [{ id: "wieder", category: "ausschuss", start_time: "2026-11-03T14:00:00", end_time: "2026-11-03T16:00:00", recurrence_rule: "FREQ=WEEKLY;BYDAY=TU" }],
          kategorien, dayStart, dayEnd);
        const tomorrowLabels = appointmentTypeLabelsForDay(
          [{ id: "morgen", category: "ausschuss", start_time: "2026-12-02T14:00:00", end_time: "2026-12-02T16:00:00" }],
          kategorien, dayStart, dayEnd);
        const renamed = DEFAULT_DAY_TEMPLATES.map(template => template.id === "committee-day" ? { ...template, name: "Gremientag" } : template);
        const withoutCommittee = DEFAULT_DAY_TEMPLATES.filter(template => template.id !== "committee-day");
        const checks = {
          dienstagIstPlenartag: byWeekday?.id === "plenary-day",
          ausschussKategorieGewinnt: committee?.id === "committee-day",
          kategorieBezeichnungZaehlt: byLabel?.id === "committee-day",
          freierTitelZaehltNicht: !appointmentTypeLabels([meeting]).some(label => /ausschuss/i.test(label)),
          heutigeTerminartZaehlt: templateForDayKey(tuesday, DEFAULT_DAY_TEMPLATES, DEFAULT_WEEKDAY_TEMPLATES, dayLabels)?.id === "committee-day",
          wiederkehrenderTerminZaehlt: templateForDayKey(tuesday, DEFAULT_DAY_TEMPLATES, DEFAULT_WEEKDAY_TEMPLATES, recurringLabels)?.id === "committee-day",
          fremderTagZaehltNicht: templateForDayKey(tuesday, DEFAULT_DAY_TEMPLATES, DEFAULT_WEEKDAY_TEMPLATES, tomorrowLabels)?.id === "plenary-day",
          ohneAusschussBleibtWochentag: meetingOnly?.id === "plenary-day",
          plenartagBleibtWochentag: plenaryTitle?.id === "plenary-day",
          umbenannteVorlageWirdErkannt: templateForDayKey(tuesday, renamed, DEFAULT_WEEKDAY_TEMPLATES, ["Ausschuss"])?.id === "committee-day",
          ohneAusschussVorlageBleibtWochentag: templateForDayKey(tuesday, withoutCommittee, DEFAULT_WEEKDAY_TEMPLATES, ["Ausschuss"])?.id === "plenary-day",
        };
        const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        return failed.length
          ? { ok: false, message: `Fehler: ${failed.join(", ")}`, details: checks }
          : { ok: true, message: "Nur die heutigen Terminarten (Kategorie bzw. Bezeichnung, auch wiederkehrend) wählen die Ausschuss-Vorlage; ein freier Titel wie „Rücksprache Ausschuss“ und Termine anderer Tage lassen die Wochentag-Zuordnung stehen.", details: checks };
      },
    },
    {
      id: "start-injection-once", label: "Vorlage, Wochenplan und Routinen entscheiden einmal pro Tag", kind: "logic",
      run: async () => {
        const template = ["Plenartag", "Fraktionssitzung"];
        const plan = ["Ausschuss 14:00"];
        const routines = ["Postfach leeren"];
        const texts = (day: DaySlipDayData) => extractLinesFromHtml(day.html).map(line => line.text);
        const fresh = decideDayStart(undefined, { templateLines: template, recurringLines: routines, weekPlanLines: plan });
        const again = decideDayStart(fresh.day, { templateLines: template, recurringLines: routines, weekPlanLines: plan });
        const started: DaySlipDayData = { html: toParagraphHtml({ id: "own", text: "Eigene Zeile" }), plainText: "Eigene Zeile" };
        const startedDecision = decideDayStart(started, { templateLines: template, recurringLines: routines, weekPlanLines: plan });
        const decided: DaySlipDayData = { html: "", plainText: "", struckLineIds: [], dayTemplateInjected: true, recurringInjected: true, weekPlanInjected: true };
        const emptied = decideDayStart(decided, { templateLines: template, recurringLines: routines, weekPlanLines: plan });
        const noTemplate = decideDayStart(undefined, { templateLines: [], recurringLines: [], weekPlanLines: plan });
        const checks = {
          leerBekommtAlles: fresh.templateApplied && fresh.weekPlanApplied && fresh.recurringApplied
            && [...template, ...plan, ...routines].every(text => texts(fresh.day).includes(text)),
          routinenNurEinmal: !again.recurringApplied && !again.templateApplied && texts(again.day).length === texts(fresh.day).length,
          begonnenNurRoutinen: !startedDecision.templateApplied && !startedDecision.weekPlanApplied && startedDecision.recurringApplied
            && texts(startedDecision.day).join() === "Eigene Zeile,Postfach leeren",
          entscheidungImmerFestgehalten: fresh.day.dayTemplateInjected === true && fresh.day.weekPlanInjected === true && fresh.day.recurringInjected === true,
          geleertBleibtLeer: !emptied.templateApplied && !emptied.weekPlanApplied && emptied.day.html === "",
          planOhneVorlageMoeglich: !noTemplate.templateApplied && noTemplate.weekPlanApplied && noTemplate.day.dayTemplateInjected === true,
        };
        const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        return failed.length
          ? { ok: false, message: `Fehler: ${failed.join(", ")}`, details: checks }
          : { ok: true, message: "Nur ein unbegonnener Zettel erhält Vorlage und Wochenplan; Routinen kommen höchstens einmal, und jede Entscheidung wird festgehalten.", details: checks };
      },
    },
    {
      id: "week-plan-manual-adoption", label: "Fehlende Wochenplan-Zeilen bleiben sichtbar und lassen sich nachtragen", kind: "logic",
      run: async () => {
        const plan = ["Ausschuss 14:00", "Eigene Zeile"];
        const started: DaySlipDayData = { html: toParagraphHtml({ id: "own", text: "Eigene Zeile" }), plainText: "Eigene Zeile" };
        const decision = decideDayStart(started, { templateLines: [], recurringLines: [], weekPlanLines: plan });
        const missing = missingDaySlipLines(decision.day, plan);
        const adopted = appendEntries(decision.day, missing.map(text => ({ id: crypto.randomUUID(), text })));
        const checks = {
          automatischNichts: !decision.weekPlanApplied && extractLinesFromHtml(decision.day.html).length === 1,
          fehlendeZeileSichtbar: missing.length === 1 && missing[0] === "Ausschuss 14:00",
          nachtragenOhneDublette: extractLinesFromHtml(adopted.html).map(line => line.text).join() === "Eigene Zeile,Ausschuss 14:00",
          danachNichtsOffen: missingDaySlipLines(adopted, plan).length === 0,
        };
        const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        return failed.length
          ? { ok: false, message: `Fehler: ${failed.join(", ")}`, details: checks }
          : { ok: true, message: "Ein begonnener Zettel bekommt den Plan nicht automatisch, zeigt aber genau die fehlenden Zeilen und übernimmt sie ohne Dublette.", details: checks };
      },
    },
    {
      id: "navigation-rules", label: "Frühere Tage lesbar, Zukunft gesperrt", kind: "logic",
      run: async () => {
        const today = toDayKey(new Date());
        const openDay = shiftDayKey(today, -2);
        const completedDay = shiftDayKey(today, -5);
        const store: DaySlipStore = {
          [openDay]: { html: toParagraphHtml({ id: "open", text: "Noch offen" }), plainText: "Noch offen" },
          [completedDay]: { html: toParagraphHtml({ id: "done", text: "Abgeschlossen" }), plainText: "Abgeschlossen", completedAt: `${completedDay}T17:00:00.000Z` },
        };
        const todayView = resolveDayView(store, today);
        const pastView = resolveDayView(store, today, openDay);
        const futureView = resolveDayView(store, today, shiftDayKey(today, 1));
        const checks = {
          heuteBearbeitbar: todayView.isToday && !todayView.readOnly && !todayView.canGoNext,
          vortagSchreibgeschuetzt: pastView.isPast && pastView.readOnly && pastView.completedAt === undefined,
          rueckwegZuHeute: pastView.nextKey === today && pastView.canGoNext,
          fruehererTagErreichbar: pastView.previousKey === completedDay && pastView.canGoPrevious,
          zukunftGesperrt: futureView.key === today && !futureView.isPast,
        };
        const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        return failed.length
          ? { ok: false, message: `Regeln verletzt: ${failed.join(", ")}`, details: checks }
          : { ok: true, message: "Frühere Tage lesbar, Rückweg zu heute frei, Zukunft gesperrt.", details: checks };
      },
    },
    {
      id: "open-past-days", label: "Offene frühere Tage werden aufgelistet", kind: "logic",
      run: async () => {
        const today = toDayKey(new Date());
        const open = shiftDayKey(today, -1);
        const completed = shiftDayKey(today, -2);
        const store: DaySlipStore = {
          [open]: { html: toParagraphHtml({ id: "a", text: "Offen" }), plainText: "Offen" },
          [completed]: { html: toParagraphHtml({ id: "b", text: "Erledigt" }), plainText: "Erledigt", completedAt: `${completed}T17:00:00.000Z` },
        };
        const listed = openPastDays(store, today);
        const ok = listed.length === 1 && listed[0].dayKey === open && listed[0].openCount === 1 && openLineCount(store[completed]) === 1;
        return { ok, message: ok ? "Genau der unabgeschlossene Vortag mit offenem Punkt wird angeboten." : `Unerwartete Liste: ${JSON.stringify(listed)}`, details: { listed } };
      },
    },
    {
      id: "snooze-presets", label: "Snooze-Vorschläge ohne doppeltes Ziel", kind: "logic",
      run: async () => {
        const today = toDayKey(new Date());
        const presets = snoozePresets(today);
        const targets = presets.map(preset => preset.until);
        const ok = presets.length >= 3
          && new Set(targets).size === targets.length
          && targets.every(target => target > today)
          && targets.every((target, index) => index === 0 || target > targets[index - 1]);
        return { ok, message: ok ? `${presets.length} eindeutige Wiedervorlagen.` : `Doppelte oder ungültige Ziele: ${targets.join(", ")}`, details: { targets } };
      },
    },
    {
      id: "template-decision", label: "Wochentag-Vorlage nur an unbegonnenen Zetteln, Entscheidung je Tag festgehalten", kind: "logic",
      run: async () => {
        const template = ["Plenartag", "Fraktionssitzung"];
        const started: DaySlipDayData = { html: toParagraphHtml({ id: "own", text: "Eigene Zeile" }), plainText: "Eigene Zeile" };
        const decisionInput = { templateLines: template, weekPlanLines: [], recurringLines: [] };
        const startedDecision = decideDayStart(started, decisionInput);
        const emptied: DaySlipDayData = { html: "", plainText: "", struckLineIds: [], dayTemplateInjected: true };
        const emptiedDecision = decideDayStart(emptied, decisionInput);
        const reloaded = normalizeStore({ "2026-11-26": emptiedDecision.day })["2026-11-26"];
        const freshDecision = decideDayStart(undefined, decisionInput);
        const noTemplateDecision = decideDayStart(undefined, { templateLines: [], weekPlanLines: [], recurringLines: [] });
        const checks = {
          begonnenOhneVorlage: !startedDecision.templateApplied && startedDecision.day.html === started.html,
          begonnenEntschieden: startedDecision.day.dayTemplateInjected === true,
          geleertBleibtLeer: !emptiedDecision.templateApplied && emptiedDecision.day.html === "",
          nachNeuladenUnveraendert: reloaded.dayTemplateInjected === true && extractLinesFromHtml(reloaded.html).length === 0,
          leerBekommtVorlage: freshDecision.templateApplied && freshDecision.day.dayTemplateInjected === true
            && extractLinesFromHtml(freshDecision.day.html).map(line => line.text).join() === template.join(),
          ohneZuordnungEntschieden: !noTemplateDecision.templateApplied && noTemplateDecision.day.dayTemplateInjected === true,
        };
        const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        return failed.length
          ? { ok: false, message: `Fehler: ${failed.join(", ")}`, details: checks }
          : { ok: true, message: "Begonnene Zettel bleiben ohne Vorlage; geleerte Zettel bleiben auch nach Neuladen unverändert, weil die Entscheidung festgehalten ist.", details: checks };
      },
    },
    {
      id: "complete-linked-task", label: "Abhaken erledigt die verknüpfte Originalaufgabe",
      run: async (ctx) => {
        const id = newDemoEntityId();
        const title = "Selbsttest: Aufgabe auf dem Tageszettel";
        const { error } = await supabase.from("tasks").insert({
          id, title, tenant_id: ctx.tenantId, user_id: ctx.userId, status: "todo", progress: 0,
        });
        if (error) return { ok: false, message: describeError(error) };
        ctx.trackRecord({ table: "tasks", id });
        const source = { type: "task", id, completeTask: true } as const;
        const day = appendEntries({ html: "", plainText: "" }, [{ id: "original", text: title, source: { type: "task", id } }]);
        const updated = appendEntries(day, [{ id: "again", text: title, source }]);
        const line = new DOMParser().parseFromString(updated.html, "text/html").querySelector("p");
        const link = line && readSourceFromDataset(line.dataset);
        if (extractLinesFromHtml(updated.html).length !== 1 || link?.id !== id || !link.completeTask) {
          return { ok: false, message: "Die ursprüngliche Zeile oder ihr Aufgabenziel ging verloren." };
        }
        await completeDaySlipTask(ctx.tenantId, link.id);
        await completeDaySlipTask(ctx.tenantId, link.id);
        const original = await supabase.from("tasks").select("title,status,progress").eq("id", id).single();
        if (original.error) return { ok: false, message: describeError(original.error) };
        return {
          ok: original.data.title === title && original.data.status === "completed" && original.data.progress === 100,
          message: "Der Status und die Identität der Originalaufgabe wurden nach zweimaligem Speichern geprüft.",
        };
      },
    },
    {
      id: "export-idempotent", label: "Export trifft dasselbe Ziel ohne Dublette",
      run: async (ctx) => {
        const DAY = testDay(ctx.runId, 3);
        const taskLine = crypto.randomUUID();
        const noteLine = crypto.randomUUID();
        const text = `Selbsttest Export ${ctx.runId}`;
        const base = { userId: ctx.userId, tenantId: ctx.tenantId, dayKey: DAY, text };
        const taskId = await createExportTarget({ ...base, lineId: taskLine, target: "task" });
        ctx.trackRecord({ table: "tasks", id: taskId });
        const taskAgain = await createExportTarget({ ...base, lineId: taskLine, target: "task" });
        const noteId = await createExportTarget({ ...base, lineId: noteLine, target: "note" });
        ctx.trackRecord({ table: "quick_notes", id: noteId });
        const noteAgain = await createExportTarget({ ...base, lineId: noteLine, target: "note" });
        const tasks = await supabase.from("tasks").select("id").eq("description", `Aus Tageszettel (${DAY})`);
        const notes = await supabase.from("quick_notes").select("id").eq("content", `Aus Tageszettel (${DAY})`);
        if (tasks.error || notes.error) return { ok: false, message: describeError(tasks.error ?? notes.error) };
        const checks = {
          gleicheAufgabe: taskId === taskAgain,
          gleicheNotiz: noteId === noteAgain,
          genauEineAufgabe: tasks.data?.length === 1 && tasks.data[0].id === taskId,
          genauEineNotiz: notes.data?.length === 1 && notes.data[0].id === noteId,
        };
        const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        return failed.length
          ? { ok: false, message: `Fehler: ${failed.join(", ")}`, details: { checks, taskCount: tasks.data?.length, noteCount: notes.data?.length } }
          : { ok: true, message: "Wiederholter Export liefert dieselbe Aufgabe und Notiz, ohne zweite Zeile.", details: checks };
      },
    },
    {
      id: "foreign-slip-blocked", label: "Fremder Zettel bleibt schreib- und lesegeschützt",
      run: async (ctx) => {
        const DAY = testDay(ctx.runId, 4);
        const foreignUser = crypto.randomUUID();
        const written = await supabase.from("day_slips").insert({ user_id: foreignUser, tenant_id: ctx.tenantId, day_key: DAY, data: asJson({}) }).select("id").single();
        if (written.data) ctx.trackRecord({ table: "day_slips", id: written.data.id });
        const read = await supabase.from("day_slips").select("id").eq("user_id", foreignUser);
        const checks = {
          schreibenVerweigert: Boolean(written.error),
          lesenLeer: !read.error && (read.data?.length ?? 0) === 0,
        };
        const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        return failed.length
          ? { ok: false, message: `Fehler: ${failed.join(", ")}`, details: { checks, writeError: written.error, readError: read.error } }
          : { ok: true, message: "RLS verweigert den fremden Schreibversuch und liefert keine fremden Zettel.", details: { checks, code: written.error?.code } };
      },
    },
    {
      id: "mood-persisted", label: "Stimmung bleibt nach Speichern und Neuladen erhalten",
      run: async (ctx) => {
        const DAY = testDay(ctx.runId, 5);
        const day: DaySlipDayData = { html: toParagraphHtml({ id: "mood", text: "Stimmung" }), plainText: "Stimmung", struckLineIds: [], dayMood: 4 };
        const { data, error } = await supabase.from("day_slips").insert({ user_id: ctx.userId, tenant_id: ctx.tenantId, day_key: DAY, data: asJson(day) }).select("id").single();
        if (error || !data) return { ok: false, message: describeError(error) };
        ctx.trackRecord({ table: "day_slips", id: data.id });
        const { data: back, error: readError } = await supabase.from("day_slips").select("data").eq("id", data.id).single();
        if (readError) return { ok: false, message: describeError(readError) };
        const reloaded = normalizeStore({ [DAY]: back?.data })[DAY];
        const checks = {
          stimmungErhalten: reloaded?.dayMood === 4,
          zeileErhalten: extractLinesFromHtml(reloaded?.html ?? "").map(line => line.text).join() === "Stimmung",
        };
        const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        return failed.length
          ? { ok: false, message: `Fehler: ${failed.join(", ")}`, details: checks }
          : { ok: true, message: "Stimmung 4 und Zeile überstehen Speichern und Neuladen.", details: checks };
      },
    },
    {
      id: "archive-after-reload", label: "Archiv trennt abgeschlossene und offene Tage nach dem Neuladen",
      run: async (ctx) => {
        const DONE = testDay(ctx.runId, 6);
        const OPEN = testDay(ctx.runId, 7);
        const done: DaySlipDayData = { html: toParagraphHtml({ id: "done", text: "Abgeschlossen" }), plainText: "Abgeschlossen", struckLineIds: [], completedAt: `${DONE}T17:00:00.000Z` };
        const open: DaySlipDayData = { html: toParagraphHtml({ id: "open", text: "Offen" }), plainText: "Offen", struckLineIds: [] };
        const inserted = await supabase.from("day_slips").insert([
          { user_id: ctx.userId, tenant_id: ctx.tenantId, day_key: DONE, data: asJson(done) },
          { user_id: ctx.userId, tenant_id: ctx.tenantId, day_key: OPEN, data: asJson(open) },
        ]).select("id,day_key");
        if (inserted.error || !inserted.data) return { ok: false, message: describeError(inserted.error) };
        inserted.data.forEach(row => ctx.trackRecord({ table: "day_slips", id: row.id }));
        const { data: back, error } = await supabase.from("day_slips").select("day_key,data").in("id", inserted.data.map(row => row.id));
        if (error) return { ok: false, message: describeError(error) };
        const store = normalizeStore(Object.fromEntries((back ?? []).map(row => [row.day_key, row.data])));
        const archive = completedArchiveDays(store, OPEN);
        const checks = {
          abgeschlossenerTagImArchiv: archive.includes(DONE),
          offenerTagNichtImArchiv: !archive.includes(OPEN),
          offenerTagBleibtLesbar: extractLinesFromHtml(store[OPEN]?.html ?? "").length === 1,
        };
        const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        return failed.length
          ? { ok: false, message: `Fehler: ${failed.join(", ")}`, details: { checks, archive } }
          : { ok: true, message: "Nach dem Neuladen steht nur der ausdrücklich abgeschlossene Tag im Archiv.", details: checks };
      },
    },
    {
      id: "delete-undo", label: "Löschen mit Rückgängig erhält Reihenfolge und Verknüpfung", kind: "logic",
      run: async () => {
        const source = { type: "task" as const, id: "task-anchor" };
        const html = toRuleHtml("Block") + toParagraphHtml({ id: "first", text: "Erste Zeile" }) + toParagraphHtml({ id: "second", text: "Zweite Zeile", source });
        const day: DaySlipDayData = {
          html,
          plainText: "Erste Zeile\nZweite Zeile",
          struckLineIds: ["second"],
          sources: { second: source },
          lineTimestamps: { second: { addedAt: "2026-11-06T08:00:00.000Z", checkedAt: "2026-11-06T09:00:00.000Z" } },
          resolved: [{ lineId: "second", text: "Zweite Zeile", target: "task" }],
        };
        const { day: afterDelete, removed } = removeLineFromDay(day, "second");
        if (!removed) return { ok: false, message: "Die Zeile wurde nicht entfernt." };
        const restored = restoreLineToDay(afterDelete, removed);
        const checks = {
          entfernt: extractLinesFromHtml(afterDelete.html).map(line => line.id).join() === "first",
          reihenfolge: extractLinesFromHtml(restored.html).map(line => line.id).join() === "first,second",
          verknuepfung: restored.sources?.second?.id === source.id,
          abgehakt: restored.struckLineIds?.includes("second") === true,
          zeitstempel: restored.lineTimestamps?.second?.checkedAt === "2026-11-06T09:00:00.000Z",
          zuordnung: restored.resolved?.some(item => item.lineId === "second") === true,
          nichtDoppelt: restoreLineToDay(restored, removed) === restored,
        };
        const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        return failed.length
          ? { ok: false, message: `Fehler: ${failed.join(", ")}`, details: checks }
          : { ok: true, message: "Löschen und Rückgängig erhalten Reihenfolge, Link, Status und Zeitstempel.", details: checks };
      },
    },
    {
      id: "undo-after-actions", label: "Abhaken, Löschen und Abschließen lassen sich zurücknehmen", kind: "logic",
      run: async () => {
        const source = { type: "task" as const, id: "task-undo" };
        const html = toParagraphHtml({ id: "first", text: "Erste Zeile" }) + toParagraphHtml({ id: "second", text: "Zweite Zeile", source });
        const day: DaySlipDayData = {
          html,
          plainText: "Erste Zeile\nZweite Zeile",
          struckLineIds: [],
          sources: { second: source },
          lineTimestamps: { second: { addedAt: "2026-11-06T08:00:00.000Z" } },
          resolved: [{ lineId: "second", text: "Zweite Zeile", target: "task" }],
        };
        const checked = setLineChecked(day, "first", true);
        const unchecked = setLineChecked(checked, "first", false);
        const completed: DaySlipDayData = { ...checked, completedAt: "2026-11-06T18:00:00.000Z" };
        const reopened = reopenDaySlip(completed);
        const { day: afterDelete, removed } = removeLineFromDay(day, "second");
        const restored = removed ? restoreLineToDay(afterDelete, removed) : afterDelete;
        const checks = {
          abgehakt: checked.struckLineIds?.includes("first") === true,
          zeitstempel: checked.lineTimestamps?.first?.checkedAt !== undefined,
          hakenZurueck: unchecked.struckLineIds?.includes("first") === false,
          zeitstempelZurueck: unchecked.lineTimestamps?.first?.checkedAt === undefined,
          abgeschlossen: completed.completedAt === "2026-11-06T18:00:00.000Z",
          wiederOffen: reopened.completedAt === undefined,
          inhaltBleibt: extractLinesFromHtml(reopened.html).map(line => line.id).join() === "first,second",
          loeschenZurueck: extractLinesFromHtml(restored.html).map(line => line.id).join() === "first,second",
          verknuepfungBleibt: restored.sources?.second?.id === source.id,
        };
        const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        return failed.length
          ? { ok: false, message: `Fehler: ${failed.join(", ")}`, details: checks }
          : { ok: true, message: "Häkchen, Löschen und Abschluss lassen sich vollständig zurücknehmen.", details: checks };
      },
    },
    {
      id: "sync-transparency", label: "Sync-Zustand, Wochenrückblick und Zeilenverlauf sagen die Wahrheit", kind: "logic",
      run: async () => {
        const waiting: PendingWrite = { key: "2026-11-06", version: 2, enqueuedAt: 1, attempts: 1, lastError: "Netzfehler" };
        const offline = summarizeDaySlipSync({ pending: [waiting], online: false, saveStatus: "saved" });
        const capped = summarizeDaySlipSync({
          pending: [{ ...waiting, attempts: MAX_AUTOMATIC_ATTEMPTS }],
          online: true,
          saveStatus: "error",
        });
        const day: DaySlipDayData = {
          html: toParagraphHtml({ id: "a", text: "Erledigt" }) + toParagraphHtml({ id: "b", text: "Verschoben" }),
          plainText: "Erledigt\nVerschoben",
          struckLineIds: ["a"],
          carriedTo: { b: "2026-11-07" },
          dayMood: 4,
          completedAt: "2026-11-06T18:00:00.000Z",
          lineTimestamps: { a: { addedAt: "2026-11-06T08:00:00.000Z", checkedAt: "2026-11-06T09:00:00.000Z" } },
          resolved: [{ lineId: "b", text: "Verschoben", target: "snoozed", snoozeUntil: "2026-11-10", snoozeNote: "wartet auf Antwort" }],
        };
        const review = buildDaySlipWeekReview({ "2026-11-06": day }, "2026-11-06");
        const movedHistory = daySlipLineHistory(day, "b");
        const checkedHistory = daySlipLineHistory(day, "a");
        const checks = {
          offlineHeisstOffline: offline.state === "offline" && offline.pendingCount === 1,
          offlineNenntDenTag: offline.label.includes("1 Tag") && offline.details.length === 1,
          versuchsgrenzeWirdFehler: capped.state === "error" && capped.failedCount === 1 && capped.label.includes("nicht übertragen"),
          nichtUebertragenOhneAnzahl: !capped.label.includes("1 Tag warten"),
          reviewZaehltTag: review.days === 1 && review.completedDays === 1 && review.lines === 2,
          reviewTrenntErledigtUndOffen: review.done === 1 && review.snoozed === 1 && review.carried === 1,
          reviewStimmung: review.moodAverage === 4,
          verlaufZeigtHaken: checkedHistory.some(entry => entry.kind === "done"),
          verlaufZeigtVerschiebung: movedHistory.some(entry => entry.text.includes("verschoben")),
          verlaufZeigtWiedervorlageMitGrund: movedHistory.some(entry => entry.kind === "snoozed" && entry.text.includes("wartet auf Antwort")),
        };
        const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        return failed.length
          ? { ok: false, message: `Fehler: ${failed.join(", ")}`, details: checks }
          : { ok: true, message: "Sync-Anzeige, Wochenrückblick und Zeilenverlauf leiten ihren Zustand aus den gespeicherten Daten ab.", details: checks };
      },
    },
    {
      id: "carry-age", label: "Dreimal mitgenommene Zeilen tragen ein Alterszeichen und fragen „Noch aktuell?“", kind: "logic",
      run: async () => {
        let store: DaySlipStore = {
          "2026-11-01": { html: toParagraphHtml({ id: "alt", text: "Antwort an Frau Muster" }), plainText: "Antwort an Frau Muster", struckLineIds: [] },
        };
        let from = "2026-11-01";
        let id = "alt";
        for (const key of ["2026-11-02", "2026-11-03", "2026-11-04"]) {
          store = carryLines(store, key, [{ id, text: "Antwort an Frau Muster", sourceDayKey: from }]);
          id = extractLinesFromHtml(store[key].html)[0].id;
          from = key;
        }
        const sheet = store["2026-11-04"];
        const stale = staleCarryLines(sheet);
        // Bestand von vor dem Zähler: derselbe offene Text an drei Vortagen reicht
        // beim Öffnen für das Alterszeichen, ohne weitere Übernahme.
        const oldText = "Alte Anfrage ohne Zähler";
        const oldStore: DaySlipStore = {
          "2026-11-10": { html: toParagraphHtml({ id: "old-1", text: oldText }), plainText: oldText },
          "2026-11-11": { html: toParagraphHtml({ id: "old-2", text: oldText }), plainText: oldText },
          "2026-11-12": { html: toParagraphHtml({ id: "old-3", text: oldText }), plainText: oldText },
          "2026-11-13": { html: toParagraphHtml({ id: "old-4", text: oldText }), plainText: oldText },
        };
        const oldAges = carryAgesForDay(oldStore, "2026-11-13");
        const oldStale = staleCarryAgeLines(oldStore["2026-11-13"], oldAges);
        const freshStore: DaySlipStore = {
          ...oldStore,
          "2026-11-13": {
            ...oldStore["2026-11-13"],
            html: toParagraphHtml({ id: "old-4", text: oldText }) + toParagraphHtml({ id: "fresh", text: "Neuer Punkt" }) + toParagraphHtml({ id: "fresh-same", text: oldText }),
            carriedTo: undefined,
            lineTimestamps: {
              fresh: { addedAt: "2026-11-13T09:00:00.000Z" },
              "fresh-same": { addedAt: "2026-11-13T09:00:00.000Z" },
            },
          },
        };
        freshStore["2026-11-12"] = { ...freshStore["2026-11-12"], carriedTo: { "old-3": "2026-11-13" } };
        const freshAges = carryAgesForDay(freshStore, "2026-11-13");
        // Eine Brücke (z. B. aus einer Aufgabe) mit demselben Text hängt sich an die
        // offene Zeile, statt sie zu verdoppeln; deren Alter bleibt bestehen.
        const linked = appendEntries(oldStore["2026-11-13"], [{ id: "bridge", text: oldText, source: { type: "task", id: "task-age" } }]);
        const linkedAge = carryAgesForDay({ ...oldStore, "2026-11-13": linked }, "2026-11-13")["old-4"];
        const { day: without, removed } = removeLineFromDay(sheet, id);
        const restored = removed ? restoreLineToDay(without, removed) : without;
        const merged = mergeDaySlipsWithBase(sheet, sheet, { ...sheet, carryCount: undefined }).day;
        // „Ja, bleibt“ hängt dauerhaft am Tag: Zusammenführung behält die Antwort,
        // eine ausdrückliche Rücknahme bleibt zurückgenommen, Zeilen-Rückgängig verliert sie nicht.
        const answered = { ...sheet, agePromptAnsweredAt: "2026-11-04T09:00:00.000Z" };
        const answeredMerge = mergeDaySlipsWithBase(sheet, answered, { ...sheet, carryCount: undefined }).day;
        const undoneMerge = mergeDaySlipsWithBase(answered, { ...sheet }, answered).day;
        const undoTaken = removeLineFromDay(answered, id);
        const restoredAnswered = undoTaken.removed ? restoreLineToDay(undoTaken.day, undoTaken.removed) : answered;
        const checks = {
          zaehlerReist: sheet.carryCount?.[id] === STALE_CARRY_THRESHOLD,
          schwelleIstDrei: STALE_CARRY_THRESHOLD === 3,
          frageNurBeiOffenen: stale.length === 1 && stale[0].count === 3,
          erledigtKeineFrage: staleCarryLines({ ...sheet, struckLineIds: [id] }).length === 0,
          zeichenBleibtNachHaken: isStaleCarry({ ...sheet, struckLineIds: [id] }, id),
          rueckgaengigBehaeltAlter: restored.carryCount?.[id] === 3,
          mergeBehaeltAlter: Object.values(merged.carryCount ?? {}).includes(3),
          antwortMerktTag: answered.agePromptAnsweredAt === "2026-11-04T09:00:00.000Z",
          antwortUeberlebtMerge: answeredMerge.agePromptAnsweredAt === answered.agePromptAnsweredAt,
          ruecknahmeUeberlebtMerge: undoneMerge.agePromptAnsweredAt === undefined,
          antwortUeberlebtZeilenRueckgaengig: restoredAnswered.agePromptAnsweredAt === answered.agePromptAnsweredAt,
          alterAusVortagen: oldAges["old-4"]?.count === 3 && oldAges["old-4"].derived === true,
          alterNenntHerkunft: oldAges["old-4"]?.sinceDayKey === "2026-11-10" && oldAges["old-4"].evidence === "text",
          alterLoestFrageAus: oldStale.length === 1 && oldStale[0].count === 3 && oldStale[0].derived === true,
          neueZeilenErbenKeinAlter: !freshAges.fresh && !freshAges["fresh-same"],
          verknuepfenBehaeltZeile: extractLinesFromHtml(linked.html).length === 1 && linked.sources?.["old-4"]?.id === "task-age",
          verknuepfenBehaeltAlter: linkedAge?.count === 3 && linkedAge.derived === true,
          verknuepfenStempeltNichtNeu: linked.lineTimestamps?.["old-4"] === undefined,
        };
        const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        return failed.length
          ? { ok: false, message: `Fehler: ${failed.join(", ")}`, details: checks }
          : { ok: true, message: "Der Übernahme-Zähler reist mit, markiert ab der dritten Mitnahme; „Ja, bleibt“ wird dauerhaft am Tag gemerkt und übersteht Zusammenführung und Rückgängig.", details: checks };
      },
    },
    {
      id: "line-shortcuts", label: "Getippte Kürzel werden erkannt und aufgelöst", kind: "logic",
      run: async () => {
        const today = toDayKey(new Date());
        const users = [
          { id: "user-1", name: "Joschka Fischer" },
          { id: "user-2", name: "Müller" },
          { id: "user-3", name: "Müller" },
        ];
        const task = parseDaySlipLine("+ Rückruf @Joschka >morgen", { todayKey: today, users });
        const note = parseDaySlipLine("~ Gesprächsnotiz", { todayKey: today, users });
        const decision = parseDaySlipLine("? Zustimmen?", { todayKey: today, users });
        const ambiguous = parseDaySlipLine("+ Termin @Müller", { todayKey: today, users });
        const phone = parseDaySlipLine("+49 30 123456", { todayKey: today, users });
        const pushed = parseDaySlipLine("Bericht prüfen @Fr", { todayKey: today, users });
        const dated = parseDaySlipLine("Frist notieren @12.12.", { todayKey: today, users });
        const timed = parseDaySlipLine("Ausschuss vorbereiten 14:30", { todayKey: today, users });
        const delegated = parseDaySlipLine("Rückruf @Joschka", { todayKey: today, users });
        const pushedPreview = shortcutPreview("Bericht prüfen @Fr", { todayKey: today, users });
        const timedPreview = shortcutPreview("Ausschuss vorbereiten 14:30", { todayKey: today, users });
        const targetDay = pushed.moveToDay ?? "";
        const movedStore = moveLineToDay(
          { [today]: appendEntries({ html: "", plainText: "" }, [{ id: "zeile", text: "Bericht prüfen" }]) },
          today, "zeile", pushed.text, undefined, targetDay,
        );
        const attached = attachLineToAppointment(
          appendEntries({ html: "", plainText: "" }, [{ id: "termin", text: timed.text }]),
          "termin", timed.appointmentTime ?? "",
        );
        const checks = {
          aufgabe: task.kind === "task" && task.text === "Rückruf",
          person: task.person?.id === "user-1",
          faellig: task.dueDate === shiftDayKey(today, 1),
          notiz: note.kind === "note" && note.text === "Gesprächsnotiz",
          entscheidung: decision.kind === "decision" && decision.text === "Zustimmen?",
          mehrdeutig: ambiguous.kind === "task" && ambiguous.person === undefined && ambiguous.text === "Termin @Müller",
          telefon: phone.kind === undefined && phone.text === "+49 30 123456",
          wochentagSchiebt: pushed.text === "Bericht prüfen" && pushed.moveToDay === nextWeekdayKey(today, 5),
          datumSchiebt: dated.text === "Frist notieren" && Boolean(dated.moveToDay?.endsWith("-12-12")),
          zeileAufTag: extractLinesFromHtml(movedStore[targetDay]?.html ?? "").map(line => line.text).join() === "Bericht prüfen"
            && movedStore[today]?.carriedTo?.zeile === targetDay,
          terminHaengt: timed.text === "Ausschuss vorbereiten" && timed.appointmentTime === "14:30"
            && extractLinesFromHtml(attached.html).map(line => line.text).join() === "14:30 Ausschuss vorbereiten",
          delegiertAnPerson: delegated.person?.id === "user-1" && delegated.text === "Rückruf" && delegated.kind === undefined,
          vorschauTag: pushedPreview?.kind === "day" && pushedPreview.dayKey === targetDay && pushedPreview.label.includes("."),
          vorschauTermin: timedPreview?.kind === "appointment" && timedPreview.time === "14:30",
        };
        const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        return failed.length
          ? { ok: false, message: `Fehler: ${failed.join(", ")}`, details: checks }
          : { ok: true, message: "Aufgabe, Notiz, Entscheidung, Person und Fälligkeit werden erkannt; @Fr/@12.12. schieben auf einen Tag, 14:30 hängt an einen Termin, @Name delegiert; Mehrdeutiges bleibt Text, und die Abschlussübersicht nennt Ziel-Tag und Termin vorab.", details: checks };
      },
    },
    {
      id: "outline-rules", label: "Alt+↑/↓ verschiebt Zeilen, Tab rückt Unterpunkte ein", kind: "logic",
      run: async () => {
        const line = (id: string, indent = 0): DaySlipOutlineLine => ({ id, indent });
        const ids = (lines: DaySlipOutlineLine[]) => lines.map(entry => entry.id).join();
        const levels = (lines: DaySlipOutlineLine[]) => lines.map(entry => entry.indent).join();
        const draft = [line("pm"), line("s1"), line("s2"), line("s3")];
        let steps = applyOutlineAction(draft, 1, "indent");
        steps = applyOutlineAction(steps, 2, "indent");
        steps = applyOutlineAction(steps, 3, "indent");
        const moved = applyOutlineAction(steps, 1, "down");
        const checks = {
          pressemitteilungMitTeilschritten: ids(steps) === "pm,s1,s2,s3" && levels(steps) === "0,1,1,1",
          ersteZeileBleibtWurzel: applyOutlineAction(draft, 0, "indent") === draft,
          ausrueckenSammtUnterpunkten: levels(applyOutlineAction([line("pm"), line("s1", 1), line("s1a", 2)], 1, "outdent")) === "0,0,1",
          verschiebtMitUnterpunkten: ids(moved) === "pm,s2,s1,s3" && levels(moved) === "0,1,1,1",
          ersteZeileNichtNachOben: applyOutlineAction(draft, 0, "up") === draft,
          letzteZeileNichtNachUnten: applyOutlineAction(draft, 3, "down") === draft,
          tauschAufGleicherEbene: ids(applyOutlineAction([line("a"), line("b")], 0, "down")) === "b,a",
        };
        const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        return failed.length
          ? { ok: false, message: `Gliederung weicht ab: ${failed.join(", ")}.`, details: checks }
          : { ok: true, message: "Tab rückt Unterpunkte ein, Shift+Tab aus, Alt+↑/↓ verschiebt die Zeile samt Unterpunkten; ohne Geschwisterzeile bleibt sie stehen.", details: checks };
      },
    },
    {
      id: "archive-status", label: "Archiv trennt erledigt von zugewiesen und bleibt durchsuchbar", kind: "logic",
      run: async () => {
        const day: DaySlipDayData = {
          html: '<p data-line-id="a">Offen</p><p data-line-id="b" data-done="true">Erledigt</p><p data-line-id="c">Zugewiesen</p>',
          plainText: "Offen",
          struckLineIds: [],
          resolved: [{ lineId: "c", text: "Zugewiesen", target: "task" }],
          completedAt: "2026-11-25T17:00:00.000Z",
        };
        const entry = buildArchiveEntry("2026-11-25", day);
        const older = buildArchiveEntry("2026-11-20", undefined);
        const status = (id: string) => entry.lines.find(line => line.id === id)?.status;
        const checks = {
          erledigtAusInhalt: status("b") === "done",
          zugewiesen: status("c") === "assigned",
          offen: status("a") === "open",
          summe: entry.counts.done === 1 && entry.counts.assigned === 1 && entry.counts.open === 1,
          suche: matchesArchiveQuery(entry, "zugewiesen") && !matchesArchiveQuery(entry, "fehlt"),
          nachbar: archiveNeighbours([entry, older], "2026-11-25").previousKey === "2026-11-20",
        };
        const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        return failed.length
          ? { ok: false, message: `Fehler: ${failed.join(", ")}`, details: checks }
          : { ok: true, message: "Archiv liest den Erledigt-Zustand aus dem Inhalt und trennt erledigt, zugewiesen und offen.", details: checks };
      },
    },
    {
      id: "cross-day-search", label: "Volltextsuche filtert Zeilen nach Text, Status, Entität und Zeitraum", kind: "logic",
      run: async () => {
        const day: DaySlipDayData = {
          html: toParagraphHtml({ id: "aufgabe", text: "Ausschuss vorbereiten", source: { type: "task", id: "task-1" } })
            + toParagraphHtml({ id: "offen", text: "Ausschuss nachbereiten" })
            + toParagraphHtml({ id: "archiv", text: "Ausschuss archivieren" })
            + toParagraphHtml({ id: "fremd", text: "Protokoll schreiben" }),
          plainText: "",
          struckLineIds: ["aufgabe", "archiv"],
          resolved: [
            { lineId: "aufgabe", text: "Ausschuss vorbereiten", target: "task" },
            { lineId: "archiv", text: "Ausschuss archivieren", target: "archived" },
          ],
          sources: { aufgabe: { type: "task", id: "task-1" } },
        };
        const ids = (hits: ReturnType<typeof searchDayLines>) => hits.map(hit => hit.lineId).join();
        const all = searchDayLines("2026-12-01", day, { query: "aussch" });
        const assigned = searchDayLines("2026-12-01", day, { query: "ausschuss", status: "assigned" });
        const archived = searchDayLines("2026-12-01", day, { query: "ausschuss", status: "archived" });
        const open = searchDayLines("2026-12-01", day, { query: "ausschuss", status: "open" });
        const entity = searchDayLines("2026-12-01", day, { query: "ausschuss", entity: "task" });
        const olderDay: DaySlipDayData = { ...day, html: toParagraphHtml({ id: "alt", text: "Ausschuss alt" }), struckLineIds: [], resolved: [] };
        const groups = groupSearchHits([...all, ...searchDayLines("2026-11-01", olderDay, { query: "ausschuss" })]);
        const checks = {
          teilwortUndKleinschreibung: ids(all) === "aufgabe,offen,archiv",
          alleWoerterNoetig: !lineMatchesQuery("Ausschuss Beschluss", "ausschuss protokoll"),
          umlautTolerant: lineMatchesQuery("Müller Termin", "muller"),
          statusZugewiesen: ids(assigned) === "aufgabe" && searchLineStatus(day, "aufgabe") === "assigned",
          statusArchiviert: ids(archived) === "archiv",
          statusOffen: ids(open) === "offen",
          entitaetTask: ids(entity) === "aufgabe",
          zeitraumGrenzt: searchDayLines("2026-12-01", day, { query: "ausschuss", from: "2026-12-02" }).length === 0,
          zeilensprungZiel: all.find(hit => hit.lineId === "offen")?.text === "Ausschuss nachbereiten",
          gruppenNeuesteZuerst: groups.map(group => group.dayKey).join() === "2026-12-01,2026-11-01"
            && groups[1].hits[0].lineId === "alt",
        };
        const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        return failed.length
          ? { ok: false, message: `Suche weicht ab: ${failed.join(", ")}.`, details: checks }
          : { ok: true, message: "Die Suche findet Teilwörter über alle Tage, filtert je Zeile nach Status, Entität und Zeitraum und liefert das Zeilenziel für den Sprung.", details: checks };
      },
    },
    {
      id: "close-overview", label: "Tagesabschluss bündelt Fristen, Zusagen, Aufgaben, Unzugeordnetes und Wiedervorlagen", kind: "logic",
      run: async () => {
        const today = "2026-12-02";
        const users = [{ id: "user-1", name: "Ich" }, { id: "user-2", name: "Kollegin" }];
        const frist: DaySlipSource = { type: "case", id: "case-1", reminderDay: today, nextActionLabel: "Antwort nachhalten" };
        const aufgabe: DaySlipSource = { type: "task", id: "task-1", completeTask: true };
        const todayData: DaySlipDayData = {
          html: toParagraphHtml({ id: "frist", text: "Frist im Vorgang", source: frist })
            + toParagraphHtml({ id: "zusage", text: "+ Rückruf @Kollegin" })
            + toParagraphHtml({ id: "aufgabe", text: "Aufgabe aus der Liste", source: aufgabe })
            + toParagraphHtml({ id: "offen", text: "Unsortierter Eintrag" }),
          plainText: "",
          struckLineIds: ["zusage"],
          resolved: [{ lineId: "zusage", text: "Rückruf", target: "task", taskOptions: { assignedTo: "user-2" } }],
          sources: { frist, aufgabe },
        };
        const store: DaySlipStore = {
          "2026-11-30": {
            html: toParagraphHtml({ id: "wv", text: "Fällige Wiedervorlage" }),
            plainText: "",
            struckLineIds: [],
            resolved: [{ lineId: "wv", text: "Fällige Wiedervorlage", target: "snoozed", snoozeUntil: "2026-12-01" }],
          },
          "2026-12-01": { html: toParagraphHtml({ id: "alt", text: "Alter offener Punkt" }), plainText: "", struckLineIds: [] },
        };
        const overview = buildDaySlipCloseOverview({
          store,
          todayKey: today,
          entries: extractLinesFromHtml(todayData.html),
          sources: todayData.sources,
          resolutions: todayData.resolved ?? [],
          users,
          userId: "user-1",
        });
        const ids = (items: { id: string }[]) => items.map(item => item.id).join();
        const ohneVortag = buildDaySlipCloseOverview({
          store: { [today]: todayData } as DaySlipStore,
          todayKey: today,
          entries: extractLinesFromHtml(todayData.html),
          sources: todayData.sources,
          resolutions: todayData.resolved ?? [],
          users,
          userId: "user-1",
        });
        const checks = {
          fristen: ids(overview.deadlines) === "frist",
          zusagen: ids(overview.promises) === "zusage" && overview.promises[0]?.assignee === "Kollegin",
          aufgaben: ids(overview.tasks) === "aufgabe",
          unzugeordnet: ids(overview.unassigned) === "offen",
          offenHeute: overview.openToday === 3,
          wiedervorlage: ids(overview.earlierFollowUps) === "wv",
          vortag: ids(overview.earlierOpen) === "alt",
          bestaetigungNoetig: overview.requiresAcknowledgement,
          ohneVortagFrei: !ohneVortag.requiresAcknowledgement,
        };
        const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        return failed.length
          ? { ok: false, message: `Abschlussübersicht weicht ab: ${failed.join(", ")}.`, details: checks }
          : { ok: true, message: "Fristen, Zusagen, Aufgaben und Unzugeordnetes sind getrennt; fällige Wiedervorlagen und offene Vortage erzwingen eine bewusste Bestätigung.", details: checks };
      },
    },
  ],
};
