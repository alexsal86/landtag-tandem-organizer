/**
 * Bewertung der Zustelllage aus `notification_delivery_health`.
 *
 * Die Sicht liefert nur Zahlen – für Push und für Entscheidungs-E-Mails; ob
 * daraus „alles in Ordnung“, „prüfen“ oder „Fehler“ wird, entscheidet diese
 * reine Regel. Beide Kanäle laufen über dieselben Schwellen, damit Puls und
 * Selbsttest die Entscheidung ohne Datenbank prüfen können.
 */

export type DeliveryHealthLevel = "green" | "yellow" | "red" | "grey";

/** Rohzeile der Sicht; fehlende Werte bedeuten „keine Zustellung in diesem Zustand“. */
export interface DeliveryHealthRow {
  open_count: number | null;
  processing_count: number | null;
  failed_count: number | null;
  oldest_open_at: string | null;
  oldest_open_age_seconds: number | null;
  urgent_unconfirmed_count: number | null;
  urgent_unconfirmed_since: string | null;
  email_open_count: number | null;
  email_failed_count: number | null;
  email_oldest_open_at: string | null;
  email_oldest_open_age_seconds: number | null;
}

export interface DeliveryHealth {
  open: number;
  processing: number;
  failed: number;
  oldestOpenAgeSeconds: number | null;
  urgentUnconfirmed: number;
  urgentUnconfirmedAgeSeconds: number | null;
  /** Entscheidungs-E-Mails: offen (`pending` oder `processing`). */
  emailOpen: number;
  /** Entscheidungs-E-Mails: endgültig fehlgeschlagen. */
  emailFailed: number;
  emailOldestOpenAgeSeconds: number | null;
}

/**
 * Eine kritische Meldung darf sich in dieser Zeit noch in der Zustellung
 * befinden, ohne dass es eine Warnung gibt: Anstoß, Worker-Lauf und
 * Kanalrückmeldung brauchen zusammen ein paar Sekunden bis Minuten.
 */
export const URGENT_UNCONFIRMED_GRACE_SECONDS = 300;

/**
 * Ab diesem Alter gilt eine offene Zustellung als auffällig. Der Cron-Lauf
 * greift jede Minute, ein Fehlversuch wartet mit Backoff – nach 15 Minuten ist
 * eine unveränderte offene Zeile nicht mehr normal.
 */
export const STALE_OPEN_SECONDS = 900;

const count = (value: number | null | undefined): number =>
  typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.trunc(value) : 0;

const ageSeconds = (iso: string | null | undefined, now: number): number | null => {
  if (typeof iso !== "string" || iso.length === 0) return null;
  const at = Date.parse(iso);
  if (!Number.isFinite(at)) return null;
  return Math.max(0, Math.round((now - at) / 1000));
};

/**
 * Normalisiert eine Sichtzeile. Ohne Zeile gilt: keine offenen, keine
 * fehlgeschlagenen Zustellungen – ein Mandant ohne Zustellungen ist grün, nicht
 * unbekannt. Das Alter kritischer Meldungen kommt aus dem Zeitpunkt in der
 * Sicht, damit es auch nach längerem Öffnen der Seite stimmt.
 */
export function normalizeDeliveryHealth(
  row: Partial<DeliveryHealthRow> | null | undefined,
  now: number = Date.now(),
): DeliveryHealth {
  const oldestOpenAgeSeconds = typeof row?.oldest_open_age_seconds === "number"
    && Number.isFinite(row.oldest_open_age_seconds)
    && row.oldest_open_age_seconds >= 0
    ? Math.round(row.oldest_open_age_seconds)
    : null;

  // Ältere Zeilen der Sicht (vor den E-Mail-Spalten) liefern hier `undefined`.
  const emailOldestOpenAgeSeconds = typeof row?.email_oldest_open_age_seconds === "number"
    && Number.isFinite(row.email_oldest_open_age_seconds)
    && row.email_oldest_open_age_seconds >= 0
    ? Math.round(row.email_oldest_open_age_seconds)
    : null;

  return {
    open: count(row?.open_count),
    processing: count(row?.processing_count),
    failed: count(row?.failed_count),
    oldestOpenAgeSeconds,
    urgentUnconfirmed: count(row?.urgent_unconfirmed_count),
    urgentUnconfirmedAgeSeconds: ageSeconds(row?.urgent_unconfirmed_since, now),
    emailOpen: count(row?.email_open_count),
    emailFailed: count(row?.email_failed_count),
    emailOldestOpenAgeSeconds,
  };
}

