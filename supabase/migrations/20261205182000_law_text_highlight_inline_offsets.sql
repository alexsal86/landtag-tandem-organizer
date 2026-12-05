-- Persönliche Markierungen direkt im Normtext.
--
-- Bisher speicherten Markierungen nur den Wortlaut, den Absatz und Kontext.
-- Wiederholte identische Textstellen in derselben Norm und demselben Absatz
-- waren damit nicht eindeutig: Der Unique-Index und das Upsert-Ziel kannten
-- keinen Positionsbezug, und die Oberfläche konnte die gespeicherte Stelle nicht
-- sicher wiederfinden. Jetzt trägt jede neue Markierung Zeichenoffsets im
-- gerenderten Normtext-Abschnitt; alte Markierungen ohne Offsets bleiben
-- lesbar und werden nur bei eindeutigem Kontext farbig eingeordnet.
--
-- Fassungsbindung: Offsets gelten immer für die in version_id gespeicherte
-- Fassung. Der Reader fragt Markierungen nur mit exakter version_id ab und
-- mischt keine Markierungen anderer Fassungen in den Text. Die bestehenden
-- RLS-Regeln (nur die verfassende Person im aktiven Büro) bleiben unverändert;
-- es gibt keine neue Tabelle und keine neuen Schreibrechte.

ALTER TABLE public.law_text_highlights
  ADD COLUMN IF NOT EXISTS quote_start integer;
ALTER TABLE public.law_text_highlights
  ADD COLUMN IF NOT EXISTS quote_end integer;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'law_text_highlights_offsets_check'
      AND conrelid = 'public.law_text_highlights'::regclass
  ) THEN
    ALTER TABLE public.law_text_highlights
      ADD CONSTRAINT law_text_highlights_offsets_check
      CHECK (
        (quote_start IS NULL AND quote_end IS NULL)
        OR (
          quote_start IS NOT NULL
          AND quote_end IS NOT NULL
          AND quote_start >= 0
          AND quote_end > quote_start
        )
      );
  END IF;
END $$;

COMMENT ON COLUMN public.law_text_highlights.quote_start IS
  'Zeichenoffset des markierten Textes im gespeicherten Abschnitt der Fassung; NULL bei älteren Markierungen ohne Positionsbezug.';
COMMENT ON COLUMN public.law_text_highlights.quote_end IS
  'Exklusives Zeichenende zu quote_start; nur gemeinsam mit quote_start gesetzt.';

-- Der bisherige Index unterschied wiederholte identische Textstellen im selben
-- Absatz nicht. Die Offsets gehören deshalb zum eindeutigen Ziel. Ältere Zeilen
-- ohne Offsets bleiben mit -1 kollisionsfrei, weil der alte Index identische
-- Wortlaute im selben Absatz bereits verhindert hat.
DROP INDEX IF EXISTS public.law_text_highlights_unique_idx;

CREATE UNIQUE INDEX IF NOT EXISTS law_text_highlights_unique_idx
  ON public.law_text_highlights (
    tenant_id, user_id, version_id, provision_id, quote,
    coalesce(paragraph_label, ''),
    coalesce(quote_start, -1),
    coalesce(quote_end, -1)
  );

COMMENT ON INDEX public.law_text_highlights_unique_idx IS
  'Persönliche Markierung ist je Büro, Person, Fassung, Norm, Wortlaut, Absatz und Zeichenposition eindeutig; wiederholte Textstellen bleiben getrennte Markierungen.';

