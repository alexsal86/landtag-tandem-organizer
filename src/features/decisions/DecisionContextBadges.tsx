import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { FileSignature, Landmark, ShieldCheck, ShieldOff } from "lucide-react";

interface DecisionContextBadgesProps {
  tenantType?: "buero" | "fraktion";
  tenantName?: string;
  procedureKind?: "beschluss" | "mitzeichnung" | "fachliche_freigabe";
  draftVersion?: string;
  draftHash?: string;
  canVote?: boolean;
  className?: string;
}

const PROCEDURE_LABELS: Record<NonNullable<DecisionContextBadgesProps["procedureKind"]>, string> = {
  beschluss: "Beschluss",
  mitzeichnung: "Mitzeichnung",
  fachliche_freigabe: "Fachliche Freigabe",
};

/**
 * Herkunft und Verfahrensstatus einer Entscheidung. Die Fraktionskennzeichnung
 * erscheint nur, wenn die Entscheidung aus einer persönlichen
 * Fraktionsmitgliedschaft stammt; Büroentscheidungen behalten ihre bisherige
 * Darstellung.
 */
export function DecisionContextBadges({
  tenantType,
  tenantName,
  procedureKind,
  draftVersion,
  draftHash,
  canVote,
  className,
}: DecisionContextBadgesProps) {
  if (tenantType !== "fraktion") return null;

  return (
    <div className={className ?? "flex items-center gap-1.5 flex-wrap"}>
      <Badge variant="outline" className="gap-1 border-palette-purple/40 text-palette-purple">
        <Landmark className="h-3 w-3" />
        {tenantName || "Fraktion"}
      </Badge>
      {procedureKind && (
        <Badge variant="secondary" className="gap-1">
          <FileSignature className="h-3 w-3" />
          {PROCEDURE_LABELS[procedureKind]}
        </Badge>
      )}
      {draftVersion && (
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger asChild>
              <Badge variant="outline" className="font-mono">
                Fassung {draftVersion}
              </Badge>
            </TooltipTrigger>
            <TooltipContent>
              <p>Verbindliche Entwurfsfassung{draftHash ? ` · Prüfsumme ${draftHash.slice(0, 12)}…` : ""}</p>
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
      )}
      {canVote === true && (
        <Badge variant="outline" className="gap-1 border-palette-green/50 text-palette-green">
          <ShieldCheck className="h-3 w-3" />
          Stimmberechtigt
        </Badge>
      )}
      {canVote === false && (
        <Badge variant="outline" className="gap-1 text-muted-foreground">
          <ShieldOff className="h-3 w-3" />
          Keine persönliche Stimme
        </Badge>
      )}
    </div>
  );
}
