-- Integration assertions for a disposable Supabase database AFTER migrations.
-- Not executed in the implementation session. Never run against production.
--
-- Prüft die Grenzen des Demo-Aufräumwegs (Rolle, Büro, Konto), den
-- kontobegrenzten und den büroweiten Weg sowie Trockenlauf und Nachkontrolle.
--
-- Fixture-Voraussetzungen (werden nur gelesen, nie angelegt):
--   * ein aktives Büro mit einem Admin (bueroleitung/abgeordneter), der kein
--     Superadmin ist,
--   * in diesem Büro ein zweites aktives Mitglied (Kollegin/Kollege),
--   * in diesem Büro ein aktives Mitglied ohne Adminrolle,
--   * ein zweites Büro, in dem dieser Admin keine Adminrolle hat.
-- Alle Testzeilen werden am Ende zurückgerollt.

BEGIN;

DO $$
DECLARE
  v_tenant uuid;
  v_admin uuid;
  v_colleague uuid;
  v_member uuid;
  v_other_tenant uuid;
  v_outer uuid;
  v_type uuid;
  v_other_type uuid;
  v_run uuid := gen_random_uuid();
  v_other_run uuid := gen_random_uuid();
BEGIN
  SELECT m.tenant_id, m.user_id
    INTO v_tenant, v_admin
  FROM public.user_tenant_memberships m
  WHERE m.is_active
    AND m.role IN ('bueroleitung', 'abgeordneter')
    AND NOT public.is_superadmin(m.user_id)
  ORDER BY m.created_at, m.user_id
  LIMIT 1;

  IF v_admin IS NULL THEN
    RAISE EXCEPTION 'Fixture fehlt: aktiver Büro-Admin, der kein Superadmin ist';
  END IF;

  SELECT m.user_id INTO v_colleague
  FROM public.user_tenant_memberships m
  WHERE m.tenant_id = v_tenant
    AND m.is_active
    AND m.user_id <> v_admin
  ORDER BY m.created_at, m.user_id
  LIMIT 1;

  IF v_colleague IS NULL THEN
    RAISE EXCEPTION 'Fixture fehlt: zweites aktives Mitglied im Büro';
  END IF;

  SELECT m.user_id INTO v_member
  FROM public.user_tenant_memberships m
  WHERE m.tenant_id = v_tenant
    AND m.is_active
    AND m.role NOT IN ('bueroleitung', 'abgeordneter')
    AND m.user_id NOT IN (v_admin, v_colleague)
  ORDER BY m.created_at, m.user_id
  LIMIT 1;

  IF v_member IS NULL THEN
    RAISE EXCEPTION 'Fixture fehlt: aktives Mitglied ohne Adminrolle im Büro';
  END IF;

  SELECT m.tenant_id, m.user_id
    INTO v_other_tenant, v_outer
  FROM public.user_tenant_memberships m
  WHERE m.tenant_id <> v_tenant
    AND m.is_active
    AND NOT public.is_tenant_admin(v_admin, m.tenant_id)
  ORDER BY m.created_at, m.user_id
  LIMIT 1;

  IF v_other_tenant IS NULL THEN
    RAISE EXCEPTION 'Fixture fehlt: zweites Büro, in dem der Admin keine Adminrolle hat';
  END IF;

  -- Ein Meldungstyp je Büro; vorhandene Typen bleiben unangetastet.
  INSERT INTO public.notification_types (tenant_id, name, label, description, is_active)
  VALUES (v_tenant, 'demo_cleanup_test', 'Demo-Aufräumtest', 'Nur für SQL-Tests', true)
  ON CONFLICT (tenant_id, name) DO NOTHING;
  SELECT id INTO v_type FROM public.notification_types
  WHERE tenant_id = v_tenant AND name = 'demo_cleanup_test';

  INSERT INTO public.notification_types (tenant_id, name, label, description, is_active)
  VALUES (v_other_tenant, 'demo_cleanup_test', 'Demo-Aufräumtest', 'Nur für SQL-Tests', true)
  ON CONFLICT (tenant_id, name) DO NOTHING;
  SELECT id INTO v_other_type FROM public.notification_types
  WHERE tenant_id = v_other_tenant AND name = 'demo_cleanup_test';

  -- Fünf Meldungen: zwei zum Lauf (eigene + Kollegin), eine zu einem anderen
  -- Lauf, eine ohne Lauf-ID, eine in einem fremden Büro.
  INSERT INTO public.notifications (id, tenant_id, user_id, notification_type_id, title, message, data, priority)
  VALUES
    (gen_random_uuid(), v_tenant, v_admin, v_type, '[TEST] Eigene Demo-Meldung',
     'Verweist auf den Demo-Lauf', jsonb_build_object('decision_id', v_run), 'medium'),
    (gen_random_uuid(), v_tenant, v_colleague, v_type, '[TEST] Demo-Meldung der Kollegin',
     'Verweist auf den Demo-Lauf', jsonb_build_object('decision_id', v_run), 'medium'),
    (gen_random_uuid(), v_tenant, v_admin, v_type, '[TEST] Meldung eines anderen Laufs',
     'Verweist auf einen anderen Lauf', jsonb_build_object('decision_id', v_other_run), 'medium'),
    (gen_random_uuid(), v_tenant, v_admin, v_type, '[TEST] Meldung ohne Lauf-ID',
     'Kein Bezug auf Demo-Daten', jsonb_build_object('task_title', 'ohne Lauf-ID'), 'medium'),
    (gen_random_uuid(), v_other_tenant, v_outer, v_other_type, '[TEST] Fremdes Büro',
     'Verweist auf denselben Lauf, liegt aber in einem anderen Büro',
     jsonb_build_object('decision_id', v_run), 'medium');

  PERFORM set_config('demo_test.tenant', v_tenant::text, true);
  PERFORM set_config('demo_test.other_tenant', v_other_tenant::text, true);
  PERFORM set_config('demo_test.admin', v_admin::text, true);
  PERFORM set_config('demo_test.member', v_member::text, true);
  PERFORM set_config('demo_test.run', v_run::text, true);
  PERFORM set_config('demo_test.other_run', v_other_run::text, true);
  PERFORM set_config('demo_test.own', (
    SELECT n.id::text FROM public.notifications n
    WHERE n.tenant_id = v_tenant AND n.user_id = v_admin AND n.title = '[TEST] Eigene Demo-Meldung'
  ), true);
  PERFORM set_config('demo_test.colleague', (
    SELECT n.id::text FROM public.notifications n
    WHERE n.tenant_id = v_tenant AND n.user_id = v_colleague AND n.title = '[TEST] Demo-Meldung der Kollegin'
  ), true);
  PERFORM set_config('demo_test.other_run_row', (
    SELECT n.id::text FROM public.notifications n
    WHERE n.tenant_id = v_tenant AND n.title = '[TEST] Meldung eines anderen Laufs'
  ), true);
  PERFORM set_config('demo_test.unrelated', (
    SELECT n.id::text FROM public.notifications n
    WHERE n.tenant_id = v_tenant AND n.title = '[TEST] Meldung ohne Lauf-ID'
  ), true);
  PERFORM set_config('demo_test.foreign', (
    SELECT n.id::text FROM public.notifications n
    WHERE n.tenant_id = v_other_tenant AND n.title = '[TEST] Fremdes Büro'
  ), true);
