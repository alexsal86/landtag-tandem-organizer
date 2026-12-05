import { useCallback, useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getLucideIcon } from "@/utils/iconUtils";
import { RichTextDisplay } from "@/components/ui/RichTextDisplay";
import { getSpecialDayHint, type SpecialDay } from "@/utils/dashboard/specialDays";
import { parseISO } from "date-fns";
import { berlinDayKey } from "@/utils/berlinDate";

const SPECIAL_DAY_DISMISSALS_STORAGE_KEY = "mywork-dashboard-special-day-dismissals";

interface StoredSpecialDayDismissal {
  hiddenUntilDate: string;
}

const getSpecialDayDismissals = (): Record<string, StoredSpecialDayDismissal> => {
  if (typeof window === "undefined") return {};

  try {
    const rawValue = window.localStorage.getItem(SPECIAL_DAY_DISMISSALS_STORAGE_KEY);
    if (!rawValue) return {};

    const parsed = JSON.parse(rawValue);
    if (!parsed || typeof parsed !== "object") return {};

    return Object.entries(parsed).reduce<Record<string, StoredSpecialDayDismissal>>((acc, [key, value]) => {
      if (
        value &&
        typeof value === "object" &&
        typeof (value as StoredSpecialDayDismissal).hiddenUntilDate === "string"
      ) {
        acc[key] = { hiddenUntilDate: (value as StoredSpecialDayDismissal).hiddenUntilDate };
      }
      return acc;
    }, {});
  } catch {
    return {};
  }
};

const setSpecialDayDismissals = (dismissals: Record<string, StoredSpecialDayDismissal>) => {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(SPECIAL_DAY_DISMISSALS_STORAGE_KEY, JSON.stringify(dismissals));
};

const buildSpecialDayDismissalKey = (name: string, targetDate: string) => `${name}::${targetDate}`;

export function DashboardSpecialDayHint({ specialDays, now }: { specialDays: SpecialDay[]; now: Date }) {
  const day = berlinDayKey(now);
  const specialDayHint = useMemo(() => getSpecialDayHint(parseISO(day), specialDays), [day, specialDays]);
  const [isSpecialDayHintVisible, setIsSpecialDayHintVisible] = useState(true);

  useEffect(() => {
    if (!specialDayHint) {
      setIsSpecialDayHintVisible(false);
      return;
    }

    const dismissalKey = buildSpecialDayDismissalKey(specialDayHint.name, specialDayHint.targetDate);
    const dismissals = getSpecialDayDismissals();
    const dismissal = dismissals[dismissalKey];

    if (!dismissal) {
      setIsSpecialDayHintVisible(true);
      return;
    }

    if (specialDayHint.isToday || dismissal.hiddenUntilDate < specialDayHint.targetDate) {
      delete dismissals[dismissalKey];
      setSpecialDayDismissals(dismissals);
      setIsSpecialDayHintVisible(true);
      return;
    }

    setIsSpecialDayHintVisible(false);
  }, [specialDayHint]);

  const dismissSpecialDayHint = useCallback(() => {
    if (!specialDayHint) return;

    const dismissalKey = buildSpecialDayDismissalKey(specialDayHint.name, specialDayHint.targetDate);
    const dismissals = getSpecialDayDismissals();
    dismissals[dismissalKey] = { hiddenUntilDate: specialDayHint.targetDate };
    setSpecialDayDismissals(dismissals);
    setIsSpecialDayHintVisible(false);
  }, [specialDayHint]);

  if (!specialDayHint || !isSpecialDayHintVisible) return null;
  const HintIcon = specialDayHint.icon ? getLucideIcon(specialDayHint.icon) : null;

  return (
    <div className="group relative bg-palette-amber/10 border-l-2 border-palette-amber/60 px-3 py-1.5 pr-9 rounded text-sm text-foreground flex items-start gap-2">
      {HintIcon && <HintIcon className="h-3 w-3 mt-0.5 shrink-0 text-palette-amber" />}
      <RichTextDisplay className="text-foreground"
        content={specialDayHint.text.replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>").replace(/\n/g, "<br/>")} />
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="absolute right-1.5 top-1.5 h-6 w-6 rounded-full text-palette-amber opacity-0 transition-opacity hover:bg-palette-amber/20 hover:text-palette-amber focus-visible:opacity-100 group-hover:opacity-100"
        onClick={dismissSpecialDayHint}
        aria-label="Hinweis ausblenden"
      >
        <X className="h-3 w-3" />
      </Button>
    </div>
  );
}
