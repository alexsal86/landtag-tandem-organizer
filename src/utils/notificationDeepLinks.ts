import { annotationDocumentPath } from "@/features/annotations/mentions";
import { lawTextPath } from "@/features/knowledge/laws/reader";
import { lawDetailPath } from "@/features/knowledge/laws/logic";
import { buildAdminHref, buildCaseItemHref, buildQuickNoteHref, buildSearchHref } from "@/lib/appTargets";
import { knowledgeQuestionPath } from '@/features/knowledge/logic';
import { deputyActionTarget } from '@/features/decisions/deputyActionTargets';
import type { Notification, NotificationData } from '@/hooks/useNotifications';
import { isLetterNotificationType } from '@/utils/letterNotificationTypes';

const getNotificationDataId = (
  data: NotificationData,
  ...keys: Array<keyof NotificationData>
): string | null => {
  for (const key of keys) {
    const value = data[key];
    if (typeof value === 'string' && value.trim() !== '') {
      return value;
    }
  }

  return null;
};

const buildHighlightPath = (basePath: string, id: string | null): string => {
  return id ? `${basePath}${basePath.includes('?') ? '&' : '?'}highlight=${id}` : basePath;
};

const firstAffectedNormKey = (value: unknown): string | null => {
  if (!Array.isArray(value)) return null;
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') continue;
    const key = (entry as Record<string, unknown>).canonical_key;
    if (typeof key === 'string' && key.trim() !== '') return key;
  }
  return null;
};

/**
 * Build a granular deep-link path based on notification type and data.
 * Shared between NotificationCenter (popover) and NotificationsPage.
 */
