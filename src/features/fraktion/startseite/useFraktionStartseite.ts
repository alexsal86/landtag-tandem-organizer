import { useQuery } from "@tanstack/react-query";
import { loadDecisionStartOverview } from "@/features/decisions/api";
import { useActionPermission } from "@/hooks/useActionPermission";
import { useAuth } from "@/hooks/useAuth";
import { useResolvedUserRole } from "@/hooks/useResolvedUserRole";
import { useTenant } from "@/hooks/useTenant";
import { berlinDayKey } from "@/utils/berlinDate";
import { fetchArbeitskreisUebersicht } from "../api";
import { fetchBeraterOverview } from "../beraterApi";
import {
  arbeitskreisZustaendigkeiten,
  folgeaufgaben,
  laufendeGesetzesvorhaben,
  offeneBeschluesse,
  offeneMitzeichnungen,
  parlamentarischeFristen,
  persoenlicheWiedervorlagen,
  startseitenBereiche,
  startseitenKennzahlen,
  startseitenRolle,
  type RegisterEintrag,
} from "./startseiteModel";

/**
 * Lädt die Startseite aus den bestehenden Quellen: Beschlussregister
 * (`get_decision_page` + Fraktionsfassungen), Berater-Werkbank und
 * Arbeitskreisübersicht. Es gibt keine eigene Dashboard-Abfrage und keine
 * Auswertung interner Büroaktivitäten.
 */
export function useFraktionStartseite() {
  const { currentTenant } = useTenant();
  const { user } = useAuth();
  const { fraktionRole } = useResolvedUserRole();
  const tenantId = currentTenant?.id;
  const rolle = startseitenRolle(fraktionRole);
  const heute = berlinDayKey(new Date());
  const bereiche = startseitenBereiche(rolle);

  const decisionsPerm = useActionPermission("fraktion.decisions.read");
  const beraterPerm = useActionPermission("fraktion.berater.read");
  const kreisePerm = useActionPermission("fraktion.arbeitskreise.read");

  // Vollständige serverseitige Projektion statt der früheren 50-Zeilen-Abfrage.
  const register = useQuery({
    queryKey: ["fraktion-startseite-register", tenantId, user?.id],
    enabled: Boolean(tenantId && user?.id && decisionsPerm.allowed),
    queryFn: () => loadDecisionStartOverview({ tenantId: tenantId! }),
  });

  const vorgaenge = useQuery({
    queryKey: ["fraktion-startseite-vorgaenge", tenantId],
    enabled: Boolean(tenantId && beraterPerm.allowed),
    queryFn: () => fetchBeraterOverview(tenantId!),
  });

  const uebersicht = useQuery({
    queryKey: ["fraktion-startseite-arbeitskreise", tenantId],
    enabled: Boolean(tenantId && kreisePerm.allowed),
    queryFn: () => fetchArbeitskreisUebersicht(tenantId!),
  });

  const decisions: RegisterEintrag[] = (register.data?.laufende ?? []).map((decision) => ({
    id: decision.id,
    title: decision.title,
    status: decision.status,
    procedure_kind: decision.verfahrensart ?? undefined,
    response_deadline: decision.response_deadline,
    isParticipant: decision.is_participant,
    hasResponded: decision.has_responded,
    priority: decision.priority,
    task: decision.task,
    decided_at: decision.decided_at,
    followUpPending: decision.follow_up_pending,
    followUpFailed: decision.follow_up_failed,
  }));
  const vorhaben = vorgaenge.data ?? [];
  const arbeitskreise = uebersicht.data?.arbeitskreise ?? [];

  const bereichsDaten = {
    gesetzesvorhaben: laufendeGesetzesvorhaben(vorhaben),
    mitzeichnungen: offeneMitzeichnungen(decisions, user?.id, heute),
    fristen: parlamentarischeFristen(
      arbeitskreise,
      bereiche.find((bereich) => bereich.id === "fristen")?.umfang ?? "alle",
      user?.id,
    ),
    arbeitskreise: arbeitskreisZustaendigkeiten(arbeitskreise, user?.id),
    beschluesse: offeneBeschluesse(decisions),
    folgeaufgaben: folgeaufgaben(decisions),
    wiedervorlagen: persoenlicheWiedervorlagen(uebersicht.data),
  };

  return {
    rolle,
    heute,
    bereiche,
    bereichsDaten,
    kennzahlen: startseitenKennzahlen({
      role: rolle,
      userId: user?.id,
      heute,
      decisions,
      vorgaenge: vorhaben,
      uebersicht: uebersicht.data,
      entscheidungen: register.data?.kennzahlen
        ? {
            mitzeichnungen: register.data.kennzahlen.mitzeichnungen,
            beschluesse: register.data.kennzahlen.beschluesse,
            folgeaufgaben: register.data.kennzahlen.folgeaufgaben,
          }
        : undefined,
    }),
    isLoading: register.isLoading || vorgaenge.isLoading || uebersicht.isLoading,
    error: register.isError || vorgaenge.isError || uebersicht.isError,
  };
}
