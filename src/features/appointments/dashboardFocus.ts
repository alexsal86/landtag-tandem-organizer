import { berlinDayKey } from "@/utils/berlinDate";

export const focusModes = ["auto", "detailed", "compact", "hint"] as const;
export type FocusMode = typeof focusModes[number];
export const focusModeLabels: Record<FocusMode, string> = {
  auto: "Automatisch", detailed: "Ausführlich", compact: "Kompakt", hint: "Nur Hinweis",
};

export interface FocusAppointment {
  id: string;
  start_time: string;
  end_time?: string;
  is_all_day: boolean;
  category?: string | null;
  status?: string | null;
}

export function appointmentFocusMode(appointment: FocusAppointment, ready: boolean, mode?: string | null) {
  if (mode === "detailed" || mode === "compact" || mode === "hint") return mode;
  if (ready) return "detailed";
  const duration = appointment.end_time ? Date.parse(appointment.end_time) - Date.parse(appointment.start_time) : Infinity;
  return appointment.category === "intern" && duration > 0 && duration <= 30 * 60_000 ? "hint" : "compact";
}

export function pickFocusAppointment<T extends FocusAppointment>(appointments: T[], now: Date, { includeRunning = true } = {}) {
  const current = now.getTime();
  const candidates = [...new Map(appointments.map(appointment => [appointment.id, appointment])).values()]
    .filter(appointment => !appointment.is_all_day && appointment.category !== "blocked" && appointment.category !== "birthday"
      && !["cancelled", "canceled"].includes(appointment.status ?? ""))
    .sort((a, b) => Date.parse(a.start_time) - Date.parse(b.start_time));
  const next = candidates.filter(appointment => Date.parse(appointment.start_time) > current);
  const running = includeRunning ? candidates.filter(appointment => Date.parse(appointment.start_time) <= current
    && Date.parse(appointment.end_time ?? "") > current).at(-1) : undefined;
  // Der Anschlusstermin ist auch beim kommenden Termin bekannt (für Konflikte),
  // angezeigt als „Danach“ wird er nur während eines laufenden Termins.
  return { appointment: running ?? next[0], running: !!running, after: running ? next[0] : next[1] };
}

const FOCUS_LOOKAHEAD_MS = 6 * 60 * 60_000;

export function isWithinFocusWindow(start: string, now: Date): boolean {
  return Date.parse(start) - now.getTime() <= FOCUS_LOOKAHEAD_MS;
}

/**
 * Sichtbarkeit der Fokuskarte: Ein Ladefehler der Zusatzdaten versteckt den
 * bekannten Termin nicht. Nur fehlender Termin/Mandant oder der laufende
 * Ladevorgang halten die Karte zurück; bei Fehlern erscheint sie reduziert.
 */
export type FocusCardState = "hidden" | "loading" | "reduced" | "ready";

export function focusCardState(input: {
  hasAppointment: boolean; hasTenant: boolean; pending: boolean; error: boolean;
}): FocusCardState {
  if (!input.hasAppointment || !input.hasTenant) return "hidden";
  if (input.pending) return "loading";
  return input.error ? "reduced" : "ready";
}

/* ------------------------------------------------------------------------- *
 * Datenquellen des Termin-Fokus
 *
 * Kalender und Briefing beschreiben denselben Termin aus zwei Tabellen:
 * `appointments` (Fahrtzeit, Dresscode, Stichpunkte als ausdrückliche Angaben
 * am Termin) und `appointment_preparations.preparation_data` (Ableitungen aus
 * dem Briefing, das der Fokus nur im freigegebenen Zustand lädt). Beide werden
 * ausschließlich hier zusammengeführt, damit Dashboard, Kalender und Briefing
 * denselben Wert zeigen.
 *
 * Vorrang, stark nach schwach:
 *  1. manual   – ausdrückliche Angabe am Termin im Kalender.
 *  2. briefing – Ableitung aus dem freigegebenen Briefing, nur ohne Kalenderangabe.
 *  3. hidden   – bewusst ausgeblendet: nichts anzeigen und nichts ersetzen
 *                (Stichpunkt mit `visible: false`, gesetzte leere Liste, oder
 *                der Detailblock im Fokus-Modus „Nur Hinweis“).
 *  4. none     – keine Angabe; die Oberfläche sagt das ausdrücklich.
 *
 * Eine leere Kalenderangabe (`null`) ist „keine Angabe“, keine Ausblendung:
 * bestehende Termine behalten damit ihre Briefing-Ableitung. Gespeicherte
 * Werte werden nie umgeschrieben; die Briefing-Auswahl wird nur beim Lesen
 * auf den Wortschatz des Kalenders abgebildet.
 * ------------------------------------------------------------------------- */