export const buildDeepLinkPath = (notification: Notification): string => {
  const data: NotificationData = notification.data ?? {};
  const typeName = notification.notification_types?.name ?? data.type ?? '';

  if (isLetterNotificationType(typeName)) {
    return data.letter_id ? `/letters/${data.letter_id}` : '/documents?tab=letters';
  }

  switch (typeName) {
    case 'task_created':
    case 'task_assigned':
    case 'task_updated':
    case 'task_due':
    case 'task_due_soon':
    case 'task_completed':
      return buildHighlightPath('/tasks', getNotificationDataId(data, 'task_id', 'taskId'));

    case 'task_decision_request':
    case 'task_decision_completed':
    case 'task_decision_comment_received':
    case 'task_decision_creator_response':
    case 'task_decision_comment_reaction_received':
    case 'task_decision_comment_reply':
    case 'task_decision_digest':
    case 'task_decision_deadline_changed':
    case 'task_decision_deadline_reminder':
    case 'task_decision_daily_digest':
    case 'task_decision_withdrawn':
    case 'task_decision_trigger_alert': {
      let path = buildHighlightPath('/decisions', getNotificationDataId(data, 'decision_id'));
      const commentId = getNotificationDataId(data, 'comment_id', 'parent_comment_id');
      const responseId = getNotificationDataId(data, 'response_id');
      if (commentId) path += `${path.includes('?') ? '&' : '?'}comment=${encodeURIComponent(commentId)}`;
      if (responseId) path += `${path.includes('?') ? '&' : '?'}response=${encodeURIComponent(responseId)}`;
      if (!commentId && !responseId
        && (typeName === 'task_decision_request' || typeName === 'task_decision_digest')) {
        path += `${path.includes('?') ? '&' : '?'}respond=1`;
      }
      return path;
    }

    case 'fraktion_exchange_received': {
      const packageId = getNotificationDataId(data, 'exchange_package_id');
      return packageId ? `/exchange?package=${encodeURIComponent(packageId)}` : '/exchange';
    }

    case 'appointment_created':
    case 'appointment_updated':
      return buildHighlightPath('/calendar', getNotificationDataId(data, 'appointment_id', 'appointmentId'));

    case 'appointment_reminder': {
      // Der Kalender öffnet mit ?highlight=<id> genau diesen Termin samt
      // Detail-Sidebar; ohne ID bleibt es beim Sprung auf den Tag.
      const appointmentId = getNotificationDataId(data, 'appointment_id', 'appointmentId');
      if (appointmentId) return buildHighlightPath('/calendar', appointmentId);

      const startTime = data.start_time;
      if (startTime) {
        const dateStr = new Date(startTime).toISOString().split('T')[0];
        return `/calendar?date=${dateStr}`;
      }
      return '/calendar';
    }

    case 'message_received':
      return buildHighlightPath('/messages', getNotificationDataId(data, 'message_id'));

    case 'letter_review_requested':
    case 'letter_approval_requested':
    case 'letter_approved':
    case 'letter_rejected':
      // Diese Bestandstypen laufen nicht über `isLetterNotificationType`;
      // sie gehören trotzdem in die Briefliste des Antrags.
      return buildHighlightPath('/documents?tab=letters', getNotificationDataId(data, 'letter_id'));

    case 'document_created':
      return buildHighlightPath('/documents?tab=letters', getNotificationDataId(data, 'document_id'));
    case 'document_mention': {
      if (data.document_type === 'annotation') {
        const id = getNotificationDataId(data, 'document_id');
        return annotationDocumentPath(id, getNotificationDataId(data, "annotation_id"));
      }
      const documentId = getNotificationDataId(data, 'documentId', 'document_id');
      return data.document_type === 'press'
        ? buildHighlightPath('/documents?tab=press', documentId)
        : buildHighlightPath('/documents?tab=letters', documentId);
    }
    case 'knowledge_qa_comment':
    case 'knowledge_qa_assigned':
    case 'knowledge_qa_answered':
    case 'knowledge_qa_due':
    case 'knowledge_qa_review_requested':
      return knowledgeQuestionPath(data.question_id);
    case 'knowledge_document_created':
      return buildHighlightPath('/knowledge', getNotificationDataId(data, 'document_id'));

    case 'meeting_created':
    case 'meeting_archived':
    case 'meeting_invitation':
      return buildHighlightPath('/meetings', getNotificationDataId(data, 'meeting_id'));

    case 'employee_meeting':
    case 'employee_protocol_requested':
    case 'employee_protocol_response':
    case 'employee_preparation_ready':
    case 'employee_meeting_overdue':
    case 'employee_meeting_due_soon':
    case 'employee_meeting_due':
    case 'employee_meeting_reminder':
    case 'employee_meeting_request_overdue':
    case 'employee_meeting_requested':
    case 'employee_meeting_request_declined':
    case 'employee_meeting_action_item_overdue':
    case 'employee_meeting_scheduled':
      return data.meeting_id ? `/employee-meeting/${data.meeting_id}` : '/employee';

    case 'note_follow_up':
    case 'quick_note_shared':
      return buildQuickNoteHref(getNotificationDataId(data, 'noteId'));

    case 'case_file_assigned':
    case 'case_file_status_changed': {
      const caseFileId = getNotificationDataId(data, 'caseFileId', 'case_file_id');
      return caseFileId ? buildSearchHref('caseFile', { id: caseFileId }) : '/mywork?tab=cases';
    }

    case 'case_item_assigned':
    case 'case_item_status_changed':
    case 'case_item_comment': {
      const caseItemId = getNotificationDataId(data, 'case_item_id', 'caseItemId');
      return caseItemId ? buildCaseItemHref(caseItemId) : '/mywork?tab=cases';
    }

    case 'time_tracking':
      return '/time';

    case 'team_news':
      return '/mywork?tab=dashboard';

    case 'case_interaction_mention': {
      // Erwähnungen aus einer Vorgangs-Interaktion öffnen den Vorgang; nur ohne Vorgang
      // bleibt der Sprung in die Fallakte.
      const caseItemId = getNotificationDataId(data, 'caseItemId', 'case_item_id');
      if (caseItemId) return buildCaseItemHref(caseItemId);

      const caseFileId = getNotificationDataId(data, 'caseFileId', 'case_file_id');
      return caseFileId ? buildSearchHref('caseFile', { id: caseFileId }) : '/mywork?tab=cases';
    }

    case 'topic_mention':
      return buildQuickNoteHref(getNotificationDataId(data, 'note_id', 'noteId'));

    case 'legal_watch_update': {
      // Beobachtete Akte oder beobachtetes Thema: Eine Veröffentlichung führt
      // auf den Fassungsvergleich mit der vorherigen Fassung und optional auf
      // die erste betroffene Norm. Ein Rückzug führt nur auf die Akte, weil es
      // die Fassung nicht mehr öffentlich gibt.
      const lawId = getNotificationDataId(data, 'legal_act_id', 'legalActId');
      if (!lawId) return '/wissen?ansicht=gesetze';
      const publishedVersion = data.watch_event === 'published'
        ? getNotificationDataId(data, 'legal_act_version_id')
        : null;
      const previousVersion = data.watch_event === 'published'
        ? getNotificationDataId(data, 'previous_version_id', 'previousVersionId')
        : null;
      if (!publishedVersion) return lawDetailPath(lawId);
      return lawTextPath(
        lawId,
        {
          versionId: publishedVersion,
          normKey: firstAffectedNormKey(data.affected_norms),
        },
        { comparisonVersionId: previousVersion },
      );
    }

    case 'law_note_mention': {
      // Erwähnungen in gemeinsamen Norm-Notizen öffnen den Gesetzestext in der
      // Fassung, in der der Vermerk entstanden ist. Die Notiz selbst bleibt
      // Teil der internen Notizen dieser Norm.
      const lawId = getNotificationDataId(data, 'law_id', 'legal_act_id');
      if (!lawId) return '/wissen?tab=gesetze';
      return lawTextPath(lawId, {
        versionId: getNotificationDataId(data, 'version_id'),
        normKey: null,
      });
    }

    case 'appointment_feedback': {
      if (data.office_debrief_question === true) return '/mywork?tab=dashboard';
      const targetType = data.feedback_context?.target?.type ?? null;
      const targetId = data.feedback_context?.target?.id ?? null;
      const feedbackId = data.feedback_id ?? data.feedback_context?.source?.id ?? null;

      if (targetType === 'task' && targetId) {
        return `/tasks?highlight=${targetId}&feedback_id=${feedbackId ?? ''}`;
      }
      if (targetType === 'calendar' && targetId) {
        return `/calendar?highlight=${targetId}&source=notification-feedback`;
      }
      return buildHighlightPath('/mywork?tab=feedbackfeed', feedbackId);
    }

    case 'poll_auto_cancelled':
    case 'poll_auto_completed':
    case 'poll_restored':
    case 'poll_invitation':
    case 'poll_response':
    case 'poll_follow_up':
      return buildHighlightPath('/calendar', getNotificationDataId(data, 'poll_id'));

    case 'vacation_request':
    case 'vacation_request_pending':
    case 'sick_leave_request_pending':
    case 'leave_request_approved':
    case 'leave_request_rejected':
    case 'leave_request_cancelled':
    case 'leave_request_cancellation_requested':
      // Der Decision-Trigger schreibt `leave_request_id`; ältere Anträge nutzen `request_id`.
      return buildHighlightPath(
        '/time?tab=leave-requests',
        getNotificationDataId(data, 'leave_request_id', 'request_id'),
      );

    case 'planning_collaborator_added':
      return buildHighlightPath('/eventplanning', getNotificationDataId(data, 'planning_id'));

    case 'news_shared_internal':
      return data.article_link ?? data.link ?? '/';

    case 'social_post_reminder':
    case 'social_post_change_requested':
    case 'social_post_approved':
    case 'social_post_approval_reopened':
      return buildHighlightPath('/mywork?tab=redaktion', getNotificationDataId(data, 'content_item_id'));

    case 'deputy_dashboard_nudge': {
      // Erinnerung an eine Handlung beim Abgeordneten: direkt zum Vorgang.
      const kind = typeof data.item_kind === 'string' ? data.item_kind : '';
      const itemId = getNotificationDataId(data, 'item_id');
      return kind && itemId ? deputyActionTarget(kind, itemId) : '/mywork?tab=dashboard';
    }

    case 'team_announcement_created':
      return '/mywork?tab=dashboard';
    case 'automation_run_failed':
      return buildAdminHref("automation", "rules");
    case 'task_shared':
      return buildHighlightPath('/tasks', getNotificationDataId(data, 'taskId', 'task_id'));
    case 'budget_exceeded':
    case 'system_update':
      // Bewusst die Startseite: Meldung ohne eigenes Zielobjekt
      // (siehe START_PAGE_EXCEPTIONS in scripts/check-notification-types.mjs).
      return '/';

    default: {
      const navigationContext = notification.navigation_context ?? notification.data?.navigation_context;
      return navigationContext ? `/${navigationContext}` : '/';
    }
  }
};
