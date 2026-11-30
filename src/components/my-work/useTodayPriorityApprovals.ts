import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { STALE_TIME } from "@/lib/query-cache";
import type { ApprovalDocument } from "@/features/approvals/register";
import { editorialToApprovalDocument } from "@/features/redaktion/todaySteps";
import { publicationToApprovalDocument } from "@/features/publishing/todaySteps";

type TopicRelation = { topic: string | null } | { topic: string | null }[] | null;
type CoverRow = { responsible_user_id: string; responsibility: string; stand_in_user_ids: string[] | null };

const firstTopic = (value: TopicRelation): string | null => {
  if (!value) return null;
  const row = Array.isArray(value) ? value[0] : value;
  return row?.topic ?? null;
};

/** Zustände, in denen ein Dokument auf eine Person wartet: Rückgabe und offene Freigabe. */
export const OPEN_PUBLICATION_STATES: string[] = ["pending_approval", "revision_requested"];
/** Pressemitteilungen und Briefe warten nach der Freigabe auf Veröffentlichung bzw. Versand. */
export const OPEN_PRESS_STATES: string[] = [...OPEN_PUBLICATION_STATES, "approved"];
export const OPEN_LETTER_STATES: string[] = [...OPEN_PUBLICATION_STATES, "approved"];

/**
 * Ein gemeinsamer Loader für das Freigabe-Register: Briefe, Pressemitteilungen und
 * Redaktionsbeiträge werden in Dokumente desselben Typs übersetzt. Die Abfragen bleiben
 * weit; wer zuständig ist, entscheidet `approvalRecommendation`. Abwesenheiten liefert
 * dasselbe RPC wie zuvor, weil sie per RLS nicht fremdlesbar sind.
 */
export function useTodayPriorityApprovals({
  userId,
  profileId,
  tenantId,
  office,
  editorialEnabled,
}: {
  userId?: string | null;
  profileId?: string | null;
  tenantId?: string;
  office: boolean;
  editorialEnabled: boolean;
}) {
  const editorialActive = editorialEnabled && !!profileId;
  const query = useQuery({
    queryKey: [
      "today-priority-approvals",
      userId ?? null,
      profileId ?? null,
      tenantId ?? null,
      office,
      editorialActive,
    ],
    enabled: !!tenantId && (office || editorialActive),
    staleTime: STALE_TIME.LIST_WITH_REALTIME,
    queryFn: async () => {
      const publicationsQuery = office
        ? Promise.all([
          supabase.from("press_releases")
            .select("id, title, status, created_by, published_at")
            .eq("tenant_id", tenantId!)
            .in("status", OPEN_PRESS_STATES)
            .limit(200),
          supabase.from("letters")
            .select("id, title, subject, status, created_by, submitted_to_user, sent_at")
            .eq("tenant_id", tenantId!)
            .in("status", OPEN_LETTER_STATES)
            .limit(200),
        ])
        : Promise.resolve(null);
      const editorialQuery = editorialActive
        ? supabase.from("social_content_items")
          .select("id, workflow_status, approval_state, scheduled_for, published_at, responsible_user_id, created_by, topic_backlog(topic)")
          .eq("tenant_id", tenantId!)
          .is("published_at", null)
          .neq("workflow_status", "published")
          .or(`responsible_user_id.eq.${profileId},and(responsible_user_id.is.null,created_by.eq.${profileId}),approval_state.eq.pending_approval`)
        : Promise.resolve(null);

      const [publications, editorial] = await Promise.all([publicationsQuery, editorialQuery]);
      const pressError = publications?.[0].error ?? null;
      const letterError = publications?.[1].error ?? null;
      let coverError: { message?: string } | null = null;
      const editorialError = editorial?.error ?? null;
      let documents: ApprovalDocument[] = [];

      if (publications) {
        const [press, letters] = publications;
        const creatorIds = [...new Set((letters.data ?? []).map(row => row.created_by).filter(Boolean))];
        const approverIds = [...new Set((letters.data ?? []).map(row => row.submitted_to_user).filter(Boolean))];
        let coverRows: CoverRow[] = [];
        if (creatorIds.length > 0 || approverIds.length > 0) {
          const callCover = (supabase.rpc as unknown as (
            fn: string,
            args?: Record<string, unknown>,
          ) => Promise<{ data: unknown; error: { message?: string } | null }>).bind(supabase);
          const { data: cover, error } = await callCover("letter_cover_assignments", {
            _tenant_id: tenantId!,
            _dispatch_user_ids: creatorIds,
            _approval_user_ids: approverIds,
          });
          coverError = error;
          coverRows = error ? [] : (cover ?? []) as CoverRow[];
        }
        const coverFor = (responsibleId: string | null | undefined, responsibility: "dispatch" | "approval") =>
          responsibleId
            ? coverRows.find(row => row.responsibility === responsibility && row.responsible_user_id === responsibleId)
            : undefined;

        documents = [
          ...(press.data ?? []).map(row => publicationToApprovalDocument({
            id: row.id, kind: "press", title: row.title, status: row.status,
            created_by: row.created_by, published_at: row.published_at,
          })),
          ...(letters.data ?? []).map(row => {
            const dispatchCover = coverFor(row.created_by, "dispatch");
            const approvalCover = coverFor(row.submitted_to_user, "approval");
            return publicationToApprovalDocument({
              id: row.id, kind: "letter", title: row.subject || row.title, status: row.status,
              created_by: row.created_by, submitted_to_user: row.submitted_to_user, sent_at: row.sent_at,
              dispatch_owner_absent: Boolean(dispatchCover),
              dispatch_cover_user_ids: dispatchCover?.stand_in_user_ids ?? undefined,
              approval_owner_absent: Boolean(approvalCover),
              approval_cover_user_ids: approvalCover?.stand_in_user_ids ?? undefined,
            });
          }),
        ];
      }

      if (editorial && !editorialError) {
        documents.push(...(editorial.data ?? []).map(row => editorialToApprovalDocument({
          id: row.id,
          topic: firstTopic(row.topic_backlog as TopicRelation),
          workflow_status: row.workflow_status,
          approval_state: row.approval_state,
          scheduled_for: row.scheduled_for,
          published_at: row.published_at,
          responsible_user_id: row.responsible_user_id,
          created_by: row.created_by,
        })));
      }

      return {
        items: documents,
        publicationsError: Boolean(pressError || letterError || coverError),
        editorialError: Boolean(editorialError),
      };
    },
  });

  return {
    items: query.data?.items ?? [],
    isLoading: query.isLoading,
    publicationsError: Boolean(query.data?.publicationsError) || (office && Boolean(query.error)),
    editorialError: Boolean(query.data?.editorialError) || (editorialActive && Boolean(query.error)),
    error: query.error,
    refetch: () => { void query.refetch(); },
  };
}
