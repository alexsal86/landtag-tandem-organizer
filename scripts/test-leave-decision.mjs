import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '../tests/database/node_modules/@electric-sql/pglite/dist/index.js';

// Prüft die serverseitige Urlaubsentscheidung: Übergänge, decided_by/decided_at,
// Spaltenrechte (kein direkter Status-Schreibzugriff) und genau einen
// Benachrichtigungs-Trigger mit Mandantenfilter.
const migration = await readFile(
  new URL('../supabase/migrations/20261201185000_leave_request_decision_workflow.sql', import.meta.url),
  'utf8',
);

const db = new PGlite();
const q = async (sql, args = []) => (await db.query(sql, args)).rows;
const actAs = async (id) => {
  await db.exec('RESET ROLE');
  await db.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [id]);
};

const tenantA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const tenantB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const requester = '11111111-1111-4111-8111-111111111111';
const deputy = '22222222-2222-4222-8222-222222222222';
const leader = '33333333-3333-4333-8333-333333333333';
const leadership = '44444444-4444-4444-8444-444444444444';
const foreignLeader = '55555555-5555-4555-8555-555555555555';
const outsider = '66666666-6666-4666-8666-666666666666';
const unassigned = '77777777-7777-4777-8777-777777777777';
const orphan = '88888888-8888-4888-8888-888888888888';
const staleAdmin = '99999999-9999-4999-8999-999999999999';

const notificationsFor = async (leaveId) =>
  q(
    `SELECT user_id, type_name FROM public.notifications
     WHERE data->>'leave_request_id' = $1 ORDER BY created_at, type_name`,
    [leaveId],
  );

