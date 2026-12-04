import { useCallback, useMemo, useState, type Dispatch, type SetStateAction } from "react";
import { notify } from "@/lib/notify";
import {
  clearLegacyDaySlipData,
  hasLegacyDaySlipData,
  planLegacyMigration,
  readLegacyDaySlipData,
} from "../daySlipLegacyMigration";
import { extractLinesFromHtml, formatDate, toDayKey } from "../dayslipTypes";
import {
  DEFAULT_DAY_TEMPLATES,
  WEEK_DAYS,
  type DaySlipStore,
  type DayTemplate,
  type RecurringTemplate,
  type WeekdayTemplates,
  type WeekPlan,
} from "../dayslipTypes";

type SettingsFormOptions = {
  store: DaySlipStore;
  setStore: Dispatch<SetStateAction<DaySlipStore>>;
  flush: (signal?: AbortSignal, options?: { force?: boolean }) => Promise<boolean>;
  insertStructuredLines: (lines: string[]) => void;
  recurringItems: RecurringTemplate[];
  setRecurringItems: (action: SetStateAction<RecurringTemplate[]>) => void;
  dayTemplates: DayTemplate[];
  setDayTemplates: (action: SetStateAction<DayTemplate[]>) => void;
  weekdayTemplates: WeekdayTemplates;
  setWeekdayTemplates: (action: SetStateAction<WeekdayTemplates>) => void;
  weekPlan: WeekPlan | null;
  /** Schließt die Einstellungen, nachdem eine Vorlage eingefügt wurde. */
  onTemplateApplied: () => void;
};

/**
 * Formularzustand der Einstellungen: wiederkehrende Punkte, Tagesvorlagen und
 * die ausdrückliche Übernahme der kontoungebundenen Altkopie.
 */
