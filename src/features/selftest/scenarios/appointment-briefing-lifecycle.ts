import { mergeDetectedPromise, officeDebriefPromiseEdit, suggestOfficeFeedbackPromises } from "@/features/appointments/briefing/officeFeedbackPromises";
import {
  countPromiseHint, countPromiseHintShown, emptyPromiseHintStats, normalizePromiseHintStats,
  promiseHintOutcome, promiseHintsWithoutFeedback,
} from "@/features/appointments/briefing/officeFeedbackPromiseHintStats";
import { appendDictatedText } from "@/lib/speechCommandUtils";
import { buildTodayPriorities, selectTodayPriorities } from "@/components/my-work/todayPriorities";
import { appointmentFocusMode, briefingDressCodeChoice, departureBufferMinutes, departureTime, deputyFocusPatch, dressCodeOptions, focusCardState, focusContactAction, focusCountdown, formatDashboardContribution, isWithinFocusWindow, normalizeDepartureBuffer, normalizeDressCode, pickFocusAppointment, resolveDashboardKeyPoints, resolveFocusDressCode, resolveFocusTravel, visibleDashboardKeyPoints } from "@/features/appointments/dashboardFocus";
import { departureBufferChoices, departureBufferOptions } from "@/features/appointments/departureBuffer";
import { focusSuggestionHint, focusSuggestions } from "@/features/appointments/focusSuggestions";
import { briefingStatements, orphanedBriefingKeyPointRefs, pruneBriefingKeyPoints, resolveBriefingKeyPoint, toggleBriefingKeyPoint } from "@/features/appointments/briefingKeyPoints";
import { departureFrom, focusValuesEqual } from "@/features/appointments/dashboardFocus";
import { buildFocusCardModel } from "@/features/appointments/focusCardModel";
import {
  focusTemplateNameConflict, focusTemplateNameError, focusTemplatePatch, focusTemplateStoredValues,
  focusTemplateValues,
} from "@/features/appointments/focusTemplates";
import {
  knownTravelEstimate, matchKnownTravelAxis, travelEstimateFrom, travelEstimateSource,
} from "@/features/appointments/travelEstimate";
import { dbNavigatorLink, pickBestTransitConnection } from "@/features/appointments/transit/transportRest";
import { FORECAST_HORIZON_HOURS, isWithinForecastHorizon, pickForecastEntry } from "@/utils/dashboard/weatherApi";
import { visibleSentChanges } from "@/features/appointments/change-alerts/sentChangeVisibility";
import { preparationChangeLabel, preparationChanges } from "@/features/appointments/change-alerts/preparationChanges";
import { debriefDuration, debriefNeed, debriefPersonLabel, debriefReceivedAt, debriefSourceLabel, debriefWaitingDays, needsPromisePreparation, sortDebriefReports } from "@/features/appointments/briefing/officeDebriefInbox";
import { promiseMemory } from "@/features/appointments/briefing/debriefActions";
import { handoffBlockedReason, insightHandoff, promiseHandoff } from "@/features/appointments/briefing/officeDebriefHandoff";
import { feedbackDraftKey, feedbackDraftRef, mergeFeedbackDrafts } from "@/features/appointments/briefing/feedbackDraftStore";
import { isOfficeReminderDue, isOlderOfficeFeedback, needsOfficeFeedback, officeReminderLabel, officeReminderTime, readOfficeSnooze, showsOfficeTaskHint } from "@/features/appointments/briefing/officeFeedback";
import { appointmentProgress, showTimelineNowMarker, appointmentCountdown, dashboardTimelineState, appointmentSummary, hasAppointmentEnded, nextAppointmentId, pendingSummary, timelineNowIndex } from "@/utils/dashboard/daySummary";
import { canCompleteBriefing, canGoLive, followUpTaskFromLive, mergeLegacy, saveCompact } from "@/features/appointments/briefing/briefingModel";
import { supabase } from "@/integrations/supabase/client";
import { addMinutesToStart, applyReportedStart, changeSummary, changeTitle, formatChangeClock, nextStartFromChange, pickAppointmentChanges, shiftEndWithStart, summarizeReportedChanges, withBerlinClockTime } from "@/features/appointments/change-alerts/changeModel";
import { briefingPreparationLabel, dashboardBriefingState, needsBriefingApproval, needsBriefingPreparation, needsBriefingReminder, showsInDailyBriefing, canAdvanceBriefing, needsBriefingDecision, suggestBriefingDue } from "@/features/appointments/briefing";
import type { TestScenario } from "../types";
import { SELFTEST_PREFIX } from "../runner";
import { describeError } from "../verify";

const read = async (id: string) => {
  const { data, error } = await supabase.from("appointments").select("briefing_status, briefing_task_id").eq("id", id).single();
  if (error) throw error;
  return data;
};

