import { AlertTriangle, Check, Clock } from "lucide-react";
import type { DaySlipChipStatus } from "./daySlipChipStatus";

/** Kleines Statussymbol im Workflow-Chip; ohne Status bleibt der Chip unverändert. */
export function DaySlipStatusIcon({ status }: { status: DaySlipChipStatus }) {
  if (status === "done") return <Check className="size-2.5" aria-hidden="true" />;
  if (status === "overdue") return <AlertTriangle className="size-2.5 text-destructive" aria-hidden="true" />;
  if (status === "today") return <Clock className="size-2.5 text-palette-amber" aria-hidden="true" />;
  return null;
}
