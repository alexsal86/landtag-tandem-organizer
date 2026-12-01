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

  -- Vorhandene Mandanten-Einstellungen haben Vorrang. Gibt es mehrere globale
  -- Altzeilen für denselben Schlüssel, wird nur die zuletzt aktualisierte zugeordnet.
  WITH single_memberships AS (
    SELECT user_id, min(tenant_id::text)::uuid AS tenant_id
    FROM public.user_tenant_memberships
    WHERE is_active
    GROUP BY user_id
    HAVING count(*) = 1
  ), home_tenants AS (
    SELECT DISTINCT ON (user_id) user_id, tenant_id
    FROM public.profiles
    ORDER BY user_id, updated_at DESC NULLS LAST, id
  ), legacy_preferences AS (
    SELECT DISTINCT ON (p.user_id, p.key)
      p.id, p.user_id, p.key, coalesce(m.tenant_id, t.tenant_id) AS tenant_id
    FROM public.user_preferences p
    LEFT JOIN single_memberships m ON m.user_id = p.user_id
    LEFT JOIN home_tenants t ON t.user_id = p.user_id
    WHERE p.tenant_id IS NULL AND p.key LIKE 'dayslip\_%'
    ORDER BY p.user_id, p.key, p.updated_at DESC NULLS LAST, p.id
  )
  UPDATE public.user_preferences p
     SET tenant_id = legacy.tenant_id
    FROM legacy_preferences legacy
   WHERE p.id = legacy.id AND legacy.tenant_id IS NOT NULL
     AND NOT EXISTS (
       SELECT 1
       FROM public.user_preferences current_preference
       WHERE current_preference.user_id = legacy.user_id
         AND current_preference.tenant_id = legacy.tenant_id
         AND current_preference.key = legacy.key
     );

  ALTER TABLE public.user_preferences ENABLE TRIGGER a00_guard_tenant_references;
END $$;

-- 2) Jede Tageszettel-Einstellung trägt einen Mandanten; neue Zeilen ohne Mandanten
--    werden abgewiesen. Nicht zugeordnete Altzeilen bleiben ohne Mandant erhalten.
ALTER TABLE public.user_preferences
  DROP CONSTRAINT IF EXISTS user_preferences_dayslip_tenant_required;
ALTER TABLE public.user_preferences
  ADD CONSTRAINT user_preferences_dayslip_tenant_required
  CHECK (tenant_id IS NOT NULL OR key NOT LIKE 'dayslip\_%') NOT VALID;

DO $$
BEGIN
  ALTER TABLE public.user_preferences VALIDATE CONSTRAINT user_preferences_dayslip_tenant_required;
EXCEPTION WHEN check_violation THEN
  RAISE WARNING 'user_preferences: % Tageszettel-Einstellungen bleiben ohne Mandant (Bestand)',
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