export const appointmentBriefingLifecycleScenario: TestScenario = {
  id: "appointment-briefing-lifecycle",
  title: "Briefing-Lifecycle (vergeben → Aufgabe → vorlegen → freigeben)",
  description: "Legt einen Termin an, vergibt ein Briefing (es entsteht eine Aufgabe), legt es vor, gibt es frei (Aufgabe erledigt) und prüft „Kein Briefing“.",
  touches: ["appointments", "tasks", "appointment_change_alerts"],
  features: ["appointments", "tasks"],
  requiredRoles: ["abgeordneter", "bueroleitung"],
  checks: ["Regeln für Freigabe und Fristvorschlag", "Aufgabe entsteht beim Vergeben", "Ball wechselt bei Vorlage", "Freigabe erledigt Aufgabe", "Kein Briefing schließt Aufgabe", "Bevorstehende Termine behalten einen der sieben sichtbaren Plätze vor älteren Wiedervorlagen", "Entscheidung, Aufgabe, Vorbereitung und Zusage mit gleicher Frist werden gleich eingeordnet", "Kalenderangabe vor Briefing; ausgeblendete Stichpunkte bleiben ausgeblendet", "Der Editor „Für den Abgeordneten“ schreibt nur geänderte Terminfelder und behält beim Neuladen den Entwurf", "Die Kleiderordnung heißt in Kalender, Briefing und Dashboard gleich; alte Kurzcodes bleiben sichtbar", "Vorschläge nennen ihre Quelle und überschreiben keine manuellen Angaben; eingeklappt nennt der Kopf die Anzahl", "Markierungen für „Das Wichtigste“ sind Referenzen, auf fünf begrenzt, erst mit der Freigabe sichtbar; verwaiste Markierungen werden gekennzeichnet und beim Speichern entfernt", "Die Live-Vorschau nutzt dieselbe Karte und Ableitung wie „Als Nächstes“ und speichert nichts",
          "Zusagen und Erkenntnisse aus dem Nachbereitungseingang werden als Aufgabe und Kontaktgedächtnis-Eintrag mit Terminbezug gespeichert, ohne bei einem Fehler eine zweite Aufgabe anzulegen", "Countdown, Abfahrtspuffer, überfällige Abfahrt und Anschlusskonflikte folgen einer Regel; der persönliche Standard ist auch in der Kalenderbearbeitung wählbar", "Terminvorlagen übernehmen nur gesetzte Werte und bleiben vor dem Speichern änderbar", "Bestehende Terminvorlagen lassen sich mit denselben Regeln bearbeiten und umbenennen", "Kalenderangabe vor Briefing, Terminänderung verschiebt Abfahrt und Anschlusskonflikt", "Nur Entscheidungsberechtigte geben frei; Zuarbeit darf einreichen", "Termine lassen sich keinem fremden Büro zuordnen", "Externe Termine nehmen am selben Fokus teil", "Ein Ladefehler blendet bekannte Termindaten nicht aus", "Schmale Darstellung nutzt Hinweis- und Kompaktmodus ohne Detailblock"],
  limitations: ["Bedienung von Kalender- und Jour-Fixe-Oberfläche wird nicht geprüft."],
  writes: [
    { table: "appointments", columns: ["title", "tenant_id", "user_id", "start_time", "end_time"] },
    { table: "appointment_change_alerts", columns: ["tenant_id", "appointment_id", "title", "message", "kind", "new_start_time", "new_location"] },
  ],
  links: () => [{ label: "Kalender", href: "/calendar" }],
  steps: [
    {
      id: 'personal-sent-changes', label: 'Gemeldete Änderungen nur heute und persönlich ausblendbar', kind: 'logic',
      run: async () => {
        const now = new Date('2026-11-24T12:00:00Z');
        const alerts = [
          { id: 'yesterday', created_at: '2026-11-23T21:00:00Z' },
          { id: 'today', created_at: '2026-11-23T23:30:00Z' },
          { id: 'second', created_at: '2026-11-24T10:00:00Z' },
        ];
        return {
          ok: visibleSentChanges(alerts, [], now).map(alert => alert.id).join(',') === 'today,second'
            && visibleSentChanges(alerts, ['today'], now).map(alert => alert.id).join(',') === 'second'
            && visibleSentChanges(alerts, [], now).length === 2
            && alerts.length === 3,
          message: 'Berliner Kalendertag und persönliche Ausblendung ohne Änderung an der gemeinsamen Meldung.',
        };
      },
    },
    {
      id: "day-appointment-progress", label: "Dein Tag: vergangen, laufend und als nächstes", kind: "logic",
      run: async () => {
        const now = new Date("2026-11-22T12:00:00+01:00");
        const past = { id: "past", start_time: "2026-11-22T09:00:00+01:00", end_time: "2026-11-22T10:00:00+01:00", is_all_day: false };
        const active = { ...past, id: "active", end_time: "2026-11-22T13:00:00+01:00" };
        const upcoming = { ...past, id: "next", start_time: "2026-11-22T14:00:00+01:00", end_time: "2026-11-22T15:00:00+01:00" };
        const checks = [
          appointmentProgress(active, now)?.fraction === 0.75,
          appointmentProgress(active, now)?.remainingMinutes === 60,
          appointmentProgress({ ...active, start_time: '2026-11-22T11:57:00+01:00', end_time: '2026-11-22T12:03:00+01:00' }, now)?.remainingMinutes === 3,
          appointmentProgress(past, now)?.fraction === 1,
          appointmentProgress(past, now)?.remainingMinutes === 0,
          appointmentProgress({ ...active, is_all_day: true }, now) === null,
          !showTimelineNowMarker([past, active, upcoming], now),
          showTimelineNowMarker([past, upcoming], now),
          showTimelineNowMarker([past], now),
          dashboardTimelineState([past, active, upcoming], now).runningIds.has('active'),
          dashboardTimelineState([past, active, upcoming], now).nextId === 'next',
          !dashboardTimelineState([past, active, upcoming], now).highlightNext,
          dashboardTimelineState([past, upcoming], now).highlightNext,
          appointmentCountdown(upcoming.start_time, now) === 'in 2 Std.',
          appointmentCountdown('2026-11-22T12:30:00+01:00', now) === 'in 30 Min.',
          appointmentCountdown('2026-11-22T13:30:00+01:00', now) === 'in 1 Std. 30 Min.',
          hasAppointmentEnded(past, now),
          !hasAppointmentEnded(active, now),
          !hasAppointmentEnded(upcoming, now),
          nextAppointmentId([upcoming, active, past], now) === "next",
          nextAppointmentId([past, active], now) === undefined,
          timelineNowIndex([past, active, upcoming], now) === 2,
          timelineNowIndex([past, upcoming], now) === 1,
          timelineNowIndex([past], now) === 1,
          timelineNowIndex([], now) === 0,
          !hasAppointmentEnded({ ...past, end_time: undefined, is_all_day: true }, now),
        ];
        return { ok: checks.every(Boolean), message: `${checks.filter(Boolean).length}/${checks.length} Tagesstatus bestanden.` };
      },
    },
    {
      id: "transit-connection-fallback", label: "Bahnverbindung: beste Wahl und stiller Rückfall auf die Schätzung", kind: "logic",
      run: async () => {
        const departure = new Date("2026-12-06T07:30:00+01:00");
        const leg = (line: string, delay: number | null, platform: string | null, cancelled = false) => ({
          departure: "2026-12-06T07:40:00+01:00", arrival: "2026-12-06T09:20:00+01:00",
          departurePlatform: platform, departureDelay: delay, cancelled,
          line: { name: line, product: line.startsWith("IRE") ? "regionalExpress" : null },
        });
        const best = pickBestTransitConnection({
          journeys: [
            { departure: "2026-12-06T07:40:00+01:00", arrival: "2026-12-06T09:20:00+01:00", transfers: 2, legs: [leg("IRE 1", 600, "3")] },
            { departure: "2026-12-06T07:35:00+01:00", arrival: "2026-12-06T09:25:00+01:00", transfers: 1, legs: [leg("ICE 12", 1200, "7")] },
          ],
        }, "Karlsruhe Hbf", "Mannheim Hbf", departure);
        const cancelled = pickBestTransitConnection({ journeys: [{ legs: [leg("ICE 12", null, null, true)] }] },
          "Büro", "Landtag", departure);
        const checks = [
          best?.line === "IRE 1",
          best?.lineType === "IRE",
          best?.platform === "3",
          best?.status === "+10 Min.",
          best?.minutes === 100,
          cancelled?.status === "Fällt aus",
          pickBestTransitConnection({ journeys: [] }, "Büro", "Landtag", departure) === null,
          pickBestTransitConnection("kaputt", "Büro", "Landtag", departure) === null,
          dbNavigatorLink("Büro", "Landtag", departure).includes("bahn.de/buchung/fahrplan/suche"),
        ];
        return { ok: checks.every(Boolean), message: `${checks.filter(Boolean).length}/${checks.length} Bahnverbindung bestanden.` };
      },
    },
    {
      id: "travel-known-axes", label: "Bekannte Büro-Achsen: verifizierte Reisezeit ohne Geokodierung", kind: "logic",
      run: async () => {
        const forward = matchKnownTravelAxis(
          "Wahlkreisbüro Karlsruhe, Wahlkreisstraße 1",
          "Landtag Stuttgart, Konrad-Adenauer-Straße 3",
        );
        const backward = matchKnownTravelAxis("Haus der Abgeordneten, Stuttgart", "Büro Karlsruhe");
        const estimate = knownTravelEstimate(forward, { originLabel: "Wahlkreisbüro", destinationLabel: "Landtag Stuttgart" });
        const checks = [
          forward?.axis.id === "wahlkreisbuero-landtag-stuttgart",
          forward?.reverse === false,
          backward?.axis.id === "wahlkreisbuero-landtag-stuttgart",
          backward?.reverse === true,
          estimate?.minutes === 65,
          estimate?.transitMinutes === 51,
          estimate?.transitLine === "IRE 1",
          !!estimate && travelEstimateSource(estimate).includes("ohne Geokodierung"),
          matchKnownTravelAxis("Büro Karlsruhe", "Stadthalle") === null,
          knownTravelEstimate(null, { originLabel: "Büro", destinationLabel: "Landtag" }) === null,
        ];
        return { ok: checks.every(Boolean), message: `${checks.filter(Boolean).length}/${checks.length} Büro-Achsen bestanden.` };
      },
    },
    {
      id: "appointment-change-rules", label: "Terminänderung: Schnellwahl, eigene Zeit, Ort und Hinweis-Chip", kind: "logic",
      run: async () => {
        const start = "2026-11-22T18:00:00+01:00";
        const alerts = [
          { id: "t", appointment_id: "a", title: "Zeit geändert: Termin", message: "Zugang über Hof", kind: "time", new_start_time: "2026-11-22T18:30:00+01:00", new_location: null, created_at: "2026-11-20T10:00:00Z", acknowledged_at: null, created_by_name: "Büro" },
          { id: "o", appointment_id: "a", title: "Ort geändert: Termin", message: "", kind: "location", new_start_time: null, new_location: "Raum 2", created_at: "2026-11-20T11:00:00Z", acknowledged_at: null, created_by_name: "Büro" },
          { id: "n", appointment_id: "a", title: "Hinweis: Termin", message: "Unterlagen liegen bereit", kind: "note", new_start_time: null, new_location: null, created_at: "2026-11-20T12:00:00Z", acknowledged_at: null, created_by_name: "Büro" },
        ];
        const picked = pickAppointmentChanges(alerts, "a");
        const checks = [
          addMinutesToStart(start, 30) === "2026-11-22T17:30:00.000Z",
          addMinutesToStart(start, 60) === "2026-11-22T18:00:00.000Z",
          withBerlinClockTime(start, "19:15") === "2026-11-22T18:15:00.000Z",
          withBerlinClockTime(start, "24:00") === null,
          nextStartFromChange(start, 15, "") === "2026-11-22T17:15:00.000Z",
          nextStartFromChange(start, 15, "20:00") === "2026-11-22T19:00:00.000Z",
          formatChangeClock("2026-11-22T17:30:00.000Z") === "18:30",
          changeTitle("time", "Bürgerdialog") === "Zeit geändert: Bürgerdialog",
          changeTitle("location", "Bürgerdialog") === "Ort geändert: Bürgerdialog",
          changeSummary(alerts[0]) === "Neue Zeit 18:30 · Zugang über Hof",
          changeSummary(alerts[1]) === "Neuer Ort: Raum 2",
          picked.time?.id === "t" && picked.location?.id === "o",
          picked.notes.map(note => note.id).join(",") === "n,t",
          pickAppointmentChanges(alerts, "b").notes.length === 0,
          shiftEndWithStart(start, "2026-11-22T19:00:00+01:00", "2026-11-22T19:00:00+01:00") === "2026-11-22T19:00:00.000Z",
          shiftEndWithStart("2026-11-22T23:30:00+01:00", "2026-11-23T00:30:00+01:00", "2026-11-22T23:30:00.000Z") === "2026-11-23T00:30:00.000Z",
          shiftEndWithStart(start, null, "2026-11-22T19:00:00+01:00") === null,
          shiftEndWithStart(start, "2026-11-22T19:00:00+01:00", null) === null,
          summarizeReportedChanges(alerts, "a").newStartTime === "2026-11-22T18:30:00+01:00",
          summarizeReportedChanges(alerts, "a").newLocation === "Raum 2",
          summarizeReportedChanges(alerts, "a").notes.join("|") === "Unterlagen liegen bereit|Zugang über Hof",
          summarizeReportedChanges(alerts, "b").notes.length === 0,
          applyReportedStart({ start_time: start, end_time: "2026-11-22T19:00:00+01:00" }, "2026-11-22T19:00:00+01:00").end_time === "2026-11-22T19:00:00.000Z",
          applyReportedStart<{ start_time: string; end_time?: string }>({ start_time: start }, "2026-11-22T19:00:00+01:00").end_time === undefined,
          applyReportedStart({ start_time: start, end_time: "2026-11-22T19:00:00+01:00" }, null).start_time === start,
        ];
        return { ok: checks.every(Boolean), message: `${checks.filter(Boolean).length}/${checks.length} Änderungsregeln bestanden.` };
      },
    },
    {
      id: "preparation-after-change", label: "Terminänderung: Zeit- und Ortsänderung macht die Vorbereitung zur persönlichen Handlung", kind: "logic",
      run: async () => {
        const now = new Date(2026, 10, 26, 10);
        const context = { userId: "ich", tenantId: "office", now, snoozes: {} };
        const appointment = (fields: Record<string, unknown> = {}) => ({
          id: "a", title: "Bürgerdialog", start_time: "2026-12-03T18:00:00+01:00", status: "planned",
          briefing_status: "assigned", briefing_assignee_id: "ich", ...fields,
        });
        const alert = (fields: Record<string, unknown> = {}) => ({
          id: "t", appointment_id: "a", kind: "time", created_at: "2026-11-25T09:00:00+01:00", ...fields,
        });
        const grouped = preparationChanges([
          alert(), alert({ id: "o", kind: "location", created_at: "2026-11-25T11:00:00+01:00" }),
        ], [appointment()], "ich", now);
        const [change] = grouped;
        const [entry] = buildTodayPriorities({ appointmentChanges: grouped }, context);
        const [merged] = buildTodayPriorities({ appointmentChanges: grouped, briefings: [{
          id: "a", title: "Bürgerdialog", start_time: "2026-12-03T18:00:00+01:00", briefing_due_at: null,
          briefing_assignee_id: "ich", briefing_status: "assigned", briefing_depth: "full",
        }] }, context);
        const [today] = buildTodayPriorities({ appointmentChanges: [{
          appointmentId: "a", title: "Bürgerdialog", startTime: "2026-11-26T16:00:00+01:00",
          changedAt: "2026-11-26T08:00:00+01:00", time: true, location: false,
        }] }, context);
        const checks = {
          groupedPerAppointment: grouped.length === 1 && change.time && change.location
            && preparationChangeLabel(change) === "Zeit und Ort geändert",
          personalAction: entry?.id === "appointment-change:a" && entry.type === "Terminänderung"
            && entry.rank === 4 && entry.reason === "Zeit und Ort geändert · Vorbereitung anpassen · Termin 03.12., 18:00 Uhr",
          singlePreparedEntry: merged?.id === "briefing:a"
            && merged.reason === "Zeit und Ort geändert · Dossier vorbereiten · Termin 03.12., 18:00 Uhr",
          sameDayRelevant: today?.rank === 0 && today?.type === "Terminänderung",
          noNoteAction: preparationChanges([alert({ kind: "note" })], [appointment()], "ich", now).length === 0,
          foreignAssigneeIgnored: preparationChanges([alert()], [appointment()], "kollegin", now).length === 0,
        };
        const ok = Object.values(checks).every(Boolean);
        return { ok, message: ok
          ? "Zeit- und Ortsänderungen an Terminen mit eigener Vorbereitung werden zur Vorbereitungshandlung; eine bestehende Empfehlung bleibt der eine Eintrag, Hinweise lösen nichts aus."
          : "Terminänderungen werden nicht als konkrete Vorbereitungshandlung abgebildet.", details: checks };
      },
    },
    {
      id: "dashboard-briefing-status", label: "Dashboard-Briefing: Auftrag, Entscheidung und Freigabe", kind: "logic",
      run: async () => {
        const checks = [
          dashboardBriefingState(undefined, false) === null,
          dashboardBriefingState("undecided", false)?.label === "Briefing nötig?",
          dashboardBriefingState("none", false)?.label === "Kein Briefing angefordert",
          dashboardBriefingState("none", true, { hideNotRequested: true }) === null,
          dashboardBriefingState("assigned", false, { hideNotRequested: true })?.label === "Briefing fehlt",
          dashboardBriefingState("approved", true, { hideNotRequested: true })?.canOpen,
          dashboardBriefingState("assigned", false)?.label === "Briefing fehlt",
          !dashboardBriefingState("assigned", true)?.canOpen,
          !dashboardBriefingState("in_review", true)?.canOpen,
          dashboardBriefingState("approved", true)?.canOpen,
          !dashboardBriefingState("approved", false)?.canOpen,
        ];
        return { ok: checks.every(Boolean), message: `${checks.filter(Boolean).length}/${checks.length} Statusfälle bestanden.` };
      },
    },
    {
      id: "appointment-dashboard-contact", label: "Termin-Fokus: Telefon hat Vorrang vor E-Mail", kind: "logic",
      run: async () => {
        const ok = focusContactAction("+49 (721) 123-45", "buero@example.org")?.href === "tel:+4972112345"
          && focusContactAction(null, "buero@example.org")?.href === "mailto:buero@example.org"
          && focusContactAction("unbekannt", "buero@example.org")?.label === "E-Mail schreiben"
          && focusContactAction("", "buero@example.org?bcc=hidden@example.org") === null
          && focusContactAction() === null;
        return { ok, message: ok ? "Anruf, E-Mail und fehlende Kontaktdaten werden korrekt behandelt." : "Kontaktaktion weicht ab." };
      },
    },
    {
      id: "appointment-dashboard-key-points", label: "Termin-Fokus: markierte Stichpunkte und Dauer des Beitrags", kind: "logic",
      run: async () => {
        const legacy = ["Punkt aus dem Briefing"];
        const points = [
          { text: " Begrüßung ", visible: true },
          { text: "Interne Notiz", visible: false },
          { text: "Begrüßung", visible: true },
          { text: "Nächste Schritte", visible: true },
        ];
        const ok = visibleDashboardKeyPoints(points, legacy).join("|") === "Begrüßung|Nächste Schritte"
          && visibleDashboardKeyPoints([], legacy).length === 0
          && visibleDashboardKeyPoints(null, legacy)[0] === legacy[0]
          && formatDashboardContribution("Grußwort", 5) === "Grußwort · 5 Min."
          && formatDashboardContribution("Podium · 8 Min.", null) === "Podium · 8 Min."
          && formatDashboardContribution("", 5) === "";
        return { ok, message: ok ? "Stichpunkte, Briefing-Fallback und Beitragsdauer stimmen." : "Stichpunkte oder Beitragsdauer weichen ab." };
      },
    },
    {
      id: "appointment-dashboard-sources", label: "Termin-Fokus: Kalenderangabe vor Briefing, Ausblenden bleibt Ausblenden", kind: "logic",
      run: async () => {
        const checks = [
          resolveFocusDressCode("Sakko", { dress_code: "business_formal" }).source === "manual",
          resolveFocusDressCode(null, { dress_code: "business_casual" }).value === "Business Casual",
          resolveFocusDressCode(null, { dress_code: "custom", dress_code_custom: "Maßanzug" }).value === "Maßanzug",
          resolveFocusDressCode(null, { dress_code: "custom" }).value === null,
          resolveFocusTravel(30, { travel_time: "45 Minuten" }).value === 30,
          resolveFocusTravel(null, { travel_time: "1 Std. 30 Min." }).value === 90,
          resolveFocusTravel(null, { travel_time: "unbekannt" }).value === null,
          resolveDashboardKeyPoints(null, ["Briefing-Punkt"]).source === "briefing",
          resolveDashboardKeyPoints([{ text: "Intern", visible: false }], ["Briefing-Punkt"]).value.length === 0,
          resolveDashboardKeyPoints([], ["Briefing-Punkt"]).source === "hidden",
          visibleDashboardKeyPoints([], ["Briefing-Punkt"]).length === 0,
        ];
        return { ok: checks.every(Boolean), message: checks.every(Boolean)
          ? "Fahrtzeit und Dresscode folgen der Kalenderangabe, sonst dem Briefing; ausgeblendete Stichpunkte bleiben ausgeblendet."
          : "Die Vorrangregeln der Termin-Fokus-Datenquellen weichen ab." };
      },
    },
    {
      id: "appointment-deputy-focus-editor", label: "Editor „Für den Abgeordneten“: nur geänderte Terminfelder, kein zweiter Datensatz", kind: "logic",
      run: async () => {
        const base = { dashboard_contribution: "Grußwort", dashboard_dress_code: "Sakko", travel_minutes: 30,
          dashboard_key_points: [{ text: "A", visible: true }], dashboard_focus: null };
        const checks = [
          Object.keys(deputyFocusPatch(base, { ...base })).length === 0,
          deputyFocusPatch(base, { ...base, travel_minutes: 45 }).travel_minutes === 45,
          Object.keys(deputyFocusPatch(base, { ...base, travel_minutes: 45 })).length === 1,
          deputyFocusPatch(base, { ...base, dashboard_dress_code: null }).dashboard_dress_code === null,
          Object.keys(deputyFocusPatch(base, { ...base, dashboard_key_points: [{ text: "A", visible: true }] })).length === 0,
          deputyFocusPatch(base, { ...base, dashboard_key_points: [{ text: "A", visible: false }] })
            .dashboard_key_points?.[0]?.visible === false,
          focusValuesEqual(base, { ...base, dashboard_key_points: [{ text: "A", visible: true }] }),
          !focusValuesEqual(base, { ...base, travel_minutes: 45 }),
        ];
        return { ok: checks.every(Boolean), message: checks.every(Boolean)
          ? "Der gemeinsame Editor schreibt nur geänderte Dashboard-Spalten des Termins; unveränderte Angaben bleiben unberührt und ein Neuladen der Terminabfrage mit gleichen Werten behält den Entwurf."
          : "Der gemeinsame Editor würde unveränderte oder fremde Terminfelder mitschreiben oder einen laufenden Entwurf verwerfen." };
      },
    },
    {
      id: "appointment-dress-code-vocabulary", label: "Kleiderordnung: ein Wortschatz in Kalender, Briefing und Dashboard", kind: "logic",
      run: async () => {
        const legacy = briefingDressCodeChoice("business_formal");
        const modern = briefingDressCodeChoice("Sakko ohne Krawatte");
        const kept = briefingDressCodeChoice("festlich");
        const own = briefingDressCodeChoice("custom");
        const checks = [
          dressCodeOptions.every(option => normalizeDressCode(option) === option),
          modern.selected === "Sakko ohne Krawatte" && modern.legacy === null,
          legacy.selected === "Anzug mit Krawatte" && legacy.legacy === null,
          kept.selected === "Festlich" && kept.legacy === "Festlich",
          own.selected === "custom" && own.legacy === null,
          briefingDressCodeChoice("").selected === "",
          resolveFocusDressCode(null, { dress_code: "Sakko" }).value === "Sakko",
          resolveFocusDressCode(null, { dress_code: "business_casual" }).value === "Business Casual",
          resolveFocusDressCode("Leger", { dress_code: "business_casual" }).value === "Leger",
        ];
        return { ok: checks.every(Boolean), message: checks.every(Boolean)
          ? "Das Briefing bietet den Wortschatz des Kalenders, alte Kurzcodes erscheinen weiterhin unter derselben Bezeichnung und Kalender, Briefing und Dashboard benennen denselben Wert gleich."
          : "Briefing-Auswahl, Altcode-Anzeige oder die gemeinsame Bezeichnung weichen vom Kalender ab." };
      },
    },
    {
      id: "appointment-briefing-key-points", label: "Das Wichtigste: Markierungen als Referenz, Freigabe entscheidet", kind: "logic",
      run: async () => {
        const preparation = {
          talking_point_items: [{ id: "a", point: "Radweg ausbauen" }, { id: "b", point: "Fördermittel sichern" }],
          facts_figures: "2 Mio. Euro\nBaustart 2027",
        };
        const statements = briefingStatements(preparation);
        const marked = toggleBriefingKeyPoint([], "talking_point_items:a");
        let capped: ReturnType<typeof toggleBriefingKeyPoint> = [];
        for (const statement of statements) capped = toggleBriefingKeyPoint(capped, statement.ref);
        const orphaned = [...marked, { ref: "talking_point_items:weg", visible: true }];
        const full = [...statements.map(statement => ({ ref: statement.ref, visible: true })),
          { ref: "talking_point_items:weg", visible: true }];
        const pruned = pruneBriefingKeyPoints([{ text: "Manuell", visible: true }, ...orphaned], statements);
        const prunedFull = pruneBriefingKeyPoints(full, statements);
        const checks = [
          statements.length === 4,
          marked.length === 1 && Object.keys(marked[0]).join(",") === "ref,visible",
          resolveDashboardKeyPoints(marked, [], ref => resolveBriefingKeyPoint(ref, preparation)).value[0] === "Radweg ausbauen",
          resolveDashboardKeyPoints(marked, [], ref => resolveBriefingKeyPoint(ref, null)).value.length === 0,
          capped.length === statements.length,
          toggleBriefingKeyPoint([...capped, { ref: "talking_point_items:extra", visible: true }], "talking_point_items:neu").length === 5,
          toggleBriefingKeyPoint(marked, "talking_point_items:a").length === 0,
          resolveDashboardKeyPoints([{ text: "Manuell", visible: true }, ...marked], [],
            ref => resolveBriefingKeyPoint(ref, preparation)).value.join("|") === "Manuell|Radweg ausbauen",
          orphanedBriefingKeyPointRefs(orphaned, statements).join("|") === "talking_point_items:weg",
          orphanedBriefingKeyPointRefs(marked, statements).length === 0,
          pruned.length === 2 && pruned.every(entry => !("ref" in entry) || entry.ref !== "talking_point_items:weg"),
          prunedFull.length === 4 && toggleBriefingKeyPoint(prunedFull, "talking_point_items:neu").length === 5,
        ];
        return { ok: checks.every(Boolean), message: checks.every(Boolean)
          ? "Markierungen speichern nur Referenzen, sind auf fünf begrenzt, erscheinen erst mit der Briefing-Freigabe und verwaiste Markierungen werden gekennzeichnet und beim Speichern entfernt."
          : "Markierungen kopieren Text, überschreiten fünf Einträge, umgehen die Freigabe oder verwaiste Markierungen bleiben als Platzhalter stehen." };
      },
    },
    {
      id: "appointment-focus-preview", label: "Vorschau: dieselbe Karte und Ableitung wie „Als Nächstes“, ohne Speichern", kind: "logic",
      run: async () => {
        const now = new Date("2026-11-30T09:00:00.000Z");
        const appointment = {
          id: "preview", title: "Ausschuss", start_time: "2026-11-30T11:00:00.000Z",
          end_time: "2026-11-30T12:30:00.000Z", is_all_day: false, category: "extern",
        };
        const draft = {
          dashboard_contribution: "Impuls", dashboard_contribution_minutes: 5, travel_minutes: 30,
          dashboard_dress_code: "Sakko", dashboard_key_points: [{ text: "Kurz halten", visible: true }],
        };
        const model = buildFocusCardModel({ appointment, now, running: false, settings: draft });
        const dashboardTravel = resolveFocusTravel(draft.travel_minutes, null);
        const checks = [
          model.mode === appointmentFocusMode(appointment, false, undefined),
          model.travel.value === dashboardTravel.value,
          model.departure?.at.toISOString() === departureFrom(appointment.start_time, dashboardTravel)?.at.toISOString(),
          model.contribution === "Impuls · 5 Min." && model.dressCode === "Sakko",
          model.points.join("|") === resolveDashboardKeyPoints(draft.dashboard_key_points, []).value.join("|"),
          model.status === "Als Nächstes" && model.ready === false,
          Object.keys(model).every(key => !["query", "mutate", "save"].includes(key)),
        ];
        return { ok: checks.every(Boolean), message: checks.every(Boolean)
          ? "Vorschau und Dashboard leiten Modus, Status, Abfahrt, Beitrag, Dresscode und Stichpunkte gleich ab; die Vorschau speichert nichts."
          : "Die Vorschau weicht von der Dashboard-Ableitung ab oder würde Werte schreiben." };
      },
    },
    {
      id: "appointment-focus-timing", label: "Fokuszeit: Countdown, Puffer, überfällige Abfahrt und Anschlusskonflikte", kind: "logic",
      run: async () => {
        const now = new Date("2026-11-30T09:00:00.000Z");
        const appointment = {
          id: "a", title: "Ausschuss", start_time: "2026-11-30T11:00:00.000Z",
          end_time: "2026-11-30T12:30:00.000Z", is_all_day: false, category: "extern",
        };
        const base = { appointment, now, running: false, settings: { travel_minutes: 30 } };
        const buffered = buildFocusCardModel({ ...base, bufferMinutes: 12 });
        const overdue = buildFocusCardModel({ ...base, now: new Date("2026-11-30T10:30:00.000Z") });
        const overlap = buildFocusCardModel({ ...base, next: { start_time: "2026-11-30T12:00:00.000Z" } });
        const tooLate = buildFocusCardModel({ ...base, next: { start_time: "2026-11-30T13:00:00.000Z", travel_minutes: 30 } });
        const quiet = buildFocusCardModel({ ...base, next: { start_time: "2026-11-30T14:00:00.000Z", travel_minutes: 30 } });
        const checks = [
          buffered.departure?.at.toISOString() === "2026-11-30T10:18:00.000Z" && buffered.bufferMinutes === 12,
          buffered.countdown === "in 2 Std.",
          overdue.status === "Abfahrt überfällig" && overdue.overdueMinutes === 5,
          overlap.conflict?.kind === "overlap" && overlap.conflict.minutes === 30,
          tooLate.conflict?.kind === "departure" && tooLate.conflict.minutes === 5,
          quiet.conflict === null,
          departureBufferChoices(5).length === departureBufferOptions.length,
          departureBufferChoices(7).includes(7) && departureBufferChoices(7).includes(0),
          normalizeDepartureBuffer(999) === departureBufferMinutes,
        ];
        return { ok: checks.every(Boolean), message: checks.every(Boolean)
          ? "Countdown, Puffer, überfällige Abfahrt und Anschlusskonflikte folgen derselben Regel wie die Dashboard-Karte; der persönliche Standard ist in der Kalenderbearbeitung wählbar."
          : "Fokuszeit weicht ab: Puffer, Countdown, Überfälligkeit oder Konflikt stimmen nicht." };
      },
    },
    {
      id: "appointment-focus-window", label: "Große Terminkarte ab sechs Stunden und Anschlusstermin in Dein Tag", kind: "logic",
      run: async () => {
        const now = new Date("2026-12-05T09:00:00Z");
        const first = { id: "a", start_time: "2026-12-05T15:00:00Z", end_time: "2026-12-05T16:30:00Z", is_all_day: false };
        const second = { id: "b", start_time: "2026-12-05T16:00:00Z", end_time: "2026-12-05T17:00:00Z", is_all_day: false };
        const next = pickFocusAppointment([second, first], now, { includeRunning: false });
        const ok = isWithinFocusWindow(first.start_time, now)
          && !isWithinFocusWindow("2026-12-05T15:00:00.001Z", now)
          && !pickFocusAppointment([], now).appointment
          && next.appointment?.id === first.id && next.after?.id === second.id
          && buildFocusCardModel({ appointment: { ...first, title: "Termin" }, now, running: false, next: next.after }).conflict?.kind === "overlap";
        return { ok, message: ok ? "Sechs-Stunden-Grenze und kollidierender Anschlusstermin stimmen." : "Die Fokusgrenze oder der Anschlusstermin weicht von der Regel ab." };
      },
    },
    {
      id: "appointment-focus-precedence-changes", label: "Datenvorrang, Terminänderung, Abfahrtskonflikt und Ladefehler", kind: "logic",
      run: async () => {
        const now = new Date("2026-11-30T09:00:00.000Z");
        const appointment = {
          id: "a", title: "Ausschuss", start_time: "2026-11-30T11:00:00.000Z",
          end_time: "2026-11-30T12:30:00.000Z", is_all_day: false, category: "extern",
        };
        const moved = applyReportedStart(appointment, "2026-11-30T12:00:00.000Z");
        const before = buildFocusCardModel({
          appointment, now, running: false,
          settings: { travel_minutes: 30, departure_buffer_minutes: 5 },
          next: { start_time: "2026-11-30T12:00:00.000Z" },
        });
        const after = buildFocusCardModel({
          appointment: moved, now, running: false,
          settings: { travel_minutes: 30, departure_buffer_minutes: 5 },
          next: { start_time: "2026-11-30T14:00:00.000Z", travel_minutes: 20 },
        });
        const external = pickFocusAppointment([{ ...appointment, id: "external-1", category: null }], now);
        const checks = [
          resolveFocusTravel(30, { travel_time: "45 Minuten" }).value === 30,
          resolveFocusTravel(null, { travel_time: "45 Minuten" }).value === 45,
          moved.start_time === "2026-11-30T12:00:00.000Z" && moved.end_time === "2026-11-30T13:30:00.000Z",
          before.departure?.at.toISOString() === "2026-11-30T10:25:00.000Z",
          after.departure?.at.toISOString() === "2026-11-30T11:25:00.000Z" && after.countdown === "in 3 Std.",
          before.conflict?.kind === "overlap" && before.conflict.minutes === 30,
          after.conflict === null,
          external.appointment?.id === "external-1" && !external.running,
          focusCardState({ hasAppointment: true, hasTenant: true, pending: false, error: true }) === "reduced",
          focusCardState({ hasAppointment: false, hasTenant: true, pending: false, error: false }) === "hidden",
        ];
        return { ok: checks.every(Boolean), message: checks.every(Boolean)
          ? "Kalenderangabe vor Briefing, Änderungen verschieben Ende und Abfahrt, Konflikte folgen dem Anschluss und ein Ladefehler zeigt bekannte Termindaten reduziert."
          : "Vorrang, Terminänderung, Abfahrtskonflikt, externe Termine oder Ladefehler weichen von der Regel ab." };
      },
    },
    {
      id: "briefing-role-approval", label: "Rollenrechte und Freigaben: Zuarbeit reicht nicht zum Entscheiden", kind: "logic",
      run: async () => {
        const now = new Date("2026-11-30T09:00:00.000Z");
        const future = { briefing_status: "in_review", start_time: "2026-11-30T11:00:00.000Z" };
        const past = { briefing_status: "in_review", start_time: "2026-11-29T11:00:00.000Z" };
        const checks = [
          canAdvanceBriefing("assigned", "submit", { isDecider: false, isAssignee: true }),
          !canAdvanceBriefing("assigned", "submit", { isDecider: false, isAssignee: false }),
          !canAdvanceBriefing("in_review", "approve", { isDecider: false, isAssignee: true }),
          !canAdvanceBriefing("in_review", "return", { isDecider: false, isAssignee: true }),
          canAdvanceBriefing("in_review", "approve", { isDecider: true, isAssignee: false }),
          canAdvanceBriefing("in_review", "return", { isDecider: true, isAssignee: true }),
          !canAdvanceBriefing("approved", "approve", { isDecider: true, isAssignee: true }),
          needsBriefingApproval(future, now) && !needsBriefingApproval(past, now),
          !needsBriefingApproval({ briefing_status: "approved", start_time: future.start_time }, now),
          dashboardBriefingState("in_review", false)?.label === "Briefing zur Freigabe",
        ];
        return { ok: checks.every(Boolean), message: checks.every(Boolean)
          ? "Nur die entscheidungsberechtigte Person gibt frei oder weist zurück; Zuarbeit darf einreichen, Freigaben gelten nur für künftige Termine."
          : "Rollen- oder Freigaberegel weicht ab." };
      },
    },
    {
      id: "mobile-focus-layout", label: "Mobile Darstellung: kurze interne Termine als Hinweis, sonst kompakt", kind: "logic",
      run: async () => {
        const shortInternal = { id: "kurz", category: "intern", is_all_day: false, start_time: "2026-11-30T11:00:00.000Z", end_time: "2026-11-30T11:25:00.000Z" };
        const longExternal = { ...shortInternal, id: "lang", category: "extern", end_time: "2026-11-30T12:30:00.000Z" };
        const checks = [
          appointmentFocusMode(shortInternal, false) === "hint",
          appointmentFocusMode(longExternal, false) === "compact",
          appointmentFocusMode(longExternal, true) === "detailed",
          appointmentFocusMode(longExternal, true, "compact") === "compact",
          appointmentFocusMode(longExternal, true, "hint") === "hint",
        ];
        return { ok: checks.every(Boolean), message: checks.every(Boolean)
          ? "Auf schmalen Ansichten bleibt der kurze interne Termin ein Hinweis, sonst gilt kompakt; Details nur in der ausführlichen Darstellung."
          : "Die Darstellungsmodi für schmale Ansichten weichen ab." };
      },
    },
    {
      id: "appointment-focus-templates", label: "Terminvorlagen: mandantenbezogen, übernehmbar und vor dem Speichern änderbar", kind: "logic",
      run: async () => {
        const template = {
          id: "t1", name: "Grußwort", dashboard_contribution: "Grußwort", dashboard_contribution_minutes: 10,
          dashboard_dress_code: "Sakko", dashboard_focus: "compact", departure_buffer_minutes: 0,
        };
        const patch = focusTemplatePatch(template);
        const draft = { dashboard_contribution: "Impuls", travel_minutes: 30 };
        const applied = { ...draft, ...patch };
        const edited = { ...applied, dashboard_contribution: "Eigener Text" };
        const now = new Date("2026-11-30T09:00:00.000Z");
        const appointment = {
          id: "a", title: "Ausschuss", start_time: "2026-11-30T11:00:00.000Z",
          end_time: "2026-11-30T12:30:00.000Z", is_all_day: false, category: "extern",
        };
        const buffered = buildFocusCardModel({
          appointment, now, running: false, bufferMinutes: 5,
          settings: { travel_minutes: 30, departure_buffer_minutes: 15 },
        });
        const checks = [
          Object.keys(patch).sort().join(",") === "dashboard_contribution,dashboard_contribution_minutes,dashboard_dress_code,dashboard_focus,departure_buffer_minutes",
          patch.departure_buffer_minutes === 0,
          applied.dashboard_contribution === "Grußwort" && applied.dashboard_contribution_minutes === 10,
          edited.dashboard_contribution === "Eigener Text" && patch.dashboard_contribution === "Grußwort",
          !("dashboard_key_points" in patch) && !("travel_minutes" in patch),
          Object.keys(focusTemplateValues({ dashboard_contribution_minutes: 10 })).length === 0,
          focusTemplateNameError("") !== null && focusTemplateNameError("Grußwort") === null,
          buffered.bufferMinutes === 15 && buffered.departure?.at.toISOString() === "2026-11-30T10:15:00.000Z",
        ];
        return { ok: checks.every(Boolean), message: checks.every(Boolean)
          ? "Vorlagen übernehmen nur ihre gesetzten Werte, bleiben bis zum Speichern änderbar und der Termin-Puffer hat Vorrang vor dem persönlichen Standard."
          : "Vorlagen überschreiben Unbeteiligtes, sind nicht mehr änderbar oder der Termin-Puffer wird ignoriert." };
      },
    },
    {
      id: "appointment-focus-templates-edit",
      label: "Terminvorlagen bearbeiten und umbenennen: gleiche Prüfung wie beim Anlegen", kind: "logic",
      run: async () => {
        const templates = [{ id: "t1", name: "Grußwort" }, { id: "t2", name: "Impuls" }];
        const edited = focusTemplateValues({
          dashboard_contribution: "  Impuls  ",
          dashboard_contribution_minutes: 0,
          dashboard_dress_code: "Smoking",
          dashboard_focus: "hint",
          departure_buffer_minutes: 61,
        });
        const stored = focusTemplateStoredValues(edited);
        const checks = [
          focusTemplateNameConflict(" grußWORT ", templates) !== null,
          focusTemplateNameConflict("Grußwort", templates, "t1") === null,
          focusTemplateNameConflict("Impuls", templates, "t1") !== null,
          focusTemplateNameError("  ") !== null && focusTemplateNameError("Neuer Name") === null,
          edited.dashboard_contribution === "Impuls",
          edited.dashboard_contribution_minutes === undefined,
          edited.dashboard_dress_code === undefined,
          stored.dashboard_contribution === "Impuls",
          stored.dashboard_contribution_minutes === null && stored.dashboard_dress_code === null,
          stored.dashboard_focus === "hint" && stored.departure_buffer_minutes === null,
        ];
        return { ok: checks.every(Boolean), message: checks.every(Boolean)
          ? "Bearbeiten und Umbenennen nutzen dieselben Namens- und Werteregeln wie das Anlegen; entfernte oder ungültige Werte werden geleert statt übernommen."
          : "Bearbeiten oder Umbenennen umgeht die Prüfungen des Anlegens." };
      },
    },
    {
      id: "appointment-feedback-drafts-memory", label: "Private Entwürfe, Zusage-Gedächtnis und eindeutige Personennamen", kind: "logic",
      run: async () => {
        const id = "11111111-1111-4111-8111-111111111111";
        const key = feedbackDraftKey("appointment", id);
        const ref = feedbackDraftRef(key);
        const merged = mergeFeedbackDrafts({ [key]: "alt" }, { [key]: "vom anderen Gerät" }, new Set());
        const kept = mergeFeedbackDrafts({ [key]: "alt" }, { [key]: "vom anderen Gerät" }, new Set([key]));
        const memory = promiseMemory("Beim Ministerium nachhaken", "2026-12-04", "Bürgermeister Müller");
        const checks = [
          ref?.appointmentId === id && ref.externalEventId === null,
          feedbackDraftRef(`external_event:${id}`)?.externalEventId === id,
          feedbackDraftRef("series:keine-uuid") === null,
          merged[key] === "vom anderen Gerät" && kept[key] === "alt",
          memory?.kind === "role_note" && memory.content.includes("Bürgermeister Müller") && memory.content.includes("2026-12-04"),
          promiseMemory("   ") === null,
          debriefPersonLabel("  ") === "Abgeordneter" && debriefPersonLabel("Dr. Anna Beispiel") === "Dr. Anna Beispiel",
        ];
        return { ok: checks.every(Boolean), message: checks.every(Boolean)
          ? "Entwürfe sind privat und geräteübergreifend zusammenführbar, Zusagen werden als Aufgabe und Kontaktgedächtnis belegt und Erinnerungen nennen die erwartete Person."
          : "Entwurfsschlüssel, Zusammenführung, Zusage-Gedächtnis oder Personenzuordnung weichen von der Regel ab." };
      },
    },
    {
      id: "office-debrief-memory-handoff", label: "Nachbereitung und Abgeordneten-Dialog: Zusage und Erkenntnis ins Kontaktgedächtnis, ohne doppelte Aufgabe", kind: "logic",
      run: async () => {
        const target = { appointmentId: "11111111-1111-4111-8111-111111111111", contactId: "22222222-2222-4222-8222-222222222222", contactName: "Bürgermeister Müller" };
        const promise = promiseHandoff({ promise: "Beim Ministerium nachhaken", due: "2026-12-04", target });
        const insight = insightHandoff({ text: "  Legt Wert auf einen Anruf vor Pressemitteilungen.  ", target });
        const checks = [
          promise?._task_title === "Zusage: Beim Ministerium nachhaken",
          !!promise?._task_description?.includes("Bürgermeister Müller"),
          !!promise?._content.includes("Zusage an Bürgermeister Müller") && !!promise?._content.includes("2026-12-04"),
          promise?._due === "2026-12-04",
          promiseHandoff({ promise: "Rückruf", target: { ...target, appointmentId: null } }) === null,
          promiseHandoff({ promise: "Rückruf", target: { ...target, contactId: null } }) === null,
          promiseHandoff({ promise: "   ", target }) === null,
          insight?._content === "Legt Wert auf einen Anruf vor Pressemitteilungen." && insight?._task_title === null,
          insightHandoff({ text: "   ", target }) === null,
          handoffBlockedReason({ appointmentId: null, contactId: target.contactId })?.includes("Externe Termine") === true,
          handoffBlockedReason({ appointmentId: target.appointmentId, contactId: null })?.includes("Kontakt am Termin") === true,
          handoffBlockedReason(target) === null,
        ];
        return { ok: checks.every(Boolean), message: checks.every(Boolean)
          ? "Zusage und Erkenntnis gehen mit Terminbezug ins Kontaktgedächtnis; die Zusage wird zur Aufgabe, externe Termine und fehlende Kontakte werden abgewiesen, und Aufgabe plus Eintrag entstehen für Nachbereitungseingang und Abgeordneten-Dialog nur gemeinsam."
          : "Handoff aus dem Nachbereitungseingang weicht von der Regel ab: Terminbezug, Kontakt oder Aufgabentext fehlen." };
      },
    },
    {
      id: "appointment-travel-weather-forecast", label: "Fahrtzeit-Schätzung mit Ausgangsort und Wetterprognose zum Termin", kind: "logic",
      run: async () => {
        const estimate = travelEstimateFrom({ lat: 49.0069, lng: 8.4037 }, { lat: 49.04, lng: 8.46 }, {
          originLabel: "Büro", destinationLabel: "Stadthalle",
        });
        const source = travelEstimateSource(estimate);
        const suggested = focusSuggestions({ travelEstimate: estimate });
        const travel = suggested.find(suggestion => suggestion.target === "travel_minutes");
        const entries = [
          { timestamp: "2026-11-30T12:00:00+00:00", temperature: 8, condition: "dry", icon: "dry" },
          { timestamp: "2026-11-30T13:00:00+00:00", temperature: 9, condition: "rain", icon: "rain" },
          { timestamp: "2026-11-30T14:00:00+00:00", temperature: 10, condition: "cloudy", icon: "cloudy" },
        ];
        const forecastNow = new Date("2026-11-30T12:00:00+00:00");
        const inHours = (count: number) => new Date(forecastNow.getTime() + count * 60 * 60 * 1000);
        const checks = [
          estimate.distanceKm > 4 && estimate.minutes >= 10 && estimate.minutes % 5 === 0,
          source.includes("Schätzung") && source.includes("Büro → Stadthalle") && source.includes("keine Route"),
          travel?.estimated === true && travel.display.includes("(Schätzung)") && travel.value === estimate.minutes,
          focusSuggestions({ travelEstimate: estimate, current: { travel_minutes: 30 } }).length === 0,
          pickForecastEntry(entries, new Date("2026-11-30T13:20:00+00:00"))?.temperature === 9,
          pickForecastEntry(entries, new Date("2026-11-30T13:50:00+00:00"))?.temperature === 10,
          pickForecastEntry([], new Date("2026-11-30T13:20:00+00:00")) === null,
          pickForecastEntry(entries, new Date("2026-11-28T13:00:00+00:00")) === null,
          pickForecastEntry(entries, new Date("2026-11-30T18:00:00+00:00")) === null,
          isWithinForecastHorizon(inHours(6), forecastNow),
          isWithinForecastHorizon(inHours(FORECAST_HORIZON_HOURS), forecastNow),
          !isWithinForecastHorizon(inHours(FORECAST_HORIZON_HOURS + 1), forecastNow),
        ];
        return { ok: checks.every(Boolean), message: checks.every(Boolean)
          ? "Die Fahrtzeit folgt aus Ausgangsort und bekanntem Ort, ist als Schätzung gekennzeichnet und die Wetterprognose wählt nur die Stunde des Terminbeginns; außerhalb des Prognosehorizonts bleibt sie leer."
          : "Fahrtzeit-Schätzung, Kennzeichnung, Prognoseauswahl oder Prognosehorizont weichen von der Regel ab." };
      },
    },
    {
      id: "appointment-focus-suggestions", label: "Vorschläge: eindeutige Quellen, keine Überschreibung", kind: "logic",
      run: async () => {
        const suggestions = focusSuggestions({
          linkedContacts: [{ id: "c1", name: "Dr. Meier" }],
          preparation: {
            program: [{ time: "14:00", item: "Grußwort", notes: "15 Min." }, { time: "14:20", item: "Rundgang" }],
            travel_time: "ca. 45 Minuten",
          },
        });
        const checks = [
          suggestions.find(suggestion => suggestion.target === "dashboard_contact_id")?.value === "c1",
          suggestions.find(suggestion => suggestion.target === "dashboard_contribution")?.value === "Grußwort",
          suggestions.find(suggestion => suggestion.target === "dashboard_contribution_minutes")?.value === 15,
          suggestions.find(suggestion => suggestion.target === "travel_minutes")?.value === 45,
          suggestions.every(suggestion => suggestion.source.length > 0),
          focusSuggestions({ linkedContacts: [{ id: "c1" }, { id: "c2" }] }).length === 0,
          focusSuggestions({ linkedContacts: [{ id: "c1" }], current: { dashboard_contact_id: "manuell" } }).length === 0,
          focusSuggestions({ preparation: { program: [{ item: "Grußwort", notes: "10 Min." }, { item: "Impuls", notes: "20 Min." }] } }).length === 0,
          focusSuggestionHint(0, true) === null && focusSuggestionHint(2, false) === null,
          focusSuggestionHint(1, true) === "1 Vorschlag verfügbar",
          focusSuggestionHint(2, true) === "2 Vorschläge verfügbar",
        ];
        return { ok: checks.every(Boolean), message: checks.every(Boolean)
          ? "Vorschläge nennen ihre Quelle, entstehen nur bei eindeutigen Programmpunkten und überschreiben keine manuellen Angaben; eingeklappt nennt der Kopf nur ihre Anzahl."
          : "Vorschläge sind nicht eindeutig, nicht nachvollziehbar, würden manuelle Angaben überschreiben oder der Kopfhinweis nennt die falsche Anzahl." };
      },
    },
    {
      id: "appointment-dashboard-focus", label: "Termin-Fokus: Größe, Abfahrt und laufender Termin", kind: "logic",
      run: async () => {
        const now = new Date("2026-11-25T13:00:00+01:00");
        const base = { id: "intern", category: "intern", is_all_day: false,
          start_time: "2026-11-25T12:50:00+01:00", end_time: "2026-11-25T13:15:00+01:00" };
        const planned = { ...base, id: "blocked", category: "blocked", start_time: "2026-11-25T13:20:00+01:00" };
        const next = { ...base, id: "next", category: "appointment", start_time: "2026-11-25T14:30:00+01:00" };
        const focus = pickFocusAppointment([planned, next, base], now);
        const departure = departureTime(next.start_time, 12);
        const ok = focus.running && focus.appointment?.id === base.id && focus.after?.id === next.id
          && appointmentFocusMode(base, false) === "hint" && appointmentFocusMode(next, false) === "compact"
          && appointmentFocusMode(next, true) === "detailed" && appointmentFocusMode(base, true, "compact") === "compact"
          && departure?.at.toISOString() === "2026-11-25T13:13:00.000Z" && focusCountdown(departure.at, now) === 73;
        return { ok, message: ok ? "Termin, Darstellung und Abfahrtszeit stimmen." : "Termin-Fokus weicht ab." };
      },
    },
    {
      id: "office-debrief-inbox", label: "Nachbereitung: Zusagen priorisieren und Quelle anzeigen", kind: "logic",
      run: async () => {
        const oldest = { promise: null, due_on: null, received_at: "2026-11-20T16:00:00Z" };
        const promised = { promise: "Rückruf", due_on: null, received_at: "2026-11-23T16:10:00Z" };
        const planned = { promise: "Unterlagen", due_on: "2026-11-26", received_at: "2026-11-21T16:00:00Z" };
        const sorted = sortDebriefReports([oldest, promised, planned]);
        const now = new Date("2026-11-24T00:15:00+01:00");
        const ok = sorted[0] === promised && sorted[1] === oldest && sorted[2] === planned
          && debriefReceivedAt(promised.received_at, now) === "gestern 17:10"
          && debriefDuration(41) === "0:41" && debriefSourceLabel("phone", "Alexander Salomon") === "Telefonat mit Alexander";
        return { ok, message: ok ? "Sortierung, Berliner Eingangsuhrzeit, Diktatdauer und Quelle stimmen." : "Die Darstellung der Nachbereitung weicht ab." };
      },
    },
    {
      id: "today-priorities", label: "Heute zuerst: Rangfolge und Berliner Tagesgrenzen", kind: "logic",
      run: async () => {
        const now = new Date("2026-11-26T00:15:00+01:00");
        const today = { id: "today", title: "Bürgerdialog", start_time: "2026-11-26T18:00:00+01:00",
          briefing_due_at: "2026-11-26T00:05:00+01:00" };
        const tomorrow = { ...today, id: "tomorrow", start_time: "2026-11-27T18:00:00+01:00", briefing_due_at: null,
          briefing_depth: "compact" };
        const beyondLead = { ...today, id: "beyond", start_time: "2026-12-03T18:00:00+01:00", briefing_due_at: null,
          briefing_depth: "compact" };
        const past = { ...today, id: "past", start_time: "2026-11-25T22:00:00+01:00" };
        const event = { id: "missing", title: "Fraktionssitzung", starts_at: "2026-11-24T12:00:00+01:00",
          deputy_name: null, is_external: false };
        const report = { id: "report", title: "Besuch", starts_at: event.starts_at, deputy_name: null,
          appointment_id: null, received_at: "2026-11-24T16:00:00Z", notes: "Bericht", entered_by: null, source: null,
          confirmed_at: null, promise: "Rückruf", due_on: "2026-11-28", spoken_seconds: null, question: null };
        const deadline = { id: "old", title: "Altfrist", dueDate: "2026-10-26", type: "note" as const, canSnooze: true, personalAction: true };
        // Aufgaben ohne Frist dürfen über Zuständigkeit, Anstupsen, Dringlichkeit und einen
        // übergebenen Ball nach oben rutschen; dabei entsteht keine Ersatzfrist.
        const base = { description: null, status: "todo", due_date: null, assigned_to: "me", user_id: "author",
          tenant_id: "office", created_at: "2026-11-20T09:00:00Z", priority: "medium" };
        const tasks = [
          { ...base, id: "urgent", title: "Fristlos dringend", priority: "urgent" },
          { ...base, id: "nudged", title: "Angestupst", ball_owner: "deputy", ball_assignee_id: "me",
            nudged_at: "2026-11-25T08:00:00Z" },
          { ...base, id: "handover", title: "Übergabe", ball_owner: "deputy", ball_assignee_id: "me",
            ball_handed_by: "author", next_action: "Freigabe vorbereiten" },
        ];
        const priorities = buildTodayPriorities({
          briefings: [tomorrow, beyondLead, past, today], reports: [report, { ...report, id: "promise", due_on: null }], missing: [event],
          deadlines: [deadline], tasks,
        }, { now, userId: "me", tenantId: "office", snoozes: {} });
        const cleanup = priorities.find(entry => entry.target.kind === "review")?.target;
        const noInventedDeadlines = priorities.filter(entry => entry.id.startsWith("task:")).every(entry => !entry.due);
        const ok = priorities.map(entry => entry.id).join(",")
            === "briefing:today,task:urgent,task:nudged,task:handover,report:promise,briefing:tomorrow,report:report,follow-up:appointment:missing,deadline-review"
          && noInventedDeadlines
          && cleanup?.kind === "review" && cleanup.items.length === 1 && cleanup.items[0].id === deadline.id;
        return { ok, message: ok ? "Rangfolge, Briefing-Vorlauf, fristlose Priorisierung und Fristenauswahl stimmen." : "Rangfolge, Briefing-Vorlauf, fristlose Priorisierung oder Fristenauswahl weicht ab." };
      },
    },
    {
      id: "visible-seven", label: "Heute zuerst: bevorstehender Termin bleibt unter den sieben sichtbaren Empfehlungen", kind: "logic",
      run: async () => {
        const now = new Date("2026-11-26T10:00:00+01:00");
        const notes = Array.from({ length: 8 }, (_, index) => ({
          id: `note-${index}`, title: `Wiedervorlage ${index}`, type: "note" as const,
          dueDate: "2026-11-20", personalAction: true, canSnooze: true,
        }));
        const appointment = { id: "termin", title: "Ausschuss", start_time: "2026-11-27T10:00:00+01:00",
          briefing_due_at: null, briefing_assignee_id: "me", briefing_status: "assigned", briefing_depth: "compact" };
        const promise = { id: "zusage", title: "Zusage", appointment_id: null,
          received_at: "2026-11-24T16:00:00Z", starts_at: "2026-11-24T12:00:00+01:00", deputy_name: null,
          notes: "Unterlagen", entered_by: null, source: null, confirmed_at: null,
          promise: "Unterlagen schicken", due_on: "2026-11-27", spoken_seconds: null, question: null };
        const entries = buildTodayPriorities({ deadlines: notes, briefings: [appointment], reports: [promise] },
          { now, userId: "me", tenantId: "office", snoozes: {} });
        const selection = selectTodayPriorities(entries, false, now);
        const visible = [...selection.today, ...selection.additional].map(entry => entry.id);
        const checks = [
          visible.length === 7,
          visible.includes("briefing:termin") && visible.includes("report:zusage"),
          selection.today.every(entry => entry.type === "Wiedervorlage"),
          selection.today.length === 5 && selection.additional.length === 2,
          selection.hiddenUrgentCount === 3 && selection.totalCount === 10,
        ];
        return { ok: checks.every(Boolean), message: checks.every(Boolean)
          ? "Termin und Zusage bleiben sichtbar; fünf ältere Wiedervorlagen teilen sich die übrigen Plätze."
          : "Ein bevorstehender Termin oder eine fällige Zusage wurde aus den sieben sichtbaren Empfehlungen verdrängt." };
      },
    },
    {
      id: "comparable-deadlines", label: "Heute zuerst: gleiche Frist ergibt unabhängig von der Objektart dasselbe Fristband", kind: "logic",
      run: async () => {
        const now = new Date("2026-11-26T10:00:00+01:00");
        const due = "2026-11-27";
        const task = { id: "aufgabe", title: "Aufgabe", description: null, priority: "medium", status: "todo",
          due_date: due, assigned_to: "me", user_id: "author", tenant_id: "office", created_at: "2026-11-20T09:00:00Z" };
        const decision = { id: "entscheidung", title: "Entscheidung", status: "open", created_by: "author",
          isCreator: false, isParticipant: true, hasResponded: false, response_deadline: due };
        const preparation = { id: "vorbereitung", title: "Ausschuss", start_time: `${due}T10:00:00+01:00`,
          briefing_due_at: null, briefing_assignee_id: "me", briefing_status: "assigned", briefing_depth: "compact" };
        const promise = { id: "zusage", title: "Zusage", appointment_id: null,
          received_at: "2026-11-24T16:00:00Z", starts_at: "2026-11-24T12:00:00+01:00", deputy_name: null,
          notes: "Unterlagen", entered_by: null, source: null, confirmed_at: null,
          promise: "Unterlagen schicken", due_on: due, spoken_seconds: null, question: null };
        const entries = buildTodayPriorities({ tasks: [task], decisions: [decision],
          briefings: [preparation], reports: [promise] },
        { now, userId: "me", tenantId: "office", snoozes: {} });
        const expected = ["task:aufgabe", "decision:entscheidung", "briefing:vorbereitung", "report:zusage"];
        const byId = new Map(entries.map(entry => [entry.id, entry]));
        const checks = expected.map(id => byId.get(id))
          .map(entry => entry?.rank === 4 && entry.group === "additional" && entry.due?.day === due);
        return { ok: checks.every(Boolean), message: checks.every(Boolean)
          ? "Aufgabe, Entscheidung, Vorbereitung und Zusage tragen bei gleicher Frist dasselbe Fristband."
          : "Gleiche Fristen ergeben je nach Objektart unterschiedliche Fristbänder." };
      },
    },
    {
      id: "debrief-waiting", label: "Terminrückmeldungen: Relevanz nach Wartezeit, bewusste Skips zählen nicht", kind: "logic",
      run: async () => {
        const now = new Date("2026-11-26T10:00:00+01:00");
        const event = (id: string, starts_at: string, feedback_status: "skipped" | null = null) =>
          ({ id, title: id, starts_at, deputy_name: null, is_external: false, feedback_status });
        const result = buildTodayPriorities({ missing: [
          event("frisch", "2026-11-24T12:00:00+01:00"),
          event("woche", "2026-11-18T12:00:00+01:00"),
          event("lange", "2026-11-15T12:00:00+01:00"),
          event("bewusst", "2026-11-10T12:00:00+01:00", "skipped"),
        ] }, { now, userId: "me", tenantId: "office", snoozes: {} });
        const checks = [
          debriefNeed({ feedback_status: "skipped" }) === "not_required",
          debriefNeed({ feedback_status: null }) === "missing" && debriefNeed({ feedback_status: "completed" }) === "missing",
          debriefWaitingDays("2026-11-15T12:00:00+01:00", now) === 11,
          debriefWaitingDays("2026-11-27T09:00:00+01:00", now) === 0,
          result.map(entry => entry.id).join(",")
            === "follow-up:appointment:lange,follow-up:appointment:woche,follow-up:appointment:frisch",
          result.map(entry => entry.rank).join(",") === "2,4,6",
          result.every(entry => !entry.due),
        ];
        return { ok: checks.every(Boolean), message: `${checks.filter(Boolean).length}/${checks.length} Regeln zur Wartezeit bestanden.` };
      },
    },
    {
      id: "promise-preparation", label: "Zusagen: Vorlauf vor der Frist, ferner nur Rückläufer", kind: "logic",
      run: async () => {
        const now = new Date("2026-11-26T10:00:00+01:00");
        const report = { id: "promise", title: "Bürgerdialog", appointment_id: null,
          received_at: "2026-11-24T16:00:00Z", starts_at: "2026-11-24T12:00:00+01:00",
          deputy_name: null, notes: "Zusage", entered_by: null, source: null, confirmed_at: null,
          promise: "Unterlagen schicken", due_on: null, spoken_seconds: null, question: null };
        const build = (due_on: string | null) => buildTodayPriorities({ reports: [{ ...report, due_on }] },
          { now, userId: "me", tenantId: "office", snoozes: {} })[0];
        const checks = [
          needsPromisePreparation({ promise: "Unterlagen", due_on: "2026-11-28" }, now),
          !needsPromisePreparation({ promise: "Unterlagen", due_on: "2026-11-30" }, now),
          !needsPromisePreparation({ promise: "Unterlagen", due_on: "2026-11-25" }, now),
          !needsPromisePreparation({ promise: null, due_on: "2026-11-28" }, now),
          build("2026-11-26")?.rank === 0 && build("2026-11-26")?.type === "Zusage",
          build("2026-11-28")?.rank === 4 && build("2026-11-28")?.reason === "Zusage vorbereiten · Zusagenfrist übermorgen",
          build("2026-12-05")?.rank === 5 && build("2026-12-05")?.type === "Rückläufer",
          build(null)?.rank === 3 && build(null)?.due === undefined,
        ];
        return { ok: checks.every(Boolean), message: `${checks.filter(Boolean).length}/${checks.length} Zusagen-Regeln bestanden.` };
      },
    },
    {
      id: "office-feedback", label: "Bürorückmeldung: Abschluss, Erinnerung und ältere Termine", kind: "logic",
      run: async () => {
        const now = new Date("2026-11-21T12:00:00+01:00");
        const checks = [
          readOfficeSnooze("2026-11-21T17:00:00.000Z")?.count === 1,
          readOfficeSnooze({ until: "2026-11-21T17:00:00.000Z", count: 2 })?.count === 2,
          readOfficeSnooze({ until: "", count: 2 })?.until === "",
          readOfficeSnooze(undefined) === null,
          showsOfficeTaskHint({ until: "2026-11-21T12:00:00.000Z", count: 2 }, now),
          !showsOfficeTaskHint({ until: "2026-11-21T12:00:00.000Z", count: 1 }, now),
          !showsOfficeTaskHint({ until: "", count: 2 }, now),
          !showsOfficeTaskHint({ until: "2026-11-21T10:00:00.000Z", count: 2 }, now),
          !showsOfficeTaskHint(undefined, now),
          isOfficeReminderDue("2026-11-21T11:00:00.000Z", now),
          isOfficeReminderDue({ until: "2026-11-21T10:00:00.000Z", count: 2 }, now),
          !isOfficeReminderDue("2026-11-21T12:00:00.000Z", now),
          !isOfficeReminderDue({ until: "", count: 2 }, now),
          !isOfficeReminderDue(undefined, now),
          officeReminderLabel("2026-11-21T17:00:00.000Z", now) === "Erinnerung um 18 Uhr (in 6 Stunden)",
          officeReminderLabel("2026-11-22T07:00:00.000Z", now) === "Erinnerung morgen um 8 Uhr (in 20 Stunden)",
          needsOfficeFeedback(null),
          needsOfficeFeedback({ feedback_status: "pending", notes: null }),
          !needsOfficeFeedback({ feedback_status: "skipped", notes: null }),
          !needsOfficeFeedback({ feedback_status: "completed", notes: "Bericht" }),
          !needsOfficeFeedback({ feedback_status: "pending", notes: "Stichpunkte" }),
          officeReminderTime("hour", now) === "2026-11-21T12:00:00.000Z",
          officeReminderTime("evening", now) === "2026-11-21T17:00:00.000Z",
          officeReminderTime("morning", now) === "2026-11-22T07:00:00.000Z",
          officeReminderTime("morning", new Date("2026-03-28T18:00:00+01:00")) === "2026-03-29T06:00:00.000Z",
          isOlderOfficeFeedback("2026-11-20T18:00:00+01:00", now),
          !isOlderOfficeFeedback("2026-11-21T08:00:00+01:00", now),
        ];
        return { ok: checks.every(Boolean), message: `${checks.filter(Boolean).length}/${checks.length} Rückmelderegeln bestanden.` };
      },
    },
    {
      id: "office-feedback-promise-suggestions", label: "Bürorückmeldung: Vorschläge für Zusagen", kind: "logic",
      run: async () => {
        const text = "Das Treffen lief gut. Ich habe zugesagt, die Unterlagen bis zum 12.12. zu schicken. "
          + "Wir werden beim Ministerium nachfragen. Ich habe nichts versprochen. Werden wir die Planung ändern? "
          + "Zusage: Rückruf am Freitag.";
        const expected = "Ich habe zugesagt, die Unterlagen bis zum 12.12. zu schicken.\n"
          + "Wir werden beim Ministerium nachfragen.\nRückruf am Freitag.";
        const checks = [
          suggestOfficeFeedbackPromises(text) === expected,
          suggestOfficeFeedbackPromises("Die Unterlagen wurden besprochen.") === "",
          // Diktat ohne Satzzeichen: „nicht“ im Folgesatz verwirft die Zusage nicht.
          suggestOfficeFeedbackPromises("das treffen war gut ich habe zugesagt die unterlagen zu schicken "
            + "ich habe nicht vor das zu vergessen") === "ich habe zugesagt die unterlagen zu schicken",
          // Passiv ist nicht pauschal eine Zusage: „ich werde gefragt“ nicht, unpersönliches Passiv schon.
          suggestOfficeFeedbackPromises("ich werde gefragt ob die unterlagen schon da sind") === "",
          suggestOfficeFeedbackPromises("ich werde gefragt ob ich die unterlagen schicken kann") === "",
          suggestOfficeFeedbackPromises("wir werden morgen informiert") === "",
          suggestOfficeFeedbackPromises("Die Unterlagen werden bis Freitag geschickt.")
            === "Die Unterlagen werden bis Freitag geschickt.",
          suggestOfficeFeedbackPromises("Die Unterlagen werden nicht geschickt.") === "",
          // Typische Formulierungen ohne „zugesagt“.
          suggestOfficeFeedbackPromises("ich kümmere mich um die Anfrage") === "ich kümmere mich um die Anfrage",
          suggestOfficeFeedbackPromises("wir schicken die Unterlagen bis Montag") === "wir schicken die Unterlagen bis Montag",
          suggestOfficeFeedbackPromises("ich rufe die Bürgerin morgen zurück") === "ich rufe die Bürgerin morgen zurück",
          suggestOfficeFeedbackPromises("Ich melde mich nächste Woche.") === "Ich melde mich nächste Woche.",
          // Abkürzung schneidet den Satz nicht ab.
          suggestOfficeFeedbackPromises("Ich habe zugesagt, Dr. Müller zu informieren.")
            === "Ich habe zugesagt, Dr. Müller zu informieren.",
          // „nicht nur“ ist keine Verneinung.
          suggestOfficeFeedbackPromises("Ich habe zugesagt, nicht nur die Unterlagen zu schicken, sondern auch den Termin zu nennen.")
            === "Ich habe zugesagt, nicht nur die Unterlagen zu schicken, sondern auch den Termin zu nennen.",
          // Verneinte Zusagen bleiben verneint.
          suggestOfficeFeedbackPromises("Ich habe nichts zugesagt.") === "",
          suggestOfficeFeedbackPromises("Ich melde mich nicht.") === "",
          // Randfälle: eine Verneinung im Relativsatz hebt die Zusage nicht auf.
          suggestOfficeFeedbackPromises("Ich kümmere mich um die Anfrage der Bürgerin, die sich nicht gemeldet hat.")
            === "Ich kümmere mich um die Anfrage der Bürgerin, die sich nicht gemeldet hat.",
          // „dass/weil“ bindet den Nebensatz an die Zusage, statt den Teilsatz abzuschneiden.
          suggestOfficeFeedbackPromises("Ich habe zugesagt, dass ich die Unterlagen schicke.")
            === "Ich habe zugesagt, dass ich die Unterlagen schicke.",
          suggestOfficeFeedbackPromises("Ich habe zugesagt, weil ich die Unterlagen schicke.")
            === "Ich habe zugesagt, weil ich die Unterlagen schicke.",
          // „Kontakt … auf“ und „kein Problem“ sind eine Zusage bzw. keine Verneinung.
          suggestOfficeFeedbackPromises("Ich nehme morgen Kontakt mit dem Ministerium auf.")
            === "Ich nehme morgen Kontakt mit dem Ministerium auf.",
          suggestOfficeFeedbackPromises("Ich schicke die Unterlagen, kein Problem.")
            === "Ich schicke die Unterlagen, kein Problem.",
          // „aber“ trennt den Zusage-Teilsatz; der Folgesatz gehört nicht in den Vorschlag.
          suggestOfficeFeedbackPromises("Ich habe zugesagt die Unterlagen zu schicken aber ich habe es nicht geschafft")
            === "Ich habe zugesagt die Unterlagen zu schicken",
          // Diktat wird wie im Brief-/Protokoll-Editor aufbereitet; gesprochene Satzzeichen helfen der Erkennung.
          suggestOfficeFeedbackPromises(appendDictatedText("", "ich habe zugesagt die unterlagen bis zum 12.12. zu schicken "
            + "punkt ich habe nicht vor das zu vergessen")) === "Ich habe zugesagt die unterlagen bis zum 12.12. zu schicken.",
          // Der Diktat-Vorschlag füllt das Feld, überschreibt aber keine eigene Formulierung.
          mergeDetectedPromise(undefined, undefined, "Rückruf am Freitag").text === "Rückruf am Freitag",
          mergeDetectedPromise({ hasPromise: true, text: "Rückruf am Freitag" }, "Rückruf am Freitag", "Unterlagen schicken").text
            === "Unterlagen schicken",
          mergeDetectedPromise({ hasPromise: true, text: "Eigene Formulierung" }, "Rückruf am Freitag", "Unterlagen schicken").text
            === "Eigene Formulierung",
          // Messung: nur Anzahlen, kein Text – unverändert, geändert, verworfen, ohne Vorschlag gar nichts.
          promiseHintOutcome("Rückruf am Freitag", "Rückruf am Freitag") === "unchanged",
          promiseHintOutcome("Rückruf am Freitag", "Rückruf am Montag") === "edited",
          promiseHintOutcome("Rückruf am Freitag", "") === "discarded",
          promiseHintOutcome(undefined, "Rückruf am Freitag") === null,
          countPromiseHint(countPromiseHint(emptyPromiseHintStats, "unchanged"), "discarded").unchanged === 1,
          // Kaputte, alte oder fehlende Zähler zählen ab 0 weiter und werfen nie.
          normalizePromiseHintStats(undefined).edited === 0,
          normalizePromiseHintStats({ shown: 3 }).discarded === 0,
          normalizePromiseHintStats("kaputt").unchanged === 0,
          countPromiseHint({ unchanged: Number.NaN }, "edited").edited === 1,
          // Erschienene Vorschläge zählen mit, damit wirkungslose Hinweise sichtbar bleiben.
          countPromiseHintShown(emptyPromiseHintStats).shown === 1,
          promiseHintsWithoutFeedback(countPromiseHintShown(emptyPromiseHintStats)) === 1,
          promiseHintsWithoutFeedback(countPromiseHint(countPromiseHintShown(emptyPromiseHintStats), "edited")) === 0,
          normalizePromiseHintStats({ unchanged: 2, edited: 1 }).shown === 3,
        ];
        return { ok: checks.every(Boolean), message: `${checks.filter(Boolean).length}/${checks.length} Zusagenregeln bestanden.` };
      },
    },
    {
      id: "office-debrief-edit-promise", label: "Nachbereitung: Zusage und Frist im Büro bearbeiten", kind: "logic",
      run: async () => {
        const saved = officeDebriefPromiseEdit(true, " Rückruf ", "2026-12-01");
        const cleared = officeDebriefPromiseEdit(false, "Rückruf", "2026-12-01");
        const ok = saved._promise === "Rückruf" && saved._due === "2026-12-01"
          && cleared._promise === undefined && cleared._due === undefined;
        return { ok, message: ok ? "Zusage und Frist werden gemeinsam übergeben oder entfernt." : "Die Zusagedaten weichen ab." };
      },
    },
    {
      id: "day-summary", label: "Tagesüberblick: leere Tage, laufende Termine, Briefings und offene Rückmeldungen", kind: "logic",
      run: async () => {
        const now = new Date("2026-11-21T12:00:00+01:00");
        const event = { id: "summary", title: "Bürgerdialog", start_time: "2026-11-21T18:00:00+01:00", end_time: "2026-11-21T19:00:00+01:00", is_all_day: false };
        const checks = [
          appointmentSummary([], now).includes("Heute und morgen stehen keine weiteren Termine an"),
          appointmentSummary([event], now).includes("ein Termin um 18:00"),
          !appointmentSummary([event], now).includes("Briefing"),
          appointmentSummary([{ ...event, briefing_status: "approved" }], now).includes("Das Briefing liegt bereit"),
          appointmentSummary([event], new Date("2026-11-21T18:30:00+01:00")).includes("Gerade läuft"),
          appointmentSummary([event], new Date("2026-11-21T20:00:00+01:00")).includes("alle Termine erledigt"),
          appointmentSummary([{ ...event, is_all_day: true }], now).includes("ganztägiger Termin"),
          pendingSummary(0, 0).includes("sind erledigt"),
          pendingSummary(1, 2) === "Eine Entscheidung und 2 Rückmeldungen warten.",
          pendingSummary(0, 1) === "Eine Rückmeldung wartet.",
          pendingSummary(1, 0) === "Eine Entscheidung wartet.",
          pendingSummary(9, 2) === "9 Entscheidungen und 2 Rückmeldungen warten.",
        ];
        return { ok: checks.every(Boolean), message: `${checks.filter(Boolean).length}/${checks.length} Textfälle bestanden.` };
      },
    },
    {
      id: "preparation-lead", label: "Briefing-Vorlauf nach Aufwand statt 24 Stunden vor der Frist", kind: "logic",
      run: async () => {
        const now = new Date("2026-11-26T10:00:00+01:00");
        const checks = [
          needsBriefingPreparation({ start_time: "2026-12-03T10:00:00+01:00", briefing_depth: "full" }, now),
          !needsBriefingPreparation({ start_time: "2026-12-04T10:00:00+01:00", briefing_depth: "full" }, now),
          needsBriefingPreparation({ start_time: "2026-11-29T10:00:00+01:00", briefing_depth: "compact" }, now),
          !needsBriefingPreparation({ start_time: "2026-11-30T10:00:00+01:00", briefing_depth: "compact" }, now),
          needsBriefingPreparation({ start_time: "2026-12-20T10:00:00+01:00", briefing_due_at: "2026-11-26T09:00:00+01:00" }, now),
          !needsBriefingPreparation({ start_time: "2026-11-26T09:00:00+01:00" }, now),
          briefingPreparationLabel("full") === "Dossier" && briefingPreparationLabel(null) === "Kurzbriefing",
        ];
        return { ok: checks.every(Boolean), message: `${checks.filter(Boolean).length}/${checks.length} Vorlaufregeln bestanden.` };
      },
    },
    {
      id: "approval-priority", label: "Briefing-Freigabe: vorgelegte Briefings bei Entscheidern nach dem Termin", kind: "logic",
      run: async () => {
        const now = new Date("2026-11-26T10:00:00+01:00");
        const submitted = { id: "freigabe", title: "Dossier", start_time: "2026-11-26T16:00:00+01:00",
          briefing_due_at: null, briefing_assignee_id: "author", briefing_status: "in_review", briefing_depth: "full" };
        const build = (briefing: typeof submitted, canDecideApprovals: boolean) => buildTodayPriorities(
          { briefings: [briefing] }, { now, userId: "decider", tenantId: "office", snoozes: {}, canDecideApprovals });
        const [today] = build(submitted, true);
        const [later] = build({ ...submitted, start_time: "2026-12-03T10:00:00+01:00" }, true);
        const checks = [
          needsBriefingApproval(submitted, now),
          !needsBriefingApproval({ ...submitted, briefing_status: "assigned" }, now),
          !needsBriefingApproval({ ...submitted, start_time: "2026-11-25T16:00:00+01:00" }, now),
          today?.type === "Freigabe" && today.rank === 0 && today.due?.day === "2026-11-26",
          today?.reason === "Briefing freigeben · Termin heute, 16:00 Uhr",
          later?.rank === 4 && later.due?.day === "2026-12-03",
          later?.reason === "Briefing freigeben · Termin 03.12., 10:00 Uhr",
          build(submitted, false).length === 0,
          build({ ...submitted, briefing_assignee_id: "decider" }, false).length === 0,
        ];
        return { ok: checks.every(Boolean), message: `${checks.filter(Boolean).length}/${checks.length} Freigaberegeln bestanden.` };
      },
    },
    {
      id: "reminder", label: "Briefing-Hinweis: Zuständigkeit, Vorlauf und Montag", kind: "logic",
      run: async () => {
        const appointment = { start_time: "2026-11-23T17:00:00+01:00", briefing_status: "assigned", briefing_assignee_id: "employee", briefing_due_at: null };
        const friday = new Date("2026-11-20T08:00:00+01:00");
        const checks = [
          needsBriefingReminder(appointment, "employee", friday),
          !needsBriefingReminder(appointment, "employee", new Date("2026-11-20T07:59:00+01:00")),
          !needsBriefingReminder(appointment, "other", friday),
          needsBriefingReminder({ ...appointment, briefing_assignee_id: null }, "other", friday),
          !needsBriefingReminder({ ...appointment, briefing_status: "approved" }, "employee", friday),
          needsBriefingReminder({ ...appointment, start_time: "2026-11-25T18:00:00+01:00", briefing_due_at: "2026-11-24T12:00:00+01:00" }, "employee", new Date("2026-11-23T12:00:00+01:00")),
          !needsBriefingReminder({ ...appointment, start_time: "2026-11-25T18:00:00+01:00" }, "employee", new Date("2026-11-24T17:59:00+01:00")),
        ];
        return { ok: checks.every(Boolean), message: `${checks.filter(Boolean).length}/${checks.length} Hinweisregeln bestanden.` };
      },
    },
    {
      id: "rules", label: "Regeln: nur Entscheider geben frei; Frist am Vortag 12:00", kind: "logic",
      run: async () => {
        const due = suggestBriefingDue(new Date(2026, 10, 12, 18), new Date(2026, 10, 1));
        const checks = [
          canAdvanceBriefing("assigned", "submit", { isDecider: false, isAssignee: true }),
          !canAdvanceBriefing("in_review", "approve", { isDecider: false, isAssignee: true }),
          due.getDate() === 11 && due.getHours() === 12,
          showsInDailyBriefing({ briefing_status: "approved", start_time: new Date().toISOString() }),
          !showsInDailyBriefing({ briefing_status: "in_review", start_time: new Date().toISOString() }),
          needsBriefingDecision({ briefing_status: "undecided", start_time: new Date(Date.now() + 86400_000).toISOString() }),
        ];
        return { ok: checks.every(Boolean), message: `${checks.filter(Boolean).length}/${checks.length} Regeln bestanden.` };
      },
    },
    {
      id: "model", label: "Regeln: Kurz/Dossier-Umrechnung, Live nur am Termintag, Folgeaufgabe, Abschluss", kind: "logic",
      run: async () => {
        const saved = saveCompact({}, { ...mergeLegacy({}), compact_positions: "Radweg" });
        const today = new Date(); today.setHours(23, 0, 0, 0);
        const checks = [
          Array.isArray(saved.talking_point_items) && (saved.talking_point_items as unknown[]).length === 1,
          mergeLegacy({ objectives: "Ziel" }).compact_goal === "Ziel",
          canGoLive({ briefing_status: "approved", start_time: today.toISOString() }),
          !canGoLive({ briefing_status: "assigned", start_time: today.toISOString() }),
          followUpTaskFromLive("a", { title: " " }) === null,
          canCompleteBriefing("approved", "Ergebnis") && !canCompleteBriefing("approved", ""),
        ];
        return { ok: checks.every(Boolean), message: `${checks.filter(Boolean).length}/${checks.length} Regeln bestanden.` };
      },
    },
    {
      id: "create", label: "Termin anlegen (Briefing offen)", critical: true,
      run: async (ctx) => {
        const start = new Date(Date.now() + 5 * 86400_000);
        const id = crypto.randomUUID();
        const { error } = await supabase.from("appointments").insert({ id, title: `${SELFTEST_PREFIX} Briefing-Termin (${ctx.runId})`, tenant_id: ctx.tenantId, user_id: ctx.userId,
          start_time: start.toISOString(), end_time: new Date(start.getTime() + 3600_000).toISOString() });
        if (error) return { ok: false, message: describeError(error) };
        ctx.trackRecord({ table: "appointments", id });
        ctx.data.appointmentId = id;
        const a = await read(id);
        return { ok: a.briefing_status === "undecided", message: `Status: ${a.briefing_status}` };
      },
    },
    {
      id: "appointment-tenant-boundary", label: "Termin bleibt im eigenen Büro", kind: "workflow",
      run: async (ctx) => {
        const id = ctx.data.appointmentId as string;
        const foreignTenant = crypto.randomUUID();
        let error: { code?: string; message?: string } | null;
        try {
          const result = await supabase.from("appointments").update({ tenant_id: foreignTenant }).eq("id", id);
          error = result.error;
        } catch (thrown) {
          error = { code: "TENANT_SCOPE_CONFLICT", message: thrown instanceof Error ? thrown.message : String(thrown) };
        }
        const row = await supabase.from("appointments").select("tenant_id").eq("id", id).maybeSingle();
        if (row.error) return { ok: false, message: describeError(row.error) };
        if (row.data?.tenant_id !== ctx.tenantId) {
          return { ok: false, message: "Der Termin wurde in ein fremdes Büro umgehängt — Mandantensperre fehlt!", details: row.data };
        }
        const blocked = !error || error.code === "42501" || error.code === "TENANT_SCOPE_CONFLICT"
          || /tenant reassignment|row-level security/i.test(error.message ?? "");
        return blocked
          ? { ok: true, message: error ? `Umhängen verweigert (${error.code ?? error.message}).` : "Umhängen blieb ohne Wirkung; Termin bleibt im eigenen Büro." }
          : { ok: false, message: `Unerwarteter Fehler statt Mandantensperre: ${describeError(error)}`, details: error };
      },
    },
    {
      id: "change-alert", label: "Eil-Änderung mit neuer Zeit und Hinweis speichern", kind: "workflow",
      run: async (ctx) => {
        const appointmentId = ctx.data.appointmentId as string;
        const alertId = crypto.randomUUID();
        const newStart = addMinutesToStart(new Date(Date.now() + 5 * 86400_000).toISOString(), 30) as string;
        const { error } = await supabase.from("appointment_change_alerts").insert({
          id: alertId, tenant_id: ctx.tenantId, appointment_id: appointmentId,
          title: changeTitle("time", `${SELFTEST_PREFIX} Briefing-Termin (${ctx.runId})`),
          message: "Zugang über den Hof", kind: "time", new_start_time: newStart,
          created_by: ctx.userId, created_by_name: "Selbsttest",
        });
        if (error) return { ok: false, message: describeError(error) };
        ctx.trackRecord({ table: "appointment_change_alerts", id: alertId });
        const { data, error: readError } = await supabase.from("appointment_change_alerts")
          .select("kind, new_start_time, new_location, message").eq("id", alertId).single();
        if (readError) return { ok: false, message: describeError(readError) };
        const ok = data.kind === "time" && Date.parse(data.new_start_time ?? "") === Date.parse(newStart)
          && data.message === "Zugang über den Hof" && data.new_location === null;
        return { ok, message: ok ? "Zeitänderung samt Zusatzhinweis gespeichert." : "Änderung unerwartet gespeichert.", details: data };
      },
    },
    {
      id: "assign", label: "Briefing vergeben → Aufgabe entsteht", kind: "workflow", critical: true,
      run: async (ctx) => {
        const id = ctx.data.appointmentId as string;
        const { data: taskId, error } = await supabase.rpc("set_appointment_briefing", { _appointment_id: id, _decision: "assigned", _assignee: ctx.userId, _due: new Date(Date.now() + 86400_000).toISOString(), _instructions: "Selbsttest" });
        if (taskId) ctx.trackRecord({ table: "tasks", id: taskId });
        if (error) return { ok: false, message: describeError(error) };
        ctx.data.taskId = taskId;
        const t = await supabase.from("tasks").select("status, ball_assignee_id, source_type").eq("id", taskId as string).single();
        const a = await read(id);
        const ok = a.briefing_status === "assigned" && t.data?.ball_assignee_id === ctx.userId && t.data?.source_type === "appointment_briefing";
        return { ok, message: ok ? "Aufgabe bei Zuarbeit angelegt." : "Aufgabe/Status unerwartet.", details: { a, t: t.data } };
      },
    },
    {
      id: "submit", label: "Vorlegen → Ball bei Abgeordnete/r", kind: "workflow",
      run: async (ctx) => {
        const { error } = await supabase.rpc("advance_appointment_briefing", { _appointment_id: ctx.data.appointmentId as string, _action: "submit" });
        if (error) return { ok: false, message: describeError(error) };
        const t = await supabase.from("tasks").select("ball_owner").eq("id", ctx.data.taskId as string).single();
        return { ok: t.data?.ball_owner === "deputy", message: `Ball: ${t.data?.ball_owner}` };
      },
    },
    {
      id: "approve", label: "Freigeben → Aufgabe erledigt", kind: "workflow",
      run: async (ctx) => {
        const { error } = await supabase.rpc("advance_appointment_briefing", { _appointment_id: ctx.data.appointmentId as string, _action: "approve" });
        if (error) return { ok: false, message: describeError(error) };
        const t = await supabase.from("tasks").select("status").eq("id", ctx.data.taskId as string).single();
        const a = await read(ctx.data.appointmentId as string);
        return { ok: t.data?.status === "completed" && a.briefing_status === "approved", message: `Aufgabe ${t.data?.status}, Briefing ${a.briefing_status}` };
      },
    },
    {
      id: "none", label: "„Kein Briefing“ setzt Status und löst Aufgabe", kind: "workflow",
      run: async (ctx) => {
        const { error } = await supabase.rpc("set_appointment_briefing", { _appointment_id: ctx.data.appointmentId as string, _decision: "none" });
        if (error) return { ok: false, message: describeError(error) };
        const a = await read(ctx.data.appointmentId as string);
        return { ok: a.briefing_status === "none" && !a.briefing_task_id, message: `Status: ${a.briefing_status}` };
      },
    },
    {
      id: "accept-with-briefing", label: "Zusage im Jour Fixe vergibt Briefing in einem Schritt", kind: "workflow",
      run: async (ctx) => {
        const d = new Date(); d.setDate(d.getDate() + 7);
        const reqId = crypto.randomUUID();
        const ins = await supabase.from("appointment_requests").insert({ id: reqId, title: `${SELFTEST_PREFIX} Briefing-Anfrage (${ctx.runId})`, tenant_id: ctx.tenantId, requested_date: d.toISOString().slice(0, 10), requested_time: "10:00:00", duration_minutes: 60, channel: "email" });
        if (ins.error) return { ok: false, message: describeError(ins.error) };
        ctx.trackRecord({ table: "appointment_requests", id: reqId });
        const { data: apptId, error } = await supabase.rpc("decide_appointment_request", { _request_id: reqId, _decision: "accepted", _briefing: "assigned", _briefing_assignee: ctx.userId, _briefing_due: new Date(Date.now() + 86400_000).toISOString() });
        if (apptId) ctx.trackRecord({ table: "appointments", id: apptId });
        if (error || !apptId) return { ok: false, message: describeError(error) };
        const a = await read(apptId);
        if (a.briefing_task_id) ctx.trackRecord({ table: "tasks", id: a.briefing_task_id });
        return { ok: a.briefing_status === "assigned" && !!a.briefing_task_id, message: `Status ${a.briefing_status}, Aufgabe ${a.briefing_task_id ? "angelegt" : "fehlt"}` };
      },
    },
  ],
};
