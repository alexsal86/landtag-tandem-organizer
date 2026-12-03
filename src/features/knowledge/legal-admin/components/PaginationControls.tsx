import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";

type Props = {
  total: number;
  limit: number;
  offset: number;
  onChange: (offset: number) => void;
  label: string;
};

export function PaginationControls({ total, limit, offset, onChange, label }: Props) {
  const page = Math.floor(offset / limit) + 1;
  const pages = Math.max(1, Math.ceil(total / limit));
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-sm text-muted-foreground">
        {total === 0
          ? `Keine ${label}`
          : `${offset + 1}–${Math.min(offset + limit, total)} von ${total} ${label}`}
      </p>
      <div className="flex items-center gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={offset <= 0}
          onClick={() => onChange(Math.max(0, offset - limit))}
        >
          <ChevronLeft className="mr-1 h-4 w-4" aria-hidden="true" />
          Zurück
        </Button>
        <span className="text-sm tabular-nums text-muted-foreground">
          Seite {page} von {pages}
        </span>
        <Button
          size="sm"
          variant="outline"
          disabled={offset + limit >= total}
          onClick={() => onChange(offset + limit)}
        >
          Weiter
          <ChevronRight className="ml-1 h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}
