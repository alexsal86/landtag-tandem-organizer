import { describe, it, expect } from 'vitest';
import { buildDeepLinkPath } from '@/utils/notificationDeepLinks';
import type { Notification } from '@/hooks/useNotifications';

const makeNotification = (overrides: Partial<Notification>): Notification =>
  ({
    id: 'n1',
    title: 't',
    message: 'm',
    is_read: false,
    priority: 'medium',
    created_at: '2026-01-01T00:00:00Z',
    data: {},
    notification_types: { name: 'task_created', label: 'Task' },
    ...overrides,
  }) as Notification;

describe('buildDeepLinkPath', () => {
  it('verlinkt Briefe per ID', () => {
    const path = buildDeepLinkPath(
      makeNotification({
        notification_types: { name: 'letter_sent', label: 'Brief' },
        data: { letter_id: 'abc' },
      }),
    );
    expect(path).toBe('/letters/abc');
  });

  it('fällt für Briefe ohne ID auf Dokumente zurück', () => {
    const path = buildDeepLinkPath(
      makeNotification({
        notification_types: { name: 'letter_sent', label: 'Brief' },
        data: {},
      }),
    );
    expect(path).toBe('/documents?tab=letters');
  });

  it('fügt highlight-Parameter für Tasks an', () => {
    const path = buildDeepLinkPath(
      makeNotification({ data: { task_id: 'task-9' } }),
    );
    expect(path).toBe('/tasks?highlight=task-9');
  });

  it('verlinkt Decisions', () => {
    const path = buildDeepLinkPath(
      makeNotification({
        notification_types: { name: 'task_decision_request', label: 'Entscheidung' },
        data: { decision_id: 'dec-1' },
      }),
    );
    expect(path).toBe('/decisions?highlight=dec-1&respond=1');
  });

  it('verlinkt serverseitig erzeugte Seed-Typen auf ihr Zielobjekt', () => {
    const seedCases: Array<[string, Record<string, string>, string]> = [
      ['fraktion_exchange_received', { exchange_package_id: 'pkg-7' }, '/exchange?package=pkg-7'],
      ['appointment_created', { appointment_id: 'appt-7' }, '/calendar?highlight=appt-7'],
      ['poll_invitation', { poll_id: 'poll-2' }, '/calendar?highlight=poll-2'],
      ['meeting_invitation', { meeting_id: 'meet-3' }, '/meetings?highlight=meet-3'],
      ['task_decision_completed', { decision_id: 'dec-4' }, '/decisions?highlight=dec-4'],
      ['task_completed', { task_id: 'task-5' }, '/tasks?highlight=task-5'],
      ['vacation_request', { request_id: 'leave-6' }, '/time?tab=leave-requests&highlight=leave-6'],
      ['case_file_status_changed', { case_file_id: 'file-8' }, expect.stringContaining('file-8')],
      ['letter_approved', { letter_id: 'letter-9' }, '/documents?tab=letters&highlight=letter-9'],
    ];

    for (const [name, data, expected] of seedCases) {
      const path = buildDeepLinkPath(
        makeNotification({ notification_types: { name, label: name }, data }),
      );
      expect(path, name).not.toBe('/');
      if (typeof expected === 'string') expect(path, name).toBe(expected);
      else expect(path, name).toEqual(expected);
    }
  });

  it('lässt die bewussten Startseiten-Ausnahmen auf der Startseite', () => {
    for (const name of ['system_update', 'budget_exceeded']) {
      expect(buildDeepLinkPath(
        makeNotification({ notification_types: { name, label: name }, data: {} }),
      ), name).toBe('/');
    }
  });

  it('öffnet Termin-Reminder direkt im Kalender', () => {
    const path = buildDeepLinkPath(
      makeNotification({
        notification_types: { name: 'appointment_reminder', label: 'Termin' },
        data: { appointment_id: 'appt-1', start_time: '2026-05-10T09:00:00Z' },
      }),
    );
    expect(path).toBe('/calendar?highlight=appt-1');
  });

  it('navigiert Termin-Reminder ohne Termin-ID zu Datum', () => {
    const path = buildDeepLinkPath(
      makeNotification({
        notification_types: { name: 'appointment_reminder', label: 'Termin' },
        data: { start_time: '2026-05-10T09:00:00Z' },
      }),
    );
    expect(path).toBe('/calendar?date=2026-05-10');
  });

  it.each(['leave_request_cancelled', 'leave_request_cancellation_requested'])(
    'öffnet den Urlaubsantrag aus %s',
    (name) => {
      const path = buildDeepLinkPath(
        makeNotification({
          notification_types: { name, label: name },
          data: { leave_request_id: 'leave-9' },
        }),
      );
      expect(path).toBe('/time?tab=leave-requests&highlight=leave-9');
    },
  );

  it('nutzt request_id als Rückfall für ältere Urlaubs-Meldungen', () => {
    const path = buildDeepLinkPath(
      makeNotification({
        notification_types: { name: 'leave_request_rejected', label: 'Abwesenheit abgelehnt' },
        data: { request_id: 'legacy-1' },
      }),
    );
    expect(path).toBe('/time?tab=leave-requests&highlight=legacy-1');
  });

  it('öffnet ohne Antrags-ID den Urlaubs-Tab', () => {
    const path = buildDeepLinkPath(
      makeNotification({
        notification_types: { name: 'leave_request_cancelled', label: 'Abwesenheit storniert' },
        data: {},
      }),
    );
    expect(path).toBe('/time?tab=leave-requests');
  });

  it('liefert Default / wenn nichts passt', () => {
    const path = buildDeepLinkPath(
      makeNotification({
        notification_types: { name: 'unknown', label: 'x' },
        data: {},
      }),
    );
    expect(path).toBe('/');
  });

  it('routet appointment_feedback mit task target', () => {
    const path = buildDeepLinkPath(
      makeNotification({
        notification_types: { name: 'appointment_feedback', label: 'Feedback' },
        data: {
          feedback_context: { target: { type: 'task', id: 't1' }, source: { id: 'fb1' } },
        },
      }),
    );
    expect(path).toBe('/tasks?highlight=t1&feedback_id=fb1');
  });
});