export type FocusValueSource = "manual" | "briefing" | "hidden" | "none";
export interface FocusValue<T> {
  value: T;
  source: FocusValueSource;
}

/** Spalten der ausdrücklichen Fokus-Angaben am Termin; ein Select für alle Leser. */
export const focusSettingsColumns = "dashboard_focus,travel_minutes,dashboard_contribution,dashboard_contact_id,dashboard_contribution_minutes,dashboard_dress_code,dashboard_key_points,departure_buffer_minutes,travel_mode";

/** Der Briefing-Datensatz, soweit der Fokus ihn liest. */
export interface FocusPreparationData {
  dress_code?: unknown;
  dress_code_custom?: unknown;
  travel_time?: unknown;
}

/** Felder des gemeinsamen Editors „Für den Abgeordneten“ – ausschließlich Spalten am Termin. */
export const deputyFocusFields = [
  "dashboard_focus", "travel_minutes", "dashboard_contribution", "dashboard_contribution_minutes",
  "dashboard_dress_code", "dashboard_key_points", "dashboard_contact_id", "departure_buffer_minutes", "travel_mode",
] as const;

export type DeputyFocusData = Partial<{
  dashboard_focus: string | null;
  travel_minutes: number | null;
  dashboard_contribution: string | null;
  dashboard_contribution_minutes: number | null;
  dashboard_dress_code: string | null;
  dashboard_key_points: DashboardKeyPointEntry[] | null;
  dashboard_contact_id: string | null;
  departure_buffer_minutes: number | null;
  travel_mode: string | null;
}>;

/**
 * Speicher-Payload des gemeinsamen Editors: nur tatsächlich geänderte Felder.
 * `null` löscht eine Angabe, fehlende Schlüssel bleiben unberührt – so
 * schreiben Kurz- und Langbriefing nie über Werte hinweg, die sie nicht kennen.
 */
export function deputyFocusPatch(previous: DeputyFocusData, next: DeputyFocusData): DeputyFocusData {
  const patch: Record<string, unknown> = {};
  for (const field of deputyFocusFields) {
    if (!(field in next)) continue;
    if (JSON.stringify(previous[field] ?? null) === JSON.stringify(next[field] ?? null)) continue;
    patch[field] = next[field] ?? null;
  }
  return patch as DeputyFocusData;
}

export const contributionOptions = ["Grußwort", "Impuls", "Nachfragen", "Ins Gespräch kommen", "Diskussionsrunde", "Zuhören"] as const;
export const dressCodeOptions = ["Sakko", "Sakko ohne Krawatte", "Anzug mit Krawatte", "Business Casual", "Leger"] as const;
export const maxDashboardKeyPoints = 5;
export const maxDashboardKeyPointLength = 160;
export const maxTravelMinutes = 1440;
/** Standard-Puffer vor der Abfahrt; pro Person in den Einstellungen änderbar. */
export const departureBufferMinutes = 5;
export const maxDepartureBufferMinutes = 60;

/** Puffer aus einer Einstellung: ganze Minuten 0–60, sonst der Standard. */
export function normalizeDepartureBuffer(value: unknown, fallback = departureBufferMinutes): number {
  const minutes = typeof value === "number" ? value
    : typeof value === "string" && value.trim() ? Number(value) : Number.NaN;
  return Number.isInteger(minutes) && minutes >= 0 && minutes <= maxDepartureBufferMinutes ? minutes : fallback;
}

/**
 * Das Briefing speichert Kurzcodes seiner Auswahlliste, teils mit Altbeständen.
 * Diese Tabelle ist die einzige Übersetzung in den Wortschatz des Kalenders;
 * unbekannte Werte bleiben unverändert sichtbar, statt still zu verschwinden.
 */