try {
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role;
    CREATE SCHEMA auth;
    CREATE TABLE auth.users(id uuid PRIMARY KEY);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
      SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    GRANT USAGE ON SCHEMA auth TO authenticated;
    CREATE TYPE public.leave_status AS ENUM ('pending','approved','rejected','cancel_requested','cancelled');
    CREATE TYPE public.leave_type AS ENUM ('vacation','sick','medical','overtime_reduction','other');
    CREATE TABLE public.user_tenant_memberships(
      tenant_id uuid, user_id uuid, role text, is_active boolean NOT NULL DEFAULT true,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE public.user_roles(id uuid DEFAULT gen_random_uuid(), user_id uuid, role text);
    CREATE TABLE public.employee_settings(
      user_id uuid PRIMARY KEY, admin_id uuid,
      workdays boolean[] NOT NULL DEFAULT ARRAY[true,true,true,true,true,false,false],
      annual_vacation_days integer NOT NULL DEFAULT 30,
      carry_over_days integer NOT NULL DEFAULT 0,
      carry_over_expires_at date,
      employment_start_date date
    );
    CREATE TABLE public.public_holidays(holiday_date date NOT NULL, name text, tenant_id uuid NOT NULL);
    CREATE TABLE public.sick_days(user_id uuid, sick_date date);
    CREATE TABLE public.employee_yearly_stats(
      user_id uuid, year integer, annual_vacation_days integer NOT NULL DEFAULT 0,
      used_vacation_days integer NOT NULL DEFAULT 0, carry_over_days integer NOT NULL DEFAULT 0,
      sick_days_count integer NOT NULL DEFAULT 0, updated_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (user_id, year)
    );
    CREATE TABLE public.vacation_history(
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, year integer NOT NULL,
      expired_days integer NOT NULL DEFAULT 0, notes text,
      created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now(),
      UNIQUE (user_id, year)
    );
    CREATE TABLE public.appointments(
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, tenant_id uuid NOT NULL,
      title text NOT NULL, description text, start_time timestamptz NOT NULL, end_time timestamptz NOT NULL,
      category text DEFAULT 'meeting', priority text DEFAULT 'medium',
      status text DEFAULT 'planned', is_all_day boolean NOT NULL DEFAULT false,
      created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE public.profiles(user_id uuid PRIMARY KEY, display_name text);
    CREATE TABLE public.notification_types(
      id uuid DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL, name text NOT NULL,
      label text NOT NULL, description text, category text, is_active boolean NOT NULL DEFAULT true,
      created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE public.notifications(
      id uuid DEFAULT gen_random_uuid(), user_id uuid, type_name text, tenant_id uuid,
      title text, data jsonb, created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE public.leave_requests(
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL,
      type public.leave_type NOT NULL, status public.leave_status NOT NULL DEFAULT 'pending',
      start_date date NOT NULL, end_date date NOT NULL, reason text, medical_reason text,
      start_time time, end_time time, minutes_counted integer, deputy_user_id uuid,
      created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
    );
    INSERT INTO auth.users VALUES ('${requester}'),('${deputy}'),('${leader}'),('${leadership}'),('${foreignLeader}'),('${outsider}'),('${unassigned}'),('${orphan}'),('${staleAdmin}');
    INSERT INTO public.user_tenant_memberships(tenant_id,user_id,role) VALUES
      ('${tenantA}','${requester}','mitarbeiter'),('${tenantA}','${deputy}','mitarbeiter'),
      ('${tenantA}','${leader}','abgeordneter'),('${tenantA}','${leadership}','bueroleitung'),
      ('${tenantA}','${unassigned}','mitarbeiter'),('${tenantA}','${outsider}','mitarbeiter'),
      ('${tenantA}','${orphan}','mitarbeiter'),
      ('${tenantB}','${foreignLeader}','abgeordneter');
    INSERT INTO public.user_tenant_memberships(tenant_id,user_id,role,is_active) VALUES
      ('${tenantA}','${staleAdmin}','abgeordneter',false);
    INSERT INTO public.user_roles(user_id,role) VALUES
      ('${leader}','abgeordneter'),('${leadership}','bueroleitung'),
      ('${foreignLeader}','abgeordneter'),('${requester}','mitarbeiter');
    INSERT INTO public.employee_settings(user_id,admin_id) VALUES ('${requester}','${leader}'),('${unassigned}',NULL),('${orphan}','${staleAdmin}');
    INSERT INTO public.profiles VALUES ('${requester}','Antragsteller'),('${unassigned}','Ohne Führungskraft');

    GRANT ALL ON public.leave_requests, public.notifications, public.notification_types TO authenticated;

    CREATE FUNCTION public.get_user_primary_tenant_id(_user_id uuid) RETURNS uuid
      LANGUAGE sql STABLE AS $$ SELECT tenant_id FROM public.user_tenant_memberships
        WHERE user_id = _user_id AND is_active ORDER BY created_at LIMIT 1 $$;
    CREATE FUNCTION public.is_admin_of(employee uuid) RETURNS boolean
      LANGUAGE sql STABLE AS $$ SELECT EXISTS (SELECT 1 FROM public.employee_settings es
        WHERE es.user_id = employee AND es.admin_id = auth.uid()) $$;
    CREATE FUNCTION public.create_notification(
      user_id_param uuid, type_name text, title_param text, message_param text,
      data_param jsonb DEFAULT NULL, priority_param text DEFAULT 'medium', tenant_id_param uuid DEFAULT NULL
    ) RETURNS uuid LANGUAGE plpgsql AS $$
    BEGIN
      IF tenant_id_param IS NULL OR NOT EXISTS (
        SELECT 1 FROM public.user_tenant_memberships m
        WHERE m.tenant_id = tenant_id_param AND m.user_id = user_id_param AND m.is_active
      ) THEN RETURN NULL; END IF;
      INSERT INTO public.notifications(user_id, type_name, tenant_id, title, data)
      VALUES (user_id_param, type_name, tenant_id_param, title_param, data_param);
      RETURN gen_random_uuid();
    END $$;
  `);

  await db.exec(await readFile(
    new URL('../supabase/migrations/20261201180000_shared_vacation_day_counting.sql', import.meta.url), 'utf8'));
  await db.exec(migration);

  // Übergabe-Vorlagen, Rückkehr-Aufgaben und die zweite Migration.
  await db.exec(`
    CREATE TABLE public.vacation_checklist_templates(
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL, label text NOT NULL,
      description text, sort_order integer NOT NULL DEFAULT 0, is_active boolean NOT NULL DEFAULT true
    );
    CREATE TABLE public.vacation_checklist_responses(
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), leave_request_id uuid NOT NULL,
      checklist_item_id uuid NOT NULL, completed boolean NOT NULL DEFAULT false,
      completed_at timestamptz, user_id uuid NOT NULL,
      UNIQUE (leave_request_id, checklist_item_id)
    );
    CREATE TABLE public.tasks(
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, tenant_id uuid NOT NULL,
      title text NOT NULL, description text, priority text NOT NULL DEFAULT 'medium',
      status text NOT NULL DEFAULT 'todo', category text NOT NULL DEFAULT 'personal',
      assigned_to text, due_date timestamptz, source_type text, source_id uuid,
      ball_owner text NOT NULL DEFAULT 'office', ball_assignee_id uuid, next_action text,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    INSERT INTO public.vacation_checklist_templates(tenant_id,label,sort_order,is_active) VALUES
      ('${tenantA}','Vertretung eingewiesen',1,true),
      ('${tenantA}','Postfach übergeben',2,true),
      ('${tenantA}','Alte Vorlage',3,false);
    GRANT ALL ON public.vacation_checklist_templates, public.vacation_checklist_responses,
      public.tasks TO authenticated;
  `);
  await db.exec(await readFile(
    new URL('../supabase/migrations/20261201190000_leave_handover_and_return.sql', import.meta.url), 'utf8'));
  await db.exec('GRANT ALL ON public.leave_return_tasks TO authenticated');
  await db.exec(await readFile(
    new URL('../supabase/migrations/20261201200000_leave_calendar_entry.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(
    new URL('../supabase/migrations/20261201210000_leave_workday_tenant.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(
    new URL('../supabase/migrations/20261201220000_leave_appointment_description.sql', import.meta.url), 'utf8'));

  // 1. Zugeordneter Antrag: nur die Führungskraft wird informiert.
  await actAs(requester);
  const [{ id: assignedId }] = await q(
    `INSERT INTO public.leave_requests(user_id, type, start_date, end_date, deputy_user_id)
     VALUES ($1,'vacation','2026-12-14','2026-12-18',$2) RETURNING id`, [requester, deputy]);
  const afterInsert = await notificationsFor(assignedId);
  assert.deepEqual(afterInsert.map((n) => [n.user_id, n.type_name]), [[leader, 'vacation_request']], 'nur Führungskraft informiert');

  // 2. Fremder Mandant und Außenstehende dürfen nicht entscheiden.
  await actAs(foreignLeader);
  await assert.rejects(() => q('SELECT public.decide_leave_request($1,$2)', [assignedId, 'approved']), /Keine Berechtigung/, 'fremder Mandant abgewiesen');
  await actAs(outsider);
  await assert.rejects(() => q('SELECT public.decide_leave_request($1,$2)', [assignedId, 'approved']), /Keine Berechtigung/, 'Außenstehender abgewiesen');

  // 3. Direkter Status-Schreibzugriff ist gesperrt, andere Spalten bleiben änderbar.
  await db.exec('SET ROLE authenticated');
  await assert.rejects(() => q("UPDATE public.leave_requests SET status='approved' WHERE id=$1", [assignedId]), /permission denied/, 'Status direkt gesperrt');
  await db.exec('RESET ROLE');
  await q("UPDATE public.leave_requests SET reason='Korrektur' WHERE id=$1", [assignedId]);

  // 4. Entscheidung durch die Führungskraft: Nachweis + Benachrichtigung an Mitarbeiter und Vertretung.
  await actAs(leader);
  const [decision] = await q('SELECT public.decide_leave_request($1,$2,$3) AS result', [assignedId, 'approved', 'Passt']);
  assert.equal(decision.result.status, 'approved');
  const [afterDecision] = await q('SELECT status, decided_by, decided_at, decision_note FROM public.leave_requests WHERE id=$1', [assignedId]);
  assert.equal(afterDecision.status, 'approved');
  assert.equal(afterDecision.decided_by, leader);
  assert.ok(afterDecision.decided_at, 'decided_at gesetzt');
  assert.equal(afterDecision.decision_note, 'Passt');
  // 4b. Freigabe legt Übergabe-Punkte mit Verantwortlicher und Frist an.
  const handover = await q('SELECT * FROM public.leave_handover_items($1)', [assignedId]);
  assert.equal(handover.length, 2, 'nur aktive Vorlagen werden zu Übergabe-Punkten');
  assert.ok(handover.every((row) => row.assigned_to === deputy), 'Verantwortlich ist die Vertretung');
  const asDay = (value) => new Date(value).toISOString().slice(0, 10);
  assert.ok(handover.every((row) => asDay(row.due_on) === '2026-12-13'), 'Frist ist der Tag vor Urlaubsbeginn');

  // Vertretung sieht und erledigt die Übergabe.
  await actAs(deputy);
  const deputyView = await q('SELECT * FROM public.leave_handover_items($1)', [assignedId]);
  assert.equal(deputyView.length, 2);
  await q('SELECT public.complete_leave_handover_item($1,$2,$3)', [deputyView[0].item_id, true, 'Postfach ist übergeben']);
  const afterComplete = await q('SELECT * FROM public.leave_handover_items($1) WHERE completed', [assignedId]);
  assert.equal(afterComplete.length, 1);
  assert.equal(afterComplete[0].note, 'Postfach ist übergeben');

  // Unbeteiligte sehen die Übergabe nicht.
  await actAs(outsider);
  await assert.rejects(() => q('SELECT * FROM public.leave_handover_items($1)', [assignedId]), /Keine Berechtigung/);

  // Nur die anfragende Person bzw. Führungskraft plant Verantwortliche und Frist.
  await actAs(deputy);
  await assert.rejects(
    () => q('SELECT public.schedule_leave_handover_item($1,$2,$3)', [handover[0].item_id, leadership, '2026-12-11']),
    /Nur die anfragende Person/,
  );
  await actAs(requester);
  await q('SELECT public.schedule_leave_handover_item($1,$2,$3)', [handover[0].item_id, leadership, '2026-12-11']);
  const rescheduled = await q('SELECT * FROM public.leave_handover_items($1)', [assignedId]);
  const scheduledRow = rescheduled.find((row) => row.item_id === handover[0].item_id);
  assert.equal(scheduledRow.assigned_to, leadership);
  assert.equal(asDay(scheduledRow.due_on), '2026-12-11');

  const decisionNotifications = (await notificationsFor(assignedId)).slice(1);
  assert.deepEqual(decisionNotifications.map((n) => n.user_id).sort(), [requester, deputy].sort(), 'Mitarbeiter und Vertretung informiert');
  assert.ok(decisionNotifications.every((n) => n.type_name === 'leave_request_approved'));

  // 4c. Kalendereintrag: gehört der abwesenden Person, nicht der genehmigenden.
  const calendar = await q('SELECT * FROM public.appointments WHERE leave_request_id = $1', [assignedId]);
  assert.equal(calendar.length, 1, 'genau ein Kalendereintrag je Antrag');
  const [entry] = calendar;
  assert.equal(entry.user_id, requester, 'Eintrag hängt an der abwesenden Person');
  assert.equal(entry.tenant_id, tenantA, 'Eintrag liegt im Mandanten');
  assert.equal(entry.category, 'vacation');
  assert.equal(entry.is_all_day, true);
  assert.equal(entry.status, 'confirmed');
  assert.equal(entry.title, 'Urlaub von Antragsteller');
  assert.equal(entry.description, 'Urlaubsantrag genehmigt (5 Arbeitstage)');
  const [{ n: approverEntries }] = await q(
    'SELECT count(*)::int AS n FROM public.appointments WHERE user_id = $1', [leader]);
  assert.equal(approverEntries, 0, 'genehmigende Person bekommt keinen Eintrag');

  // Wiederholtes Synchronisieren bleibt bei einem Eintrag.
  await q('SELECT public.sync_leave_appointment($1)', [assignedId]);
  const [{ n: afterResync }] = await q(
    'SELECT count(*)::int AS n FROM public.appointments WHERE leave_request_id = $1', [assignedId]);
  assert.equal(afterResync, 1, 'Synchronisierung ist idempotent');

  // 4d. Text und Einzahl/Mehrzahl folgen dem Antragstyp.
  const typeCases = [
    { id: '66666666-6666-4666-8666-666666666001', type: 'sick', status: 'approved', start: '2026-12-21', end: '2026-12-23', description: 'Krankmeldung genehmigt (3 Arbeitstage)' },
    { id: '66666666-6666-4666-8666-666666666002', type: 'medical', status: 'approved', start: '2026-12-21', end: '2026-12-21', description: 'Arzttermin genehmigt (1 Arbeitstag)' },
    { id: '66666666-6666-4666-8666-666666666003', type: 'overtime_reduction', status: 'approved', start: '2026-12-21', end: '2026-12-22', description: 'Überstundenabbau genehmigt (2 Arbeitstage)' },
    { id: '66666666-6666-4666-8666-666666666004', type: 'other', status: 'approved', start: '2026-12-22', end: '2026-12-22', description: 'Abwesenheit genehmigt (1 Arbeitstag)' },
    { id: '66666666-6666-4666-8666-666666666005', type: 'vacation', status: 'cancel_requested', start: '2026-12-23', end: '2026-12-23', description: 'Stornierung beantragt (1 Arbeitstag)' },
    { id: '66666666-6666-4666-8666-666666666006', type: 'other', status: 'approved', start: '2026-12-26', end: '2026-12-27', description: 'Abwesenheit genehmigt (kein Arbeitstag)' },
  ];
  for (const item of typeCases) {
    await q('INSERT INTO public.leave_requests(id, user_id, type, status, start_date, end_date) VALUES ($1,$2,$3,$4,$5,$6)',
      [item.id, requester, item.type, item.status, item.start, item.end]);
    await q('SELECT public.sync_leave_appointment($1)', [item.id]);
    const [row] = await q('SELECT description FROM public.appointments WHERE leave_request_id = $1', [item.id]);
    assert.equal(row.description, item.description, `Beschreibung für ${item.type}`);
  }

  // 5. Unzulässige Übergänge werden abgewiesen (entschieden → keine neue Entscheidung).
  await actAs(leader);
  await assert.rejects(() => q('SELECT public.decide_leave_request($1,$2)', [assignedId, 'rejected']), /nicht zulässig/);

  // 6. Stornierung: Anfrage an die Zuständigen, Entscheidung an Mitarbeiter und Vertretung.
  await actAs(requester);
  await q('SELECT public.request_leave_cancellation($1)', [assignedId]);
  const [cancelState] = await q('SELECT status, decided_by FROM public.leave_requests WHERE id=$1', [assignedId]);
  assert.equal(cancelState.status, 'cancel_requested');
  assert.equal(cancelState.decided_by, null);
  const cancelNotifications = (await notificationsFor(assignedId)).slice(3);
  assert.deepEqual(cancelNotifications.map((n) => [n.user_id, n.type_name]), [[leader, 'leave_request_cancellation_requested']]);

  const [cancelEntry] = await q('SELECT description FROM public.appointments WHERE leave_request_id = $1', [assignedId]);
  assert.equal(cancelEntry.description, 'Stornierung beantragt (5 Arbeitstage)', 'Eintrag zeigt die Stornierungsanfrage');

  await actAs(leader);
  await q('SELECT public.decide_leave_request($1,$2)', [assignedId, 'cancelled']);
  const [afterCancel] = await q('SELECT status, decided_by FROM public.leave_requests WHERE id=$1', [assignedId]);
  assert.equal(afterCancel.status, 'cancelled');
  const [{ n: afterCancelEntries }] = await q(
    'SELECT count(*)::int AS n FROM public.appointments WHERE leave_request_id = $1', [assignedId]);
  assert.equal(afterCancelEntries, 0, 'stornierter Urlaub entfernt den Kalendereintrag');
  assert.equal(afterCancel.decided_by, leader);
  const cancelledNotifications = (await notificationsFor(assignedId)).slice(4);
  assert.deepEqual(cancelledNotifications.map((n) => n.user_id).sort(), [requester, deputy].sort(), 'Storno an Mitarbeiter und Vertretung');
  assert.ok(cancelledNotifications.every((n) => n.type_name === 'leave_request_cancelled'));

  // 7. Ohne admin_id übernimmt die Mandantenleitung – und nur sie.
  await actAs(unassigned);
  const [{ id: unassignedId }] = await q(
    `INSERT INTO public.leave_requests(user_id, type, start_date, end_date, deputy_user_id)
     VALUES ($1,'vacation','2027-01-11','2027-01-15',$2) RETURNING id`, [unassigned, deputy]);
  const unassignedNotifications = await notificationsFor(unassignedId);
  assert.deepEqual(
    unassignedNotifications.map((n) => n.user_id).sort(),
    [leader, leadership].sort(),
    'ohne admin_id nur Abgeordneter und Büroleitung des Mandanten',
  );
  assert.equal(unassignedNotifications.some((n) => n.user_id === foreignLeader), false, 'kein mandantenfremder Empfänger');

  await actAs(leadership);
  await q('SELECT public.decide_leave_request($1,$2)', [unassignedId, 'approved']);
  const [unassignedState] = await q('SELECT status, decided_by FROM public.leave_requests WHERE id=$1', [unassignedId]);
  assert.equal(unassignedState.status, 'approved');
  assert.equal(unassignedState.decided_by, leadership);

  // 7b. Führungskraft ohne aktive Mitgliedschaft zählt wie keine Zuordnung.
  await actAs(orphan);
  const [{ id: orphanId }] = await q(
    `INSERT INTO public.leave_requests(user_id, type, start_date, end_date)
     VALUES ($1,'vacation','2027-03-08','2027-03-12') RETURNING id`, [orphan]);
  const orphanNotifications = await notificationsFor(orphanId);
  assert.deepEqual(
    orphanNotifications.map((n) => n.user_id).sort(),
    [leader, leadership].sort(),
    'inaktive Führungskraft wird durch die Mandantenleitung ersetzt',
  );
  assert.equal(orphanNotifications.some((n) => n.user_id === staleAdmin), false, 'inaktive Führungskraft wird nicht adressiert');

  // 8. Meldungstypen entstehen je Mandant genau einmal.
  const typeCounts = await q(
    `SELECT name, count(*)::int AS n FROM public.notification_types
     WHERE tenant_id = $1 GROUP BY name ORDER BY name`, [tenantA]);
  assert.ok(typeCounts.length >= 5 && typeCounts.every((row) => row.n === 1), 'Typen je Mandant eindeutig');

  // 8b. Rückkehr am ersten Arbeitstag: offene Übergaben und Fristen der Abwesenheit.
  await actAs(requester);
  const [{ id: pastLeaveId }] = await q(
    `INSERT INTO public.leave_requests(user_id, type, status, start_date, end_date, deputy_user_id)
     VALUES ($1,'vacation','approved','2026-01-05','2026-01-09',$2) RETURNING id`, [requester, deputy]);
  await q('SELECT public.create_leave_handover_items($1)', [pastLeaveId]);
  await q(`
    INSERT INTO public.tasks(user_id, tenant_id, title, due_date, status) VALUES
      ('${requester}','${tenantA}','Frist im Urlaub', '2026-01-07 10:00+01', 'todo'),
      ('${requester}','${tenantA}','Frist nach dem Urlaub', '2026-02-07 10:00+01', 'todo'),
      ('${requester}','${tenantA}','Schon erledigt', '2026-01-06 10:00+01', 'done');
  `);
  const beforeReturn = await q('SELECT public.open_leave_return($1) AS result', [pastLeaveId]);
  assert.equal(beforeReturn[0].result.created, true);
  assert.equal(beforeReturn[0].result.open_items, 2);
  assert.equal(beforeReturn[0].result.missed_deadlines, 1, 'nur offene Fristen im Abwesenheitszeitraum');
  const [returnTask] = await q('SELECT * FROM public.tasks WHERE source_type = \'leave_return\' AND source_id = $1', [pastLeaveId]);
  assert.equal(returnTask.title, 'Rückkehr aus Urlaub prüfen');
  assert.match(returnTask.description, /Offene Übergaben \(2\)/);
  assert.match(returnTask.description, /Vertretung eingewiesen/);
  assert.match(returnTask.description, /Frist im Urlaub/);
  assert.doesNotMatch(returnTask.description, /Frist nach dem Urlaub/);
  const again = await q('SELECT public.open_leave_return($1) AS result', [pastLeaveId]);
  assert.equal(again[0].result.created, false, 'Rückkehr-Aufgabe entsteht nur einmal');
  assert.equal(again[0].result.reason, 'exists');

  // Vor dem Urlaubsende entsteht keine Rückkehr-Aufgabe.
  await actAs(unassigned);
  const future = await q('SELECT public.open_leave_return($1) AS result', [unassignedId]);
  assert.equal(future[0].result.reason, 'not_ended');

  // 9. Ablehnung erreicht nur den Mitarbeiter.
  await actAs(unassigned);
  const [{ id: rejectionId }] = await q(
    `INSERT INTO public.leave_requests(user_id, type, start_date, end_date)
     VALUES ($1,'vacation','2027-02-08','2027-02-12') RETURNING id`, [unassigned]);
  await actAs(leadership);
  await q('SELECT public.decide_leave_request($1,$2,$3)', [rejectionId, 'rejected', 'Zu viele Anträge']);
  const [{ n: rejectedEntries }] = await q(
    'SELECT count(*)::int AS n FROM public.appointments WHERE leave_request_id = $1', [rejectionId]);
  assert.equal(rejectedEntries, 0, 'abgelehnter Antrag erzeugt keinen Kalendereintrag');
  const rejectionNotifications = (await notificationsFor(rejectionId)).slice(2);
  assert.deepEqual(rejectionNotifications.map((n) => [n.user_id, n.type_name]), [[unassigned, 'leave_request_rejected']]);

  console.log('Urlaubsablauf OK: Entscheidung mit Nachweis, Kalendereintrag bei der abwesenden Person, Übergabe mit Verantwortlicher/Frist für die Vertretung und Rückkehr-Aufgabe mit offenen Punkten und Fristen.');
} finally {
  await db.close();
}
