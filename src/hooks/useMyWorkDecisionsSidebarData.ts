import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { MyWorkDecision, SidebarDiscussionComment, SidebarNewComment, SidebarOpenQuestion } from "@/components/my-work/decisions/types";

export function useMyWorkDecisionsSidebarData(decisions: MyWorkDecision[], userId?: string) {
  const [sidebarComments, setSidebarComments] = useState<SidebarDiscussionComment[]>([]);
  const requestRef = useRef(0);

  useEffect(() => {
    requestRef.current += 1;
    const requestId = requestRef.current;

    if (!userId || decisions.length === 0) {
      setSidebarComments([]);
      return;
    }

    const loadDiscussionComments = async () => {
      const decisionIds = decisions.map((d) => d.id);
      const { data: comments } = await supabase
        .from("task_decision_comments")
        .select("id, decision_id, user_id, content, created_at")
        .in("decision_id", decisionIds)
        .order("created_at", { ascending: false })
        .limit(40);

      if (requestRef.current !== requestId) return;

      if (!comments || comments.length === 0) {
        setSidebarComments([]);
        return;
      }

      const userIds = [...new Set(comments.map((c: Record<string, any>) => c.user_id))];
      const { data: profiles } = await supabase
        .from("profiles")
        .select("user_id, display_name, badge_color, avatar_url")
        .in("user_id", userIds);

      if (requestRef.current !== requestId) return;

      type ProfileLite = { user_id: string; display_name: string | null; badge_color: string | null; avatar_url: string | null };
      const profileMap = new Map<string, ProfileLite>((profiles as ProfileLite[] | null)?.map((p) => [p.user_id, p]) || []);
      const decisionTitleMap = new Map(decisions.map((d) => [d.id, d.title]));

      const recentComments: SidebarDiscussionComment[] = comments.map((c: Record<string, any>) => {
        const profile = profileMap.get(c.user_id);
        const isMention = c.content?.includes(`data-mention-user-id="${userId}"`) || false;
        return {
          id: c.id,
          decisionId: c.decision_id,
          decisionTitle: decisionTitleMap.get(c.decision_id) || "Entscheidung",
          authorName: profile?.display_name || null,
          authorBadgeColor: profile?.badge_color || null,
          authorAvatarUrl: profile?.avatar_url || null,
          content: c.content,
          createdAt: c.created_at,
          isMention,
        };
      });

      setSidebarComments(recentComments);
    };

    void loadDiscussionComments();
  }, [decisions, userId]);

  return useMemo(() => {
    const openQuestions: SidebarOpenQuestion[] = [];
    const newComments: SidebarNewComment[] = [];
    const pendingDirectReplies: SidebarNewComment[] = [];

    decisions.forEach((decision) => {
      if (decision.status === "archived") return;

      decision.participants?.forEach((participant) => {
        const rootResponses = participant.responses.filter((response) => !response.parent_response_id);
        const latest = rootResponses[0];
        if (!latest) return;

        const latestFollowup = participant.responses
          .filter((response) => response.parent_response_id === latest.id)
          .sort((a, b) => new Date(b.updated_at || b.created_at).getTime() - new Date(a.updated_at || a.created_at).getTime())[0];

        if (decision.isCreator && latest.response_type === "question" && !latest.creator_response) {
          openQuestions.push({
            id: latest.id,
            decisionId: decision.id,
            decisionTitle: decision.title,
            tenantId: decision.tenant_id,
            participantName: participant.profile?.display_name || null,
            participantBadgeColor: participant.profile?.badge_color || null,
            participantAvatarUrl: participant.profile?.avatar_url || null,
            comment: latest.comment,
            createdAt: latest.created_at,
          });
        }

        if (decision.isCreator && latest.comment && latest.response_type !== "question" && !latest.creator_response) {
          const sevenDaysAgo = new Date();
          sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
          if (new Date(latest.created_at) > sevenDaysAgo) {
            newComments.push({
              id: latest.id,
              decisionId: decision.id,
              decisionTitle: decision.title,
              tenantId: decision.tenant_id,
              participantName: participant.profile?.display_name || null,
              participantBadgeColor: participant.profile?.badge_color || null,
              participantAvatarUrl: participant.profile?.avatar_url || null,
              responseType: latest.response_type,
              comment: latest.comment,
              createdAt: latest.created_at,
            });
          }
        }

        const hasDirectReplyFromCreator = Boolean(latest.creator_response);
        const participantHasFollowedUp = participant.responses.some(
          (response) =>
            response.parent_response_id === latest.id &&
            new Date(response.created_at).getTime() > new Date(latest.updated_at || latest.created_at).getTime(),
        );

        if (
          participant.user_id === userId &&
          !decision.isCreator &&
          hasDirectReplyFromCreator &&
          !participantHasFollowedUp
        ) {
          pendingDirectReplies.push({
            id: latest.id,
            decisionId: decision.id,
            decisionTitle: decision.title,
            tenantId: decision.tenant_id,
            participantName: decision.creator?.display_name || null,
            participantBadgeColor: decision.creator?.badge_color || null,
            participantAvatarUrl: decision.creator?.avatar_url || null,
            responseType: latest.response_type,
            comment: latest.creator_response,
            createdAt: latest.updated_at || latest.created_at,
            participantFollowupId: latestFollowup?.id || null,
          });
        }
      });
    });

    const responseActivities = decisions
      .filter((decision) => decision.status !== "archived")
      .flatMap((decision) =>
        (decision.participants || []).flatMap((participant) =>
          participant.responses.map((response) => ({
            id: `response-${response.id}`,
            targetId: response.id,
            decisionId: decision.id,
            decisionTitle: decision.title,
            type: "response" as const,
            actorName: participant.profile?.display_name || null,
            actorBadgeColor: participant.profile?.badge_color || null,
            actorAvatarUrl: participant.profile?.avatar_url || null,
            content: response.comment,
            createdAt: response.created_at,
          })),
        ),
      );

    const commentActivities = sidebarComments.map((comment) => ({
      id: `comment-${comment.id}`,
      targetId: comment.id,
      decisionId: comment.decisionId,
      decisionTitle: comment.decisionTitle,
      type: "comment" as const,
      actorName: comment.authorName,
      actorBadgeColor: comment.authorBadgeColor,
      actorAvatarUrl: comment.authorAvatarUrl,
      content: comment.content,
      createdAt: comment.createdAt,
    }));

    const decisionActivities = decisions
      .filter((decision) => decision.status !== "archived")
      .map((decision) => ({
        id: `decision-${decision.id}`,
        targetId: decision.id,
        decisionId: decision.id,
        decisionTitle: decision.title,
        type: "decision" as const,
        actorName: decision.creator?.display_name || null,
        actorBadgeColor: decision.creator?.badge_color || null,
        actorAvatarUrl: decision.creator?.avatar_url || null,
        content: decision.description,
        createdAt: decision.created_at,
      }));

    const recentActivities = [...responseActivities, ...commentActivities, ...decisionActivities]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    return { openQuestions, newComments, pendingDirectReplies, discussionComments: sidebarComments, recentActivities };
  }, [decisions, sidebarComments, userId]);
}
