-- Die Tageszettel-Einstellungen (`dayslip_settings_v3`, `dayslip_recurring`,
-- `dayslip_day_templates`, `dayslip_week_plan`) liegen in `user_preferences`. Diese
-- Tabelle prüfte bisher nur das Konto (`auth.uid() = user_id`): Wer in zwei Büros
-- Mitglied ist, konnte Einstellungen für ein fremdes Büro schreiben, und nach dem
-- Austritt blieben dessen Tageszettel-Einstellungen lesbar – obwohl das Speichern der
-- Zettel selbst den Mandanten längst verlangt. Diese Migration bindet genau diese
-- Schlüssel an eine aktive Mitgliedschaft; globale Einstellungen ohne Mandanten und
-- Einstellungen anderer Fachbereiche bleiben wie bisher nur am Konto gebunden.

-- Die Erstzuordnung von NULL-Mandanten erfolgt unter derselben Tabellensperre
-- wie das Aus- und Einschalten des Schutztriggers.
DO $$
BEGIN
  ALTER TABLE public.user_preferences DISABLE TRIGGER a00_guard_tenant_references;

  -- 1) Alte Einstellungen ohne Mandanten dem eindeutigen Mitglieds-Mandanten zuordnen
  --    (gleiche Regel wie bei day_slips), damit das Laden mit Mandantenfilter sie nicht
  --    still verliert. Mehrdeutige Fälle über den Heimat-Mandanten des Profils.
  UPDATE public.user_preferences p
     SET tenant_id = m.tenant_id
    FROM (
      SELECT user_id, min(tenant_id::text)::uuid AS tenant_id
        FROM public.user_tenant_memberships
       WHERE is_active
       GROUP BY user_id
      HAVING count(*) = 1
    ) m
   WHERE p.tenant_id IS NULL AND p.key LIKE 'dayslip\_%' AND p.user_id = m.user_id;

  UPDATE public.user_preferences p
     SET tenant_id = t.tenant_id
    FROM (
      SELECT DISTINCT ON (user_id) user_id, tenant_id
        FROM public.profiles
       ORDER BY user_id, updated_at DESC
    ) t
   WHERE p.tenant_id IS NULL AND p.key LIKE 'dayslip\_%' AND t.user_id = p.user_id;

  ALTER TABLE public.user_preferences ENABLE TRIGGER a00_guard_tenant_references;
END $$;

-- 2) Jede Tageszettel-Einstellung trägt einen Mandanten; neue Zeilen ohne Mandanten
--    werden abgewiesen. Bestandszeilen ohne Profil und Mitgliedschaft bleiben gesperrt,
--    statt still in einem fremden Büro aufzutauchen.
ALTER TABLE public.user_preferences
  DROP CONSTRAINT IF EXISTS user_preferences_dayslip_tenant_required;
ALTER TABLE public.user_preferences
  ADD CONSTRAINT user_preferences_dayslip_tenant_required
  CHECK (tenant_id IS NOT NULL OR key NOT LIKE 'dayslip\_%') NOT VALID;

DO $$
BEGIN
  ALTER TABLE public.user_preferences VALIDATE CONSTRAINT user_preferences_dayslip_tenant_required;
EXCEPTION WHEN check_violation THEN
  RAISE WARNING 'user_preferences: % Tageszettel-Einstellungen ohne Mandanten bleiben gesperrt (Bestand)',
    (SELECT count(*) FROM public.user_preferences WHERE tenant_id IS NULL AND key LIKE 'dayslip\_%');
END $$;

-- 3) Lesen verlangt für Tageszettel-Einstellungen eine aktive Mitgliedschaft.
DROP POLICY IF EXISTS "Users can read own preferences" ON public.user_preferences;
CREATE POLICY "Users can read own preferences" ON public.user_preferences
  FOR SELECT TO authenticated
  USING (
    auth.uid() = user_id
    AND (
      tenant_id IS NULL
      OR key NOT LIKE 'dayslip\_%'
      OR public.is_tenant_member(tenant_id, auth.uid())
    )
  );

-- 4) Der Upsert (INSERT ... ON CONFLICT) prüft Einfügen und Aktualisieren.
DROP POLICY IF EXISTS "Users can insert own preferences" ON public.user_preferences;
CREATE POLICY "Users can insert own preferences" ON public.user_preferences
  FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND (
      tenant_id IS NULL
      OR key NOT LIKE 'dayslip\_%'
      OR public.is_tenant_member(tenant_id, auth.uid())
    )
  );

DROP POLICY IF EXISTS "Users can update own preferences" ON public.user_preferences;
CREATE POLICY "Users can update own preferences" ON public.user_preferences
  FOR UPDATE TO authenticated
  USING (
    auth.uid() = user_id
    AND (
      tenant_id IS NULL
      OR key NOT LIKE 'dayslip\_%'
      OR public.is_tenant_member(tenant_id, auth.uid())
    )
  )
  WITH CHECK (
    auth.uid() = user_id
    AND (
      tenant_id IS NULL
      OR key NOT LIKE 'dayslip\_%'
      OR public.is_tenant_member(tenant_id, auth.uid())
    )
  );

DROP POLICY IF EXISTS "Users can delete own preferences" ON public.user_preferences;
CREATE POLICY "Users can delete own preferences" ON public.user_preferences
  FOR DELETE TO authenticated
  USING (
    auth.uid() = user_id
    AND (
      tenant_id IS NULL
      OR key NOT LIKE 'dayslip\_%'
      OR public.is_tenant_member(tenant_id, auth.uid())
    )
  );
