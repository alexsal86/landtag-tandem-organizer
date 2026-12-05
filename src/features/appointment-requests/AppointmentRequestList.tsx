import { DecisionOptionButton } from "@/components/task-decisions/DecisionOptionButton";
import { getDecisionRecommendationStyle } from "@/components/task-decisions/recommendationStyle";
import { DECISION_TEMPLATES } from "@/lib/decisionTemplates";
import { cn } from "@/lib/utils";
import { format } from "date-fns";
import { de } from "date-fns/locale";
import { CalendarCheck, CalendarClock, CalendarX, ChevronRight, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState, LoadingState } from "@/components/ui-patterns";
import { useResolvedUserRole } from "@/hooks/useResolvedUserRole";
import { notify } from "@/lib/notify";
import { AcceptWithBriefingPopover, type AcceptBriefingChoice } from "@/features/appointments/briefing/AcceptWithBriefingPopover";
import { RECOMMENDATION_LABELS, canDecide, isUrgent, requestStart, sortByEarliest, type RequestRecommendation } from "./logic";
import { openAppointmentRequestCreate, openAppointmentRequestDetail } from "./events";
import { useAppointmentRequestMutations, useNextJourFixeDate, useOpenAppointmentRequests } from "./useAppointmentRequests";

const [yesOption, noOption] = DECISION_TEMPLATES.yesNo.options;
const recommendationDisplay: Record<RequestRecommendation, { label: string; color: string }> = {
  accept: { label: "Zusagen", color: "green" },
  decline: { label: "Absagen", color: "red" },
  delegate: { label: "Vertretung schicken", color: "blue" },
  question: { label: "Rückfrage nötig", color: "orange" },
};

interface Props {
  /** "urgent" shows only requests that cannot wait for the next Jour fixe. */
  readOnly?: boolean;
  mode: "all" | "urgent";
  /** Hide the whole block when there is nothing to show. */
  hideWhenEmpty?: boolean;
  requestId?: string;
  showUrgency?: boolean;
  decisionPanel?: {
    expandedRequestId?: string;
    onToggle: (id: string) => void;
  };
}

