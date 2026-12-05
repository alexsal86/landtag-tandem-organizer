import { AppointmentRequestList } from "@/features/appointment-requests/AppointmentRequestList";
import { isUrgent, sortByEarliest } from "@/features/appointment-requests/logic";
import { useNextJourFixeDate, useOpenAppointmentRequests } from "@/features/appointment-requests/useAppointmentRequests";
import { useWorkspaceView } from "@/contexts/WorkspaceViewContext";
import { DECISION_NUDGE_VISIBILITY_MS, decisionNudgePriority, decisionNudgeSummary, decisionNudgeTime, isDecisionNudgeVisible } from "@/features/decisions/dashboardNudges";
import { useDeputyDashboardDecisions, type DeputyDashboardDecision } from "@/features/decisions/useDeputyDashboardDecisions";
import { useMemo, useState, useEffect, useReducer, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronRight, MessageSquare, ThumbsUp, Undo2, X } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useTenant } from '@/hooks/useTenant';
import { useAuth } from '@/hooks/useAuth';
import { berlinDateShort, berlinDaysSince, berlinWeekday, berlinWeekdayDate } from '@/utils/berlinDate';
import { useMyWorkDecisionsData } from '@/hooks/useMyWorkDecisionsData';
import { needsOwnDecision, resetOwnDecisionResponse, MyWorkDecision } from '@/components/my-work/decisions/types';
import { getDecisionRecommendationStyle } from '@/components/task-decisions/recommendationStyle';
import { TaskDecisionResponse } from '@/components/task-decisions/TaskDecisionResponse';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { cn } from '@/lib/utils';
import { notify } from "@/lib/notify";
import { ErrorState } from '@/components/ui-patterns';
import { withdrawDecisionVote } from "@/features/decisions/api";

/**
 * Antwortfristen werden über Berliner Kalendertage bewertet: `new Date('2026-11-25')`
 * ist UTC-Mitternacht und würde die Frist sonst auf den Vortag schieben.
 */
function formatDeadline(deadline: string | null, now: Date = new Date()): { label: string; isOverdue: boolean } {
  if (!deadline) return { label: '', isOverdue: false };
  const daysSince = berlinDaysSince(deadline, now);
  if (daysSince > 0) return { label: `Antwort überfällig seit ${berlinDateShort(deadline)}`, isOverdue: true };
  if (daysSince === 0) return { label: 'Antwort bis heute', isOverdue: false };
  if (daysSince === -1) return { label: 'Antwort bis morgen', isOverdue: false };
  return { label: `Antwort bis ${daysSince > -7 ? berlinWeekday(deadline) : berlinWeekdayDate(deadline)}`, isOverdue: false };
}

const PROMPT_COLOR_CLASS: Record<string, string> = {
  green: 'border-palette-green/30 bg-palette-green/10',
  red: 'border-palette-red/30 bg-palette-red/10',
  orange: 'border-palette-orange/30 bg-palette-orange/10',
  yellow: 'border-palette-yellow/30 bg-palette-yellow/10',
  blue: 'border-palette-blue/30 bg-palette-blue/10',
  default: 'border-border bg-muted/40',
};

interface DecisionRowProps {
  decision: MyWorkDecision;
  expanded: boolean;
  onToggle: () => void;
  nudge?: DeputyDashboardDecision;
  now: Date;
  onDismissNudge: (at: string) => void;
  onDismissConfirmed: (id: string) => void;
  onOpen: (id: string) => void;
  onPromptOpen: (id: string) => void;
  onPromptClose: (id: string) => void;
  onUndoConfirmed: (id: string) => void;
  forcePrompt?: { color: string } | null;
  precededByUrgentRequest?: boolean;
}

