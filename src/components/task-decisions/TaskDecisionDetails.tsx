import { useState, useEffect } from "react";
import { debugConsole } from '@/utils/debugConsole';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { TopicDisplay } from "@/components/topics/TopicSelector";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { UserBadge } from "@/components/ui/user-badge";
import { RichTextDisplay } from "@/components/ui/RichTextDisplay";
import SimpleRichTextEditor from "@/components/ui/SimpleRichTextEditor";
import { Check, X, MessageCircle, Send, Archive, History, Paperclip, Vote, CheckCircle2, XCircle, HelpCircle, Reply, Edit, CornerDownRight, CalendarDays } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { ResponseHistoryTimeline } from "./ResponseHistoryTimeline";
import { CommentThread, CommentData } from "./CommentThread";
import { DecisionFileUpload } from "./DecisionFileUpload";
import { TaskDecisionResponse } from "./TaskDecisionResponse";
import { DecisionEditDialog } from "./DecisionEditDialog";
import { DecisionFollowUpStatus } from "./DecisionFollowUpStatus";
import { CaseItemMeetingSelector } from "@/components/my-work/CaseItemMeetingSelector";
import { cn } from "@/lib/utils";
import { formatDistanceToNow } from "date-fns";
import { de } from "date-fns/locale";
import { ResponseOption, getColorClasses, getDefaultOptions } from "@/lib/decisionTemplates";
import { decisionOutcomeMeta, resolveDecisionOutcome } from "@/features/decisions/model";
import { berlinClock, berlinDate } from "@/utils/berlinDate";
import type { ParticipantProfile } from "@/types/taskDecisions";

import {
  DELETED_COMMENT_TEXT,
  type DecisionProfile,
  type DecisionDetailsState,
  type ResponseThread,
  type Participant,
  type TaskDecisionDetailsProps,
} from "./taskDecisionDetails/types";
import { notify } from "@/lib/notify";
import { parseDecisionRule, parseResponseOptions } from "./taskDecisionDetails/rowMapping";
import { useTenant } from "@/hooks/useTenant";
import { archiveDecision as archiveDecisionRequest, markDecisionNotificationsRead, replyToDecisionResponse, setDecisionCreatorResponse } from "@/features/decisions/api";

