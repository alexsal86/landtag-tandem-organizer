-- Veröffentlichte Fassungen sind die einzige öffentlich lesbare Textsicht.
--
-- Die ursprünglichen Lesepolicies prüften nur auth.uid() IS NOT NULL und gaben
-- damit auch unveröffentlichte Fassungen samt Normtext an jede angemeldete
-- Person frei. Diese Migration zieht den Publish-Filter nach:
--
--   legal_act_versions        nur is_published = true
--   legal_provision_versions  nur Normfassungen einer veröffentlichten Fassung
--
-- legal_act_version_read bleibt SECURITY INVOKER und liefert für eine
-- unveröffentlichte Fassung deshalb NULL. Die administrative Vorschau
-- (legal_corpus_admin_version) ist SECURITY DEFINER und liest Entwürfe
-- weiterhin; sie ist der einzige vorgesehene Weg zu unveröffentlichten Texten.
--
-- legal_acts und legal_provisions bleiben unverändert lesbar: Sie enthalten
-- keine Fassung und keinen Wortlaut, sondern nur Identitäts- und Kopfdaten.
-- Der Katalog und der Reader filtern veröffentlichte Fassungen bereits selbst.

DROP POLICY IF EXISTS legal_act_versions_read ON public.legal_act_versions;
CREATE POLICY legal_act_versions_read ON public.legal_act_versions
  FOR SELECT TO authenticated
  USING (is_published);

DROP POLICY IF EXISTS legal_provision_versions_read ON public.legal_provision_versions;
CREATE POLICY legal_provision_versions_read ON public.legal_provision_versions
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.legal_act_versions v
      WHERE v.id = legal_provision_versions.act_version_id
        AND v.is_published
    )
  );

COMMENT ON POLICY legal_act_versions_read ON public.legal_act_versions IS
  'Nur veröffentlichte Fassungen sind für angemeldete Personen lesbar; Entwürfe ausschließlich über die Superadmin-RPCs.';
COMMENT ON POLICY legal_provision_versions_read ON public.legal_provision_versions IS
  'Normfassungen sind nur lesbar, wenn ihre Fassung veröffentlicht ist.';
