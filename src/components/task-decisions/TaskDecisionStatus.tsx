import { useState, useEffect } from "react";
import { debugConsole } from '@/utils/debugConsole';
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Check, X, MessageCircle, Archive } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { notify } from "@/lib/notify";
import { decisionOutcomeMeta, decisionPhaseMeta, getResponseSummary, resolveDecisionOutcome } from "@/features/decisions/model";
import type { DecisionRule, ResponseOption } from "@/features/decisions/model";
import { archiveDecision as archiveDecisionRequest } from "@/features/decisions/api";
import { useTenant } from "@/hooks/useTenant";
interface TaskDecisionStatusProps {
  taskId: string;
  createdBy: string;
}

interface DecisionWithResponses {
  id: string;
  title: string;
  description: string | null;
  status: string;
  phase?: string | null;
  response_options?: ResponseOption[] | null;
  decision_rule?: DecisionRule | null;
  decision_result?: unknown;
  created_at: string;
  created_by: string; // Add this field
  participants: {
    id: string;
    user_id: string;
    profile: {
      display_name: string | null;
    };
    responses: Array<{
      response_type: 'yes' | 'no' | 'question';
      comment: string | null;
      created_at: string;
    }>;
  }[];
}

export const TaskDecisionStatus = ({ taskId, createdBy }: TaskDecisionStatusProps) => {
  const { currentTenant } = useTenant();
  const tenantId = currentTenant?.id;
  const [decisions, setDecisions] = useState<DecisionWithResponses[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);

  useEffect(() => {
    loadDecisions();
    getCurrentUser();
  }, [taskId, tenantId]);

  const getCurrentUser = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    setCurrentUserId(user?.id || null);
  };

  const loadDecisions = async () => {
    if (!tenantId) return;
    try {
      // First get the decisions
      const { data: decisionsData, error: decisionsError } = await supabase
        .from('task_decisions')
        .select('id, title, description, status, phase, response_options, decision_rule, decision_result, created_at, created_by')
        .eq('tenant_id', tenantId)
        .eq('task_id', taskId)
        .in('status', ['active', 'open'])
        .is('archived_at', null)
        .order('created_at', { ascending: false });

      if (decisionsError) throw decisionsError;

      if (!decisionsData || decisionsData.length === 0) {
        setDecisions([]);
        return;
      }

      const decisionIds = decisionsData.map((d: Record<string, any>) => d.id);

      // Get participants for these decisions
      const { data: participantsData, error: participantsError } = await supabase
        .from('task_decision_participants')
        .select(`
          id,
          user_id,
          decision_id,
          task_decision_responses (
            response_type,
            comment,
            created_at
          )
        `)
        .in('decision_id', decisionIds);

      if (participantsError) throw participantsError;

      // Get user profiles
      const userIds = participantsData?.map((p: Record<string, any>) => p.user_id) || [];
      const { data: profiles, error: profilesError } = await supabase
        .from('profiles')
        .select('user_id, display_name')
        .in('user_id', userIds);

      if (profilesError) throw profilesError;

      const profileMap = new Map(profiles?.map((p: Record<string, any>) => [p.user_id, p]) || []);

      // Group participants by decision
      const participantsByDecision = new Map();
      participantsData?.forEach((participant: Record<string, any>) => {
        if (!participantsByDecision.has(participant.decision_id)) {
          participantsByDecision.set(participant.decision_id, []);
        }
        participantsByDecision.get(participant.decision_id).push({
          id: participant.id,
          user_id: participant.user_id,
          profile: profileMap.get(participant.user_id) || { display_name: null },
          responses: (participant.task_decision_responses || [])
            .sort((a: Record<string, any>, b: Record<string, any>) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
            .map((response: Record<string, any>) => ({
              ...response,
              response_type: response.response_type as 'yes' | 'no' | 'question'
            })),
        });
      });

      const formattedData = decisionsData.map((decision: Record<string, any>) => ({
        ...decision,
        participants: participantsByDecision.get(decision.id) || [],
      }));

      setDecisions(formattedData);
    } catch (error) {
      debugConsole.error('Error loading decisions:', error);
    }
  };

  const archiveDecision = async (decisionId: string) => {
    setIsLoading(true);
    try {
      // Statuswechsel prüft die Datenbank (Ersteller/Büroleitung, zulässiger
      // Übergang) und setzt die Archivierungsfelder selbst.
      await archiveDecisionRequest(decisionId);

      notify.success("Erfolgreich", {
        description: "Entscheidung wurde archiviert."
});

      loadDecisions();
    } catch (error) {
      debugConsole.error('Error archiving decision:', error);
      notify.error("Fehler", {
        description: "Entscheidung konnte nicht archiviert werden."
});
    } finally {
      setIsLoading(false);
    }
  };

  const getBorderColor = (outcome: ReturnType<typeof resolveDecisionOutcome>) => {
    if (outcome.question > 0 || outcome.outcome === "no_quorum" || outcome.outcome === "tie") {
      return "border-l-palette-orange";
    }
    if (outcome.outcome === "accepted" || outcome.outcome === "selected") {
      return "border-l-palette-green";
    }
    if (outcome.outcome === "rejected") {
      return "border-l-red-600";
    }
    return "border-l-gray-400";
  };

  if (decisions.length === 0) {
    return null;
  }

  return (
    <div className="space-y-3">
      {decisions.map((decision) => {
        const summary = getResponseSummary(decision.participants);
        const outcome = resolveDecisionOutcome({ ...decision, participants: decision.participants });
        const outcomeInfo = decisionOutcomeMeta(outcome);
        const isDecisionCreator = currentUserId && decision.created_by && currentUserId === decision.created_by; // Check if user created this specific decision
        
        return (
          <Card key={decision.id} className={`border-l-4 ${getBorderColor(outcome)}`}>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm font-medium">
                  {decision.title}
                </CardTitle>
                <div className="flex items-center space-x-2">
                  {summary.pending === 0 && summary.total > 0 && (
                    <Badge variant="outline" className={outcomeInfo.badgeClassName}>
                      {outcomeInfo.label}
                    </Badge>
                  )}
                  <Badge 
                    variant="outline" 
                    className={decisionPhaseMeta(decision.phase, decision.status).badgeClassName}
                  >
                    {decisionPhaseMeta(decision.phase, decision.status).label}
                  </Badge>
                  {isDecisionCreator && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => archiveDecision(decision.id)}
                      disabled={isLoading}
                      className="text-muted-foreground hover:text-foreground"
                      title="Entscheidung archivieren"
                    >
                      <Archive className="h-3 w-3" />
                    </Button>
                  )}
                </div>
              </div>
              {decision.description && (
                <p className="text-xs text-muted-foreground">{decision.description}</p>
              )}
            </CardHeader>
            <CardContent className="pt-0">
              <div className="flex items-center justify-between">
                <div className="flex items-center flex-wrap gap-x-4 gap-y-1 text-xs">
                  {outcome.options.filter((option) => option.count > 0).map((option) => (
                    <span key={option.key} className="text-foreground">
                      {option.count} {option.label}
                    </span>
                  ))}
                  {outcome.answered === 0 && (
                    <span className="text-muted-foreground">Keine Antworten</span>
                  )}
                  <span className="text-muted-foreground">
                    ({summary.pending} ausstehend)
                  </span>
                </div>
                {isDecisionCreator && (
                  <Dialog>
                    <DialogTrigger asChild>
                      <Button variant="ghost" size="sm" className="text-xs">
                        Details anzeigen
                      </Button>
                    </DialogTrigger>
                    <DialogContent className="sm:max-w-[600px]">
                      <DialogHeader>
                        <DialogTitle>{decision.title}</DialogTitle>
                      </DialogHeader>
                      <div className="space-y-4">
                        {decision.participants.map((participant) => {
                          const latestResponse = participant.responses[0];
                          return (
                            <div key={participant.id} className="flex items-center justify-between p-3 border rounded">
                              <span className="font-medium">
                                {participant.profile?.display_name || 'Unbekannter Benutzer'}
                              </span>
                              <div className="flex items-center space-x-2">
                                {latestResponse ? (
                                  <div className="flex items-center space-x-2">
                                    {latestResponse.response_type === 'yes' && (
                                      <Badge variant="outline" className="text-palette-green border-palette-green">
                                        <Check className="h-3 w-3 mr-1" />
                                        Ja
                                      </Badge>
                                    )}
                                    {latestResponse.response_type === 'no' && (
                                      <Badge variant="outline" className="text-palette-red border-palette-red">
                                        <X className="h-3 w-3 mr-1" />
                                        Nein
                                      </Badge>
                                    )}
                                    {latestResponse.response_type === 'question' && (
                                      <Badge variant="outline" className="text-palette-orange border-palette-orange">
                                        <MessageCircle className="h-3 w-3 mr-1" />
                                        Rückfrage
                                      </Badge>
                                    )}
                                    {latestResponse.comment && (
                                      <span className="text-xs text-muted-foreground">
                                        "{latestResponse.comment}"
                                      </span>
                                    )}
                                  </div>
                                ) : (
                                  <Badge variant="outline" className="text-muted-foreground">
                                    Ausstehend
                                  </Badge>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </DialogContent>
                  </Dialog>
                )}
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
};