END $$;

-- ── Als Büro-Admin: Trockenlauf, kontobegrenzter Weg, büroweiter Weg ───────
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', current_setting('demo_test.admin'), true);
SELECT set_config('request.jwt.claims',
  json_build_object('sub', current_setting('demo_test.admin'), 'role', 'authenticated')::text, true);

DO $$
DECLARE
  v_tenant uuid := current_setting('demo_test.tenant')::uuid;
  v_other_tenant uuid := current_setting('demo_test.other_tenant')::uuid;
  v_run uuid := current_setting('demo_test.run')::uuid;
  v_other_run uuid := current_setting('demo_test.other_run')::uuid;
  v_count integer;
  v_deleted integer;
BEGIN
  -- Trockenlauf vor dem Löschen.
  v_count := public.count_demo_notifications(v_tenant, ARRAY[v_run], false);
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Trockenlauf (eigenes Konto): erwartet 1, war %', v_count;
  END IF;

  v_count := public.count_demo_notifications(v_tenant, ARRAY[v_run], true);
  IF v_count <> 2 THEN
    RAISE EXCEPTION 'Trockenlauf (Büro): erwartet 2, war %', v_count;
  END IF;

  -- Kontobegrenzter Weg trifft nur die eigene Meldung.
  v_deleted := public.purge_demo_notifications(v_tenant, ARRAY[v_run]);
  IF v_deleted <> 1 THEN
    RAISE EXCEPTION 'Kontobegrenztes Löschen: erwartet 1, war %', v_deleted;
  END IF;

  v_count := public.count_demo_notifications(v_tenant, ARRAY[v_run], true);
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Nach dem kontobegrenzten Löschen: erwartet 1 im Büro, war %', v_count;
  END IF;

  -- Büroweiter Weg erreicht jetzt die Meldung der Kollegin.
  v_deleted := public.purge_demo_notifications_office(v_tenant, ARRAY[v_run]);
  IF v_deleted <> 1 THEN
    RAISE EXCEPTION 'Büroweites Löschen: erwartet 1, war %', v_deleted;
  END IF;

  -- Nachkontrolle: im Büro bleibt zum Lauf nichts zurück.
  v_count := public.count_demo_notifications(v_tenant, ARRAY[v_run], true);
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'Nachkontrolle: erwartet 0, war %', v_count;
  END IF;

  -- Nur IDs des Laufs: der andere Lauf bleibt zunächst unangetastet.
  v_count := public.count_demo_notifications(v_tenant, ARRAY[v_other_run], true);
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Anderer Lauf: erwartet 1, war %', v_count;
  END IF;
  v_deleted := public.purge_demo_notifications_office(v_tenant, ARRAY[v_other_run]);
  IF v_deleted <> 1 THEN
    RAISE EXCEPTION 'Anderer Lauf löschen: erwartet 1, war %', v_deleted;
  END IF;

  -- Fremdes Büro: derselbe Lauf, aber der Admin ist dort kein Admin.
  BEGIN
    PERFORM public.purge_demo_notifications_office(v_other_tenant, ARRAY[v_run]);
    RAISE EXCEPTION 'Fremdes Büro konnte büroweit aufräumen';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    PERFORM public.count_demo_notifications(v_other_tenant, ARRAY[v_run], true);
    RAISE EXCEPTION 'Fremdes Büro konnte den Trockenlauf öffnen';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- Obergrenze bleibt durchgesetzt.
  BEGIN
    PERFORM public.count_demo_notifications(
      v_tenant,
      (SELECT array_agg(gen_random_uuid()) FROM generate_series(1, 2001)),
      true
    );
    RAISE EXCEPTION 'Obergrenze von 2.000 IDs nicht durchgesetzt';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
