import { useState } from "react";
import { Button } from "@/components/ui/button";
import { InlineActionFeedback, useInlineActionFeedback } from "@/components/ui/inline-action-feedback";
import { cn } from "@/lib/utils";
import { ChevronRight, Copy, Mail } from "lucide-react";
import { DecisionSummaryItem } from "../utils";
import { DecisionWinningResponse } from "./shared";

interface DecisionCardResponsesProps {
  appointmentLink: string | null;
  approvalMailText: string | null;
  approvalMailto: string | null;
  copyMailTemplate: (text: string, type: "Zusage" | "Absage") => Promise<boolean>;
  isAppointmentRequest: boolean;
  onOpenMailLink: (mailtoUrl: string) => void;
  rejectionMailText: string | null;
  rejectionMailto: string | null;
  showInlineSummaryCounts: boolean;
  summaryItems: DecisionSummaryItem[];
  winningResponse: DecisionWinningResponse | null;
}

export function DecisionCardResponses(props: DecisionCardResponsesProps) {
  const { appointmentLink, approvalMailText, approvalMailto, copyMailTemplate, isAppointmentRequest, onOpenMailLink, rejectionMailText, rejectionMailto, showInlineSummaryCounts, summaryItems, winningResponse } = props;
  const [copiedType, setCopiedType] = useState<"Zusage" | "Absage" | null>(null);
  const { message: copyFeedback, show: showCopyFeedback } = useInlineActionFeedback();
  const copy = async (text: string, type: "Zusage" | "Absage") => {
    if (await copyMailTemplate(text, type)) {
      setCopiedType(type);
      showCopyFeedback("Kopiert");
    }
  };

  if (!winningResponse && !showInlineSummaryCounts) return null;

  return (
    <>
      {winningResponse && (
        <div className="space-y-2">
          <div className={cn("text-lg font-extrabold", winningResponse.textClass)}>Ergebnis: {winningResponse.label}</div>

          {isAppointmentRequest && winningResponse.key === "yes" && appointmentLink && (
            <div className="flex flex-wrap items-center gap-2 pl-0.5">
              <a href={appointmentLink} className="inline-flex items-center gap-1.5 text-sm font-semibold text-foreground hover:underline" onClick={(event) => event.stopPropagation()}>Zum Termin<ChevronRight className="h-3.5 w-3.5" /></a>
              <Button type="button" variant="outline" size="sm" className="h-7 px-2 text-xs" onClick={(event) => { event.stopPropagation(); if (approvalMailText) { void copy(approvalMailText, "Zusage"); } }} disabled={!approvalMailText}><Copy className="h-3.5 w-3.5 mr-1" />Zusage-Mail</Button>
              <Button type="button" variant="outline" size="sm" className="h-7 px-2 text-xs" onClick={(event) => { event.stopPropagation(); if (approvalMailto) { onOpenMailLink(approvalMailto); } }} disabled={!approvalMailto}><Mail className="h-3.5 w-3.5 mr-1" />Mail öffnen</Button>
              <InlineActionFeedback message={copiedType === "Zusage" ? copyFeedback : null} />
            </div>
          )}

          {isAppointmentRequest && winningResponse.key === "no" && (
            <div className="flex flex-wrap items-center gap-2 pl-0.5">
              <Button type="button" variant="outline" size="sm" className="h-7 px-2 text-xs" onClick={(event) => { event.stopPropagation(); if (rejectionMailText) { void copy(rejectionMailText, "Absage"); } }} disabled={!rejectionMailText}><Copy className="h-3.5 w-3.5 mr-1" />Absage-Mail</Button>
              <Button type="button" variant="outline" size="sm" className="h-7 px-2 text-xs" onClick={(event) => { event.stopPropagation(); if (rejectionMailto) { onOpenMailLink(rejectionMailto); } }} disabled={!rejectionMailto}><Mail className="h-3.5 w-3.5 mr-1" />Mail öffnen</Button>
              <InlineActionFeedback message={copiedType === "Absage" ? copyFeedback : null} />
            </div>
          )}
        </div>
      )}

      {showInlineSummaryCounts && (
        <div className="flex flex-col items-start gap-1 text-sm font-semibold">
          {summaryItems.map((item) => (
            <div key={item.key} className="flex items-start gap-1">
              <span className="text-muted-foreground">•</span>
              <span className={item.textClass}>{item.count}</span>
              <span className={item.textClass}>{item.label}</span>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