const briefingDressCodes: Record<string, string> = {
  casual: "Leger",
  business_casual: "Business Casual",
  business_formal: "Anzug mit Krawatte",
  festlich: "Festlich",
  uniform: "Uniformpflicht",
};

const dressCodeKey = (value: string) => value.trim().toLowerCase().replace(/[\s_-]+/g, "_");

/** Kanonische Kalenderbezeichnung, sonst der unveränderte Freitext; `null` ohne Angabe. */
export function normalizeDressCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const canonical = dressCodeOptions.find(option => dressCodeKey(option) === dressCodeKey(trimmed));
  if (canonical) return canonical;
  return briefingDressCodes[dressCodeKey(trimmed)] ?? trimmed;
}

/** Dresscode aus dem Briefing; „Benutzerdefiniert“ zählt nur mit eigenem Text. */
export function briefingDressCode(preparation?: FocusPreparationData | null): string | null {
  const raw = typeof preparation?.dress_code === "string" ? preparation.dress_code.trim() : "";
  if (!raw) return null;
  if (dressCodeKey(raw) === "custom") {
    const custom = typeof preparation?.dress_code_custom === "string" ? preparation.dress_code_custom.trim() : "";
    return custom || null;
  }
  return normalizeDressCode(raw);
}

/**
 * Auswahlwert des Briefing-Feldes „Kleiderordnung“: Das Briefing bietet den
 * Wortschatz des Kalenders, alte Kurzcodes werden darauf abgebildet. Ein Wert,
 * den die Kalenderliste nicht kennt (Altbestand wie „Festlich“), bleibt als
 * zusätzliche Auswahl sichtbar, statt leer zu erscheinen.
 */
export function briefingDressCodeChoice(value: unknown): { selected: string; legacy: string | null } {
  const raw = typeof value === "string" ? value.trim() : "";
  if (!raw) return { selected: "", legacy: null };
  if (dressCodeKey(raw) === "custom") return { selected: "custom", legacy: null };
  // Altcode und Kalenderwort landen auf derselben Bezeichnung; nur was die
  // Kalenderliste nicht kennt, wird zum zusätzlichen Eintrag.
  const label = normalizeDressCode(raw) ?? raw;
  const known = dressCodeOptions.some(option => option === label);
  return { selected: label, legacy: known ? null : label };
}

/** Kalenderangabe vor Briefing; eine bewusst leere Angabe ist keine Ableitung. */
export function resolveFocusDressCode(manual: unknown, preparation?: FocusPreparationData | null): FocusValue<string | null> {
  const fromCalendar = normalizeDressCode(manual);
  if (fromCalendar) return { value: fromCalendar, source: "manual" };
  const fromBriefing = briefingDressCode(preparation);
  if (fromBriefing) return { value: fromBriefing, source: "briefing" };
  return { value: null, source: "none" };
}

/** Fahrtzeit in Minuten aus dem Kalenderfeld (1–1440), sonst `null`. */
export function readManualTravelMinutes(value: unknown): number | null {
  const minutes = typeof value === "number" ? value
    : typeof value === "string" && value.trim() ? Number(value) : Number.NaN;
  return Number.isInteger(minutes) && minutes >= 1 && minutes <= maxTravelMinutes ? minutes : null;
}

/**
 * Freitext aus dem Briefing („45“, „45 Min.“, „ca. 45 Minuten“, „1 Std. 30 Min.“,
 * „1,5 Std.“). Wird nur gelesen, nie zurückgeschrieben.
 */
export function parseTravelMinutes(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const text = value.toLowerCase().replace(/~/g, " ").replace(/\s+/g, " ").trim();
  if (!text) return null;
  const hours = text.match(/(\d+(?:[.,]\d+)?)\s*(?:std\.?|stunden?|h\b)/);
  const minutes = text.match(/(\d+)\s*(?:min\.?|minuten?|mins?\b)/);
  let total = hours
    ? Number(hours[1].replace(",", ".")) * 60 + (minutes ? Number(minutes[1]) : 0)
    : minutes ? Number(minutes[1]) : null;
  if (total === null) {
    const plain = text.match(/^(?:ca\b\.?|etwa|rund|circa|ungefähr)\s*(\d{1,4})$/) ?? text.match(/^(\d{1,4})$/);
    total = plain ? Number(plain[1]) : null;
  }
  if (total === null || !Number.isFinite(total)) return null;
  const rounded = Math.round(total);
  return rounded >= 1 && rounded <= maxTravelMinutes ? rounded : null;
}