export function AppointmentRequestList({ mode, hideWhenEmpty, readOnly = false, requestId, showUrgency = mode === "all", decisionPanel }: Props) {
  const { data = [], isLoading } = useOpenAppointmentRequests();
  const { data: nextJf = null } = useNextJourFixeDate();
  const { role } = useResolvedUserRole();
  const { decide } = useAppointmentRequestMutations();
  const mayDecide = !readOnly && canDecide(role);

  const list = sortByEarliest(mode === "urgent" ? data.filter((r) => isUrgent(r, nextJf)) : data);

  const visible = requestId ? list.filter(request => request.id === requestId) : list;

  if (isLoading) return hideWhenEmpty ? null : <LoadingState variant="inline" />;
  if (visible.length === 0) {
    if (hideWhenEmpty) return null;
    return (
      <EmptyState
        icon={CalendarClock}
        title="Keine offenen Terminanfragen"
        description="Neue Anfragen aus E-Mail oder Post hier vormerken."
        size="sm"
        action={readOnly ? undefined : { label: "Anfrage vormerken", icon: Plus, onClick: () => openAppointmentRequestCreate() }}
      />
    );
  }

  const quick = async (id: string, decision: "accepted" | "declined", choice: AcceptBriefingChoice = { briefing: undefined }) => {
    try {
      await decide.mutateAsync({ id, decision, ...choice });
      notify.success(decision === "declined" ? "Abgesagt" : choice.briefing === "none"
        ? "Zugesagt ohne Briefing – Termin steht im Kalender"
        : choice.briefing === "assigned" ? "Zugesagt – Briefing vergeben, Aufgabe angelegt"
        : "Zugesagt – Briefing-Bedarf steht jetzt unter „Briefing-Bedarf“");
    } catch (e) {
      notify.error("Entscheidung fehlgeschlagen", { description: e instanceof Error ? e.message : undefined });
    }
  };

  return (
    <ul className="divide-y divide-border">
      {visible.map((r) => {
        const expanded = decisionPanel?.expandedRequestId === r.id;
        const detailsId = `appointment-request-details-${r.id}`;
        const recommendation = r.recommendation ? recommendationDisplay[r.recommendation] : null;
        const recommendationColor = getDecisionRecommendationStyle(recommendation?.color);
        return (
          <li key={r.id} className={cn(decisionPanel ? "py-4 first:pt-0 last:pb-0" : "flex items-center gap-3 py-2")}>
            <button type="button" className={cn("min-w-0 text-left", decisionPanel ? "flex w-full items-start justify-between gap-3" : "flex-1")}
              aria-expanded={decisionPanel ? expanded : undefined}
              aria-controls={decisionPanel ? detailsId : undefined}
              onClick={() => decisionPanel ? decisionPanel.onToggle(r.id) : openAppointmentRequestDetail(r.id)}>
              <div className="min-w-0 flex-1">
                <span className={cn("block font-medium", decisionPanel ? "break-words text-body-lg" : "truncate")}>{r.title}</span>
                <div className={cn("text-muted-foreground tabular-nums", decisionPanel ? "mt-1 text-meta" : "truncate text-xs")}>
                  {decisionPanel ? `Terminanfrage: ${format(requestStart(r), r.requested_time ? "dd.MM.yyyy, HH:mm 'Uhr'" : "dd.MM.yyyy", { locale: de })}` : format(requestStart(r), r.requested_time ? "EEE d.MM., HH:mm" : "EEE d.MM.", { locale: de })}
                  {r.requester ? ` · ${r.requester}` : ""}
                  {!decisionPanel && r.recommendation ? ` · ${RECOMMENDATION_LABELS[r.recommendation]}` : ""}
                </div>
              </div>
              {decisionPanel && <span className="ml-auto flex shrink-0 items-center gap-2 whitespace-nowrap">
                {showUrgency && isUrgent(r, nextJf) && <Badge variant="destructive" className="shrink-0 bg-destructive text-white">
                  {r.response_deadline ? `Eilig bis ${format(new Date(`${r.response_deadline.slice(0, 10)}T00:00:00`), "dd.MM.yyyy", { locale: de })}` : "Eilig"}
                </Badge>}
                {recommendation && <span style={recommendationColor} className="shrink-0 rounded-full bg-(--recommendation-background) px-2.5 py-1 text-caption font-medium text-(color:--recommendation-text)">
                  Büro: {recommendation.label}
                </span>}
              </span>}
              {!decisionPanel && showUrgency && isUrgent(r, nextJf) && <Badge variant="destructive" className="shrink-0">Eilig</Badge>}
              {decisionPanel && <ChevronRight className={cn("mt-1 size-4 shrink-0 transition-transform motion-reduce:transition-none", expanded && "rotate-90")} aria-hidden="true" />}
            </button>
            {(decisionPanel || mayDecide) && <div id={decisionPanel ? detailsId : undefined} hidden={!!decisionPanel && !expanded}
              className={decisionPanel ? "mt-3 space-y-3" : undefined}>
              {decisionPanel && recommendation && (
                <p style={recommendationColor} className="rounded-xl bg-(--recommendation-background) px-3 py-2 text-meta text-foreground"><span className="font-bold text-(color:--recommendation-text)">Büro empfiehlt: {recommendation.label}.</span>{r.recommendation_note?.trim() ? ` ${r.recommendation_note.trim()}` : ""}</p>
              )}
              {mayDecide && (
                <div className={decisionPanel ? "flex flex-wrap items-center gap-2 p-1 [&_button]:text-body [&_button]:font-medium" : "flex shrink-0 gap-1"}>
                  <AcceptWithBriefingPopover start={requestStart(r)} disabled={decide.isPending} onAccept={(c) => quick(r.id, "accepted", c)}
                    trigger={decisionPanel
                      ? <DecisionOptionButton option={{ ...yesOption, label: "Zusagen", recommended: r.recommendation === "accept" }} disabled={decide.isPending} />
                      : <Button size="icon" variant="ghost" className="h-8 w-8" aria-label="Zusagen" title="Zusagen" disabled={decide.isPending}><CalendarCheck className="h-4 w-4" /></Button>} />
                  {decisionPanel
                    ? <DecisionOptionButton option={{ ...noOption, label: "Absagen", recommended: r.recommendation === "decline" }} disabled={decide.isPending} onClick={() => quick(r.id, "declined")} />
                    : <Button size="icon" variant="ghost" className="h-8 w-8" aria-label="Absagen" title="Absagen" disabled={decide.isPending} onClick={() => quick(r.id, "declined")}>
                      <CalendarX className="h-4 w-4" />
                    </Button>}
                  {decisionPanel && <Button variant="ghost" onClick={() => openAppointmentRequestDetail(r.id)}>Details</Button>}
                </div>
              )}
              {decisionPanel && !mayDecide && <Button variant="ghost" onClick={() => openAppointmentRequestDetail(r.id)}>Details</Button>}
            </div>}
          </li>
        );
      })}
    </ul>
  );
}