END $$;

-- ── Als Mitglied ohne Adminrolle: kein Aufräumen, kein Trockenlauf ─────────
SELECT set_config('request.jwt.claim.sub', current_setting('demo_test.member'), true);
SELECT set_config('request.jwt.claims',
  json_build_object('sub', current_setting('demo_test.member'), 'role', 'authenticated')::text, true);

DO $$
DECLARE
  v_tenant uuid := current_setting('demo_test.tenant')::uuid;
  v_run uuid := current_setting('demo_test.run')::uuid;
BEGIN
  BEGIN
    PERFORM public.purge_demo_notifications_office(v_tenant, ARRAY[v_run]);
    RAISE EXCEPTION 'Mitglied ohne Adminrolle konnte büroweit aufräumen';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    PERFORM public.purge_demo_notifications(v_tenant, ARRAY[v_run]);
    RAISE EXCEPTION 'Mitglied ohne Adminrolle konnte kontobegrenzt aufräumen';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    PERFORM public.count_demo_notifications(v_tenant, ARRAY[v_run], true);
    RAISE EXCEPTION 'Mitglied ohne Adminrolle konnte den Trockenlauf öffnen';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;

-- ── Anonym: die Funktionen sind nicht ausführbar ──────────────────────────
RESET ROLE;
SET LOCAL ROLE anon;

DO $$
DECLARE
  v_tenant uuid := current_setting('demo_test.tenant')::uuid;
  v_run uuid := current_setting('demo_test.run')::uuid;
BEGIN
  BEGIN
    PERFORM public.purge_demo_notifications_office(v_tenant, ARRAY[v_run]);
    RAISE EXCEPTION 'Anonymer Aufruf des büroweiten Aufräumens gelang';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    PERFORM public.count_demo_notifications(v_tenant, ARRAY[v_run], true);
    RAISE EXCEPTION 'Anonymer Aufruf des Trockenlaufs gelang';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;

-- ── Nachkontrolle: genau die fremde Meldung und die ohne Lauf-ID bleiben ──
RESET ROLE;

DO $$
DECLARE
  v_remaining integer;
BEGIN
  SELECT count(*) INTO v_remaining
  FROM public.notifications n
  WHERE n.id IN (
    current_setting('demo_test.foreign')::uuid,
    current_setting('demo_test.unrelated')::uuid
  );
  IF v_remaining <> 2 THEN
    RAISE EXCEPTION 'Erwartet: fremde Meldung und Meldung ohne Lauf-ID bleiben. Gefunden: %', v_remaining;
  END IF;

  SELECT count(*) INTO v_remaining
  FROM public.notifications n
  WHERE n.id IN (
    current_setting('demo_test.own')::uuid,
    current_setting('demo_test.colleague')::uuid,
    current_setting('demo_test.other_run_row')::uuid
  );
  IF v_remaining <> 0 THEN
    RAISE EXCEPTION 'Meldungen des Laufs blieben zurück: %', v_remaining;
  END IF;
END $$;

ROLLBACK;