/** Kalenderangabe vor Briefing; ohne beide Quellen gibt es keine Abfahrt. */
export function resolveFocusTravel(manual: unknown, preparation?: FocusPreparationData | null): FocusValue<number | null> {
  const fromCalendar = readManualTravelMinutes(manual);
  if (fromCalendar) return { value: fromCalendar, source: "manual" };
  const fromBriefing = parseTravelMinutes(preparation?.travel_time);
  if (fromBriefing) return { value: fromBriefing, source: "briefing" };
  return { value: null, source: "none" };
}

/** Abfahrt aus der aufgelösten Fahrtzeit: Start minus Fahrtzeit und Puffer. */
export function departureFrom(start: string, travel: FocusValue<number | null>, bufferMinutes = departureBufferMinutes) {
  const minutes = travel.value;
  const startMs = Date.parse(start);
  if (!minutes || !Number.isFinite(startMs)) return null;
  const buffer = normalizeDepartureBuffer(bufferMinutes);
  return { travel: minutes, at: new Date(startMs - (minutes + buffer) * 60_000), source: travel.source, buffer };
}

/** Abkürzung für Aufrufer, die nur die Rohwerte beider Quellen haben. */
export function departureTime(start: string, minutes: number | null | undefined, legacy?: string, bufferMinutes?: number) {
  return departureFrom(start, resolveFocusTravel(minutes, { travel_time: legacy }), bufferMinutes);
}

export function focusCountdown(time: string | Date, now: Date) {
  const minutes = Math.max(0, Math.ceil((new Date(time).getTime() - now.getTime()) / 60_000));
  if (minutes > 0 && berlinDayKey(time) !== berlinDayKey(now)) return null;
  return minutes;
}

/** Countdown bis zum Terminbeginn in verständlichen Einheiten; `null` wenn vorbei. */
export function appointmentCountdownLabel(start: string | Date, now: Date): string | null {
  const milliseconds = new Date(start).getTime() - now.getTime();
  if (!Number.isFinite(milliseconds) || milliseconds <= 0) return null;
  const minutes = Math.ceil(milliseconds / 60_000);
  if (minutes < 60) return `in ${minutes} Min.`;
  const hours = Math.floor(minutes / 60);
  const restMinutes = minutes % 60;
  if (minutes < 24 * 60) return restMinutes ? `in ${hours} Std. ${restMinutes} Min.` : `in ${hours} Std.`;
  const days = Math.floor(minutes / (24 * 60));
  const restHours = Math.round((minutes % (24 * 60)) / 60);
  if (!restHours) return `in ${days} Tg.`;
  return `in ${days} Tg. ${restHours} Std.`;
}