/** Alter in Kurzform für Kachel und Warnung („unter 1 Min.“, „12 Min.“, „3 Std. 5 Min.“). */
export function formatAge(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return "unbekannt";
  if (seconds < 60) return "unter 1 Min.";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} Min.`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    const rest = minutes % 60;
    return rest > 0 ? `${hours} Std. ${rest} Min.` : `${hours} Std.`;
  }
  const days = Math.floor(hours / 24);
  return days === 1 ? "1 Tag" : `${days} Tage`;
}

export interface DeliveryHealthAssessment {
  level: DeliveryHealthLevel;
  /** Kurztext für die Kachel; `null` heißt „nichts zu melden“. */
  warning: string | null;
  reasons: string[];
}

/**
 * Ampel der Zustelllage. Reihenfolge der Gründe = Schwere:
 *
 * 1. `failed > 0` ist immer rot: Diese Zustellung wird nicht mehr versucht.
 * 2. Eine fehlgeschlagene Entscheidungs-E-Mail ist genauso rot: Die Zeile wird
 *    nach drei Versuchen nicht mehr angefasst.
 * 3. Eine unbestätigte kritische Meldung (Frist, Friständerung, Rückzug,
 *    Alarm), die älter als die Kulanzzeit ist, ist rot – genau dafür gibt es
 *    den Sofort-Anstoß. Ist sie jünger, ist sie gelb („wird gerade zugestellt“).
 *    Ein unbekanntes Alter zählt als Warnung, nicht als Entwarnung.
 * 4. Eine offene Zustellung – Push wie E-Mail – älter als 15 Minuten ist gelb:
 *    dieselbe Schwelle für beide Kanäle.
 * 5. Sonst grün.
 */
export function assessDeliveryHealth(health: DeliveryHealth): DeliveryHealthAssessment {
  const reasons: string[] = [];
  let level: DeliveryHealthLevel = "green";

  if (health.failed > 0) {
    level = "red";
    reasons.push(health.failed === 1
      ? "1 Zustellung ist endgültig fehlgeschlagen"
      : `${health.failed} Zustellungen sind endgültig fehlgeschlagen`);
  }

  if (health.emailFailed > 0) {
    level = "red";
    reasons.push(health.emailFailed === 1
      ? "1 E-Mail-Zustellung ist endgültig fehlgeschlagen"
      : `${health.emailFailed} E-Mail-Zustellungen sind endgültig fehlgeschlagen`);
  }

  if (health.urgentUnconfirmed > 0) {
    const age = health.urgentUnconfirmedAgeSeconds;
    const single = health.urgentUnconfirmed === 1;
    const subject = single ? "Eine kritische Meldung" : `${health.urgentUnconfirmed} kritische Meldungen`;
    if (age === null) {
      level = "red";
      reasons.push(`${subject} ${single ? "ist" : "sind"} ohne Bestätigung, das Alter ist unbekannt`);
    } else if (age >= URGENT_UNCONFIRMED_GRACE_SECONDS) {
      level = "red";
      reasons.push(`${subject} ${single ? "ist" : "sind"} seit ${formatAge(age)} ohne Bestätigung`);
    } else {
      if (level === "green") level = "yellow";
      reasons.push(`${subject} ${single ? "wird" : "werden"} seit ${formatAge(age)} zugestellt`);
    }
  }

  if (health.oldestOpenAgeSeconds !== null && health.oldestOpenAgeSeconds >= STALE_OPEN_SECONDS) {
    if (level === "green") level = "yellow";
    reasons.push(`Älteste offene Zustellung ist ${formatAge(health.oldestOpenAgeSeconds)} alt`);
  }

  if (
    health.emailOldestOpenAgeSeconds !== null
    && health.emailOldestOpenAgeSeconds >= STALE_OPEN_SECONDS
  ) {
    if (level === "green") level = "yellow";
    reasons.push(`Älteste offene E-Mail-Zustellung ist ${formatAge(health.emailOldestOpenAgeSeconds)} alt`);
  }

  return { level, warning: reasons[0] ?? null, reasons };
}
