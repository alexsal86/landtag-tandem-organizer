import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  BookOpenCheck,
  CalendarDays,
  CheckCircle2,
  ExternalLink,
  FileSignature,
  Gavel,
  Landmark,
  Loader2,
  LockKeyhole,
  Plus,
  Scale,
  Send,
  ShieldCheck,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { DossierDetailView } from "@/features/dossiers/components/DossierDetailView";
import { useDossiers } from "@/features/dossiers/hooks/useDossiers";
import { usePersonalDecisionContexts } from "@/features/decisions/usePersonalDecisionContexts";
import { listExchangePartners } from "@/features/exchange/api";
import { LawDetail } from "@/features/knowledge/laws/components/LawDetail";
import { LawSearchBar } from "@/features/knowledge/laws/components/LawSearchBar";
import { useLegalAct } from "@/features/knowledge/laws/hooks";
import { StandaloneDecisionCreator } from "@/components/task-decisions/StandaloneDecisionCreator";
import { TaskDecisionDetails } from "@/components/task-decisions/TaskDecisionDetails";
import { useActionPermission } from "@/hooks/useActionPermission";
import { useTenant } from "@/hooks/useTenant";
import { notify } from "@/lib/notify";
import { cn } from "@/lib/utils";
import {
  fetchBeraterOverview,
  linkBeraterDecision,
  lockBeraterEntwurf,
  publishBeraterVorgang,
  saveBeraterEntwurf,
  saveBeraterVorgang,
  type BeraterStatus,
  type BeraterVorgang,
} from "./beraterApi";

const STEP_ORDER = ["analyse", "dossier", "entwurf", "verfahren", "veroeffentlichung"] as const;
type Step = (typeof STEP_ORDER)[number];

const STEP_LABELS: Record<Step, string> = {
  analyse: "Fachliche Analyse",
  dossier: "Dossier & Position",
  entwurf: "Antragsentwurf",
  verfahren: "Mitzeichnung & Beschluss",
  veroeffentlichung: "Veröffentlichung",
};

const STATUS_LABELS: Record<BeraterStatus, string> = {
  analyse: "Analyse",
  entwurf: "Entwurf",
  festgestellt: "Fassung festgestellt",
  mitzeichnung: "Mitzeichnung",
  beschluss: "Beschluss",
  freigabe: "Fachliche Freigabe",
  beschlossen: "Beschlossen",
  veroeffentlicht: "Veröffentlicht",
};

function statusVariant(status: BeraterStatus): "default" | "secondary" | "outline" | "destructive" {
  if (status === "veroeffentlicht" || status === "beschlossen" || status === "festgestellt") return "default";
  if (status === "analyse") return "outline";
  return "secondary";
}

function stepIndex(item: BeraterVorgang): number {
  if (item.package_id) return 4;
  if (item.decision_id) return 3;
  if (item.draft?.status === "festgelegt") return 2;
  if (item.draft) return 2;
  return 0;
}

function decisionKindLabel(kind: BeraterVorgang["verfahrensart"]): string {
  if (kind === "beschluss") return "Beschluss";
  if (kind === "fachliche_freigabe") return "Fachliche Freigabe";
  return "Mitzeichnung";
}