CREATE OR REPLACE FUNCTION public.law_text_highlights_list(
  p_tenant uuid,
  p_act uuid,
  p_provision uuid,
  p_version uuid DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_items jsonb;
BEGIN
  PERFORM private.law_annotation_guard(p_tenant, p_act, p_provision);
  SELECT coalesce(jsonb_agg(
    jsonb_build_object(
      'id', h.id,
      'quote', h.quote,
      'context_before', h.context_before,
      'context_after', h.context_after,
      'paragraph_label', h.paragraph_label,
      'version_id', h.version_id,
      'version_label', v.version_label,
      'version_valid_from', v.valid_from,
      'quote_start', h.quote_start,
      'quote_end', h.quote_end,
      'is_other_version', p_version IS NOT NULL AND h.version_id <> p_version,
      'created_at', h.created_at
    )
    ORDER BY h.created_at DESC, h.id
  ), '[]'::jsonb)
  INTO v_items
  FROM public.law_text_highlights h
  LEFT JOIN public.legal_act_versions v ON v.id = h.version_id
  WHERE h.tenant_id = p_tenant
    AND h.user_id = auth.uid()
    AND h.act_id = p_act
    AND h.provision_id = p_provision
    AND (p_version IS NULL OR h.version_id = p_version);

  RETURN jsonb_build_object('items', v_items, 'total', jsonb_array_length(v_items));
END $$;

ALTER FUNCTION public.law_text_highlights_list(uuid, uuid, uuid, uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_text_highlights_list(uuid, uuid, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_text_highlights_list(uuid, uuid, uuid, uuid) TO authenticated, service_role;

-- Die alte 8-stellige Signatur wird entfernt, damit kein alter Client ohne
-- Positionsbezug weiter schreiben kann. Die neue Signatur nimmt die Offsets
-- optional auf; alte Markierungen bleiben ohne Offsets gültig.
DROP FUNCTION IF EXISTS public.law_text_highlight_save(
  uuid, uuid, uuid, uuid, text, text, text, text
);

CREATE OR REPLACE FUNCTION public.law_text_highlight_save(
  p_tenant uuid,
  p_act uuid,
  p_provision uuid,
  p_version uuid,
  p_quote text,
  p_paragraph text DEFAULT NULL,
  p_before text DEFAULT NULL,
  p_after text DEFAULT NULL,
  p_start integer DEFAULT NULL,
  p_end integer DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_quote text := btrim(coalesce(p_quote, ''));
  v_paragraph text := nullif(btrim(coalesce(p_paragraph, '')), '');
  v_before text := coalesce(p_before, '');
  v_after text := coalesce(p_after, '');
  v_row public.law_text_highlights;
BEGIN
  PERFORM private.law_annotation_guard(p_tenant, p_act, p_provision, p_version);
  PERFORM private.law_annotation_validate_text(
    v_quote, v_paragraph, v_before, v_after
  );

  IF (p_start IS NULL) <> (p_end IS NULL) THEN
    RAISE EXCEPTION 'Die Zeichenposition einer Markierung muss Anfang und Ende gemeinsam angeben.'
      USING ERRCODE = '22023';
  END IF;
  IF p_start IS NOT NULL AND (p_start < 0 OR p_end <= p_start) THEN
    RAISE EXCEPTION 'Die Zeichenposition einer Markierung ist ungültig.'
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.law_text_highlights (
    tenant_id, user_id, act_id, provision_id, version_id,
    paragraph_label, quote, quote_start, quote_end,
    context_before, context_after
  ) VALUES (
    p_tenant, auth.uid(), p_act, p_provision, p_version,
    v_paragraph, v_quote, p_start, p_end,
    v_before, v_after
  )
  ON CONFLICT (
    tenant_id, user_id, version_id, provision_id, quote,
    coalesce(paragraph_label, ''),
    coalesce(quote_start, -1),
    coalesce(quote_end, -1)
  )
  DO UPDATE SET
    context_before = excluded.context_before,
    context_after = excluded.context_after,
    updated_at = now()
  RETURNING * INTO v_row;

  RETURN jsonb_build_object(
    'id', v_row.id,
    'quote', v_row.quote,
    'paragraph_label', v_row.paragraph_label,
    'version_id', v_row.version_id,
    'quote_start', v_row.quote_start,
    'quote_end', v_row.quote_end,
    'created_at', v_row.created_at
  );
END $$;

ALTER FUNCTION public.law_text_highlight_save(
  uuid, uuid, uuid, uuid, text, text, text, text, integer, integer
) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_text_highlight_save(
  uuid, uuid, uuid, uuid, text, text, text, text, integer, integer
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_text_highlight_save(
  uuid, uuid, uuid, uuid, text, text, text, text, integer, integer
) TO authenticated, service_role;

COMMENT ON FUNCTION public.law_text_highlight_save(
  uuid, uuid, uuid, uuid, text, text, text, text, integer, integer
) IS
  'Speichert oder aktualisiert eine persönliche Markierung mit exakter Zeichenposition ausschließlich im angegebenen Büro; dieselbe Textstelle in einer anderen Fassung bleibt getrennt.';

-- Beim ausdrücklichen Übernehmen in eine andere Fassung sind die Offsets der
-- Quellfassung nicht übertragbar. Die Zielmarkierung entsteht ohne Offsets und
-- wird nur bei eindeutigem Kontext farbig eingeordnet; der Wortlaut bleibt
-- geprüft, und fremde Fassungen oder Büros werden nie berührt.
CREATE OR REPLACE FUNCTION public.law_text_highlight_carry(
  p_tenant uuid,
  p_highlight uuid,
  p_target_version uuid
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_source public.law_text_highlights;
  v_row public.law_text_highlights;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Bitte anmelden.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_source
  FROM public.law_text_highlights
  WHERE id = p_highlight AND tenant_id = p_tenant AND user_id = auth.uid();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Die Markierung existiert nicht für dieses Konto.'
      USING ERRCODE = '23503';
  END IF;
  PERFORM private.law_annotation_guard(
    p_tenant, v_source.act_id, v_source.provision_id, p_target_version
  );
  IF NOT public.law_provision_text_present(
    v_source.act_id, v_source.provision_id, p_target_version, v_source.quote
  ) THEN
    RAISE EXCEPTION 'Der markierte Text steht in der gewählten Fassung nicht mehr; die Markierung bleibt an ihrer Ursprungsfassung.'
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.law_text_highlights (
    tenant_id, user_id, act_id, provision_id, version_id,
    paragraph_label, quote, quote_start, quote_end,
    context_before, context_after
  ) VALUES (
    p_tenant, auth.uid(), v_source.act_id, v_source.provision_id, p_target_version,
    v_source.paragraph_label, v_source.quote, NULL, NULL,
    v_source.context_before, v_source.context_after
  )
  ON CONFLICT (
    tenant_id, user_id, version_id, provision_id, quote,
    coalesce(paragraph_label, ''),
    coalesce(quote_start, -1),
    coalesce(quote_end, -1)
  )
  DO UPDATE SET updated_at = now()
  RETURNING * INTO v_row;

  RETURN jsonb_build_object(
    'id', v_row.id,
    'version_id', v_row.version_id,
    'quote_start', v_row.quote_start,
    'quote_end', v_row.quote_end
  );
END $$;

ALTER FUNCTION public.law_text_highlight_carry(uuid, uuid, uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.law_text_highlight_carry(uuid, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.law_text_highlight_carry(uuid, uuid, uuid) TO authenticated, service_role;

COMMENT ON FUNCTION public.law_text_highlight_carry(uuid, uuid, uuid) IS
  'Übernimmt eine persönliche Markierung innerhalb ihres Büros auf eine andere Fassung, sofern der Wortlaut dort noch steht; Offsets werden nicht aus der Quellfassung übernommen.';
