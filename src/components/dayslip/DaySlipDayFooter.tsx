import { RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";
import { DaySlipMoodTrend } from "./DaySlipMoodTrend";
import type { DaySlipStore } from "./dayslipTypes";

type DaySlipDayFooterProps = {
  store: DaySlipStore;
  todayKey: string;
  completedAt?: string;
  dayMood?: 1 | 2 | 3 | 4 | 5;
  resolveMode: boolean;
  isProcessing: boolean;
  completeButtonLabel: string;
  completeButtonHint: string;
  onSetMood: (mood: 1 | 2 | 3 | 4 | 5) => void;
  onComplete: () => void;
  onReopen: () => void;
};

/** Fuß des Tageszettels: Stimmung und der Abschluss bzw. das Wiederöffnen des Tages. */
export function DaySlipDayFooter({
  store,
  todayKey,
  completedAt,
  dayMood,
  resolveMode,
  isProcessing,
  completeButtonLabel,
  completeButtonHint,
  onSetMood,
  onComplete,
  onReopen,
}: DaySlipDayFooterProps) {
  return (
    <div className="shrink-0 p-3">
      <DaySlipMoodTrend
        key={todayKey}
        store={store}
        todayKey={todayKey}
        moodPicker={resolveMode && (
          <div className="rounded-lg border border-border/60 px-3 py-2">
            <p className="mb-1 text-[11px] text-muted-foreground">Wie war dein Tag?</p>
            <div className="flex items-center justify-between">
              {["😞", "🙁", "😐", "🙂", "😄"].map((mood, index) => (
                <button key={mood} type="button" className={cn("rounded px-1.5 py-1 text-lg transition hover:bg-muted", dayMood === (index + 1) ? "bg-palette-green/20 ring-1 ring-palette-green/50" : "opacity-70")}
                  disabled={isProcessing || !!completedAt} onClick={() => onSetMood((index + 1) as 1 | 2 | 3 | 4 | 5)}>{mood}</button>
              ))}
            </div>
          </div>
        )}
      >
        {completedAt ? <div className="space-y-2 rounded border border-palette-green/40 p-3 text-sm">
          <p>✓ Tag abgeschlossen</p><button className="flex items-center gap-1 underline" onClick={onReopen}><RotateCcw className="h-4 w-4" />Tag wieder öffnen</button>
        </div> : <button type="button" disabled={isProcessing} onClick={onComplete} className="flex min-h-10 w-full flex-wrap items-center justify-between gap-x-2 rounded-lg border border-palette-green/40 bg-palette-green/10 px-3 py-1 text-left text-sm font-medium text-palette-green">
          <span>{isProcessing ? "Einträge werden verarbeitet …" : completeButtonLabel}</span>
          <span className="text-xs opacity-70">{completeButtonHint}</span>
        </button>}
      </DaySlipMoodTrend>
    </div>
  );
}
