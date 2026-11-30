import { supabase } from '@/integrations/supabase/client';
import { debugConsole } from '@/utils/debugConsole';
import type { Database } from '@/integrations/supabase/types';
import { serializeLegacyTaskAssignees } from '@/lib/taskAssignees';
import { LETTER_SEND_TASK_SOURCE } from '@/features/publishing/todaySteps';

type DecisionInsert = Database['public']['Tables']['task_decisions']['Insert'];
type DecisionParticipantInsert = Database['public']['Tables']['task_decision_participants']['Insert'];
type TaskInsert = Database['public']['Tables']['tasks']['Insert'];

type LetterApprovalResponseOption = {
  label: string;
  value: 'approve' | 'reject';
};

const LETTER_APPROVAL_OPTIONS: LetterApprovalResponseOption[] = [
  { label: 'Freigeben', value: 'approve' },
  { label: 'Zurückweisen', value: 'reject' },
];

const LETTER_TASK_STATUS = 'todo';
const LETTER_TASK_CATEGORY = 'personal';
const VALID_TASK_STATUSES = new Set(['todo', 'in_progress', 'completed']);
const VALID_TASK_PRIORITIES = new Set(['low', 'medium', 'high']);
const VALID_TASK_CATEGORIES = new Set(['personal', 'meeting', 'call_follow_up', 'call_followup']);

const isNonEmptyString = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

function assertValidLetterTaskPayload(taskPayload: TaskInsert): void {
  if (!isNonEmptyString(taskPayload.title)) {
    throw new Error('Letter workflow task payload requires a title.');
  }

  if (!isNonEmptyString(taskPayload.user_id)) {
    throw new Error('Letter workflow task payload requires a creator user_id.');
  }

  if (!isNonEmptyString(taskPayload.tenant_id)) {
    throw new Error('Letter workflow task payload requires a tenant_id.');
  }

  if (!VALID_TASK_STATUSES.has(taskPayload.status ?? '')) {
    throw new Error(`Invalid task status for letter workflow: ${taskPayload.status ?? 'undefined'}`);
  }

  if (!VALID_TASK_PRIORITIES.has(taskPayload.priority ?? '')) {
    throw new Error(`Invalid task priority for letter workflow: ${taskPayload.priority ?? 'undefined'}`);
  }

  if (!VALID_TASK_CATEGORIES.has(taskPayload.category ?? '')) {
    throw new Error(`Invalid task category for letter workflow: ${taskPayload.category ?? 'undefined'}`);
  }
}

export function buildLetterSendTaskPayload(
  letterTitle: string,
  assignedToUserId: string,
  createdByUserId: string,
  tenantId: string,
  letterId: string,
): TaskInsert {
  const taskPayload = {
    title: `Brief versenden: ${letterTitle}`,
    description: `Der Brief "${letterTitle}" wurde freigegeben und kann jetzt versendet werden.`,
    status: LETTER_TASK_STATUS,
    priority: 'medium',
    category: LETTER_TASK_CATEGORY,
    assigned_to: serializeLegacyTaskAssignees([assignedToUserId]) ?? assignedToUserId,
    user_id: createdByUserId,
    tenant_id: tenantId,
    source_type: LETTER_SEND_TASK_SOURCE,
    source_id: letterId,
  } satisfies TaskInsert;

  assertValidLetterTaskPayload(taskPayload);

  return taskPayload;
}

export function buildLetterRevisionTaskPayload(
  letterTitle: string,
  revisionComment: string,
  creatorUserId: string,
  reviewerUserId: string,
  tenantId: string,
): TaskInsert {
  const assignedTo = serializeLegacyTaskAssignees(
    creatorUserId === reviewerUserId
      ? [creatorUserId]
      : [creatorUserId, reviewerUserId],
  );

  const taskPayload = {
    title: `Brief überarbeiten: ${letterTitle}`,
    description: revisionComment
      ? `Begründung der Zurückweisung:\n\n${revisionComment}`
      : `Der Brief "${letterTitle}" wurde zur Überarbeitung zurückgewiesen.`,
    status: LETTER_TASK_STATUS,
    priority: 'high',
    category: LETTER_TASK_CATEGORY,
    assigned_to: assignedTo,
    user_id: reviewerUserId,
    tenant_id: tenantId,
  } satisfies TaskInsert;

  assertValidLetterTaskPayload(taskPayload);

  return taskPayload;
}

/**
 * Wählt die prüfende Person für eine neue Brief-Freigabe. Ist die vorgesehene
 * Person nachweislich abwesend, übernimmt die hinterlegte Vertretung oder die
 * Büroleitung; ohne Abwesenheit oder ohne Zuordnung bleibt es bei der Auswahl.
 * Die Auskunft kommt aus `letter_cover_assignments`, weil Abwesenheiten per RLS
 * nicht fremdlesbar sind. Ein Fehler der Auskunft verhindert die Freigabe nicht.
 */