export function BeraterWerkbank() {
  const queryClient = useQueryClient();
  const { currentTenant } = useTenant();
  const tenantId = currentTenant?.id;
  const read = useActionPermission("fraktion.berater.read");
  const manage = useActionPermission("fraktion.berater.manage");
  const { data: dossiers = [] } = useDossiers();
  const decisionContexts = usePersonalDecisionContexts().contexts;

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState(false);
  const [step, setStep] = useState<Step>("analyse");
  const [title, setTitle] = useState("");
  const [dossierId, setDossierId] = useState("");
  const [rechtsaktId, setRechtsaktId] = useState<string | null>(null);
  const [lawQuery, setLawQuery] = useState("");
  const [parlisReferenz, setParlisReferenz] = useState("");
  const [draftText, setDraftText] = useState("");
  const [draftError, setDraftError] = useState("");
  const [decisionOpen, setDecisionOpen] = useState(false);
  const [decisionDetailsOpen, setDecisionDetailsOpen] = useState(false);
  const [recipientId, setRecipientId] = useState("");
  const [publishTitle, setPublishTitle] = useState("");
  const [publishBody, setPublishBody] = useState("");
  const [publishOutcome, setPublishOutcome] = useState("");
  const [publishDate, setPublishDate] = useState(new Date().toISOString().slice(0, 10));
  const [publishError, setPublishError] = useState("");

  const overview = useQuery({
    queryKey: ["fraktion-berater", tenantId],
    enabled: Boolean(tenantId && read.allowed),
    queryFn: () => fetchBeraterOverview(tenantId!),
  });

  const items = useMemo(() => overview.data ?? [], [overview.data]);
  const selected = useMemo(
    () => (creating ? null : items.find((item) => item.id === selectedId) ?? items[0] ?? null),
    [creating, items, selectedId],
  );
  const dossier = useMemo(
    () => dossiers.find((entry) => entry.id === selected?.dossier_id) ?? null,
    [dossiers, selected?.dossier_id],
  );
  const formAct = useLegalAct(rechtsaktId);
  const partners = useQuery({
    queryKey: ["fraktion-berater-partner", tenantId],
    enabled: Boolean(tenantId && selected && step === "veroeffentlichung"),
    queryFn: () => listExchangePartners(tenantId!),
  });

  useEffect(() => {
    if (selected?.draft) {
      setDraftText(selected.draft.text);
      setPublishBody(selected.draft.text.slice(0, 20000));
    } else {
      setDraftText("");
      setPublishBody("");
    }
    setDraftError("");
    setPublishError("");
  }, [selected]);

  useEffect(() => {
    if (selected) setStep(STEP_ORDER[stepIndex(selected)]);
    setPublishTitle(selected?.titel ?? "");
  }, [selected]);

  useEffect(() => {
    if (!recipientId && partners.data?.[0]) setRecipientId(partners.data[0].id);
  }, [partners.data, recipientId]);

  const saveItem = useMutation({
    mutationFn: () =>
      saveBeraterVorgang(tenantId!, {
        id: editing ? selected?.id : undefined,
        titel: title,
        dossierId,
        rechtsaktId,
        parlisReferenz,
      }),
    onSuccess: async (id) => {
      await queryClient.invalidateQueries({ queryKey: ["fraktion-berater", tenantId] });
      setSelectedId(id);
      setCreating(false);
      setEditing(false);
      setTitle("");
      setDossierId("");
      setRechtsaktId(null);
      setLawQuery("");
      setParlisReferenz("");
      notify.success("Beratungsvorgang gespeichert");
    },
    onError: (error) => notify.error(error.message),
  });

  const saveDraft = useMutation({
    mutationFn: () => saveBeraterEntwurf(tenantId!, selected!.id, draftText),
    onSuccess: async (draft) => {
      setDraftText(draft.text);
      setDraftError("");
      await queryClient.invalidateQueries({ queryKey: ["fraktion-berater", tenantId] });
      notify.success(`Entwurfsfassung ${draft.version} gespeichert`);
    },
    onError: (error) => setDraftError(error.message),
  });

  const lockDraft = useMutation({
    mutationFn: () => lockBeraterEntwurf(tenantId!, selected!.id, selected!.draft!.id),
    onSuccess: async () => {
      setDraftError("");
      await queryClient.invalidateQueries({ queryKey: ["fraktion-berater", tenantId] });
      notify.success("Fassung festgestellt");
    },
    onError: (error) => setDraftError(error.message),
  });

  const linkDecision = useMutation({
    mutationFn: (decisionId: string) => linkBeraterDecision(tenantId!, selected!.id, decisionId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["fraktion-berater", tenantId] });
      await queryClient.invalidateQueries({ queryKey: ["decision-overview"] });
      notify.success("Fraktionsverfahren mit der Werkbank verknüpft");
    },
    onError: (error) => notify.error(error.message),
  });

  const publish = useMutation({
    mutationFn: () =>
      publishBeraterVorgang(tenantId!, {
        vorgangId: selected!.id,
        recipientTenantId: recipientId,
        titel: publishTitle,
        body: publishBody,
        decisionOutcome: publishOutcome,
        decisionDate: publishDate,
      }),
    onSuccess: async () => {
      setPublishError("");
      await queryClient.invalidateQueries({ queryKey: ["fraktion-berater", tenantId] });
      notify.success("Beschlusszusammenfassung veröffentlicht");
    },
    onError: (error) => setPublishError(error.message),
  });

  if (!read.allowed) {
    return (
      <p role="status" className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
        Für die Berater-Werkbank fehlt die ausdrückliche Fraktionsfreigabe.
      </p>
    );
  }

  const openCreate = () => {
    setCreating(true);
    setEditing(false);
    setTitle("");
    setDossierId(dossiers[0]?.id ?? "");
    setRechtsaktId(null);
    setLawQuery("");
    setParlisReferenz("");
    setSelectedId(null);
  };

  const openEdit = () => {
    if (!selected) return;
    setCreating(false);
    setEditing(true);
    setTitle(selected.titel);
    setDossierId(selected.dossier_id);
    setRechtsaktId(selected.rechtsakt_id);
    setLawQuery("");
    setParlisReferenz(selected.parlis_referenz ?? "");
  };

  const canEditItem = manage.allowed && (!selected || (!selected.decision_id && !selected.package_id));
  const latestDraft = selected?.draft ?? null;
  const locked = latestDraft?.status === "festgelegt";
  const canStartDecision = Boolean(manage.allowed && locked && selected && !selected.decision_id && !selected.package_id);
  const canPublish = Boolean(
    manage.allowed
      && selected?.decision_id
      && selected.decided_at
      && !selected.package_id,
  );

  return (
    <section className="space-y-5" aria-labelledby="berater-werkbank-heading">
      <div className="flex flex-wrap items-start justify-between gap-3 rounded-lg border bg-muted/20 p-4">
        <div className="space-y-1">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Interne Werkbank</p>
          <h2 id="berater-werkbank-heading" className="text-xl font-semibold">Parlamentarische Berater-Werkbank</h2>
          <p className="max-w-3xl text-sm text-muted-foreground">
            Ein durchgängiger Vorgang von der Rechts- und Dossieranalyse über die festgestellte
            Antragsfassung und das Fraktionsverfahren bis zur Veröffentlichung. Analysen, Positionen
            und Talking Points bleiben in ihren bestehenden Fachansichten; veröffentlicht wird nur
            die ausdrücklich freigegebene Beschlusszusammenfassung über den Austauschdienst.
          </p>
        </div>
        {manage.allowed && (
          <Button onClick={openCreate}>
            <Plus className="mr-2 h-4 w-4" /> Neuer Vorgang
          </Button>
        )}
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
        <aside className="space-y-3" aria-label="Beratungsvorgänge">
          {overview.isPending && <p role="status" className="text-sm text-muted-foreground">Vorgänge werden geladen …</p>}
          {overview.isError && <p role="alert" className="text-sm text-destructive">{overview.error.message}</p>}
          {!overview.isPending && items.length === 0 && !creating && (
            <div className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
              Noch kein Beratungsvorgang. Beginnen Sie mit einem Dossier und optional einem zentralen Rechtsakt.
            </div>
          )}
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setSelectedId(item.id);
                setCreating(false);
                setEditing(false);
              }}
              className={cn(
                "w-full rounded-lg border p-3 text-left transition-colors hover:bg-muted/60",
                selected?.id === item.id && !creating && "border-primary bg-primary/5",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="font-medium">{item.titel}</span>
                <Badge variant={statusVariant(item.status)}>{STATUS_LABELS[item.status]}</Badge>
              </div>
              <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{item.dossier_titel}</p>
              <p className="mt-2 text-xs text-muted-foreground">
                {item.draft ? `Fassung ${item.draft.version}` : "Noch kein Entwurf"}
                {item.decision_id ? ` · ${decisionKindLabel(item.verfahrensart)}` : ""}
              </p>
            </button>
          ))}
        </aside>

        <div className="min-w-0 space-y-4">
          {(creating || editing) && (
            <section className="space-y-4 rounded-lg border p-4" aria-label="Beratungsvorgang anlegen">
              <h3 className="font-semibold">{creating ? "Neuen Vorgang anlegen" : "Analysedaten bearbeiten"}</h3>
              <div className="space-y-2">
                <Label htmlFor="berater-titel">Titel</Label>
                <Input
                  id="berater-titel"
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder="z. B. Antrag zur Änderung des Schulgesetzes"
                  disabled={!canEditItem}
                />
              </div>
              <div className="space-y-2">
                <Label>Dossier</Label>
                <Select value={dossierId} onValueChange={setDossierId} disabled={!canEditItem || dossiers.length === 0}>
                  <SelectTrigger><SelectValue placeholder="Dossier auswählen" /></SelectTrigger>
                  <SelectContent>
                    {dossiers.map((entry) => (
                      <SelectItem key={entry.id} value={entry.id}>{entry.title}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  Positionen, Talking Points, Quellen und Dossier-Verknüpfungen bleiben im bestehenden Dossier.
                </p>
              </div>
              <div className="space-y-2">
                <Label>Zentraler Rechtsakt (optional)</Label>
                <LawSearchBar query={lawQuery} onQueryChange={setLawQuery} onOpenAct={setRechtsaktId} />
                {rechtsaktId ? (
                  <p className="flex items-center gap-2 text-sm">
                    <Scale className="h-4 w-4" />
                    {formAct.data?.short_title ?? "Rechtsakt ausgewählt"}
                    <Button variant="ghost" size="sm" onClick={() => setRechtsaktId(null)}>Entfernen</Button>
                  </p>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Die intelligente Gesetzessuche wählt den Rechtsakt; Norm-Notizen, Markierungen und
                    Fraktions-Fachvermerke öffnen sich anschließend in der bestehenden Gesetzesansicht.
                  </p>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="berater-parlis">PARLIS-Referenz (optional)</Label>
                <Input
                  id="berater-parlis"
                  value={parlisReferenz}
                  onChange={(event) => setParlisReferenz(event.target.value)}
                  placeholder="z. B. Drucksache 17/1234 oder Vorgangs-ID"
                  disabled={!canEditItem}
                />
                <Button asChild variant="link" className="h-auto p-0 text-xs">
                  <Link to="/parlis">PARLIS durchsuchen <ExternalLink className="ml-1 h-3 w-3" /></Link>
                </Button>
              </div>
              <div className="flex flex-wrap gap-2">
                {manage.allowed && (
                  <Button
                    onClick={() => saveItem.mutate()}
                    disabled={saveItem.isPending || !title.trim() || !dossierId}
                  >
                    {saveItem.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    Vorgang speichern
                  </Button>
                )}
                <Button variant="outline" onClick={() => { setCreating(false); setEditing(false); setSelectedId(items[0]?.id ?? null); }}>
                  Abbrechen
                </Button>
              </div>
              {saveItem.isError && <p role="alert" className="text-sm text-destructive">{saveItem.error.message}</p>}
            </section>
          )}

          {!creating && !editing && !selected && (
            <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
              Wählen Sie einen Vorgang oder legen Sie einen neuen an.
            </div>
          )}

          {!creating && !editing && selected && (
            <article className="space-y-4 rounded-lg border p-4">
              <header className="flex flex-wrap items-start justify-between gap-3 border-b pb-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-lg font-semibold">{selected.titel}</h3>
                    <Badge variant={statusVariant(selected.status)}>{STATUS_LABELS[selected.status]}</Badge>
                    <Badge variant="outline"><LockKeyhole className="mr-1 h-3 w-3" /> Intern</Badge>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    Dossier: {selected.dossier_titel}
                    {selected.rechtsakt_titel ? ` · Rechtsakt: ${selected.rechtsakt_titel}` : ""}
                    {selected.parlis_referenz ? ` · PARLIS: ${selected.parlis_referenz}` : ""}
                  </p>
                </div>
                {canEditItem && (
                  <Button variant="outline" size="sm" onClick={openEdit}>Analysedaten bearbeiten</Button>
                )}
              </header>

              <nav className="flex flex-wrap gap-2" aria-label="Arbeitsschritte">
                {STEP_ORDER.map((entry, index) => (
                  <Button
                    key={entry}
                    size="sm"
                    variant={step === entry ? "default" : "outline"}
                    onClick={() => setStep(entry)}
                  >
                    <span className="mr-1.5 text-xs opacity-70">{index + 1}</span>
                    {STEP_LABELS[entry]}
                  </Button>
                ))}
              </nav>

              {step === "analyse" && (
                <div className="space-y-4">
                  <div className="grid gap-3 md:grid-cols-3">
                    <InfoCard icon={BookOpenCheck} title="Dossier">
                      {selected.dossier_status} · Positionen und Talking Points im Dossier
                    </InfoCard>
                    <InfoCard icon={Landmark} title="PARLIS">
                      {selected.parlis_referenz || "Keine Referenz hinterlegt"}
                    </InfoCard>
                    <InfoCard icon={CalendarDays} title="Thema">
                      {dossier?.topic_id ? "Themenzuordnung im Dossier vorhanden" : "Noch keine Themenzuordnung"}
                    </InfoCard>
                  </div>
                  {selected.rechtsakt_id ? (
                    <section className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h4 className="font-medium">Rechtsanalyse</h4>
                        <Button asChild variant="link" size="sm">
                          <Link to={`/wissen/gesetze/${encodeURIComponent(selected.rechtsakt_id)}`}>
                            In voller Wissensansicht öffnen <ExternalLink className="ml-1 h-3 w-3" />
                          </Link>
                        </Button>
                      </div>
                      <LawDetail lawId={selected.rechtsakt_id} />
                    </section>
                  ) : (
                    <div className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">
                      Für diesen Vorgang ist noch kein zentraler Rechtsakt ausgewählt. Die Gesetzessuche
                      bleibt über „Analysedaten bearbeiten“ erreichbar.
                    </div>
                  )}
                </div>
              )}

              {step === "dossier" && (
                <DossierDetailView
                  dossierId={selected.dossier_id}
                  onBack={() => setStep("analyse")}
                />
              )}

              {step === "entwurf" && (
                <section className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="font-medium">Antragsentwurf</h4>
                      <p className="text-sm text-muted-foreground">
                        {latestDraft
                          ? `Fassung ${latestDraft.version} · ${locked ? "festgestellt" : "Entwurf"} · ${latestDraft.content_hash.slice(0, 12)}`
                          : "Noch keine Fassung gespeichert"}
                      </p>
                    </div>
                    {dossier?.positions?.trim() && !selected.decision_id && (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={!canEditItem || locked}
                        onClick={() => setDraftText(dossier.positions ?? "")}
                      >
                        Positionsstand übernehmen
                      </Button>
                    )}
                  </div>
                  <Textarea
                    value={draftText}
                    onChange={(event) => setDraftText(event.target.value)}
                    placeholder="Antragsentwurf, Begründung und offene Punkte. Positionen und Talking Points werden nicht kopiert, sondern im Dossier gepflegt."
                    className="min-h-80 font-mono text-sm"
                    disabled={!manage.allowed || Boolean(selected.decision_id || selected.package_id)}
                  />
                  <div className="flex flex-wrap gap-2">
                    <Button
                      onClick={() => saveDraft.mutate()}
                      disabled={!manage.allowed || !draftText.trim() || saveDraft.isPending || Boolean(selected.decision_id || selected.package_id)}
                    >
                      {saveDraft.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                      {locked ? "Neue Fassung speichern" : "Fassung speichern"}
                    </Button>
                    <Button
                      variant="outline"
                      onClick={() => lockDraft.mutate()}
                      disabled={!manage.allowed || !latestDraft || locked || lockDraft.isPending || Boolean(selected.decision_id || selected.package_id)}
                    >
                      <LockKeyhole className="mr-2 h-4 w-4" /> Aktuelle Fassung feststellen
                    </Button>
                  </div>
                  {latestDraft && (
                    <div className={cn("rounded-md border p-3 text-sm", locked ? "border-primary/30 bg-primary/5" : "bg-muted/30")}>
                      <p className="font-medium">
                        {locked ? "Festgestellte Fassung" : "Interner Entwurf"}
                      </p>
                      <p className="text-muted-foreground">
                        {locked
                          ? "Diese Fassung ist unveränderlich und kann dem Fraktionsverfahren als verbindlicher Text übergeben werden. Korrekturen erzeugen eine neue Fassung."
                          : "Der Entwurf bleibt intern. Erst die festgestellte Fassung wird an das Fraktionsverfahren übergeben."}
                      </p>
                    </div>
                  )}
                  {draftError && <p role="alert" className="text-sm text-destructive">{draftError}</p>}
                </section>
              )}

              {step === "verfahren" && (
                <section className="space-y-4">
                  <div className="grid gap-3 md:grid-cols-2">
                    <InfoCard icon={FileSignature} title="Festgestellte Fassung">
                      {latestDraft?.status === "festgelegt"
                        ? `Fassung ${latestDraft.version} · ${latestDraft.content_hash.slice(0, 12)}`
                        : "Noch nicht festgestellt"}
                    </InfoCard>
                    <InfoCard icon={Gavel} title="Fraktionsverfahren">
                      {selected.decision_id
                        ? `${decisionKindLabel(selected.verfahrensart)} · ${selected.decided_at ? "beschlossen" : "läuft"}`
                        : "Noch nicht verknüpft"}
                    </InfoCard>
                  </div>
                  {!selected.decision_id ? (
                    <div className="space-y-3 rounded-md border p-4">
                      <p className="text-sm text-muted-foreground">
                        Die bestehende Entscheidungsengine übernimmt die festgestellte Fassung unverändert,
                        führt Teilnehmende, Mitzeichnung und Beschluss und bleibt allein maßgeblich für das Ergebnis.
                      </p>
                      <Button
                        onClick={() => setDecisionOpen(true)}
                        disabled={!canStartDecision}
                      >
                        <Gavel className="mr-2 h-4 w-4" />
                        {selected.verfahrensart ? decisionKindLabel(selected.verfahrensart) : "Mitzeichnung"} starten
                      </Button>
                      {!locked && (
                        <p className="text-xs text-muted-foreground">
                          Zuerst die aktuelle Fassung im Schritt „Antragsentwurf“ feststellen.
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-3 rounded-md border border-primary/30 bg-primary/5 p-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <CheckCircle2 className="h-5 w-5 text-primary" />
                        <p className="font-medium">{decisionKindLabel(selected.verfahrensart)} verknüpft</p>
                        {selected.decided_at ? <Badge>Beschlossen</Badge> : <Badge variant="secondary">Läuft</Badge>}
                      </div>
                      <p className="text-sm text-muted-foreground">
                        Teilnahme, Mitzeichnung und Beschlussfassung werden in der bestehenden Entscheidungsansicht
                        geführt. Die Werkbank zeigt nur den Verfahrensstand und die festgestellte Fassung.
                      </p>
                      <Button variant="outline" onClick={() => setDecisionDetailsOpen(true)}>
                        Verfahrensdetails öffnen <ArrowRight className="ml-2 h-4 w-4" />
                      </Button>
                    </div>
                  )}
                  {linkDecision.isError && <p role="alert" className="text-sm text-destructive">{linkDecision.error.message}</p>}
                </section>
              )}

              {step === "veroeffentlichung" && (
                <section className="space-y-4">
                  <div className="rounded-md border p-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <ShieldCheck className="h-5 w-5" />
                      <p className="font-medium">Interne Fassung und veröffentlichtes Paket sind getrennt.</p>
                    </div>
                    <p className="mt-1 text-sm text-muted-foreground">
                      Veröffentlicht wird ausschließlich eine freigegebene Beschlusszusammenfassung über den
                      bestehenden Austauschdienst. Der interne Entwurf, Beratungsnotizen und die festgestellte
                      Fassung werden nicht automatisch mitgesendet.
                    </p>
                  </div>

                  {selected.package_id ? (
                    <div className="space-y-2 rounded-md border border-primary/30 bg-primary/5 p-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <CheckCircle2 className="h-5 w-5 text-primary" />
                        <p className="font-medium">Beschlusszusammenfassung veröffentlicht</p>
                        <Badge variant={selected.package_status === "revoked" ? "destructive" : "default"}>
                          {selected.package_status === "revoked" ? "Widerrufen" : "Veröffentlicht"}
                        </Badge>
                      </div>
                      <p className="text-sm text-muted-foreground">
                        Paket-ID: {selected.package_id}
                        {selected.published_at ? ` · ${new Date(selected.published_at).toLocaleString("de-DE")}` : ""}
                      </p>
                      <Button asChild variant="outline">
                        <Link to="/exchange">Im Austausch öffnen <ExternalLink className="ml-2 h-4 w-4" /></Link>
                      </Button>
                    </div>
                  ) : !selected.decision_id ? (
                    <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">
                      Vor der Veröffentlichung muss ein Fraktionsverfahren verknüpft und beschlossen sein.
                    </p>
                  ) : !selected.decided_at ? (
                    <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">
                      Das Fraktionsverfahren ist noch nicht beschlossen. Die Veröffentlichung bleibt gesperrt.
                    </p>
                  ) : !canPublish ? (
                    <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">
                      Für die Veröffentlichung fehlt die Austauschfreigabe.
                    </p>
                  ) : (
                    <div className="space-y-3 rounded-md border p-4">
                      <div className="grid gap-3 md:grid-cols-2">
                        <div className="space-y-2">
                          <Label>Empfängerbüro</Label>
                          <Select value={recipientId} onValueChange={setRecipientId}>
                            <SelectTrigger><SelectValue placeholder="Empfänger auswählen" /></SelectTrigger>
                            <SelectContent>
                              {(partners.data ?? []).map((partner) => (
                                <SelectItem key={partner.id} value={partner.id}>{partner.name}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          {partners.isError && <p role="alert" className="text-xs text-destructive">{partners.error.message}</p>}
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="berater-publish-date">Beschlussdatum</Label>
                          <Input
                            id="berater-publish-date"
                            type="date"
                            value={publishDate}
                            onChange={(event) => setPublishDate(event.target.value)}
                          />
                        </div>
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="berater-publish-title">Veröffentlichter Titel</Label>
                        <Input
                          id="berater-publish-title"
                          value={publishTitle}
                          onChange={(event) => setPublishTitle(event.target.value)}
                          maxLength={200}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="berater-publish-outcome">Beschlussergebnis (freigegebene Kurzfassung)</Label>
                        <Input
                          id="berater-publish-outcome"
                          value={publishOutcome}
                          onChange={(event) => setPublishOutcome(event.target.value)}
                          placeholder="z. B. angenommen mit 12 Ja-Stimmen"
                          maxLength={500}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="berater-publish-body">Freigegebener Text (max. 20.000 Zeichen)</Label>
                        <Textarea
                          id="berater-publish-body"
                          value={publishBody}
                          onChange={(event) => setPublishBody(event.target.value)}
                          className="min-h-56"
                          maxLength={20000}
                        />
                        <p className="text-xs text-muted-foreground">
                          Dieser Text wird als unveränderliches Paket gespeichert. Er ist bewusst getrennt vom
                          internen Antragsentwurf und kann vor der Freigabe minimiert werden.
                        </p>
                      </div>
                      <Button
                        onClick={() => publish.mutate()}
                        disabled={publish.isPending || !recipientId || !publishTitle.trim() || !publishBody.trim()}
                      >
                        {publish.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                        Beschlusszusammenfassung veröffentlichen
                      </Button>
                      {publishError && <p role="alert" className="text-sm text-destructive">{publishError}</p>}
                    </div>
                  )}
                </section>
              )}
            </article>
          )}
        </div>
      </div>

      {selected && latestDraft && locked && (
        <StandaloneDecisionCreator
          isOpen={decisionOpen}
          onOpenChange={setDecisionOpen}
          defaultTitle={selected.titel}
          defaultDescription={`Dossier: ${selected.dossier_titel}${selected.rechtsakt_titel ? ` · Rechtsakt: ${selected.rechtsakt_titel}` : ""}${selected.parlis_referenz ? ` · PARLIS: ${selected.parlis_referenz}` : ""}`}
          initialProcedureKind={selected.verfahrensart ?? "mitzeichnung"}
          initialDraftVersion={String(latestDraft.version)}
          initialDraftBody={latestDraft.text}
          lockDraft
          decisionContexts={decisionContexts}
          onDecisionCreated={() => {
            setDecisionOpen(false);
            void queryClient.invalidateQueries({ queryKey: ["decision-overview"] });
          }}
          onCreatedWithId={(decisionId) => linkDecision.mutate(decisionId)}
        />
      )}

      {selected?.decision_id && (
        <TaskDecisionDetails
          decisionId={selected.decision_id}
          isOpen={decisionDetailsOpen}
          onClose={() => setDecisionDetailsOpen(false)}
          contextTenantId={tenantId}
          canManage={false}
        />
      )}
    </section>
  );
}

function InfoCard({
  icon: Icon,
  title,
  children,
}: {
  icon: typeof Scale;
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="rounded-md border p-3">
      <p className="flex items-center gap-2 text-sm font-medium"><Icon className="h-4 w-4" /> {title}</p>
      <p className="mt-1 text-sm text-muted-foreground">{children}</p>
    </div>
  );
}
