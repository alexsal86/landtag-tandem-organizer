-- Selbsttest „Vertraulichkeit: strenge Stufe bleibt außen vor, Teilnehmerrolle
-- steuert Schreiben“ (Szenario case-item-lifecycle, Schritt access-rules) meldet
--   cannot execute INSERT in a read-only transaction.
--
-- Ursache: `public.case_item_access_selftest` ist ein SQL-Wrapper und war als
-- STABLE deklariert. PostgREST führt STABLE- und IMMUTABLE-Funktionen auch bei
-- POST in einer READ ONLY-Transaktion aus (PostgREST, „Access Mode on
-- Functions“). Die gerufene `private.case_item_access_selftest` legt seit
-- 20261202270000 Prüfdaten an und rollt sie am Ende zurück; in der schreibgeschützten
-- Transaktion scheitert schon das erste INSERT mit SQLSTATE 25006. Die vorherige
-- Meldung „Nicht erfüllt: ok“ kam aus der Fassung ohne Schreibzugriffe.
--
-- Alle übrigen Selbsttest-Einstiege sind VOLATILE; dieser Wrapper wird deshalb
-- ausdrücklich als VOLATILE neu ausgeliefert. Am Verhalten der Funktion ändert
-- sich nichts: sie reicht nur an die private Umsetzung weiter.

create or replace function public.case_item_access_selftest(p_tenant uuid) returns jsonb
    language sql volatile
    set search_path to 'pg_catalog', 'public'
    as $$
  select private.case_item_access_selftest(p_tenant);
$$;

comment on function public.case_item_access_selftest(uuid) is
  'Selbsttest-Einstieg für Vertraulichkeits- und Teilnehmerregeln. VOLATILE, weil die private Umsetzung Prüfdaten anlegt und zurückrollt; als STABLE liefe der Aufruf über PostgREST in einer READ ONLY-Transaktion.';

-- PostgREST hält die Volatilität im Schema-Cache; ohne Neuladen bliebe die
-- alte, schreibgeschützte Ausführung bestehen.
notify pgrst, 'reload schema';