function DecisionRow({ decision, expanded, onToggle, nudge, now, onDismissNudge, onDismissConfirmed, onOpen, onPromptOpen, onPromptClose, onUndoConfirmed, forcePrompt, precededByUrgentRequest }: DecisionRowProps) {
  const recommendation = decision.response_options?.find(option => option.recommended);
  const recommendationColor = getDecisionRecommendationStyle(recommendation?.color);
  const { label, isOverdue } = formatDeadline(decision.response_deadline);
  const [undoing, setUndoing] = useState(false);
  const [exiting, setExiting] = useState(false);
  const exitTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (exitTimer.current) clearTimeout(exitTimer.current);
  }, []);
  const [prompt, setPrompt] = useState<{ color: string } | null>(forcePrompt ?? null);

  useEffect(() => {
    if (forcePrompt && !prompt) setPrompt(forcePrompt);
  }, [forcePrompt, prompt]);

  const handleSubmitted = (meta?: { responseType: string; color?: string }) => {
    const color = meta?.color
      || decision.response_options?.find((o) => o.key === meta?.responseType)?.color
      || 'green';
    setPrompt({ color });
    onPromptOpen(decision.id);
  };

  const handleUndo = async () => {
    if (!decision.participant_id || undoing) return;
    setUndoing(true);
    try {
      // Die Rücknahme läuft über den RPC, weil er die vom Votum ausgelöste
      // Aufgabenwirkung (Ball, nächster Schritt, Timeline) mit zurücknimmt.
      await withdrawDecisionVote(decision.id, decision.participant_id);

      const { data: remaining, error: verifyError } = await supabase
        .from('task_decision_responses')
        .select('id')
        .eq('decision_id', decision.id)
        .eq('participant_id', decision.participant_id)
        .is('parent_response_id', null);
      if (verifyError) throw verifyError;
      if (remaining?.length) throw new Error('Die Antwort ist weiterhin gespeichert. Die Rücknahme wurde nicht bestätigt.');

      onUndoConfirmed(decision.id);
      setPrompt(null);
      notify.success('Antwort zurückgenommen');
    } catch (error) {
      notify.actionError('Antwort zurücknehmen', {
        error,
        impact: 'Die Antwort ist weiterhin gespeichert.',
        nextStep: 'Laden Sie das Dashboard neu und versuchen Sie es erneut.',
      });
    } finally {
      setUndoing(false);
    }
  };

  const handleAddJustification = () => {
    setPrompt(null);
    onPromptClose(decision.id);
    onOpen(decision.id);
  };

  const handleDismiss = () => {
    if (exiting || undoing) return;
    const finish = () => {
      setPrompt(null);
      onDismissConfirmed(decision.id);
    };
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      finish();
      return;
    }
    setExiting(true);
    exitTimer.current = setTimeout(finish, 250);
  };

  return (
    <div
      className={cn("dashboard-decision-exit", expanded ? "py-4 last:pb-0" : "py-3", expanded && !precededByUrgentRequest && "first:pt-0", exiting && "pointer-events-none opacity-0")}
      style={{ transform: exiting ? "translateX(24px)" : undefined }}
    >
      {expanded && nudge?.nudged_at && <div className="relative mb-3 animate-fade-up rounded-xl bg-[#eee9f9] py-2 pl-3 pr-9 text-xs">
        <p className="flex items-center gap-1.5 text-meta font-medium text-[#7652bc]" role="status">
          <ThumbsUp className="h-3 w-3 shrink-0" aria-hidden="true" />
          <Tooltip>
            <TooltipTrigger asChild>
              <span tabIndex={0}>{decisionNudgeSummary(nudge.nudged_by_name, nudge.nudge_count, nudge.nudged_at, now, false)}</span>
            </TooltipTrigger>
            <TooltipContent>{decisionNudgeTime(nudge.nudged_at)} Uhr</TooltipContent>
          </Tooltip>
        </p>
        <button type="button" aria-label="Anstups-Hinweis ausblenden"
          className="absolute right-1 top-1 grid size-6 place-items-center rounded-full text-black hover:bg-black/10"
          onClick={() => { if (nudge.nudged_at) onDismissNudge(nudge.nudged_at); }}>
          <X className="size-3.5" aria-hidden="true" />
        </button>
        {nudge.nudge_note && <p className="mt-1 whitespace-pre-wrap text-meta font-normal text-[#18202b]">{nudge.nudge_note}</p>}
      </div>}
      <button
        type="button"
        className={cn("flex w-full items-start justify-between gap-3 text-left", expanded && "mb-3")}
        aria-expanded={expanded}
        aria-controls={`decision-details-${decision.id}`}
        disabled={exiting}
        onClick={onToggle}
      >
        <span className="min-w-0 flex-1">
          <span className="block break-words text-body-lg font-medium">{decision.title}</span>
          {label && <span className={`mt-1 block text-meta ${isOverdue ? "text-destructive" : "text-muted-foreground"}`}>{label}</span>}
        </span>
        {recommendation && <span style={recommendationColor} className="ml-auto max-w-[45%] shrink-0 rounded-full bg-(--recommendation-background) px-2.5 py-1 text-caption font-medium text-(color:--recommendation-text)">
          Büro: {recommendation.label}
        </span>}
        {!expanded && nudge && <ThumbsUp className="mt-1 size-4 shrink-0 text-[#7652bc]" aria-label="Angestupst" />}
        <ChevronRight className={cn("mt-1 h-4 w-4 shrink-0 transition-transform duration-500 motion-reduce:transition-none", expanded && "rotate-90")} aria-hidden="true" />
      </button>
      <div
        id={`decision-details-${decision.id}`}
        className={cn("grid transition-[grid-template-rows,opacity] duration-500 ease-[cubic-bezier(0.4,0,0.2,1)] motion-reduce:transition-none", expanded ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0")}
        inert={!expanded}
      >
        <div className="min-h-0 overflow-hidden">
          <div onClick={() => { if (!exiting) onOpen(decision.id); }}>
            {recommendation?.recommendation_reason?.trim() && (
              <p style={recommendationColor} className="mb-3 rounded-xl bg-(--recommendation-background) px-3 py-2 text-meta text-foreground"><span className="font-bold text-(color:--recommendation-text)">Büro empfiehlt: {recommendation.label}.</span> {recommendation.recommendation_reason.trim()}</p>
            )}

            {decision.isParticipant && decision.participant_id && !decision.hasResponded && !prompt && (
              <div className="p-1 [&_button]:text-body [&_button]:font-medium" onClick={(e) => e.stopPropagation()}>
                <TaskDecisionResponse
                  decisionId={decision.id}
                  participantId={decision.participant_id}
                  onResponseSubmitted={handleSubmitted}
                  hasResponded={false}
                  creatorId={decision.created_by}
                  layout="decision-panel"
                  disabled={false}
                  showCreatorResponse={false}
                />
              </div>
            )}

            {prompt && (
              <div
                onClick={(e) => e.stopPropagation()}
                className={cn(
                  'animate-fade-up mt-1 rounded-md border p-2 text-xs',
                  PROMPT_COLOR_CLASS[prompt.color] || PROMPT_COLOR_CLASS.default,
                )}
              >
                <div className="flex items-center gap-1.5 font-semibold text-foreground mb-1">
                  <MessageSquare className="h-3.5 w-3.5" /> Entscheidung erfasst.
                </div>
                <div className="text-muted-foreground mb-2">
                  Du kannst die Antwort zurücknehmen oder begründen:
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={undoing || exiting} onClick={handleAddJustification}>
                    <MessageSquare className="h-3 w-3 mr-1" />Begründung hinzufügen
                  </Button>
                  <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs" disabled={undoing || exiting} onClick={handleUndo}>
                    <Undo2 className="h-3 w-3 mr-1" />{undoing ? "Wird zurückgenommen…" : "Rückgängig"}
                  </Button>
                  <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs ml-auto" disabled={undoing || exiting} onClick={handleDismiss}>
                    Fertig
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function DashboardDecisionsWidget() {
  const { user } = useAuth();
  const { currentTenant } = useTenant();
  const [, refreshNudgeVisibility] = useReducer((tick: number) => tick + 1, 0);
  const [dismissedNudges, setDismissedNudges] = useState<Partial<Record<string, string>>>({});
  const dismissalKey = (id: string) => `dashboard-nudge-dismissed:${currentTenant?.id}:${user?.id}:${id}`;
  const dismissNudge = (id: string, at: string) => {
    const key = dismissalKey(id);
    setDismissedNudges(previous => ({ ...previous, [key]: at }));
    try { window.localStorage.setItem(key, at); } catch { /* Keep the dismissal for this session. */ }
  };
  const { isDeputyView } = useWorkspaceView();
  const requests = useOpenAppointmentRequests();
  const nextJourFixe = useNextJourFixeDate();
  const navigate = useNavigate();
  const { decisions, setDecisions, loading, error, loadDecisions } = useMyWorkDecisionsData(user?.id);
  const [showAll, setShowAll] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null | undefined>(undefined);
  const [pendingIds, setPendingIds] = useState<Set<string>>(new Set());

  const handlePromptOpen = (id: string) =>
    setPendingIds((prev) => { const n = new Set(prev); n.add(id); return n; });
  const handlePromptClose = (id: string) =>
    setPendingIds((prev) => { const n = new Set(prev); n.delete(id); return n; });

  const handleUndoConfirmed = (id: string) => {
    setDecisions(previous => previous.map(decision =>
      decision.id === id ? resetOwnDecisionResponse(decision) : decision));
    handlePromptClose(id);
    void loadDecisions({ silent: true });
  };

  const handleDismissConfirmed = (id: string) => {
    setDecisions(previous => previous.map(decision =>
      decision.id === id ? { ...decision, hasResponded: true } : decision));
    handlePromptClose(id);
    void loadDecisions({ silent: true });
  };

  const eligibleDecisions = useMemo(() => decisions.filter(decision =>
    needsOwnDecision(decision, pendingIds.has(decision.id))), [decisions, pendingIds]);
  const nudgeDecisionIds = useMemo(() => isDeputyView ? eligibleDecisions.map(decision => decision.id) : [], [isDeputyView, eligibleDecisions]);
  const nudges = useDeputyDashboardDecisions(nudgeDecisionIds);
  const renderTime = new Date();
  const visibleNudges = new Map((nudges.data ?? []).flatMap(nudge => {
    if (!isDeputyView || !nudge.decision_id || !nudge.nudged_at) return [];
    const key = dismissalKey(nudge.decision_id);
    let dismissedAt = dismissedNudges[key] ?? null;
    try { dismissedAt ??= window.localStorage.getItem(key); } catch { /* Storage is optional. */ }
    return isDecisionNudgeVisible(nudge.nudged_at, dismissedAt, renderTime) ? [[nudge.decision_id, nudge] as const] : [];
  }));
  const nextExpiry = Math.min(...[...visibleNudges.values()].map(nudge => Date.parse(nudge.nudged_at!) + DECISION_NUDGE_VISIBILITY_MS));
  useEffect(() => {
    if (!Number.isFinite(nextExpiry)) return;
    const timer = window.setTimeout(refreshNudgeVisibility, Math.max(0, nextExpiry - Date.now()));
    return () => window.clearTimeout(timer);
  }, [nextExpiry]);

  const items = [...eligibleDecisions]
      .sort((a, b) => {
        const nudgeDifference = decisionNudgePriority(visibleNudges.get(b.id)?.nudged_at, renderTime) - decisionNudgePriority(visibleNudges.get(a.id)?.nudged_at, renderTime);
        if (nudgeDifference) return nudgeDifference;
        if (!a.response_deadline && !b.response_deadline) return 0;
        if (!a.response_deadline) return 1;
        if (!b.response_deadline) return -1;
        return new Date(a.response_deadline).getTime() - new Date(b.response_deadline).getTime();
      })
      .slice(0, showAll ? undefined : 3);

  const urgentRequestError = isDeputyView && (requests.isError || nextJourFixe.isError);
  const urgentRequests = isDeputyView && !urgentRequestError
    ? sortByEarliest((requests.data ?? []).filter(request => isUrgent(request, nextJourFixe.data ?? null)))
    : [];
  const firstUrgentRequest = urgentRequests[0];
  const requestedRowExists = urgentRequests.some(request => `request:${request.id}` === expandedId)
    || items.some(item => item.id === expandedId);
  const defaultExpandedId = firstUrgentRequest ? `request:${firstUrgentRequest.id}` : items[0]?.id;
  const currentExpandedId = expandedId === null || requestedRowExists ? expandedId : defaultExpandedId;
  const toggle = (id: string) => setExpandedId(currentExpandedId === id ? null : id);
  const urgentSection = urgentRequestError ? (
    <ErrorState description="Terminanfragen konnten nicht geladen werden."
      onRetry={() => { void requests.refetch(); void nextJourFixe.refetch(); }} />
  ) : firstUrgentRequest ? (
    <AppointmentRequestList mode="urgent" hideWhenEmpty showUrgency
      decisionPanel={{
        expandedRequestId: currentExpandedId?.startsWith("request:") ? currentExpandedId.slice("request:".length) : undefined,
        onToggle: id => toggle(`request:${id}`),
      }} />
  ) : null;

  const hiddenCount = Math.max(0, eligibleDecisions.length - items.length);

  const goToDecision = (id: string) => {
    navigate(`/mywork?tab=decisions&highlight=${id}`);
  };

  if (loading) return <>{urgentSection}<div className="animate-pulse h-32 bg-muted rounded-lg" /></>;

  if (error) {
    return (
      <>
        {urgentSection}
        <ErrorState
          description="Entscheidungen konnten nicht geladen werden. Das heißt nicht, dass nichts zu entscheiden ist."
          onRetry={() => { void loadDecisions(); }}
        />
      </>
    );
  }

  if (items.length === 0) {
    return urgentSection ?? <p className="text-sm text-muted-foreground">Keine ausstehenden Entscheidungen.</p>;
  }

  return (
    <div>
      {urgentSection}
      <div className={cn("divide-y divide-border", urgentSection && "border-t border-border")}>
        {isDeputyView && nudges.isError && <p role="status" className="pb-3 text-xs text-muted-foreground">Anstups-Hinweise konnten nicht geladen werden.</p>}
        {items.map((d) => (
          <DecisionRow
            key={d.id}
            decision={d}
            expanded={currentExpandedId === d.id}
            onToggle={() => toggle(d.id)}
            nudge={visibleNudges.get(d.id)}
            now={renderTime}
            onDismissNudge={at => dismissNudge(d.id, at)}
            onDismissConfirmed={handleDismissConfirmed}
            onOpen={goToDecision}
            onPromptOpen={handlePromptOpen}
            onPromptClose={handlePromptClose}
            onUndoConfirmed={handleUndoConfirmed}
            forcePrompt={pendingIds.has(d.id) && d.hasResponded ? { color: 'green' } : null}
            precededByUrgentRequest={!!urgentSection}
          />
        ))}
      </div>
      {hiddenCount > 0 && <div className="flex flex-wrap justify-between gap-2 pt-3 text-meta font-medium text-muted-foreground">
        <button type="button" className="hover:text-foreground" onClick={() => setShowAll(true)}>+{hiddenCount} weitere</button>
      </div>}
    </div>
  );
}
