import { beforeEach, describe, expect, it, vi } from 'vitest';

// vi.mock wird an den Dateianfang gezogen; die Factory darf deshalb nur auf
// vi.hoisted() zugreifen, sonst laufen die Mocks in die Temporal Dead Zone.
const { insertMock, fromMock, rpcMock, debugErrorMock } = vi.hoisted(() => {
  const insert = vi.fn();
  return {
    insertMock: insert,
    fromMock: vi.fn(() => ({ insert })),
    rpcMock: vi.fn(),
    debugErrorMock: vi.fn(),
  };
});

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: fromMock,
    rpc: rpcMock,
  },
}));

vi.mock('@/utils/debugConsole', () => ({
  debugConsole: {
    error: debugErrorMock,
  },
}));

import {
  buildLetterRevisionTaskPayload,
  buildLetterSendTaskPayload,
  createLetterApprovalDecision,
  createLetterRevisionTask,
  createLetterSendTask,
  resolveLetterApprovalReviewer,
} from '@/utils/letterWorkflowActions';

const DB_ALLOWED_STATUSES = new Set(['todo', 'in_progress', 'completed']);
const DB_ALLOWED_PRIORITIES = new Set(['low', 'medium', 'high']);
const ALLOWED_FRONTEND_OR_TENANT_CATEGORIES = new Set(['personal', 'meeting', 'call_follow_up', 'call_followup']);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function expectTaskPayloadToMatchDbConstraints(payload: {
  title?: string;
  status?: string;
  priority?: string;
  category?: string;
  user_id?: string;
  tenant_id?: string;
  assigned_to?: string | null;
}) {
  expect(payload.title?.trim()).toBeTruthy();
  expect(DB_ALLOWED_STATUSES.has(payload.status ?? '')).toBe(true);
  expect(DB_ALLOWED_PRIORITIES.has(payload.priority ?? '')).toBe(true);
  expect(ALLOWED_FRONTEND_OR_TENANT_CATEGORIES.has(payload.category ?? '')).toBe(true);
  expect(payload.user_id).toMatch(UUID_RE);
  expect(payload.tenant_id).toMatch(UUID_RE);

  if (payload.assigned_to == null) {
    return;
  }

  const assigneeIds = payload.assigned_to.replace(/[{}]/g, '').split(',').filter(Boolean);
  expect(assigneeIds.length).toBeGreaterThan(0);
  assigneeIds.forEach((assigneeId) => {
    expect(assigneeId).toMatch(UUID_RE);
  });
}

describe('letterWorkflowActions task payloads', () => {
  const creatorUserId = '11111111-1111-4111-8111-111111111111';
  const reviewerUserId = '22222222-2222-4222-8222-222222222222';
  const tenantId = '33333333-3333-4333-8333-333333333333';
  const letterId = '44444444-4444-4444-8444-444444444444';

  const deputyUserId = '55555555-5555-4555-8555-555555555555';

  beforeEach(() => {
    vi.clearAllMocks();
    fromMock.mockImplementation(() => ({ insert: insertMock }));
    insertMock.mockResolvedValue({ data: null, error: null });
    rpcMock.mockResolvedValue({ data: [], error: null });
  });

  it('builds a send-task payload with the current task status and an allowed category', () => {
    const payload = buildLetterSendTaskPayload(
      'Haushaltsbrief',
      reviewerUserId,
      creatorUserId,
      tenantId,
      letterId,
    );

    expect(payload.status).toBe('todo');
    expect(payload.category).toBe('personal');
    expect(payload.assigned_to).toBe(reviewerUserId);
    expect(payload.source_type).toBe('letter_send');
    expect(payload.source_id).toBe(letterId);
    expectTaskPayloadToMatchDbConstraints(payload);
  });

  it('builds a revision-task payload with serialized multi-assignees that still matches task constraints', () => {
    const payload = buildLetterRevisionTaskPayload(
      'Haushaltsbrief',
      'Bitte Einleitung präzisieren.',
      creatorUserId,
      reviewerUserId,
      tenantId,
    );

    expect(payload.status).toBe('todo');
    expect(payload.category).toBe('personal');
    expect(payload.assigned_to).toBe(`{${creatorUserId},${reviewerUserId}}`);
    expectTaskPayloadToMatchDbConstraints(payload);
  });

  it('uses the stored stand-in for a new approval decision when the reviewer is absent', async () => {
    rpcMock.mockResolvedValue({
      data: [{ responsible_user_id: reviewerUserId, responsibility: 'approval', stand_in_user_ids: [deputyUserId] }],
      error: null,
    });
    const decisionInsert = vi.fn(() => ({
      select: () => ({ single: async () => ({ data: { id: 'decision-1' }, error: null }) }),
    }));
    const participantInsert = vi.fn(async () => ({ error: null }));
    fromMock.mockImplementation((table: string) => ({
      insert: table === 'task_decisions' ? decisionInsert : participantInsert,
    }));

    const decisionId = await createLetterApprovalDecision(
      letterId, 'Haushaltsbrief', creatorUserId, reviewerUserId, tenantId,
    );

    expect(decisionId).toBe('decision-1');
    expect(rpcMock).toHaveBeenCalledWith('letter_cover_assignments', {
      _tenant_id: tenantId,
      _dispatch_user_ids: [],
      _approval_user_ids: [reviewerUserId],
    });
    expect(participantInsert).toHaveBeenCalledWith([{ decision_id: 'decision-1', user_id: deputyUserId }]);
  });

  it('keeps the selected reviewer when no absence is recorded', async () => {
    await expect(resolveLetterApprovalReviewer(tenantId, reviewerUserId)).resolves.toBe(reviewerUserId);
  });

  it('persists send and revision tasks with schema-compliant payloads', async () => {
    await createLetterSendTask('Haushaltsbrief', reviewerUserId, creatorUserId, tenantId, letterId);
    await createLetterRevisionTask('Haushaltsbrief', '', creatorUserId, reviewerUserId, tenantId);

    expect(fromMock).toHaveBeenCalledWith('tasks');
    expect(insertMock).toHaveBeenCalledTimes(2);

    const firstInsertPayload = insertMock.mock.calls[0][0][0];
    const secondInsertPayload = insertMock.mock.calls[1][0][0];

    expectTaskPayloadToMatchDbConstraints(firstInsertPayload);
    expectTaskPayloadToMatchDbConstraints(secondInsertPayload);
    expect(firstInsertPayload.source_type).toBe('letter_send');
    expect(firstInsertPayload.source_id).toBe(letterId);
    expect(debugErrorMock).not.toHaveBeenCalled();
  });
});