export function focusContactAction(phone?: string | null, email?: string | null) {
  const number = phone?.trim().replace(/[\s()./-]/g, "");
  if (number && /^\+?\d+$/.test(number)) return { href: `tel:${number}`, label: "Anrufen" };
  const address = email?.trim();
  if (address && /^[^\s@?&#%]+@[^\s@?&#%]+\.[^\s@?&#%]+$/.test(address)) {
    return { href: `mailto:${address}`, label: "E-Mail schreiben" };
  }
  return null;
}

export type DashboardKeyPoint = { text: string; visible: boolean };
/** Markierung aus dem Briefing: nur eine Referenz, keine Textkopie. */
export type DashboardKeyPointRef = { ref: string; visible: boolean };
export type DashboardKeyPointEntry = DashboardKeyPoint | DashboardKeyPointRef;

export function isKeyPointRef(entry: DashboardKeyPointEntry): entry is DashboardKeyPointRef {
  return typeof (entry as DashboardKeyPointRef).ref === "string";
}

export type DashboardFocusContent = {
  dashboard_contribution?: string | null;
  dashboard_contribution_minutes?: number | null;
  dashboard_dress_code?: typeof dressCodeOptions[number] | null;
  dashboard_key_points?: DashboardKeyPointEntry[] | null;
  travel_mode?: string | null;
};

export function readDashboardKeyPoints(value: unknown): DashboardKeyPointEntry[] {
  if (!Array.isArray(value)) return [];
  return value.filter((entry): entry is DashboardKeyPointEntry => {
    if (!entry || typeof entry !== "object") return false;
    const candidate = entry as { text?: unknown; ref?: unknown; visible?: unknown };
    return typeof candidate.visible === "boolean"
      && (typeof candidate.text === "string" || typeof candidate.ref === "string");
  }).slice(0, maxDashboardKeyPoints);
}

/** Rohwerte des Editors, wie sie aus Termin oder laufendem Entwurf kommen. */
export type FocusEditorValues = {
  dashboard_focus?: unknown;
  dashboard_contribution?: unknown;
  dashboard_contribution_minutes?: unknown;
  dashboard_dress_code?: unknown;
  dashboard_key_points?: unknown;
  travel_minutes?: unknown;
  dashboard_contact_id?: unknown;
  departure_buffer_minutes?: unknown;
};

const focusEditorSignature = (values: FocusEditorValues | null | undefined): string => {
  const text = (value: unknown) => (typeof value === "string" ? value : null);
  const minutes = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : null);
  const points = readDashboardKeyPoints(values?.dashboard_key_points)
    .map(entry => isKeyPointRef(entry) ? ["ref", entry.ref, entry.visible] : ["text", entry.text, entry.visible]);
  return JSON.stringify([
    text(values?.dashboard_focus),
    text(values?.dashboard_contribution),
    minutes(values?.dashboard_contribution_minutes),
    text(values?.dashboard_dress_code),
    points,
    minutes(values?.travel_minutes),
    text(values?.dashboard_contact_id),
    minutes(values?.departure_buffer_minutes),
  ]);
};

/**
 * Derselbe gespeicherte Stand? Eine erneut geladene Terminabfrage liefert neue
 * Objekte mit gleichen Werten; nur ein inhaltlich neuer Stand darf einen
 * laufenden, noch nicht gespeicherten Entwurf ersetzen.
 */
export function focusValuesEqual(
  a: FocusEditorValues | null | undefined, b: FocusEditorValues | null | undefined,
): boolean {
  return focusEditorSignature(a) === focusEditorSignature(b);
}

/**
 * Stichpunkte: eine gesetzte Liste ist maßgeblich, auch wenn sie leer ist –
 * `visible: false` blendet bewusst aus und wird nie durch Briefing-Inhalte
 * ersetzt. Nur eine nie gesetzte (oder beschädigte) Liste leitet aus dem
 * freigegebenen Briefing ab.
 */
/**
 * Stichpunkte und Briefing-Markierungen. `resolveRef` löst eine Markierung gegen
 * das freigegebene Briefing auf; ohne Auflösung bleibt die Markierung leer,
 * damit nichts vor der Freigabe im Dashboard erscheint.
 */
export function resolveDashboardKeyPoints(
  value: unknown,
  briefingPoints: string[],
  resolveRef?: (ref: string) => string | null,
): FocusValue<string[]> {
  const derived = [...new Set(briefingPoints.map(point => point.trim()).filter(Boolean))];
  if (value == null || !Array.isArray(value)) {
    return derived.length ? { value: derived, source: "briefing" } : { value: [], source: "none" };
  }
  const entries = readDashboardKeyPoints(value);
  const visible: string[] = [];
  for (const entry of entries) {
    if (!entry.visible) continue;
    const text = isKeyPointRef(entry) ? resolveRef?.(entry.ref) ?? "" : entry.text;
    if (text.trim()) visible.push(text.trim());
  }
  const points = [...new Set(visible)];
  const hasRefs = entries.some(isKeyPointRef);
  return points.length ? { value: points, source: hasRefs ? "briefing" : "manual" } : { value: [], source: "hidden" };
}

export function visibleDashboardKeyPoints(value: unknown, briefingPoints: string[]): string[] {
  return resolveDashboardKeyPoints(value, briefingPoints).value;
}

export function formatDashboardContribution(contribution?: string | null, minutes?: number | null): string {
  const label = contribution?.trim();
  if (!label) return "";
  return minutes ? `${label} · ${minutes} Min.` : label;
}
