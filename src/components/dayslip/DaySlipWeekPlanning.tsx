import type { SetStateAction } from "react";
import { WeekPlanningBanner } from "./WeekPlanningBanner";
import type { CarryLine, RecurringTemplate, WeekPlan } from "./dayslipTypes";

type DaySlipWeekPlanningProps = {
  recurringItems: RecurringTemplate[];
  weekPlan: WeekPlan | null;
  onChangePlan: (action: SetStateAction<WeekPlan | null>) => void;
  /** Geplante Zeilen, die der automatische Start nicht mehr ergänzen konnte. */
  missingPlanLines: string[];
  onAppendMissing: () => void;
  carryEntries: CarryLine[];
  onCarryOver: () => void;
};

/**
 * Wochenplanung über dem heutigen Zettel: Wochenbanner, fehlende Planzeilen
 * und offene Punkte aus älteren Tagen.
 */
export function DaySlipWeekPlanning({
  recurringItems,
  weekPlan,
  onChangePlan,
  missingPlanLines,
  onAppendMissing,
  carryEntries,
  onCarryOver,
}: DaySlipWeekPlanningProps) {
  return (
    <>
      <WeekPlanningBanner recurringItems={recurringItems} weekPlan={weekPlan} onChangePlan={onChangePlan} />
      {missingPlanLines.length > 0 && (
        <div className="border-b border-primary/30 bg-primary/5 px-4 py-2 text-sm" role="status">
          <p>
            <span className="font-semibold">Wochenplan für heute:</span>{" "}
            {missingPlanLines.length === 1 ? "1 geplante Zeile fehlt" : `${missingPlanLines.length} geplante Zeilen fehlen`}{" "}
            <span className="text-muted-foreground">– sie wurden nicht automatisch ergänzt, weil der Zettel heute bereits begonnen war.</span>
          </p>
          <div className="mt-1 flex items-center justify-between gap-2 text-xs">
            <span className="min-w-0 truncate text-muted-foreground" title={missingPlanLines.join(" · ")}>{missingPlanLines.join(" · ")}</span>
            <button
              type="button"
              className="shrink-0 rounded border border-primary/40 bg-primary/10 px-2 py-0.5 font-medium text-primary hover:bg-primary/20"
              onClick={onAppendMissing}
            >
              Jetzt nachtragen
            </button>
          </div>
        </div>
      )}
      {carryEntries.length > 0 && (
        <div className="border-b border-palette-amber/40 bg-palette-amber/10 px-4 py-2 text-sm text-palette-amber">
          <span className="font-semibold">Noch offen oder wieder fällig:</span>{" "}&ldquo;{carryEntries[0].text}&rdquo;{carryEntries.length > 1 ? ` +${carryEntries.length - 1}` : ""}
          <div className="mt-1 flex items-center justify-between gap-2 text-xs text-palette-amber">
            <span>Auch offene Punkte und fällige Wiedervorlagen aus älteren Tagen.</span>
            <button type="button" className="rounded border border-palette-amber/50 px-2 py-0.5 hover:bg-palette-amber/20" onClick={onCarryOver}>In heute übernehmen</button>
          </div>
        </div>
      )}
    </>
  );
}
