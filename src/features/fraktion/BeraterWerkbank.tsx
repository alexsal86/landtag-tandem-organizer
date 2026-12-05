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
  History,
  Landmark,
  Loader2,
  LockKeyhole,
  Plus,
  Scale,
  Send,
  ShieldCheck,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MultiSelect } from "@/components/ui/multi-select-simple";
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
  lockBeraterEntwurf,
  publishBeraterVorgang,
  saveBeraterEntwurf,
  saveBeraterVorgang,
  startBeraterRunde,
  type BeraterEntscheidung,
  type BeraterRunde,
  type BeraterStatus,
  type BeraterVerfahrensart,
  type BeraterVorgang,
} from "./beraterApi";

const STEP_ORDER = ["analyse", "dossier", "entwurf", "verfahren", "veroeffentlichung"] as const;
type Step = (typeof STEP_ORDER)[number];

const STEP_LABELS: Record<Step, string> = {
  analyse: "Fachliche Analyse",
  dossier: "Dossier & Position",
  entwurf: "Antragsentwurf",
  verfahren: "Runden & Beschlüsse",
  veroeffentlichung: "Veröffentlichung",
};

const STATUS_LABELS: Record<BeraterStatus, string> = {
  analyse: "Analyse",
  entwurf: "Entwurf",
  festgestellt: "Fassung festgestellt",
  freigabe: "Fachliche Freigabe läuft",
  mitzeichnung: "Mitzeichnung läuft",
  beschluss: "Beschluss läuft",
  beschlossen: "Beschlossen",
  ueberarbeitung: "Überarbeitung",
  veroeffentlicht: "Veröffentlicht",
};

const VERFAHRENSART_LABELS: Record<BeraterVerfahrensart, string> = {
  fachliche_freigabe: "Fachliche Freigabe",
  mitzeichnung: "Mitzeichnung",
  beschluss: "Politischer Beschluss",
};

const ENTSCHEIDUNG_LABELS: Record<BeraterEntscheidung, string> = {
  offen: "läuft",
  angenommen: "angenommen",
  abgelehnt: "abgelehnt",
  unentschieden: "unentschieden",
};

function statusVariant(status: BeraterStatus): "default" | "secondary" | "outline" | "destructive" {
  if (status === "veroeffentlicht" || status === "beschlossen" || status === "festgestellt") return "default";
  if (status === "analyse") return "outline";
  if (status === "ueberarbeitung") return "destructive";
  return "secondary";
}

function stepIndex(item: BeraterVorgang): number {
  if (item.package_id || item.veroeffentlichungen.length > 0) return 4;
  if (item.runden.length > 0) return 3;
  if (item.draft) return 2;
  return 0;
}