export async function resolveLetterApprovalReviewer(
  tenantId: string,
  reviewerUserId: string,
): Promise<string> {
  try {
    const call = (supabase.rpc as unknown as (
      fn: string,
      args?: Record<string, unknown>,
    ) => Promise<{ data: unknown; error: { message?: string } | null }>).bind(supabase);
    const { data, error } = await call("letter_cover_assignments", {
      _tenant_id: tenantId,
      _dispatch_user_ids: [],
      _approval_user_ids: [reviewerUserId],
    });
    if (error) {
      debugConsole.error("Error resolving letter approval cover:", error);
      return reviewerUserId;
    }
    const rows = (data ?? []) as Array<{
      responsible_user_id: string;
      responsibility: string;
      stand_in_user_ids: string[] | null;
    }>;
    const cover = rows.find(row => row.responsibility === "approval"
      && row.responsible_user_id === reviewerUserId);
    return cover?.stand_in_user_ids?.[0] ?? reviewerUserId;
  } catch (error) {
    debugConsole.error("Error resolving letter approval cover:", error);
    return reviewerUserId;
  }
}

export async function createLetterApprovalDecision(
  letterId: string,
  letterTitle: string,
  createdByUserId: string,
  reviewerUserId: string,
  tenantId: string,
  letterContent?: {
    contentHtml?: string;
    salutation?: string;
    closingFormula?: string;
    closingName?: string;
    subject?: string;
  },
): Promise<string | null> {
  try {
    // Build a rich description with the full letter text
    const descriptionParts: string[] = [];
    descriptionParts.push(`Bitte prüfen und freigeben Sie den Brief "${letterTitle}".`);
    descriptionParts.push('');

    if (letterContent?.subject) {
      descriptionParts.push(`**Betreff:** ${letterContent.subject}`);
      descriptionParts.push('');
    }

    if (letterContent?.salutation) {
      descriptionParts.push(letterContent.salutation);
      descriptionParts.push('');
    }

    if (letterContent?.contentHtml) {
      descriptionParts.push(letterContent.contentHtml);
      descriptionParts.push('');
    }

    if (letterContent?.closingFormula) {
      descriptionParts.push(letterContent.closingFormula);
    }
    if (letterContent?.closingName) {
      descriptionParts.push(letterContent.closingName);
    }

    // Embed letter_id as a marker for auto-processing
    descriptionParts.push('');
    descriptionParts.push(`letter_approval_letter_id:${letterId}`);

    const decisionPayload = {
      created_by: createdByUserId,
      title: `Brief freigeben: ${letterTitle}`,
      description: descriptionParts.join('\n'),
      status: 'open',
      tenant_id: tenantId,
      response_options: LETTER_APPROVAL_OPTIONS,
      visible_to_all: false,
      // Stabile Zuordnung; der Marker in der Beschreibung bleibt nur für Altbestand.
      letter_id: letterId,
    } as DecisionInsert;

    const { data: decision, error: decisionError } = await supabase
      .from('task_decisions')
      .insert([decisionPayload])
      .select('id')
      .single();

    if (decisionError) {
      debugConsole.error('Error creating approval decision:', decisionError);
      return null;
    }

    if (decision?.id) {
      const effectiveReviewerId = await resolveLetterApprovalReviewer(tenantId, reviewerUserId);
      const participantPayload: DecisionParticipantInsert = {
        decision_id: decision.id,
        user_id: effectiveReviewerId,
      };

      const { error: participantError } = await supabase
        .from('task_decision_participants')
        .insert([participantPayload]);

      if (participantError) {
        debugConsole.error('Error adding decision participant:', participantError);
      }
    }

    return decision?.id ?? null;
  } catch (error: unknown) {
    debugConsole.error('Error in createLetterApprovalDecision:', error);
    return null;
  }
}

export async function createLetterSendTask(
  letterTitle: string,
  assignedToUserId: string,
  createdByUserId: string,
  tenantId: string,
  letterId: string,
): Promise<void> {
  try {
    const taskPayload = buildLetterSendTaskPayload(
      letterTitle,
      assignedToUserId,
      createdByUserId,
      tenantId,
      letterId,
    );

    await supabase.from('tasks').insert([taskPayload]);
  } catch (error: unknown) {
    debugConsole.error('Error creating send task:', error);
  }
}

export async function createLetterRevisionTask(
  letterTitle: string,
  revisionComment: string,
  creatorUserId: string,
  reviewerUserId: string,
  tenantId: string,
): Promise<void> {
  try {
    const taskPayload = buildLetterRevisionTaskPayload(
      letterTitle,
      revisionComment,
      creatorUserId,
      reviewerUserId,
      tenantId,
    );

    await supabase.from('tasks').insert([taskPayload]);
  } catch (error: unknown) {
    debugConsole.error('Error creating revision task:', error);
  }
}
