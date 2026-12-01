/**
 * Meldungsschübe: Viele gleichzeitig eintreffende Meldungen dürfen weder einen
 * Toast-Stapel erzeugen noch einzeln verloren gehen.
 *
 * Die ersten Meldungen eines Schubs erscheinen als eigene Toasts (so viele,
 * dass ein sichtbarer Platz für die Sammelmeldung frei bleibt). Weitere Meldungen
 * desselben Schubs laufen in eine einzige Sammelmeldung, die ihren Zähler
 * aktualisiert und in die Benachrichtigungszentrale führt. Dringende Meldungen
 * bleiben immer einzeln. Nach dem Schubfenster beginnt ein neuer Schub.
 */

/** Meldungen innerhalb dieses Fensters gelten als ein Schub. */
export const NOTIFICATION_BURST_WINDOW_MS = 2_500;

/** So viele Meldungen eines Schubs erscheinen einzeln (Regel ohne Bildschirmbezug). */
export const MAX_INDIVIDUAL_NOTIFICATION_TOASTS = 3;

export interface NotificationBurstState {
  startedAt: number;
  shown: number;
  summarized: number;
}

export const createNotificationBurst = (now: number): NotificationBurstState => ({
  startedAt: now,
  shown: 0,
  summarized: 0,
});

export const isNotificationBurstExpired = (state: NotificationBurstState, now: number): boolean =>
  now - state.startedAt >= NOTIFICATION_BURST_WINDOW_MS;

export interface NotificationBurstDecision {
  state: NotificationBurstState;
  mode: "individual" | "summary";
  /** Anzahl der in diesem Schub zusammengefassten Meldungen (nur bei summary). */
  summaryCount: number;
  /** Stabile ID der Sammelmeldung; sie wird im selben Toast hochgezählt. */
  summaryId: string;
}

export const planBurstToast = (
  state: NotificationBurstState,
  { now, urgent, maxIndividual = MAX_INDIVIDUAL_NOTIFICATION_TOASTS }: {
    now: number;
    urgent: boolean;
    /** Sichtbare Plätze minus eins: Der letzte Platz bleibt für die Sammelmeldung. */
    maxIndividual?: number;
  },
): NotificationBurstDecision => {
  const current = isNotificationBurstExpired(state, now) ? createNotificationBurst(now) : state;
  const summaryId = `notification-burst:${current.startedAt}`;
  const limit = Math.max(1, Math.floor(maxIndividual));

  if (urgent || current.shown < limit) {
    return {
      state: { ...current, shown: current.shown + 1 },
      mode: "individual",
      summaryCount: 0,
      summaryId,
    };
  }

  const summarized = current.summarized + 1;
  return {
    state: { ...current, summarized },
    mode: "summary",
    summaryCount: summarized,
    summaryId,
  };
};

/** Text der Sammelmeldung; zählt im selben Toast hoch. */
export const burstSummaryMessage = (count: number): string =>
  count === 1 ? "1 weitere Meldung eingegangen" : `${count} weitere Meldungen eingegangen`;
