-- Der Tageszettel trug denselben Zustand in mehreren Darstellungen (HTML, Lexical-JSON,
-- Klartext, Erledigungsliste). Ab Fassung 2 gilt: Das HTML ist der Inhalt, `struckLineIds`
-- der Erledigt-Zustand, `plainText` wird immer daraus abgeleitet, und `nodes` ist nur ein
-- Editor-Cache, der beim Lesen verworfen wird, sobald er vom HTML abweicht.
--
-- Diese Migration hebt Bestandszeilen auf Fassung 2, ohne Inhalte umzubauen:
--   * alte `struckLines` gehen vollständig in `struckLineIds` auf (Vereinigung, sortiert),
--   * `struckLines` entfällt danach,
--   * `schemaVersion` wird gesetzt.
-- HTML, `plainText`, `nodes`, `sources`, `resolved` und alle weiteren Felder bleiben
-- unangetastet; Klartext und Editor-Cache gleicht der Client beim nächsten Lesen an das
-- HTML an. Das ist verlustfrei, weil keine Zeile, kein Metadatum und kein Journal
-- entfernt wird – nur die doppelte Erledigungsliste wird zusammengeführt.

UPDATE public.day_slips AS d
   SET data = jsonb_set(
         (d.data - 'struckLines') || jsonb_build_object('schemaVersion', 2),
         '{struckLineIds}',
         COALESCE((
           SELECT jsonb_agg(item ORDER BY item)
             FROM (
               SELECT DISTINCT jsonb_array_elements_text(ids) AS item
                 FROM (
                   SELECT CASE WHEN jsonb_typeof(d.data->'struckLineIds') = 'array' THEN d.data->'struckLineIds' ELSE '[]'::jsonb END AS ids
                   UNION ALL
                   SELECT CASE WHEN jsonb_typeof(d.data->'struckLines') = 'array' THEN d.data->'struckLines' ELSE '[]'::jsonb END
                 ) lists
             ) merged
         ), '[]'::jsonb),
         true
       )
 WHERE jsonb_typeof(d.data) = 'object'
   AND (
     COALESCE(d.data->>'schemaVersion', '') <> '2'
     OR d.data ? 'struckLines'
   );
