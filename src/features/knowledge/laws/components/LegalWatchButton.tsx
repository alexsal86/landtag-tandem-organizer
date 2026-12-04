import { Bell, BellOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLegalWatch, useLegalWatchlist } from "../hooks";
import { legalWatchToggleLabel } from "../watch";

/**
 * Schaltet die Beobachtung einer zentralen Akte. Der Schalter ist bewusst
 * schlicht: kein Follower-Zähler, keine Liste anderer Personen, keine
 * Suchbegriffe. Meldungen kommen ausschließlich an die eigene Person.
 */
export function LegalWatchButton({
  legalActId,
  disabled = false,
  className,
}: {
  legalActId: string;
  disabled?: boolean;
  className?: string;
}) {
  const list = useLegalWatchlist();
  const watch = useLegalWatch();
  const watching =
    list.data?.acts.some((act) => act.legal_act_id === legalActId) ?? false;
  const pending = watch.isPending || list.isPending;

  return (
    <div className={className}>
      <Button
        type="button"
        variant="outline"
        aria-pressed={watching}
        title={
          watching
            ? "Keine Meldungen mehr zu dieser Akte erhalten"
            : "Bei neuen oder zurückgezogenen Fassungen dieser Akte melden"
        }
        disabled={disabled || pending || list.isError}
        onClick={() =>
          watch.mutate({ legalActId, watching: !watching })
        }
      >
        {watching ? (
          <BellOff aria-hidden="true" className="mr-2 h-4 w-4" />
        ) : (
          <Bell aria-hidden="true" className="mr-2 h-4 w-4" />
        )}
        {legalWatchToggleLabel(watching)}
      </Button>
      {list.isError && (
        <p role="alert" className="mt-1 text-xs text-destructive">
          Der Beobachtungsstatus konnte nicht geladen werden.
        </p>
      )}
      {watch.isError && (
        <p role="alert" className="mt-1 text-xs text-destructive">
          Die Beobachtung konnte nicht gespeichert werden.
        </p>
      )}
    </div>
  );
}
