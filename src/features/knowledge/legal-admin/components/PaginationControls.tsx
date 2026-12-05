import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";

type Props = {
  loaded: number;
  total?: number | null;
  limitCap?: number | null;
  hasPrevious: boolean;
  hasNext: boolean;
  onPrevious: () => void;
  onNext: () => void;
  label: string;
  busy?: boolean;
};

/**
 * Die Listen blättern ausschließlich über den vom Server gelieferten Cursor.
 * `total` ist die gefilterte Gesamtzahl; `limitCap` ist die harte Seitengrenze
 * des Servers. Beides wird sichtbar gemacht, statt still abzuschneiden.
 */
export function PaginationControls({
  loaded,
  total,
  limitCap,
  hasPrevious,
  hasNext,
  onPrevious,
  onNext,
  label,
  busy = false,
}: Props) {
  const summary =
    total === 0
      ? `Keine ${label}`
      : total != null
        ? `${loaded} von ${total} ${label}`
        : `${loaded} ${label} geladen`;

  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-sm text-muted-foreground">
        {summary} · höchstens {limitCap ?? "…"} pro Seite
      </p>
      <div className="flex items-center gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={busy || !hasPrevious}
          onClick={onPrevious}
        >
          <ChevronLeft className="mr-1 h-4 w-4" aria-hidden="true" />
          Zurück
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={busy || !hasNext}
          onClick={onNext}
        >
          Weiter
          <ChevronRight className="ml-1 h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}