function resultLabel(round: BeraterRunde | null): string {
  if (!round) return "Noch kein Fraktionsverfahren";
  const result = round.decision_result;
  if (!result) return ENTSCHEIDUNG_LABELS[round.entscheidung];
  const label = result.outcome === "accepted"
    ? "Angenommen"
    : result.outcome === "rejected"
      ? "Abgelehnt"
      : result.outcome === "selected"
        ? result.winner?.label ?? "Option gewählt"
        : result.outcome === "tie"
          ? "Stimmengleichheit"
          : result.outcome === "no_quorum"
            ? "Kein Quorum"
            : result.outcome === "no_votes"
              ? "Keine Antworten"
              : ENTSCHEIDUNG_LABELS[round.entscheidung];
  const counts = [
    result.accept ? `${result.accept} Ja` : null,
    result.reject ? `${result.reject} Nein` : null,
    result.neutral ? `${result.neutral} Enthaltung` : null,
  ].filter(Boolean).join(" · ");
  return counts ? `${label} · ${counts}` : label;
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
  const [roundKind, setRoundKind] = useState<BeraterVerfahrensart>("fachliche_freigabe");
  const [decisionOpen, setDecisionOpen] = useState(false);
  const [detailsDecisionId, setDetailsDecisionId] = useState<string | null>(null);
  const [recipientIds, setRecipientIds] = useState<string[]>([]);
  const [publishTitle, setPublishTitle] = useState("");
  const [publishBody, setPublishBody] = useState("");
  const [publishConfirmed, setPublishConfirmed] = useState(false);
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

  const fassungen = selected?.fassungen ?? [];
  const latestDraft = selected?.draft ?? null;
  const festgelegt = selected?.festgelegt ?? null;
  const latestRunde = selected && selected.runden.length > 0
    ? selected.runden[selected.runden.length - 1]
    : null;
  const openRunde = latestRunde?.entscheidung === "offen" ? latestRunde : null;
  const published = Boolean(selected?.package_id || selected?.veroeffentlichungen.length);
  const politicalAccepted = latestRunde?.ebene === "politisch" && latestRunde.entscheidung === "angenommen";
  const workLocked = Boolean(published || politicalAccepted || openRunde);
  const canEditItem = manage.allowed && !workLocked;
  const latestDraftIsFixed = latestDraft?.status === "festgelegt";
  const latestDraftApproved = Boolean(
    festgelegt
      && selected?.runden.some((entry) =>
        entry.verfahrensart === "fachliche_freigabe"
        && entry.entscheidung === "angenommen"
        && entry.entwurf_hash === festgelegt.content_hash),
  );
  const canStartRound = Boolean(manage.allowed && latestDraftIsFixed && !workLocked);
  const canStartPoliticalDecision = canStartRound && latestDraftApproved;
  const canPublish = Boolean(
    manage.allowed
      && latestRunde
      && latestRunde.ebene === "politisch"
      && latestRunde.entscheidung !== "offen"
      && latestRunde.decided_at
      && latestDraft?.content_hash === latestRunde.entwurf_hash
      && !published,
  );

  useEffect(() => {
    setDraftText(selected?.draft?.text ?? "");
    setDraftError("");
    setPublishError("");
    setPublishBody("");
    setPublishConfirmed(false);
    setPublishTitle(selected?.titel ?? "");
    setRecipientIds([]);
  }, [selected?.id, selected?.draft?.id, selected?.draft?.text, selected?.titel]);

  useEffect(() => {
    if (selected) setStep(STEP_ORDER[stepIndex(selected)]);
  }, [selected?.id]);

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

  const startRound = useMutation({
    mutationFn: (decisionId: string) => startBeraterRunde(tenantId!, selected!.id, decisionId),
    onSuccess: async (round) => {
      await queryClient.invalidateQueries({ queryKey: ["fraktion-berater", tenantId] });
      await queryClient.invalidateQueries({ queryKey: ["decision-overview"] });
      notify.success(`Runde ${round.runde}: ${VERFAHRENSART_LABELS[round.verfahrensart]} gestartet`);
    },
    onError: (error) => notify.error(error.message),
  });

  const publish = useMutation({
    mutationFn: () =>
      publishBeraterVorgang(tenantId!, {
        vorgangId: selected!.id,
        recipientTenantIds: recipientIds,
        titel: publishTitle,
        body: publishBody,
        textBestaetigt: publishConfirmed,
      }),
    onSuccess: async (result) => {
      setPublishError("");
      setPublishBody("");
      setPublishConfirmed(false);
      setRecipientIds([]);
      await queryClient.invalidateQueries({ queryKey: ["fraktion-berater", tenantId] });
      notify.success(`${result.decision_outcome} an ${result.packages.length} Empfänger veröffentlicht`);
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

  const beginRound = (kind: BeraterVerfahrensart) => {
    setRoundKind(kind);
    setDecisionOpen(true);
  };

  const partnerOptions = (partners.data ?? [])
    .filter((partner) => partner.tenant_type === "buero")
    .map((partner) => ({ value: partner.id, label: partner.name }));

  return (
    <section className="space-y-5" aria-labelledby="berater-werkbank-heading">
      <div className="flex flex-wrap items-start justify-between gap-3 rounded-lg border bg-muted/20 p-4">
        <div className="space-y-1">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Interner Vorgangsbetrieb</p>
          <h2 id="berater-werkbank-heading" className="text-xl font-semibold">Parlamentarische Berater-Werkbank</h2>
          <p className="max-w-3xl text-sm text-muted-foreground">
            Ein Vorgang von der Rechts- und Dossieranalyse über mehrere fachliche Freigaben,
            Mitzeichnungen und Überarbeitungsrunden bis zum politischen Beschluss und zur
            Veröffentlichung. Jede Runde ist dauerhaft an ihre festgestellte Fassung gebunden;
            die bestehende Entscheidungsengine bleibt allein maßgeblich für Teilnahme und Ergebnis.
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
                {item.fassungen.length > 0 ? `${item.fassungen.length} Fassung(en)` : "Noch kein Entwurf"}
                {item.runden.length > 0 ? ` · ${item.runden.length} Runde(n)` : ""}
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
                  disabled={!canEditItem && !creating}
                />
              </div>
              <div className="space-y-2">
                <Label>Dossier</Label>
                <Select value={dossierId} onValueChange={setDossierId} disabled={(!canEditItem && !creating) || dossiers.length === 0}>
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
                  disabled={!canEditItem && !creating}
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
                          ? `Fassung ${latestDraft.version} · ${latestDraftIsFixed ? "festgestellt" : "Entwurf"} · ${latestDraft.content_hash.slice(0, 12)}`
                          : "Noch keine Fassung gespeichert"}
                      </p>
                    </div>
                    {dossier?.positions?.trim() && !workLocked && (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={!canEditItem || latestDraftIsFixed}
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
                    disabled={!canEditItem}
                  />
                  <div className="flex flex-wrap gap-2">
                    <Button
                      onClick={() => saveDraft.mutate()}
                      disabled={!canEditItem || !draftText.trim() || saveDraft.isPending}
                    >
                      {saveDraft.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                      {latestDraftIsFixed ? "Neue Fassung speichern" : "Fassung speichern"}
                    </Button>
                    <Button
                      variant="outline"
                      onClick={() => lockDraft.mutate()}
                      disabled={!canEditItem || !latestDraft || latestDraftIsFixed || lockDraft.isPending}
                    >
                      <LockKeyhole className="mr-2 h-4 w-4" /> Aktuelle Fassung feststellen
                    </Button>
                  </div>
                  {!canEditItem && !workLocked && (
                    <p className="text-xs text-muted-foreground">
                      Für Entwurfsänderungen fehlt die Bearbeitungsfreigabe.
                    </p>
                  )}
                  {latestDraft && (
                    <div className={cn("rounded-md border p-3 text-sm", latestDraftIsFixed ? "border-primary/30 bg-primary/5" : "bg-muted/30")}>
                      <p className="font-medium">
                        {latestDraftIsFixed ? "Festgestellte Fassung" : "Interner Entwurf"}
                      </p>
                      <p className="text-muted-foreground">
                        {latestDraftIsFixed
                          ? "Diese Fassung ist unveränderlich und kann als verbindlicher Text einer Runde übergeben werden. Korrekturen erzeugen eine neue Fassung; festgestellte ältere Fassungen bleiben in der Historie."
                          : "Der Entwurf bleibt intern. Erst die festgestellte Fassung wird an eine Runde übergeben."}
                      </p>
                    </div>
                  )}
                  {workLocked && (
                    <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">
                      {openRunde
                        ? `Runde ${openRunde.runde} läuft. Der Arbeitsstand bleibt bis zum Abschluss gesperrt.`
                        : published
                          ? "Der Vorgang ist veröffentlicht und unveränderlich."
                          : "Der politische Beschluss ist festgestellt; der Vorgang ist abgeschlossen."}
                    </p>
                  )}
                  {fassungen.length > 0 && (
                    <section className="space-y-2" aria-label="Fassungshistorie">
                      <h5 className="flex items-center gap-2 text-sm font-medium">
                        <History className="h-4 w-4" /> Fassungshistorie
                      </h5>
                      <ul className="space-y-2">
                        {[...fassungen].reverse().map((fassung) => (
                          <li key={fassung.id} className="rounded-md border p-3 text-sm">
                            <div className="flex flex-wrap items-center gap-2">
                              <Badge variant={fassung.status === "festgelegt" ? "default" : "outline"}>
                                Fassung {fassung.version}
                              </Badge>
                              <Badge variant="secondary">
                                {fassung.status === "festgelegt" ? "festgestellt" : "Entwurf"}
                              </Badge>
                              <span className="text-xs text-muted-foreground">
                                {new Date(fassung.created_at).toLocaleString("de-DE")}
                              </span>
                              <span className="ml-auto font-mono text-xs text-muted-foreground">
                                {fassung.content_hash.slice(0, 12)}
                              </span>
                            </div>
                            <details className="mt-2">
                              <summary className="cursor-pointer text-xs text-muted-foreground">Text anzeigen</summary>
                              <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap font-mono text-xs">
                                {fassung.text}
                              </pre>
                            </details>
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}
                  {draftError && <p role="alert" className="text-sm text-destructive">{draftError}</p>}
                </section>
              )}

              {step === "verfahren" && (
                <section className="space-y-4">
                  <div className="grid gap-3 md:grid-cols-3">
                    <InfoCard icon={FileSignature} title="Festgestellte Fassung">
                      {festgelegt
                        ? `Fassung ${festgelegt.version} · ${festgelegt.content_hash.slice(0, 12)}`
                        : "Noch nicht festgestellt"}
                    </InfoCard>
                    <InfoCard icon={Gavel} title="Letzte Runde">
                      {latestRunde
                        ? `Runde ${latestRunde.runde} · ${VERFAHRENSART_LABELS[latestRunde.verfahrensart]} · ${ENTSCHEIDUNG_LABELS[latestRunde.entscheidung]}`
                        : "Noch nicht verknüpft"}
                    </InfoCard>
                    <InfoCard icon={ShieldCheck} title="Ergebnis">
                      {resultLabel(latestRunde)}
                    </InfoCard>
                  </div>

                  {selected.runden.length > 0 && (
                    <section className="space-y-2" aria-label="Rundenhistorie">
                      <h4 className="flex items-center gap-2 font-medium">
                        <History className="h-4 w-4" /> Runden und Beschlüsse
                      </h4>
                      <ul className="space-y-2">
                        {[...selected.runden].reverse().map((round) => (
                          <li key={round.id} className="rounded-md border p-3">
                            <div className="flex flex-wrap items-center gap-2">
                              <Badge>Runde {round.runde}</Badge>
                              <span className="text-sm font-medium">{VERFAHRENSART_LABELS[round.verfahrensart]}</span>
                              <Badge variant={round.ebene === "administrativ" ? "outline" : "secondary"}>
                                {round.ebene === "administrativ" ? "Administrativ" : "Politisch"}
                              </Badge>
                              <Badge
                                variant={round.entscheidung === "angenommen"
                                  ? "default"
                                  : round.entscheidung === "offen"
                                    ? "secondary"
                                    : "destructive"}
                              >
                                {ENTSCHEIDUNG_LABELS[round.entscheidung]}
                              </Badge>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="ml-auto"
                                onClick={() => setDetailsDecisionId(round.decision_id)}
                              >
                                Verfahrensdetails <ArrowRight className="ml-1 h-3 w-3" />
                              </Button>
                            </div>
                            <p className="mt-1 text-xs text-muted-foreground">
                              Gebunden an Fassung {round.entwurf_version} ·{" "}
                              <span className="font-mono">{round.entwurf_hash.slice(0, 12)}</span>
                              {round.decided_at ? ` · festgestellt ${new Date(round.decided_at).toLocaleString("de-DE")}` : ""}
                            </p>
                            <p className="mt-1 text-sm">{resultLabel(round)}</p>
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}

                  {published ? (
                    <div className="rounded-md border border-primary/30 bg-primary/5 p-4 text-sm text-muted-foreground">
                      Der Vorgang ist veröffentlicht. Neue Runden sind nicht mehr möglich; die
                      vollständige Runden- und Fassungshistorie bleibt aufbewahrt.
                    </div>
                  ) : politicalAccepted ? (
                    <div className="rounded-md border border-primary/30 bg-primary/5 p-4 text-sm text-muted-foreground">
                      Der politische Beschluss ist festgestellt. Die nächste Station ist die
                      Veröffentlichung der Beschlusszusammenfassung.
                    </div>
                  ) : (
                    <div className="space-y-3 rounded-md border p-4">
                      <p className="text-sm text-muted-foreground">
                        {openRunde
                          ? `Runde ${openRunde.runde} läuft. Teilnahme, Mitzeichnung und Beschlussfassung werden in der bestehenden Entscheidungsansicht geführt; die Werkbank berechnet kein Ergebnis.`
                          : latestRunde?.entscheidung === "abgelehnt" || latestRunde?.entscheidung === "unentschieden"
                            ? "Die letzte Runde wurde nicht angenommen. Überarbeiten Sie den Entwurf, stellen Sie die neue Fassung fest und starten Sie die nächste Runde. Eine fachliche Freigabe gilt immer nur für ihre eigene Fassung."
                            : "Starten Sie die nächste Runde mit der festgestellten Fassung. Die bestehende Entscheidungsengine übernimmt Teilnehmende, Antwortoptionen, Fristen, Quorum und Ergebnis."}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          onClick={() => beginRound("fachliche_freigabe")}
                          disabled={!canStartRound}
                        >
                          <FileSignature className="mr-2 h-4 w-4" /> Fachliche Freigabe starten
                        </Button>
                        <Button
                          variant="outline"
                          onClick={() => beginRound("mitzeichnung")}
                          disabled={!canStartRound}
                        >
                          <Users className="mr-2 h-4 w-4" /> Mitzeichnung starten
                        </Button>
                        <Button
                          variant="outline"
                          onClick={() => beginRound("beschluss")}
                          disabled={!canStartPoliticalDecision}
                        >
                          <Gavel className="mr-2 h-4 w-4" /> Politischen Beschluss starten
                        </Button>
                      </div>
                      {!latestDraftIsFixed && (
                        <p className="text-xs text-muted-foreground">
                          Zuerst die aktuelle Fassung im Schritt „Antragsentwurf“ feststellen.
                        </p>
                      )}
                      {latestDraftIsFixed && !latestDraftApproved && (
                        <p className="text-xs text-muted-foreground">
                          Ein politischer Beschluss setzt eine angenommene fachliche Freigabe
                          derselben Fassung voraus. Mitzeichnung und fachliche Freigabe sind bereits möglich.
                        </p>
                      )}
                      {latestDraftApproved && (
                        <p className="flex items-center gap-1 text-xs text-muted-foreground">
                          <CheckCircle2 className="h-3 w-3 text-primary" />
                          Fassung {festgelegt?.version} ist fachlich freigegeben; der politische Beschluss ist freigeschaltet.
                        </p>
                      )}
                    </div>
                  )}
                  {startRound.isError && <p role="alert" className="text-sm text-destructive">{startRound.error.message}</p>}
                </section>
              )}

              {step === "veroeffentlichung" && (
                <section className="space-y-4">
                  <div className="rounded-md border p-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <ShieldCheck className="h-5 w-5" />
                      <p className="font-medium">Beschluss und Veröffentlichung sind getrennt.</p>
                    </div>
                    <p className="mt-1 text-sm text-muted-foreground">
                      Veröffentlicht wird ausschließlich das festgestellte Ergebnis der letzten
                      politischen Runde als Beschlusszusammenfassung über den bestehenden
                      Austauschdienst. Administrative fachliche Freigaben sind kein Beschluss.
                      Der interne Entwurf wird nie automatisch als Veröffentlichungstext übernommen.
                    </p>
                  </div>

                  {selected.veroeffentlichungen.length > 0 ? (
                    <div className="space-y-3 rounded-md border border-primary/30 bg-primary/5 p-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <CheckCircle2 className="h-5 w-5 text-primary" />
                        <p className="font-medium">Beschlusszusammenfassung veröffentlicht</p>
                        <Badge>Runde {latestRunde?.runde}</Badge>
                      </div>
                      <p className="text-sm text-muted-foreground">{resultLabel(latestRunde)}</p>
                      <ul className="space-y-1 text-sm">
                        {selected.veroeffentlichungen.map((entry) => (
                          <li key={entry.id} className="flex flex-wrap items-center gap-2">
                            <Badge variant={entry.package_status === "revoked" ? "destructive" : "secondary"}>
                              {entry.package_status === "revoked" ? "Widerrufen" : "Veröffentlicht"}
                            </Badge>
                            <span>{entry.recipient_name}</span>
                            <span className="text-xs text-muted-foreground">
                              {entry.published_at ? new Date(entry.published_at).toLocaleString("de-DE") : ""}
                            </span>
                            <span className="ml-auto font-mono text-[10px] text-muted-foreground">
                              {entry.package_id.slice(0, 8)}
                            </span>
                          </li>
                        ))}
                      </ul>
                      <Button asChild variant="outline">
                        <Link to="/exchange">Im Austausch öffnen <ExternalLink className="ml-2 h-4 w-4" /></Link>
                      </Button>
                    </div>
                  ) : !latestRunde ? (
                    <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">
                      Vor der Veröffentlichung muss ein Fraktionsverfahren verknüpft und beschlossen sein.
                    </p>
                  ) : latestRunde.ebene !== "politisch" ? (
                    <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">
                      Die letzte Runde war eine administrative fachliche Freigabe. Für eine
                      Veröffentlichung ist ein politischer Beschluss oder eine Mitzeichnung erforderlich.
                    </p>
                  ) : latestRunde.entscheidung === "offen" ? (
                    <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">
                      Das Fraktionsverfahren ist noch nicht beschlossen. Die Veröffentlichung bleibt gesperrt.
                    </p>
                  ) : latestDraft?.content_hash !== latestRunde.entwurf_hash ? (
                    <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">
                      Der Vorgang wurde nach dem Beschluss überarbeitet. Bitte zuerst neu beschließen.
                    </p>
                  ) : !canPublish ? (
                    <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">
                      Für die Veröffentlichung fehlt die Austauschfreigabe.
                    </p>
                  ) : (
                    <div className="space-y-3 rounded-md border p-4">
                      <div className="rounded-md bg-muted/40 p-3">
                        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                          Festgestelltes Ergebnis aus der Entscheidungsengine
                        </p>
                        <p className="mt-1 text-sm font-medium">{resultLabel(latestRunde)}</p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          Runde {latestRunde.runde} · Fassung {latestRunde.entwurf_version} ·{" "}
                          {latestRunde.decided_at ? new Date(latestRunde.decided_at).toLocaleDateString("de-DE") : ""}
                        </p>
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="berater-publish-recipients">Empfängerbüros (Mehrfachauswahl)</Label>
                        <MultiSelect
                          options={partnerOptions}
                          selected={recipientIds}
                          onChange={setRecipientIds}
                          placeholder="Empfängerbüros auswählen"
                        />
                        {partners.isError && <p role="alert" className="text-xs text-destructive">{partners.error.message}</p>}
                        {!partners.isPending && partnerOptions.length === 0 && (
                          <p className="text-xs text-muted-foreground">
                            Es bestehen keine beidseitig bestätigten Austauschbeziehungen zu Büros.
                          </p>
                        )}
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
                        <Label htmlFor="berater-publish-body">Veröffentlichungstext (max. 20.000 Zeichen)</Label>
                        <Textarea
                          id="berater-publish-body"
                          value={publishBody}
                          onChange={(event) => setPublishBody(event.target.value)}
                          className="min-h-56"
                          maxLength={20000}
                          placeholder="Eigener, für die Veröffentlichung bestimmter Text. Der interne Entwurf wird bewusst nicht vorbefüllt."
                        />
                        <p className="text-xs text-muted-foreground">
                          Dieser Text wird als unveränderliches Paket gespeichert. Er wird nicht aus dem
                          Antragsentwurf übernommen und enthält keine internen Beratungsnotizen.
                        </p>
                      </div>
                      <label className="flex items-start gap-2 rounded-md border p-3 text-sm">
                        <Checkbox
                          checked={publishConfirmed}
                          onCheckedChange={(checked) => setPublishConfirmed(checked === true)}
                          className="mt-0.5"
                        />
                        <span>
                          Ich bestätige, dass dieser Text ausdrücklich als Veröffentlichungstext
                          erstellt und geprüft wurde und nicht automatisch aus dem internen Entwurf stammt.
                        </span>
                      </label>
                      <Button
                        onClick={() => publish.mutate()}
                        disabled={
                          publish.isPending
                          || !publishConfirmed
                          || recipientIds.length === 0
                          || !publishTitle.trim()
                          || !publishBody.trim()
                        }
                      >
                        {publish.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                        Ergebnis an {recipientIds.length || 0} Empfänger veröffentlichen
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

      {selected && festgelegt && decisionOpen && (
        <StandaloneDecisionCreator
          isOpen={decisionOpen}
          onOpenChange={setDecisionOpen}
          defaultTitle={`${VERFAHRENSART_LABELS[roundKind]}: ${selected.titel}`}
          defaultDescription={`Runde für Fassung ${festgelegt.version} · Dossier: ${selected.dossier_titel}${selected.rechtsakt_titel ? ` · Rechtsakt: ${selected.rechtsakt_titel}` : ""}${selected.parlis_referenz ? ` · PARLIS: ${selected.parlis_referenz}` : ""}`}
          initialProcedureKind={roundKind}
          initialDraftVersion={String(festgelegt.version)}
          initialDraftBody={festgelegt.text}
          lockDraft
          decisionContexts={decisionContexts}
          onDecisionCreated={() => {
            setDecisionOpen(false);
            void queryClient.invalidateQueries({ queryKey: ["decision-overview"] });
          }}
          onCreatedWithId={(decisionId) => startRound.mutate(decisionId)}
        />
      )}

      {detailsDecisionId && (
        <TaskDecisionDetails
          decisionId={detailsDecisionId}
          isOpen={Boolean(detailsDecisionId)}
          onClose={() => setDetailsDecisionId(null)}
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
