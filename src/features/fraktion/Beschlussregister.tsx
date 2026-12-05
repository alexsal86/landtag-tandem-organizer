import { useEffect, useMemo, useState } from "react";
import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, CheckCircle2, Gavel, Landmark, Search, Send, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useActionPermission } from "@/hooks/useActionPermission";
import { useTenant } from "@/hooks/useTenant";
import { berlinDayKey } from "@/utils/berlinDate";
import {
  completeDecisionUmsetzung,
  loadDecisionRegister,
  saveDecisionUmsetzung,
} from "@/features/decisions/api";
import {
  REGISTER_BEREICH_LABEL,
  REGISTER_PHASE_LABEL,
  REGISTER_VERFAHRENSART_LABEL,
  registerErgebnisLabel,
  registerFilterAnzahl,
  registerFolgeaufgabenLabel,
  registerSeiteAnhaengen,
  registerVeroeffentlichungLabel,
  umsetzungsFortschritt,
  type RegisterBereich,
  type RegisterEintrag,
  type RegisterFilter,
  type RegisterPhase,
  type RegisterUmsetzungsStatus,
  type RegisterVerfahrensart,
} from "./registerModel";

const PHASEN: RegisterPhase[] = ["voting", "questions", "decided", "implementation", "archived"];
const ARTEN: RegisterVerfahrensart[] = ["beschluss", "mitzeichnung", "fachliche_freigabe"];

function datum(value: string | null): string {
  if (!value) return "ohne Datum";
  return new Date(value).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });
}

function stepStatusLabel(status: RegisterUmsetzungsStatus): string {
  switch (status) {
    case "offen": return "Offen";
    case "laufend": return "Laufend";
    case "erledigt": return "Erledigt";
    default: return "Verworfen";
  }
}