export function useDaySlipSettingsForm({
  store,
  setStore,
  flush,
  insertStructuredLines,
  recurringItems,
  setRecurringItems,
  dayTemplates,
  setDayTemplates,
  weekdayTemplates,
  setWeekdayTemplates,
  weekPlan,
  onTemplateApplied,
}: SettingsFormOptions) {
  const [recurringDraft, setRecurringDraft] = useState("");
  const [recurringEditIndex, setRecurringEditIndex] = useState<number | null>(null);
  const [recurringEditDraft, setRecurringEditDraft] = useState("");
  const [recurringDraftWeekday, setRecurringDraftWeekday] = useState<(typeof WEEK_DAYS)[number]>("all");

  const [dayTemplateDraftName, setDayTemplateDraftName] = useState("");
  const [dayTemplateDraftLines, setDayTemplateDraftLines] = useState("");
  const [dayTemplateEditId, setDayTemplateEditId] = useState<string | null>(null);

  // Altbestand vor der Kontotrennung: liegt ungebunden auf diesem Gerät und wird nur
  // nach ausdrücklicher Bestätigung in den angemeldeten Zettel übernommen.
  const legacy = useMemo(() => readLegacyDaySlipData(localStorage), []);
  const [showLegacy, setShowLegacy] = useState(false);
  const [legacyImported, setLegacyImported] = useState(false);

  const addRecurringItem = useCallback(() => {
    const value = recurringDraft.trim();
    if (!value) return;
    setRecurringItems(previous => [...previous, { id: crypto.randomUUID(), text: value, weekday: recurringDraftWeekday }]);
    setRecurringDraft("");
    setRecurringDraftWeekday("all");
  }, [recurringDraft, recurringDraftWeekday, setRecurringItems]);

  const removeRecurringItem = useCallback((index: number) => {
    setRecurringItems(previous => previous.filter((_, itemIndex) => itemIndex !== index));
    setRecurringEditIndex(current => current === index ? null : current);
    setRecurringEditDraft("");
  }, [setRecurringItems]);

  const startEditRecurringItem = useCallback((index: number) => {
    setRecurringEditIndex(index);
    setRecurringEditDraft(recurringItems[index]?.text ?? "");
  }, [recurringItems]);

  const saveEditRecurringItem = useCallback(() => {
    if (recurringEditIndex === null) return;
    const value = recurringEditDraft.trim();
    if (!value) return;
    setRecurringItems(previous => previous.map((item, index) => index === recurringEditIndex ? { ...item, text: value } : item));
    setRecurringEditIndex(null);
    setRecurringEditDraft("");
  }, [recurringEditDraft, recurringEditIndex, setRecurringItems]);

  const cancelEditRecurringItem = useCallback(() => setRecurringEditIndex(null), []);

  const changeRecurringWeekday = useCallback((id: string, newWeekday: string) => {
    setRecurringItems(previous => previous.map(item => item.id === id ? { ...item, weekday: newWeekday as (typeof WEEK_DAYS)[number] } : item));
  }, [setRecurringItems]);

  const applyDayTemplate = useCallback((template: DayTemplate) => {
    insertStructuredLines(template.lines);
    onTemplateApplied();
  }, [insertStructuredLines, onTemplateApplied]);

  const startEditDayTemplate = useCallback((template: DayTemplate) => {
    setDayTemplateEditId(template.id);
    setDayTemplateDraftName(template.name);
    setDayTemplateDraftLines(template.lines.join("\n"));
  }, []);

  const resetTemplateDraft = useCallback(() => {
    setDayTemplateEditId(null);
    setDayTemplateDraftName("");
    setDayTemplateDraftLines("");
  }, []);

  /**
   * Übernimmt die Zeilen des gestrigen Zettels als Entwurf einer neuen Vorlage.
   * Gespeichert wird erst mit „Neu anlegen“ – der gestrige Zettel bleibt unverändert.
   */
  const prepareYesterdayTemplate = useCallback((todayKey: string) => {
    const yesterday = new Date(`${todayKey}T12:00:00`);
    yesterday.setDate(yesterday.getDate() - 1);
    const key = toDayKey(yesterday);
    const day = store[key];
    if (!day) {
      notify.info("Für gestern ist kein Tageszettel gespeichert.");
      return;
    }
    const lines = extractLinesFromHtml(day.html).map(line => line.text);
    if (!lines.length) {
      notify.info("Der gestrige Zettel enthält keine Zeilen.");
      return;
    }
    setDayTemplateEditId(null);
    setDayTemplateDraftName(`Vorlage ${formatDate(key)}`);
    setDayTemplateDraftLines(lines.join("\n"));
    notify.info("Gestern als Vorlagenentwurf übernommen – mit „Neu anlegen“ speichern.");
  }, [store]);

  const saveDayTemplate = useCallback(() => {
    const name = dayTemplateDraftName.trim();
    const lines = dayTemplateDraftLines.split("\n").map(line => line.trim()).filter(Boolean);
    if (!name || lines.length === 0) return;
    setDayTemplates(previous => {
      if (dayTemplateEditId) return previous.map(template => template.id === dayTemplateEditId ? { ...template, name, lines } : template);
      return [...previous, { id: crypto.randomUUID(), name, lines }];
    });
    resetTemplateDraft();
  }, [dayTemplateDraftLines, dayTemplateDraftName, dayTemplateEditId, resetTemplateDraft, setDayTemplates]);

  const removeDayTemplate = useCallback((templateId: string) => {
    setDayTemplates(previous => {
      const next = previous.filter(template => template.id !== templateId);
      return next.length > 0 ? next : DEFAULT_DAY_TEMPLATES;
    });
    setWeekdayTemplates(previous => {
      const next = { ...previous };
      for (const key of Object.keys(next) as Array<keyof typeof next>) if (next[key] === templateId) delete next[key];
      return next;
    });
    if (dayTemplateEditId === templateId) resetTemplateDraft();
  }, [dayTemplateEditId, resetTemplateDraft, setDayTemplates, setWeekdayTemplates]);

  const migrateLegacy = useCallback(async () => {
    const plan = planLegacyMigration({
      legacy,
      store,
      settings: { recurringItems, dayTemplates, weekdayTemplates, weekPlan },
    });
    setStore(previous => ({ ...plan.store, ...previous }));
    if (plan.settings.recurringItems !== recurringItems) setRecurringItems(plan.settings.recurringItems);
    if (plan.settings.dayTemplates !== dayTemplates) setDayTemplates(plan.settings.dayTemplates);
    // Erst nach bestätigter Speicherung verschwindet die kontoungebundene Kopie.
    // Ein ausdrücklicher Import startet auch nach erschöpften automatischen Versuchen
    // einen neuen Lauf, statt die alten Tage als „wartend“ liegen zu lassen.
    if (!await flush(undefined, { force: true })) {
      notify.error("Die Übernahme konnte nicht gespeichert werden. Die kontoungebundene Altkopie bleibt erhalten; bitte erneut versuchen.");
      return;
    }
    clearLegacyDaySlipData(localStorage);
    setLegacyImported(true);
    setShowLegacy(false);
    notify.success(`${plan.importedDays === 1 ? "Ein Tag wurde" : `${plan.importedDays} Tage wurden`} übernommen. Die kontoungebundene Altkopie wurde von diesem Gerät gelöscht.`);
  }, [dayTemplates, flush, legacy, recurringItems, setDayTemplates, setRecurringItems, setStore, store, weekPlan, weekdayTemplates]);

  return {
    recurringItems,
    recurringDraft,
    setRecurringDraft,
    recurringDraftWeekday,
    setRecurringDraftWeekday,
    recurringEditIndex,
    recurringEditDraft,
    setRecurringEditDraft,
    addRecurringItem,
    removeRecurringItem,
    startEditRecurringItem,
    saveEditRecurringItem,
    cancelEditRecurringItem,
    changeRecurringWeekday,
    dayTemplates,
    setWeekdayTemplates,
    weekdayTemplates,
    dayTemplateDraftName,
    setDayTemplateDraftName,
    dayTemplateDraftLines,
    setDayTemplateDraftLines,
    dayTemplateEditId,
    applyDayTemplate,
    startEditDayTemplate,
    resetTemplateDraft,
    saveDayTemplate,
    prepareYesterdayTemplate,
    removeDayTemplate,
    hasLegacy: hasLegacyDaySlipData(legacy),
    legacy,
    showLegacy,
    setShowLegacy,
    legacyImported,
    migrateLegacy,
  };
}