it.each(['knowledge_qa_assigned','knowledge_qa_answered','knowledge_qa_due','knowledge_qa_review_requested'])('opens the question from %s', name => {
  expect(buildDeepLinkPath(makeNotification({ notification_types: { name, label: name }, data: { question_id: 'question-id' } }))).toBe('/wissen?frage=question-id');
});

it.each(['social_post_reminder', 'social_post_change_requested', 'social_post_approved', 'social_post_approval_reopened'])(
  'hebt den Beitrag aus der Benachrichtigung %s hervor',
  name => {
    expect(
      buildDeepLinkPath(
        makeNotification({ notification_types: { name, label: name }, data: { content_item_id: 'item-7' } }),
      ),
    ).toBe('/mywork?tab=redaktion&highlight=item-7');
  },
);

it('verlinkt eine Beobachtungsmeldung auf betroffene Norm und Fassungsvergleich', () => {
  const path = buildDeepLinkPath(
    makeNotification({
      notification_types: { name: 'legal_watch_update', label: 'Rechtsbestand' },
      data: {
        legal_act_id: 'law-1',
        legal_act_version_id: '11111111-1111-4111-8111-111111111111',
        previous_version_id: '22222222-2222-4222-8222-222222222222',
        watch_event: 'published',
        affected_norms: [
          {
            provision_id: 'province-1',
            canonical_key: 'de-bw/test/paragraph-1',
            label: '§ 1',
            change: 'changed',
          },
        ],
      },
    }),
  );
  const url = new URL(path, 'https://example.test');
  expect(url.pathname).toBe('/wissen/gesetze/law-1');
  expect(url.searchParams.get('reiter')).toBe('gesetzestext');
  expect(url.searchParams.get('fassung')).toBe('11111111-1111-4111-8111-111111111111');
  expect(url.searchParams.get('norm')).toBe('de-bw/test/paragraph-1');
  expect(url.searchParams.get('vergleich')).toBe('22222222-2222-4222-8222-222222222222');
});

it('öffnet ohne betroffene Norm den Vergleich beider Fassungen', () => {
  const path = buildDeepLinkPath(
    makeNotification({
      notification_types: { name: 'legal_watch_update', label: 'Rechtsbestand' },
      data: {
        legal_act_id: 'law-1',
        legal_act_version_id: '11111111-1111-4111-8111-111111111111',
        previous_version_id: '22222222-2222-4222-8222-222222222222',
        watch_event: 'published',
        affected_norms: [],
      },
    }),
  );
  const url = new URL(path, 'https://example.test');
  expect(url.searchParams.get('norm')).toBeNull();
  expect(url.searchParams.get('vergleich')).toBe('22222222-2222-4222-8222-222222222222');
});