/** Beschlusskarte mit Fassung, Runden, Zuständigkeiten, Veröffentlichungen und Umsetzungsverfolgung. */
function Beschlusskarte({
  eintrag,
  verwalten,
  onStep,
  onComplete,
}: {
  eintrag: RegisterEintrag;
  verwalten: boolean;
  onStep: (eintrag: RegisterEintrag) => void;
  onComplete: (eintrag: RegisterEintrag, stepId: string) => void;
}) {
  const fortschritt = umsetzungsFortschritt(eintrag.umsetzung.schritte);
  const folgeaufgabe = registerFolgeaufgabenLabel(eintrag.folgeaufgaben);
  const veroeffentlichung = registerVeroeffentlichungLabel(eintrag.veroeffentlichungen);
  return (
    <Card>
      <CardContent className="space-y-3 pt-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="space-y-1">
            <div className="font-medium">{eintrag.title}</div>
            <div className="text-xs text-muted-foreground">
              {eintrag.verfahrensart ? REGISTER_VERFAHRENSART_LABEL[eintrag.verfahrensart] : "Entscheidung"}
              {" · "}
              {eintrag.is_participant ? (eintrag.has_responded ? "eigene Stimme abgegeben" : "eigene Stimme offen") : "nicht beteiligt"}
              {eintrag.fassung ? ` · Fassung ${eintrag.fassung.draft} (${eintrag.fassung.hash.slice(0, 10)})` : ""}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant={eintrag.phase === "archived" ? "secondary" : "outline"}>
              {REGISTER_PHASE_LABEL[eintrag.phase]}
            </Badge>
            <Badge variant="outline">{registerErgebnisLabel(eintrag)}</Badge>
            {eintrag.priority > 0 && <Badge variant="destructive">Priorität {eintrag.priority}</Badge>}
          </div>
        </div>

        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <Gavel className="h-3.5 w-3.5" /> festgestellt: {datum(eintrag.decided_at)}
          </span>
          <span className="inline-flex items-center gap-1">
            <CalendarClock className="h-3.5 w-3.5" /> Frist: {datum(eintrag.response_deadline)}
          </span>
          {eintrag.zustaendigkeiten.length > 0 && (
            <span className="inline-flex items-center gap-1">
              <Users className="h-3.5 w-3.5" />
              {eintrag.zustaendigkeiten.map((z) => `${z.name ?? "Person"} (${z.rolle})`).join(", ")}
            </span>
          )}
          {eintrag.arbeitskreise.length > 0 && (
            <span className="inline-flex items-center gap-1">
              <Landmark className="h-3.5 w-3.5" />
              {eintrag.arbeitskreise.map((kreis) => kreis.name).join(", ")}
            </span>
          )}
          {veroeffentlichung && <span className="inline-flex items-center gap-1"><Send className="h-3.5 w-3.5" /> {veroeffentlichung}</span>}
          {folgeaufgabe && <span className="text-amber-700">{folgeaufgabe}</span>}
        </div>

        {eintrag.runden.length > 0 && (
          <div className="rounded-md border p-2 text-xs">
            <div className="mb-1 font-medium">Rundenhistorie</div>
            <ul className="space-y-0.5 text-muted-foreground">
              {eintrag.runden.map((runde) => (
                <li key={runde.id}>
                  Runde {runde.runde}: {runde.entscheidung}
                  {runde.decided_at ? ` · ${datum(runde.decided_at)}` : ""}
                  {` · Entwurf ${runde.entwurf_version}`}
                </li>
              ))}
            </ul>
          </div>
        )}

        {eintrag.veroeffentlichungen.length > 0 && (
          <div className="rounded-md border p-2 text-xs">
            <div className="mb-1 font-medium">Veröffentlichungen</div>
            <ul className="space-y-0.5 text-muted-foreground">
              {eintrag.veroeffentlichungen.map((paket) => (
                <li key={paket.id}>
                  {paket.recipient_tenant_name} · {paket.status === "published" ? "veröffentlicht" : "widerrufen"} am {datum(paket.published_at)}
                </li>
              ))}
            </ul>
          </div>
        )}

        {eintrag.decided_at && (
          <div className="space-y-2 rounded-md border p-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-medium">
                Umsetzungsverfolgung · {fortschritt.erledigt}/{fortschritt.gesamt} erledigt ({fortschritt.prozent}%)
                {eintrag.umsetzung.begonnen ? " · begonnen" : " · noch nicht begonnen"}
              </div>
              {verwalten && (
                <Button size="sm" variant="outline" onClick={() => onStep(eintrag)}>
                  Schritt ergänzen
                </Button>
              )}
            </div>
            {eintrag.umsetzung.schritte.length === 0 ? (
              <div className="text-muted-foreground">Noch keine Umsetzungsschritte erfasst.</div>
            ) : (
              <ul className="space-y-1">
                {eintrag.umsetzung.schritte.map((schritt) => (
                  <li key={schritt.id} className="flex flex-wrap items-center justify-between gap-2">
                    <span>
                      {schritt.bezeichnung}
                      {` · ${stepStatusLabel(schritt.status)}`}
                      {schritt.faellig_am ? ` · fällig ${datum(schritt.faellig_am)}` : ""}
                      {schritt.verantwortlich_name ? ` · ${schritt.verantwortlich_name}` : ""}
                    </span>
                    {verwalten && schritt.status !== "erledigt" && (
                      <Button size="sm" variant="ghost" onClick={() => onComplete(eintrag, schritt.id)}>
                        <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> erledigt
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function Beschlussregister() {
  const { currentTenant } = useTenant();
  const tenantId = currentTenant?.id;
  const queryClient = useQueryClient();
  const verwalten = useActionPermission("fraktion.decisions.manage").allowed;

  const [bereich, setBereich] = useState<RegisterBereich>("alle");
  const [suche, setSuche] = useState("");
  const [gesuchteSuche, setGesuchteSuche] = useState("");
  const [filter, setFilter] = useState<RegisterFilter>({});
  const [stepFor, setStepFor] = useState<RegisterEintrag | null>(null);
  const [stepForm, setStepForm] = useState({ bezeichnung: "", status: "offen" as RegisterUmsetzungsStatus, faellig: "" });
  const heute = berlinDayKey(new Date());

  useEffect(() => {
    const timer = window.setTimeout(() => setGesuchteSuche(suche.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [suche]);

  const register = useInfiniteQuery({
    queryKey: ["fraktion-beschlussregister", tenantId, bereich, gesuchteSuche, filter],
    enabled: Boolean(tenantId),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => loadDecisionRegister({
      tenantId: tenantId!,
      bereich,
      search: gesuchteSuche,
      cursor: pageParam,
      filter,
    }),
    getNextPageParam: (last) => last.next_cursor,
  });

  const eintraege = useMemo(
    () => register.data?.pages.reduce<RegisterEintrag[]>(
      (alle, seite) => registerSeiteAnhaengen(alle, seite.items), [],
    ) ?? [],
    [register.data],
  );
  const counts = register.data?.pages[0]?.counts;

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["fraktion-beschlussregister"] });

  const stepSave = useMutation({
    mutationFn: () => saveDecisionUmsetzung({
      tenantId: tenantId!,
      decisionId: stepFor!.id,
      bezeichnung: stepForm.bezeichnung,
      status: stepForm.status,
      faelligAm: stepForm.faellig || null,
    }),
    onSuccess: () => { setStepFor(null); invalidate(); },
  });

  const stepComplete = useMutation({
    mutationFn: ({ eintrag, stepId }: { eintrag: RegisterEintrag; stepId: string }) => {
      const schritt = eintrag.umsetzung.schritte.find((item) => item.id === stepId)!;
      return completeDecisionUmsetzung({ tenantId: tenantId!, decisionId: eintrag.id, step: schritt });
    },
    onSuccess: invalidate,
  });

  const aktiveFilter = registerFilterAnzahl(filter);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[240px] flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            value={suche}
            onChange={(event) => setSuche(event.target.value)}
            placeholder="Beschluss, Beschreibung oder Aufgabe suchen"
            className="pl-8"
          />
        </div>
        <select
          className="h-9 rounded-md border bg-background px-2 text-sm"
          value={bereich}
          onChange={(event) => setBereich(event.target.value as RegisterBereich)}
        >
          {(Object.keys(REGISTER_BEREICH_LABEL) as RegisterBereich[]).map((value) => (
            <option key={value} value={value}>{REGISTER_BEREICH_LABEL[value]}</option>
          ))}
        </select>
      </div>

      <div className="flex flex-wrap gap-2 text-sm">
        <select
          className="h-8 rounded-md border bg-background px-2"
          value={filter.phase ?? ""}
          onChange={(event) => setFilter((current) => ({ ...current, phase: (event.target.value || undefined) as RegisterPhase | undefined }))}
        >
          <option value="">Alle Phasen</option>
          {PHASEN.map((phase) => <option key={phase} value={phase}>{REGISTER_PHASE_LABEL[phase]}</option>)}
        </select>
        <select
          className="h-8 rounded-md border bg-background px-2"
          value={filter.verfahrensart ?? ""}
          onChange={(event) => setFilter((current) => ({ ...current, verfahrensart: (event.target.value || undefined) as RegisterVerfahrensart | undefined }))}
        >
          <option value="">Alle Verfahrensarten</option>
          {ARTEN.map((art) => <option key={art} value={art}>{REGISTER_VERFAHRENSART_LABEL[art]}</option>)}
        </select>
        <select
          className="h-8 rounded-md border bg-background px-2"
          value={filter.umsetzung ?? ""}
          onChange={(event) => setFilter((current) => ({ ...current, umsetzung: (event.target.value || undefined) as RegisterFilter["umsetzung"] }))}
        >
          <option value="">Umsetzung: alle</option>
          <option value="offen">Umsetzung offen</option>
          <option value="laufend">Umsetzung laufend</option>
          <option value="erledigt">Umsetzung erledigt</option>
          <option value="keine">Noch nicht festgestellt</option>
        </select>
        <select
          className="h-8 rounded-md border bg-background px-2"
          value={filter.folgeaufgabe ?? ""}
          onChange={(event) => setFilter((current) => ({ ...current, folgeaufgabe: (event.target.value || undefined) as RegisterFilter["folgeaufgabe"] }))}
        >
          <option value="">Folgeaufgaben: alle</option>
          <option value="offen">offene Folgeaufgabe</option>
          <option value="fehlgeschlagen">fehlgeschlagene Folgeaufgabe</option>
          <option value="keine">ohne Folgeaufgabe</option>
        </select>
        <select
          className="h-8 rounded-md border bg-background px-2"
          value={filter.veroeffentlicht === undefined ? "" : filter.veroeffentlicht ? "ja" : "nein"}
          onChange={(event) => setFilter((current) => ({
            ...current,
            veroeffentlicht: event.target.value === "" ? undefined : event.target.value === "ja",
          }))}
        >
          <option value="">Veröffentlichung: alle</option>
          <option value="ja">veröffentlicht</option>
          <option value="nein">nicht veröffentlicht</option>
        </select>
        <Input
          type="date"
          className="h-8 w-[150px]"
          value={filter.von ?? ""}
          onChange={(event) => setFilter((current) => ({ ...current, von: event.target.value || undefined }))}
          aria-label="Zeitraum ab"
        />
        <Input
          type="date"
          className="h-8 w-[150px]"
          value={filter.bis ?? ""}
          max={heute}
          onChange={(event) => setFilter((current) => ({ ...current, bis: event.target.value || undefined }))}
          aria-label="Zeitraum bis"
        />
        {aktiveFilter > 0 && (
          <Button size="sm" variant="ghost" onClick={() => setFilter({})}>
            {aktiveFilter} Filter löschen
          </Button>
        )}
      </div>

      <div className="grid gap-2 text-sm sm:grid-cols-3">
        <div className="rounded-md border p-2">Laufend: <strong>{counts?.laufend ?? 0}</strong></div>
        <div className="rounded-md border p-2">Abgeschlossen: <strong>{counts?.abgeschlossen ?? 0}</strong></div>
        <div className="rounded-md border p-2">Gesamt: <strong>{counts?.gesamt ?? 0}</strong></div>
      </div>

      {register.isLoading ? (
        <div className="text-sm text-muted-foreground">Beschlussregister wird geladen…</div>
      ) : register.isError ? (
        <div className="text-sm text-destructive">Das Beschlussregister konnte nicht geladen werden.</div>
      ) : eintraege.length === 0 ? (
        <div className="text-sm text-muted-foreground">Keine Beschlüsse zu Suche und Filtern.</div>
      ) : (
        <div className="space-y-3">
          {eintraege.map((eintrag) => (
            <Beschlusskarte
              key={eintrag.id}
              eintrag={eintrag}
              verwalten={verwalten}
              onStep={(gewaehlt) => {
                setStepFor(gewaehlt);
                setStepForm({ bezeichnung: "", status: "offen", faellig: "" });
              }}
              onComplete={(gewaehlt, stepId) => stepComplete.mutate({ eintrag: gewaehlt, stepId })}
            />
          ))}
          {register.hasNextPage && (
            <Button
              variant="outline"
              disabled={register.isFetchingNextPage}
              onClick={() => register.fetchNextPage()}
            >
              {register.isFetchingNextPage ? "Weitere laden…" : "Weitere Beschlüsse laden"}
            </Button>
          )}
        </div>
      )}

      {stepFor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md space-y-3 rounded-lg bg-background p-4 shadow-lg">
            <div className="font-medium">Umsetzungsschritt zu „{stepFor.title}“</div>
            <Input
              placeholder="Bezeichnung"
              value={stepForm.bezeichnung}
              onChange={(event) => setStepForm((current) => ({ ...current, bezeichnung: event.target.value }))}
            />
            <select
              className="h-9 w-full rounded-md border bg-background px-2 text-sm"
              value={stepForm.status}
              onChange={(event) => setStepForm((current) => ({ ...current, status: event.target.value as RegisterUmsetzungsStatus }))}
            >
              <option value="offen">Offen</option>
              <option value="laufend">Laufend</option>
              <option value="erledigt">Erledigt</option>
              <option value="verworfen">Verworfen</option>
            </select>
            <Input
              type="date"
              value={stepForm.faellig}
              onChange={(event) => setStepForm((current) => ({ ...current, faellig: event.target.value }))}
            />
            {stepSave.isError && <div className="text-xs text-destructive">Der Schritt konnte nicht gespeichert werden.</div>}
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setStepFor(null)}>Abbrechen</Button>
              <Button
                disabled={!stepForm.bezeichnung.trim() || stepSave.isPending}
                onClick={() => stepSave.mutate()}
              >
                Speichern
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
