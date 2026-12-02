import type { DaySlipSettings, DaySlipStore, RecurringTemplate } from "./dayslipTypes";
import {
  DAY_TEMPLATE_STORAGE_KEY,
  DEFAULT_DAY_TEMPLATES,
  RECURRING_STORAGE_KEY,
  STORAGE_KEY,
  WEEK_DAYS,
  normalizeDayTemplates,
} from "./dayslipTypes";
import { normalizeStore } from "./daySlipState";

/**
 * Kontoungebundene Migration der alten, kontolosen Tageszettel-Kopie.
 *
 * Vor der Mandantentrennung lag der Tageszettel unter festen Schlüsseln ohne Konto.
 * Auf einem geteilten Gerät kann dieser Altbestand zu einer beliebigen Person gehören.
 * Deshalb gibt es keinen automatischen Import mehr: Die Daten werden nur nach
 * ausdrücklicher Bestätigung in den **angemeldeten** Zettel übernommen, vorhandene
 * Tage des Kontos bleiben unangetastet, und erst nach bestätigter Speicherung werden
 * die kontoungebundenen Schlüssel gelöscht. Schlägt das Speichern fehl, bleibt die
 * Altkopie stehen – lieber kein Import als ein stiller Verlust.
 */

export const LEGACY_DAY_SLIP_KEYS = [STORAGE_KEY, RECURRING_STORAGE_KEY, DAY_TEMPLATE_STORAGE_KEY] as const;

export type LegacyDaySlipData = {
  days: DaySlipStore;
  recurringItems: RecurringTemplate[];
  dayTemplates?: DaySlipSettings["dayTemplates"];
};

type ReadableStorage = Pick<Storage, "getItem">;
type WritableStorage = Pick<Storage, "removeItem">;

const parse = (raw: string | null): unknown => {
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
};

const normalizeRecurring = (value: unknown): RecurringTemplate[] => {
  if (!Array.isArray(value)) return [];
  const result: RecurringTemplate[] = [];
  value.forEach((item, index) => {
    if (typeof item === "string") {
      const text = item.trim();
      if (text) result.push({ id: `legacy-${index}`, text, weekday: "all" });
      return;
    }
    if (!item || typeof item !== "object") return;
    const candidate = item as Partial<RecurringTemplate>;
    const text = typeof candidate.text === "string" ? candidate.text.trim() : "";
    if (!text) return;
    const weekday = WEEK_DAYS.includes(candidate.weekday as (typeof WEEK_DAYS)[number]) ? candidate.weekday as RecurringTemplate["weekday"] : "all";
    result.push({ id: typeof candidate.id === "string" && candidate.id ? candidate.id : `legacy-${index}`, text, weekday });
  });
  return result;
};

export function readLegacyDaySlipData(storage: ReadableStorage): LegacyDaySlipData {
  const parsedTemplates = parse(storage.getItem(DAY_TEMPLATE_STORAGE_KEY));
  return {
    days: normalizeStore(parse(storage.getItem(STORAGE_KEY))),
    recurringItems: normalizeRecurring(parse(storage.getItem(RECURRING_STORAGE_KEY))),
    // `normalizeDayTemplates` fällt ohne gültige Angabe auf die Standardvorlagen zurück;
    // eine fehlende oder kaputte Altkopie darf aber keine Vorlagen „erfinden“.
    dayTemplates: Array.isArray(parsedTemplates) ? normalizeDayTemplates(parsedTemplates) : undefined,
  };
}

export function hasLegacyDaySlipData(legacy: LegacyDaySlipData): boolean {
  return Object.keys(legacy.days).length > 0 || legacy.recurringItems.length > 0 || Boolean(legacy.dayTemplates);
}

/**
 * Übernimmt nur, was das Konto noch nicht hat: vorhandene Tage und eigene Einstellungen
 * gewinnen immer. Vorlagen werden nur ersetzt, wenn das Konto noch die Standardvorlagen nutzt.
 */
export function planLegacyMigration(input: {
  legacy: LegacyDaySlipData;
  store: DaySlipStore;
  settings: DaySlipSettings;
}): { store: DaySlipStore; settings: DaySlipSettings; importedDays: number } {
  const { legacy, store, settings } = input;
  const importedDays = Object.keys(legacy.days).filter(key => !store[key]).length;
  const usesDefaultTemplates = JSON.stringify(settings.dayTemplates) === JSON.stringify(DEFAULT_DAY_TEMPLATES);
  return {
    store: { ...legacy.days, ...store },
    importedDays,
    settings: {
      ...settings,
      recurringItems: settings.recurringItems.length ? settings.recurringItems : legacy.recurringItems,
      dayTemplates: usesDefaultTemplates && legacy.dayTemplates ? legacy.dayTemplates : settings.dayTemplates,
    },
  };
}

/** Entfernt die kontoungebundene Kopie; gibt die Zahl der gelöschten Schlüssel zurück. */
export function clearLegacyDaySlipData(storage: WritableStorage): number {
  let removed = 0;
  for (const key of LEGACY_DAY_SLIP_KEYS) {
    try {
      if (storage.removeItem) { storage.removeItem(key); removed += 1; }
    } catch { /* gesperrter Speicher: nichts gelöscht, die Migration bleibt wiederholbar. */ }
  }
  return removed;
}