export const TaskDecisionDetails = ({ decisionId, isOpen, onClose, onArchived, highlightCommentId = null, highlightResponseId = null, contextTenantId, canManage = true }: TaskDecisionDetailsProps) => {
  const { currentTenant } = useTenant();
  const tenantId = contextTenantId || currentTenant?.id;
  const requestContext = tenantId ? { tenantId } : undefined;
  const [decision, setDecision] = useState<DecisionDetailsState | null>(null);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [creatorResponses, setCreatorResponses] = useState<{[key: string]: string}>({});
  const [isLoading, setIsLoading] = useState(false);
  const [responseThreads, setResponseThreads] = useState<ResponseThread[]>([]);
  const [decisionComments, setDecisionComments] = useState<CommentData[]>([]);
  const [newComment, setNewComment] = useState("");
  const [newCommentEditorKey, setNewCommentEditorKey] = useState(0);
  const [isCommentSubmitting, setIsCommentSubmitting] = useState(false);
  const [creatorProfile, setCreatorProfile] = useState<{ display_name: string | null; badge_color: string | null; avatar_url: string | null } | null>(null);
  const [replyingToId, setReplyingToId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [meetingSelectorOpen, setMeetingSelectorOpen] = useState(false);
  const [activeHighlightCommentId, setActiveHighlightCommentId] = useState<string | null>(null);
  const [activeHighlightResponseId, setActiveHighlightResponseId] = useState<string | null>(null);

  useEffect(() => {
    getCurrentUser();
  }, []);

  useEffect(() => {
    if (decisionId && tenantId && isOpen) {
      loadDecisionDetails();
    }
  }, [decisionId, tenantId, isOpen]);

  useEffect(() => {
    if (!decisionId || !isOpen || !tenantId) return;
    void markDecisionNotificationsRead(decisionId, requestContext);
  }, [decisionId, isOpen, tenantId]);

  useEffect(() => {
    if (!isOpen) return;
    setActiveHighlightCommentId(highlightCommentId);
    setActiveHighlightResponseId(highlightResponseId);

    if (!highlightCommentId && !highlightResponseId) return;
    const timeoutId = window.setTimeout(() => {
      setActiveHighlightCommentId(null);
      setActiveHighlightResponseId(null);
    }, 5000);

    return () => window.clearTimeout(timeoutId);
  }, [highlightCommentId, highlightResponseId, isOpen]);

  const getCurrentUser = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    setCurrentUserId(user?.id || null);
  };

  const loadDecisionDetails = async () => {
    if (!decisionId || !tenantId) return;

    try {
      // Load decision details
      const { data: decisionData, error: decisionError } = await supabase
        .from('task_decisions')
        .select(`
          id,
          title,
          description,
          response_options,
          response_deadline,
          created_by,
          created_at,
          status,
          decided_at,
          decision_rule,
          decision_result,
          tasks (
            id,
            title
          )
        `)
        .eq('id', decisionId)
        .eq('tenant_id', tenantId)
        .setHeader('x-tenant-id', tenantId)
        .maybeSingle();

      if (decisionError) throw decisionError;
      
      if (!decisionData) {
        notify.success("Info", {
          description: "Diese Entscheidung ist nicht mehr verfügbar."
});
        onClose();
        return;
      }

      // Load topic IDs
      const { data: topicsData } = await supabase
        .from('task_decision_topics')
        .select('topic_id')
        .eq('tenant_id', tenantId)
        .eq('decision_id', decisionId)
        .setHeader('x-tenant-id', tenantId);
      
      const topicIds = topicsData?.map((t: Record<string, any>) => t.topic_id) || [];

      // Load participants with responses including parent_response_id
      const { data: participantsData, error: participantsError } = await supabase
        .from('task_decision_participants')
        .select(`
          id,
          user_id,
          task_decision_responses (
            id,
            response_type,
            comment,
            created_at,
            updated_at,
            creator_response,
            parent_response_id,
            participant_id
          )
        `)
        .eq('decision_id', decisionId)
        .setHeader('x-tenant-id', tenantId);

      if (participantsError) throw participantsError;

      // Get user profiles separately (including creator)
      const userIds = [...new Set([
        ...(participantsData?.map((p: Record<string, any>) => p.user_id) || []),
        decisionData.created_by,
      ])];
      const { data: profiles, error: profilesError } = await supabase
        .rpc('list_decision_profiles', { p_tenant_id: tenantId, p_user_ids: userIds })
        .setHeader('x-tenant-id', tenantId);

      if (profilesError) throw profilesError;

      const profileMap = new Map<string, DecisionProfile>();
      for (const profile of profiles ?? []) {
        if (profile.user_id) {
          profileMap.set(profile.user_id, {
            user_id: profile.user_id,
            display_name: profile.display_name ?? null,
            badge_color: profile.badge_color ?? null,
            avatar_url: profile.avatar_url ?? null,
          });
        }
      }

      const { data: commentsData, error: commentsError } = await supabase
        .from('task_decision_comments')
        .select('id, content, created_at, updated_at, parent_id, user_id')
        .eq('decision_id', decisionId)
        .setHeader('x-tenant-id', tenantId)
        .order('created_at', { ascending: true });

      if (commentsError) throw commentsError;

      const commentsWithProfiles: CommentData[] = (commentsData ?? []).map((comment) => {
        const profile = profileMap.get(comment.user_id);
        return {
          id: comment.id,
          user_id: comment.user_id,
          content: comment.content,
          created_at: comment.created_at,
          updated_at: comment.updated_at ?? undefined,
          parent_id: comment.parent_id,
          profile: profile
            ? {
                display_name: profile.display_name ?? null,
                badge_color: profile.badge_color ?? null,
                avatar_url: profile.avatar_url ?? null,
              }
            : undefined,
          replies: [],
        };
      });

      const commentMap = new Map<string, CommentData>();
      const rootComments: CommentData[] = [];

      commentsWithProfiles.forEach((comment) => {
        commentMap.set(comment.id, comment);
      });

      commentsWithProfiles.forEach((comment) => {
        if (comment.parent_id && commentMap.has(comment.parent_id)) {
          commentMap.get(comment.parent_id)?.replies?.push(comment);
        } else {
          rootComments.push(comment);
        }
      });

      rootComments.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

      setDecisionComments(rootComments);

      // Store creator profile for display
      const creatorProf = profileMap.get(decisionData.created_by);
      setCreatorProfile(creatorProf ? {
        display_name: creatorProf.display_name,
        badge_color: creatorProf.badge_color,
        avatar_url: creatorProf.avatar_url,
      } : null);

      // Build participant-id-to-profile map for threading
      const participantProfileMap = new Map<string, { display_name: string | null; badge_color: string | null; avatar_url: string | null }>();
      for (const participant of participantsData ?? []) {
        const profile = profileMap.get(participant.user_id);
        participantProfileMap.set(participant.id, {
          display_name: profile?.display_name ?? null,
          badge_color: profile?.badge_color ?? null,
          avatar_url: profile?.avatar_url ?? null,
        });
      }

      // Collect ALL responses across participants for threading
      const allResponses: ResponseThread[] = [];
      for (const participant of participantsData ?? []) {
        for (const response of participant.task_decision_responses ?? []) {
          allResponses.push({
            id: response.id,
            response_type: response.response_type,
            comment: response.comment,
            created_at: response.created_at,
            updated_at: response.updated_at,
            creator_response: response.creator_response,
            parent_response_id: response.parent_response_id,
            participant_id: response.participant_id,
            participant_profile: participantProfileMap.get(response.participant_id),
          });
        }
      }

      // Build thread tree
      const responseMap = new Map<string, ResponseThread>();
      allResponses.forEach(r => responseMap.set(r.id, { ...r, replies: [] }));
      
      const rootResponses: ResponseThread[] = [];
      allResponses.forEach(r => {
        const node = responseMap.get(r.id)!;
        if (r.parent_response_id && responseMap.has(r.parent_response_id)) {
          responseMap.get(r.parent_response_id)!.replies!.push(node);
        } else {
          rootResponses.push(node);
        }
      });

      responseMap.forEach((response) => {
        response.replies?.sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
      });

      // Sort root responses by date desc
      rootResponses.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

      setResponseThreads(rootResponses);

      const formattedParticipants = (participantsData ?? []).map((participant) => {
        const profile = profileMap.get(participant.user_id);
        const responses = (participant.task_decision_responses ?? [])
          .filter((response) => !response.parent_response_id)
          .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
          .map((response) => ({
            id: response.id,
            response_type: response.response_type,
            comment: response.comment,
            created_at: response.created_at,
            creator_response: response.creator_response,
            parent_response_id: response.parent_response_id,
          }));
        return {
          id: participant.id,
          user_id: participant.user_id,
          profile: {
            display_name: profile?.display_name ?? null,
            badge_color: profile?.badge_color ?? null,
          },
          responses,
        };
      });

      setDecision({
        id: decisionData.id,
        title: decisionData.title,
        description: decisionData.description,
        response_options: parseResponseOptions(decisionData.response_options),
        response_deadline: decisionData.response_deadline,
        created_by: decisionData.created_by,
        created_at: decisionData.created_at,
        status: decisionData.status,
        decided_at: decisionData.decided_at,
        decision_rule: parseDecisionRule(decisionData.decision_rule),
        decision_result: decisionData.decision_result,
        tasks: decisionData.tasks,
        topicIds,
      });
      setParticipants(formattedParticipants);
    } catch (error) {
      debugConsole.error('Error loading decision details:', error);
      notify.error("Fehler", {
        description: "Entscheidungsdetails konnten nicht geladen werden."
});
    }
  };

  const sendCreatorResponse = async (responseId: string) => {
    const responseText = creatorResponses[responseId];
    if (!responseText?.trim()) return;

    setIsLoading(true);
    try {
      // Nur der Ersteller darf hier antworten; die Prüfung liegt serverseitig.
      await setDecisionCreatorResponse(responseId, responseText.trim(), requestContext);

      notify.success("Erfolgreich", {
        description: "Antwort wurde gesendet."
});

      setCreatorResponses(prev => ({ ...prev, [responseId]: '' }));
      loadDecisionDetails();
    } catch (error) {
      debugConsole.error('Error sending creator response:', error);
      notify.error("Fehler", {
        description: "Antwort konnte nicht gesendet werden."
});
    } finally {
      setIsLoading(false);
    }
  };

  // Participant replying to a creator_response (server creates the threaded reply)
  const sendParticipantReply = async (parentResponseId: string) => {
    if (!replyText.trim() || !currentUserId) return;
    
    setIsLoading(true);
    try {
      await replyToDecisionResponse(parentResponseId, replyText.trim(), requestContext);

      notify.success("Erfolgreich", { description: "Antwort wurde gesendet." 
});
      setReplyText("");
      setReplyingToId(null);
      loadDecisionDetails();
    } catch (error) {
      debugConsole.error('Error sending participant reply:', error);
      notify.error("Fehler", { description: "Antwort konnte nicht gesendet werden."
});
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmitComment = async (parentId: string | null = null, content?: string) => {
    const commentContent = content || newComment;
    if (!commentContent.trim() || !currentUserId || !decisionId) return;

    setIsCommentSubmitting(true);
    try {
      const { error } = await supabase
        .from('task_decision_comments')
        .insert([{
          decision_id: decisionId,
          user_id: currentUserId,
          parent_id: parentId,
          content: commentContent.trim(),
        }])
        .setHeader('x-tenant-id', tenantId!);

      if (error) throw error;

            // Kommentar-Meldungen entstehen per Trigger im Mandanten der Entscheidung.



      notify.success('Erfolg', {
        description: 'Diskussionsbeitrag wurde hinzugefügt.'
});

      setNewComment('');
      setNewCommentEditorKey((prev) => prev + 1);
      await loadDecisionDetails();
    } catch (error) {
      debugConsole.error('Error submitting comment:', error);
      notify.error('Fehler', {
        description: 'Kommentar konnte nicht gespeichert werden.'
});
    } finally {
      setIsCommentSubmitting(false);
    }
  };

  const handleReply = async (parentId: string, content: string) => {
    await handleSubmitComment(parentId, content);
  };

  const handleEditComment = async (commentId: string, content: string) => {
    if (!currentUserId || !content.trim()) return;

    try {
      const { error } = await supabase
        .from('task_decision_comments')
        .update({ content: content.trim() })
        .eq('id', commentId)
        .eq('user_id', currentUserId)
        .setHeader('x-tenant-id', tenantId!);

      if (error) throw error;

      notify.success('Kommentar aktualisiert');
      await loadDecisionDetails();
    } catch (error) {
      debugConsole.error('Error updating comment:', error);
      notify.error('Fehler', {
        description: 'Kommentar konnte nicht bearbeitet werden.'
});
    }
  };

  const handleDeleteComment = async (commentId: string, hasReplies: boolean) => {
    if (!currentUserId) return;

    try {
      if (hasReplies) {
        const { error } = await supabase
          .from('task_decision_comments')
          .update({ content: DELETED_COMMENT_TEXT })
          .eq('id', commentId)
          .eq('user_id', currentUserId)
          .setHeader('x-tenant-id', tenantId!);

        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('task_decision_comments')
          .delete()
          .eq('id', commentId)
          .eq('user_id', currentUserId)
          .setHeader('x-tenant-id', tenantId!);

        if (error) throw error;
      }

      notify.success(hasReplies ? 'Kommentar als gelöscht markiert' : 'Kommentar gelöscht');
      await loadDecisionDetails();
    } catch (error) {
      debugConsole.error('Error deleting comment:', error);
      notify.error('Fehler', {
        description: 'Kommentar konnte nicht gelöscht werden.'
});
    }
  };

  const archiveDecision = async () => {
    if (!decision || !currentUserId) return;

    setIsLoading(true);
    try {
      // Statuswechsel prüft die Datenbank (Ersteller/Büroleitung, zulässiger
      // Übergang) und setzt die Archivierungsfelder selbst.
      await archiveDecisionRequest(decision.id, requestContext);

      // Erfolg melden BEVOR optionale Operationen laufen
      notify.success("Erfolgreich", {
        description: "Entscheidung wurde archiviert."
});

      onArchived?.();
      onClose();

      // Die Datenbank lässt offene Meldungen dieser Entscheidung beim Archivieren verfallen.
    } catch (error) {
      debugConsole.error('Error archiving decision:', error);
      notify.error("Fehler", {
        description: "Entscheidung konnte nicht archiviert werden."
});
    } finally {
      setIsLoading(false);
    }
  };


  const handleMeetingSelected = async (meetingId: string) => {
    if (!decision?.id) return;
    try {
      const { error } = await supabase
        .from('task_decisions')
        .update({ meeting_id: meetingId, pending_for_jour_fixe: false })
        .eq('id', decision.id)
        .eq('tenant_id', tenantId!)
        .setHeader('x-tenant-id', tenantId!);
      if (error) throw error;
      setDecision((prev) => prev ? { ...prev, meeting_id: meetingId, pending_for_jour_fixe: false } : prev);
      notify.success("Zugeordnet", { description: "Entscheidung wurde dem Jour Fixe zugeordnet." 
});
    } catch (error) {
      debugConsole.error('Error assigning to meeting:', error);
      notify.error("Fehler", { description: "Zuordnung fehlgeschlagen."
});
    }
    setMeetingSelectorOpen(false);
  };

  const handleMarkForNextJourFixe = async () => {
    if (!decision?.id) return;
    try {
      const { error } = await supabase
        .from('task_decisions')
        .update({ pending_for_jour_fixe: true, meeting_id: null })
        .eq('id', decision.id)
        .eq('tenant_id', tenantId!)
        .setHeader('x-tenant-id', tenantId!);
      if (error) throw error;
      setDecision((prev) => prev ? { ...prev, meeting_id: null, pending_for_jour_fixe: true } : prev);
      notify.success("Vorgemerkt", { description: "Entscheidung wurde für den nächsten Jour Fixe vorgemerkt." 
});
    } catch (error) {
      debugConsole.error('Error marking for jour fixe:', error);
      notify.error("Fehler", { description: "Vormerkung fehlgeschlagen."
});
    }
    setMeetingSelectorOpen(false);
  };

  const getResponseSummary = () => {
    const responseOptions: ResponseOption[] = (decision?.response_options && Array.isArray(decision.response_options))
      ? decision.response_options
      : getDefaultOptions();

    const optionCounts = responseOptions.reduce<Record<string, number>>((acc, option) => {
      acc[option.key] = participants.filter(
        p => p.responses.length > 0 && p.responses[0].response_type === option.key
      ).length;
      return acc;
    }, {});

    const yesCount = optionCounts.yes || 0;
    const noCount = optionCounts.no || 0;
    const questionCount = optionCounts.question || 0;
    const responded = participants.filter(p => p.responses.length > 0).length;
    const pending = participants.length - responded;

    return { yesCount, noCount, questionCount, pending, total: participants.length, optionCounts, responseOptions };
  };

  if (!decision) return null;

  const isCreator = currentUserId === decision.created_by;
  const summary = getResponseSummary();
  const currentUserParticipant = participants.find(p => p.user_id === currentUserId);
  const decisionOutcome = resolveDecisionOutcome({ ...decision, participants });
  const decisionOutcomeInfo = decisionOutcomeMeta(decisionOutcome);
  const shouldShowDecisionResultBadge = summary.pending === 0 && summary.total > 0;

  const getInitials = (name: string | null) => {
    if (!name) return '?';
    return name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);
  };


  const renderResponseThread = (thread: ResponseThread, depth: number): React.ReactNode => {
    return (
      <div
        key={thread.id}
        data-response-id={thread.id}
        ref={depth === 0 && activeHighlightResponseId === thread.id ? (el) => el?.scrollIntoView({ behavior: "smooth", block: "center" }) : undefined}
        className={cn("space-y-2 rounded-md", depth > 0 && "ml-6 pl-4 border-l-2 border-muted", activeHighlightResponseId === thread.id && "notification-highlight")}
      >
        {/* The response message */}
        {thread.comment && (
          <div className="flex items-start justify-between">
            <div className="text-sm text-muted-foreground flex-1">
              <div className="flex items-center gap-1.5 mb-1">
                <Avatar className="h-4 w-4">
                  {thread.participant_profile?.avatar_url && (
                    <AvatarImage src={thread.participant_profile.avatar_url} />
                  )}
                  <AvatarFallback className="text-[7px]" style={{ backgroundColor: thread.participant_profile?.badge_color || undefined }}>
                    {getInitials(thread.participant_profile?.display_name ?? null)}
                  </AvatarFallback>
                </Avatar>
                <span className="text-xs font-medium text-foreground">
                  {thread.participant_profile?.display_name || 'Unbekannt'}
                </span>
                <span className="text-[10px] text-muted-foreground">
                  {formatDistanceToNow(new Date(thread.created_at), { addSuffix: true, locale: de })}
                </span>
              </div>
              <RichTextDisplay content={thread.comment} className="text-sm" />
            </div>
          </div>
        )}

        {/* Creator response to this message */}
        {thread.creator_response && (
          <div className="bg-muted p-2 rounded text-sm flex items-start gap-2 ml-4">
            <CheckCircle2 className="h-3.5 w-3.5 mt-0.5 text-primary flex-shrink-0" />
            <div className="flex-1">
              <div className="flex items-center gap-1.5 mb-1">
                {creatorProfile && (
                  <Avatar className="h-4 w-4">
                    {creatorProfile.avatar_url && <AvatarImage src={creatorProfile.avatar_url} />}
                    <AvatarFallback className="text-[7px]" style={{ backgroundColor: creatorProfile.badge_color || undefined }}>
                      {getInitials(creatorProfile.display_name)}
                    </AvatarFallback>
                  </Avatar>
                )}
                <span className="text-xs font-medium text-foreground">
                  {creatorProfile?.display_name || 'Ersteller'}
                </span>
                <span className="text-[10px] text-muted-foreground">
                  {formatDistanceToNow(new Date(thread.updated_at || thread.created_at), { addSuffix: true, locale: de })}
                </span>
              </div>
              <RichTextDisplay content={thread.creator_response} className="text-sm" />
            </div>
          </div>
        )}

        {/* Participant can reply after creator responded */}
        {thread.creator_response && !isCreator && currentUserId && (
          <>
            {replyingToId === thread.id ? (
              <div className="ml-4 space-y-2">
                <SimpleRichTextEditor
                  initialContent=""
                  onChange={setReplyText}
                  placeholder="Ihre Antwort..."
                  minHeight="60px"
                />
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    onClick={() => sendParticipantReply(thread.id)}
                    disabled={isLoading || !replyText.trim()}
                  >
                    <Send className="h-3 w-3 mr-1" />Senden
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => { setReplyingToId(null); setReplyText(""); }}>
                    Abbrechen
                  </Button>
                </div>
              </div>
            ) : (
              <Button
                variant="ghost"
                size="sm"
                className="text-xs ml-4"
                onClick={() => setReplyingToId(thread.id)}
              >
                <Reply className="h-3 w-3 mr-1" />Antworten
              </Button>
            )}
          </>
        )}

        {/* Creator can respond to reply threads */}
        {isCreator && thread.comment && !thread.creator_response && depth > 0 && (
          <div className="ml-4 space-y-2">
            <SimpleRichTextEditor
              initialContent={creatorResponses[thread.id] || ''}
              onChange={(html) => setCreatorResponses(prev => ({ ...prev, [thread.id]: html }))}
              placeholder="Antwort eingeben..."
              minHeight="60px"
            />
            <Button
              size="sm"
              onClick={() => sendCreatorResponse(thread.id)}
              disabled={isLoading || !creatorResponses[thread.id]?.trim()}
            >
              <Send className="h-3 w-3 mr-1" />Senden
            </Button>
          </div>
        )}

        {/* Nested replies */}
        {thread.replies && thread.replies.length > 0 && (
          <div className="space-y-2">
            {thread.replies.map(reply => renderResponseThread(reply, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-[800px] max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center justify-between">
            <DialogTitle>{decision.title}</DialogTitle>
            <div className="flex items-center gap-2">
              {canManage && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setMeetingSelectorOpen(true)}
                  disabled={isLoading}
                >
                  <CalendarDays className="h-4 w-4 mr-2" />
                  Zum Jour Fixe hinzufügen
                </Button>
              )}
              {isCreator && canManage && (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setIsEditDialogOpen(true)}
                    disabled={isLoading}
                  >
                    <Edit className="h-4 w-4 mr-2" />
                    Bearbeiten
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={archiveDecision}
                    disabled={isLoading}
                  >
                    <Archive className="h-4 w-4 mr-2" />
                    Archivieren
                  </Button>
                </>
              )}
            </div>
          </div>
          <p className="text-sm text-muted-foreground">
            Aufgabe: {decision.tasks?.title}
          </p>
          {decision.description && (
            <RichTextDisplay content={decision.description} className="mt-2" />
          )}
          {decision.topicIds && decision.topicIds.length > 0 && (
            <div className="mt-2">
              <TopicDisplay topicIds={decision.topicIds} maxDisplay={10} expandable />
            </div>
          )}
          <p className="text-xs text-muted-foreground">
            Erstellt am: {new Date(decision.created_at).toLocaleString('de-DE', {
              day: '2-digit',
              month: '2-digit',
              year: 'numeric',
              hour: '2-digit',
              minute: '2-digit'
            })}
          </p>
          {decision.response_deadline && (
            <p className="text-xs text-muted-foreground">
              Antwortfrist: {berlinDate(decision.response_deadline)}, {berlinClock(decision.response_deadline)}
            </p>
          )}
        </DialogHeader>

        <DecisionFollowUpStatus decisionId={decision.id} context={requestContext} />

        <div className="space-y-4">
          <div className={cn("grid gap-4", currentUserParticipant ? "md:grid-cols-2" : "grid-cols-1")}>
          {/* Response Summary */}
          <Card className="h-full">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Abstimmungsübersicht</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-2 text-sm">
                {summary.responseOptions.map((option) => {
                  const colorClasses = getColorClasses(option.color);
                  return (
                    <div key={option.key} className="flex items-start justify-between gap-2">
                      <span className={cn("font-medium", colorClasses.textClass)}>
                        {option.label}
                        {option.description ? ` – ${option.description}` : ""}
                      </span>
                      <span className={cn("font-semibold", colorClasses.textClass)}>
                        {summary.optionCounts[option.key] || 0}
                      </span>
                    </div>
                  );
                })}
                <div className="pt-2 text-muted-foreground border-t">
                  ({summary.pending} ausstehend)
                </div>
              </div>
              
              {/* Result badge when all have responded */}
              {shouldShowDecisionResultBadge && (
                <div className="mt-3 pt-3 border-t">
                  {summary.questionCount > 0 ? (
                    <Badge
                      variant="outline"
                      className="text-sm text-palette-orange border-palette-orange bg-palette-orange/10"
                    >
                      <HelpCircle className="h-3.5 w-3.5 mr-1" />
                      Rückfragen offen
                    </Badge>
                  ) : (
                    <Badge variant="outline" className={cn("text-sm", decisionOutcomeInfo.badgeClassName)}>
                      {decisionOutcome.outcome === "accepted" ? (
                        <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
                      ) : decisionOutcome.outcome === "rejected" ? (
                        <XCircle className="h-3.5 w-3.5 mr-1" />
                      ) : (
                        <HelpCircle className="h-3.5 w-3.5 mr-1" />
                      )}
                      {decisionOutcomeInfo.label}
                    </Badge>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
          

          {/* Current User's Response Section */}
          {currentUserParticipant && (
            <Card className="border-primary/30 bg-primary/5 h-full">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center gap-2">
                  <Vote className="h-4 w-4" />
                  Ihre Antwort
                </CardTitle>
              </CardHeader>
              <CardContent>
                <TaskDecisionResponse
                  decisionId={decisionId!}
                  participantId={currentUserParticipant.id}
                  onResponseSubmitted={loadDecisionDetails}
                  hasResponded={currentUserParticipant.responses && currentUserParticipant.responses.length > 0}
                  creatorId={decision.created_by}
                  context={requestContext}
                />
              </CardContent>
            </Card>
          )}
          </div>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm flex items-center gap-2">
                <MessageCircle className="h-4 w-4" />
                Diskussion
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {decisionComments.length === 0 ? (
                <div className="text-center py-6 text-muted-foreground text-sm border rounded-md">
                  <MessageCircle className="h-8 w-8 mx-auto mb-2 opacity-50" />
                  <p>Noch keine Diskussionsbeiträge.</p>
                  <p className="text-xs mt-1">Hinterlassen Sie einen Hinweis oder starten Sie die Diskussion!</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {decisionComments.map((comment) => (
                    <CommentThread
                      key={comment.id}
                      comment={comment}
                      onReply={handleReply}
                      onEdit={handleEditComment}
                      onDelete={handleDeleteComment}
                      currentUserId={currentUserId || undefined}
                      highlightedCommentId={activeHighlightCommentId}
                    />
                  ))}
                </div>
              )}

              <div className="border-t pt-4 space-y-2">
                <SimpleRichTextEditor
                  key={newCommentEditorKey}
                  initialContent=""
                  onChange={setNewComment}
                  placeholder="Hinweis oder Diskussionsbeitrag schreiben..."
                  minHeight="60px"
                />
                <div className="flex justify-end">
                  <Button
                    onClick={() => handleSubmitComment()}
                    disabled={isCommentSubmitting || !newComment.trim()}
                    size="sm"
                  >
                    <Send className="h-3 w-3 mr-1" />
                    {isCommentSubmitting ? 'Senden...' : 'Beitrag senden'}
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Participants with threaded conversations */}
          <div className="space-y-3">
            <h4 className="font-medium">Teilnehmer</h4>
            {participants.map((participant) => {
              const latestResponse = participant.responses[0];
              // Get the thread for this participant's root responses
              const participantThreads = responseThreads.filter(
                r => r.participant_id === participant.id && !r.parent_response_id
              );

              return (
                <Card key={participant.id}>
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between">
                      <CardTitle className="text-sm flex items-center gap-2">
                        <UserBadge 
                          userId={participant.user_id}
                          displayName={participant.profile?.display_name}
                          badgeColor={participant.profile?.badge_color}
                          size="sm"
                        />
                      </CardTitle>
                      {latestResponse ? (
                        <div className="flex items-center space-x-2">
                          {(() => {
                            const responseOptions: ResponseOption[] = (decision.response_options && Array.isArray(decision.response_options))
                              ? decision.response_options
                              : getDefaultOptions();
                            const selectedOption = responseOptions.find(option => option.key === latestResponse.response_type);

                            if (!selectedOption) {
                              return (
                                <Badge variant="outline" className="text-muted-foreground border-muted-foreground/40">
                                  {latestResponse.response_type}
                                </Badge>
                              );
                            }

                            const colorClasses = getColorClasses(selectedOption.color);
                            return (
                              <Badge variant="outline" className={cn(colorClasses.textClass, colorClasses.borderClass)}>
                                {selectedOption.label}
                                {selectedOption.description ? ` – ${selectedOption.description}` : ""}
                              </Badge>
                            );
                          })()}
                        </div>
                      ) : (
                        <Badge variant="outline" className="text-muted-foreground">Ausstehend</Badge>
                      )}
                    </div>
                  </CardHeader>
                  {latestResponse && (
                    <CardContent className="pt-0">
                      {/* Render threaded conversation */}
                      {participantThreads.map(thread => (
                        <div key={thread.id} className="space-y-2">
                          {renderResponseThread(thread, 0)}
                        </div>
                      ))}
                      
                      {/* Creator Response Input for unanswered root responses */}
                      {isCreator && latestResponse.comment && !latestResponse.creator_response && (
                        <div className="space-y-2 mt-2">
                          <SimpleRichTextEditor
                            initialContent={creatorResponses[latestResponse.id] || ''}
                            onChange={(html) => setCreatorResponses(prev => ({
                              ...prev,
                              [latestResponse.id]: html
                            }))}
                            placeholder="Antwort eingeben..."
                            minHeight="80px"
                          />
                          <Button
                            size="sm"
                            onClick={() => sendCreatorResponse(latestResponse.id)}
                            disabled={isLoading || !creatorResponses[latestResponse.id]?.trim()}
                          >
                            <Send className="h-4 w-4 mr-1" />Senden
                          </Button>
                        </div>
                      )}
                      
                      {/* Response History Timeline */}
                      {participant.responses.length > 0 && (
                        <Collapsible className="mt-2">
                          <CollapsibleTrigger className="text-xs text-muted-foreground hover:text-foreground flex items-center">
                            <History className="h-3 w-3 mr-1" />Verlauf anzeigen
                          </CollapsibleTrigger>
                          <CollapsibleContent>
                            <ResponseHistoryTimeline 
                              participantId={participant.id}
                              decisionId={decisionId!}
                            />
                          </CollapsibleContent>
                        </Collapsible>
                      )}
                    </CardContent>
                  )}
                </Card>
              );
            })}
          </div>

          {/* File Attachments Section */}
          <Card>
            <CardHeader>
              <CardTitle className="text-sm flex items-center">
                <Paperclip className="h-4 w-4 mr-2" />
                Anhänge
              </CardTitle>
            </CardHeader>
            <CardContent>
              <DecisionFileUpload 
                decisionId={decisionId ?? undefined}
                onFilesChange={loadDecisionDetails}
                canUpload={true}
              />
            </CardContent>
          </Card>
        </div>
      </DialogContent>

      {decisionId && (
        <DecisionEditDialog
          decisionId={decisionId}
          isOpen={isEditDialogOpen}
          onClose={() => setIsEditDialogOpen(false)}
          onUpdated={async () => {
            setIsEditDialogOpen(false);
            await loadDecisionDetails();
          }}
        />
      )}

      <CaseItemMeetingSelector
        open={meetingSelectorOpen}
        onOpenChange={setMeetingSelectorOpen}
        onSelect={handleMeetingSelected}
        onMarkForNextJourFixe={handleMarkForNextJourFixe}
      />
    </Dialog>
  );
};
