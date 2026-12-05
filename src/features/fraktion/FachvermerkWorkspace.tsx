import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  BookOpenCheck,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  Link2,
  Plus,
  Send,
  Trash2,
  XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useFraktionTaskOptions } from "./useFraktionTaskOptions";
import { loadDecisionPage } from "@/features/decisions/api";
import { listExchangePartners } from "@/features/exchange/api";
import { LawSearchBar } from "@/features/knowledge/laws/components/LawSearchBar";
import { useActionPermission } from "@/hooks/useActionPermission";
import { useTenant } from "@/hooks/useTenant";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import {
  FACHVERMERK_ARTEN_LISTE,
  QUELLEN_ARTEN_LISTE,
  archiveFachvermerk,
  deleteFachvermerkQuelle,
  fachvermerkArtLabel,
  fachvermerkQuelleLabel,
  fachvermerkStatusLabel,
  fetchFachvermerke,
  releaseFachvermerk,
  reviewFachvermerk,
  revokeFachvermerkFreigabe,
  saveFachvermerk,
  saveFachvermerkQuelle,
  saveFachvermerkVersion,
  type Fachvermerk,
  type FachvermerkArt,
  type FachvermerkQuellenArt,
} from "./fachvermerkApi";

type Option = { id: string; label: string };

const NONE = "__none__";

function shortId(value: string) {
  return value.slice(0, 8);
}

function formatDateTime(value: string | null | undefined) {
  if (!value) return "";
  return new Date(value).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" });
}

/** Rechtsvorschrift für Normkommentare und Normquellen. */
function ActPicker({ value, onChange }: { value: string; onChange: (actId: string) => void }) {
  const [query, setQuery] = useState("");
  return (
    <div className="space-y-1">
      <LawSearchBar
        query={query}
        onQueryChange={setQuery}
        onOpenAct={(actId) => {
          onChange(actId);
          setQuery("");
        }}
      />
      <p className="text-xs text-muted-foreground">
        {value ? `Gewählt: ${shortId(value)}` : "Noch keine Rechtsvorschrift gewählt."}
      </p>
    </div>
  );
}

function OptionSelect({
  options,
  value,
  onChange,
  label,
  placeholder,
  disabled,
}: {
  options: Option[];
  value: string;
  onChange: (value: string) => void;
  label: string;
  placeholder: string;
  disabled?: boolean;
}) {
  return (
    <Select value={value || NONE} onValueChange={(next) => onChange(next === NONE ? "" : next)}
      disabled={disabled || options.length === 0}>
      <SelectTrigger aria-label={label} className="w-full">
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.id} value={option.id}>{option.label}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function FachvermerkWorkspace() {
  const { currentTenant } = useTenant();
  const tenantId = currentTenant?.id;
  const queryClient = useQueryClient();
  const read = useActionPermission("fraktion.fachvermerke.read");
  const write = useActionPermission("fraktion.fachvermerke.write");
  const review = useActionPermission("fraktion.fachvermerke.review");
  const release = useActionPermission("fraktion.fachvermerke.release");

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [art, setArt] = useState<FachvermerkArt>("argumentation");
  const [titel, setTitel] = useState("");
  const [zusammenfassung, setZusammenfassung] = useState("");
  const [dossierId, setDossierId] = useState("");
  const [actId, setActId] = useState("");
  const [provisionId, setProvisionId] = useState("");

  const overview = useQuery({
    queryKey: ["fraktion-fachvermerke", tenantId],
    enabled: Boolean(tenantId && read.allowed),
    queryFn: () => fetchFachvermerke(tenantId!),
  });
  const partners = useQuery({
    queryKey: ["exchange-partners", tenantId],
    enabled: Boolean(tenantId && read.allowed),
    queryFn: () => listExchangePartners(tenantId!),
  });
  const dossiers = useQuery({
    queryKey: ["fraktion-fachvermerk-dossiers", tenantId],
    enabled: Boolean(tenantId && read.allowed),
    queryFn: async () => {
      const { data, error: queryError } = await supabase
        .from("dossiers").select("id, title").eq("tenant_id", tenantId!).order("title");
      if (queryError) throw queryError;
      return (data ?? []) as Array<{ id: string; title: string }>;
    },
  });
  const wissen = useQuery({
    queryKey: ["fraktion-fachvermerk-wissen", tenantId],
    enabled: Boolean(tenantId && read.allowed),
    queryFn: async () => {
      const { data, error: queryError } = await supabase
        .from("knowledge_documents").select("id, title").eq("tenant_id", tenantId!).order("title").limit(200);
      if (queryError) throw queryError;
      return (data ?? []) as Array<{ id: string; title: string }>;
    },
  });
  const entscheidungen = useQuery({
    queryKey: ["fraktion-fachvermerk-entscheidungen", tenantId],
    enabled: Boolean(tenantId && read.allowed),
    queryFn: () => loadDecisionPage({ tenantId, bucket: "open", limit: 50 }),
  });
  const aufgabenOptionen = useFraktionTaskOptions(tenantId, Boolean(tenantId && read.allowed));
  const provisionen = useQuery({
    queryKey: ["fraktion-fachvermerk-normen", actId],
    enabled: Boolean(actId),
    queryFn: async () => {
      const { data, error: queryError } = await supabase
        .from("legal_provisions").select("id, canonical_key, provision_type")
        .eq("act_id", actId).order("canonical_key").limit(100);
      if (queryError) throw queryError;
      return (data ?? []) as Array<{ id: string; canonical_key: string; provision_type: string }>;
    },
  });

  const fachvermerke = overview.data ?? [];
  const selected = fachvermerke.find((entry) => entry.id === selectedId) ?? fachvermerke[0] ?? null;
  const aktuelleFassung = selected?.versionen.find((entry) => entry.version === selected.aktuelle_version) ?? null;
  const fassungsQuellen = selected
    ? selected.quellen.filter((quelle) => quelle.version_id === aktuelleFassung?.id)
    : [];

  async function run(action: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await action();
      await queryClient.invalidateQueries({ queryKey: ["fraktion-fachvermerke", tenantId] });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Die Änderung konnte nicht gespeichert werden.");
    } finally {
      setBusy(false);
    }
  }

  if (!read.allowed) {
    return <p role="status">Für Fachvermerke fehlt die Freigabe.</p>;
  }

  return (
    <section className="space-y-4" aria-labelledby="fachvermerke-heading">
      <div>
        <h2 id="fachvermerke-heading" className="text-lg font-semibold">Strukturierte Fachvermerke</h2>
        <p className="text-sm text-muted-foreground">
          Normkommentare, interne Bewertungen, politische Positionen, Handlungsempfehlungen,
          Argumentationsbausteine und freigegebene Veröffentlichungen. Aufbauend auf Dossiers und
          Wissen, mit Fassungen, Quellen, fachlicher Prüfung und ausdrücklicher Empfängerfreigabe.
        </p>
      </div>

      {error && <p role="alert" className="rounded border border-destructive/40 p-3 text-sm text-destructive">{error}</p>}
      {overview.isError && <p role="alert">Fachvermerke konnten nicht geladen werden.</p>}
      {overview.isLoading && <p role="status">Fachvermerke werden geladen …</p>}

      <div className="grid gap-4 lg:grid-cols-[20rem_minmax(0,1fr)]">
        <aside className="space-y-3 rounded-lg border p-3">
          <h3 className="font-semibold">Übersicht</h3>
          {fachvermerke.length === 0 ? (
            <p className="text-sm text-muted-foreground">Noch kein Fachvermerk angelegt.</p>
          ) : (
            <ul className="space-y-1">
              {fachvermerke.map((vermerk) => (
                <li key={vermerk.id}>
                  <button type="button" onClick={() => setSelectedId(vermerk.id)}
                    className={cn(
                      "w-full rounded-md px-3 py-2 text-left text-sm transition-colors",
                      selected?.id === vermerk.id ? "bg-primary text-primary-foreground" : "hover:bg-muted",
                    )}>
                    <span className="block text-xs uppercase tracking-wide opacity-80">
                      {fachvermerkArtLabel(vermerk.art)}
                    </span>
                    <span className="block font-medium">{vermerk.titel}</span>
                    <span className="block text-xs opacity-80">
                      Fassung {vermerk.aktuelle_version} · {fachvermerkStatusLabel(vermerk.status)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {write.allowed && (
            <form className="space-y-2 border-t pt-3"
              onSubmit={(event) => {
                event.preventDefault();
                if (!titel.trim()) return;
                if (art === "normkommentar" && (!actId || !provisionId)) return;
                void run(async () => {
                  const id = await saveFachvermerk(tenantId!, {
                    art,
                    titel: titel.trim(),
                    zusammenfassung: zusammenfassung.trim() || null,
                    dossierId: dossierId || null,
                    actId: actId || null,
                    provisionId: provisionId || null,
                  });
                  setSelectedId(id);
                  setTitel("");
                  setZusammenfassung("");
                  setDossierId("");
                  setActId("");
                  setProvisionId("");
                });
              }}>
              <h4 className="text-sm font-semibold">Neuer Fachvermerk</h4>
              <div className="space-y-1">
                <Label htmlFor="fachvermerk-art">Art</Label>
                <Select value={art} onValueChange={(value) => setArt(value as FachvermerkArt)}>
                  <SelectTrigger id="fachvermerk-art"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {FACHVERMERK_ARTEN_LISTE.map((entry) => (
                      <SelectItem key={entry.art} value={entry.art}>{entry.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="fachvermerk-titel">Titel</Label>
                <Input id="fachvermerk-titel" value={titel} maxLength={200}
                  onChange={(event) => setTitel(event.target.value)} required />
              </div>
              <div className="space-y-1">
                <Label htmlFor="fachvermerk-zusammenfassung">Zusammenfassung</Label>
                <Textarea id="fachvermerk-zusammenfassung" rows={2} maxLength={2000}
                  value={zusammenfassung} onChange={(event) => setZusammenfassung(event.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Dossier</Label>
                <OptionSelect
                  options={(dossiers.data ?? []).map((dossier) => ({ id: dossier.id, label: dossier.title }))}
                  value={dossierId} onChange={setDossierId} label="Dossier des Fachvermerks"
                  placeholder="Kein Dossier" disabled={busy} />
              </div>
              {art === "normkommentar" && (
                <>
                  <div className="space-y-1">
                    <Label>Rechtsvorschrift</Label>
                    <ActPicker value={actId}
                      onChange={(next) => { setActId(next); setProvisionId(""); }} />
                  </div>
                  <div className="space-y-1">
                    <Label>Norm</Label>
                    <OptionSelect
                      options={(provisionen.data ?? []).map((provision) => ({
                        id: provision.id,
                        label: `${provision.provision_type} ${provision.canonical_key}`,
                      }))}
                      value={provisionId} onChange={setProvisionId} label="Norm des Kommentars"
                      placeholder={actId ? "Norm wählen" : "Erst Rechtsvorschrift wählen"}
                      disabled={busy || !actId} />
                  </div>
                </>
              )}
              <Button type="submit" size="sm" className="w-full"
                disabled={busy || !titel.trim() || (art === "normkommentar" && (!actId || !provisionId))}>
                <Plus className="mr-1 h-4 w-4" /> Anlegen
              </Button>
            </form>
          )}
        </aside>

        <div className="min-w-0">
          {selected ? (
            <FachvermerkDetail
              key={selected.id}
              vermerk={selected}
              aktuelleFassung={aktuelleFassung}
              quellen={fassungsQuellen}
              canWrite={write.allowed}
              canReview={review.allowed}
              canRelease={release.allowed}
              busy={busy}
              partner={(partners.data ?? []).map((entry) => ({ id: entry.id, label: entry.name }))}
              dossierOptionen={(dossiers.data ?? []).map((dossier) => ({ id: dossier.id, label: dossier.title }))}
              wissenOptionen={(wissen.data ?? []).map((entry) => ({ id: entry.id, label: entry.title }))}
              entscheidungOptionen={(entscheidungen.data?.decisions ?? []).map((entry) => ({
                id: entry.id, label: entry.title,
              }))}
              aufgabenOptionen={(aufgabenOptionen.data ?? []).map((task) => ({ id: task.id, label: task.title }))}
              onVersion={(input) => void run(() =>
                saveFachvermerkVersion(tenantId!, selected.id, input))}
              onQuelle={(input) => void run(() =>
                saveFachvermerkQuelle(tenantId!, selected.id, input))}
              onQuelleDelete={(id) => void run(() =>
                deleteFachvermerkQuelle(tenantId!, selected.id, id))}
              onReview={(ergebnis, hinweis) => void run(() =>
                reviewFachvermerk(tenantId!, selected.id, ergebnis, hinweis))}
              onRelease={(empfaenger, notiz) => void run(() =>
                releaseFachvermerk(tenantId!, selected.id, empfaenger, notiz))}
              onRevoke={(freigabeId, grund) => void run(() =>
                revokeFachvermerkFreigabe(tenantId!, freigabeId, grund))}
              onArchive={() => void run(() => archiveFachvermerk(tenantId!, selected.id))}
            />
          ) : (
            <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
              {write.allowed
                ? "Legen Sie links den ersten Fachvermerk an."
                : "Noch kein Fachvermerk vorhanden."}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function FachvermerkDetail({
  vermerk,
  aktuelleFassung,
  quellen,
  canWrite,
  canReview,
  canRelease,
  busy,
  partner,
  dossierOptionen,
  wissenOptionen,
  entscheidungOptionen,
  aufgabenOptionen,
  onVersion,
  onQuelle,
  onQuelleDelete,
  onReview,
  onRelease,
  onRevoke,
  onArchive,
}: {
  vermerk: Fachvermerk;
  aktuelleFassung: Fachvermerk["versionen"][number] | null;
  quellen: Fachvermerk["quellen"];
  canWrite: boolean;
  canReview: boolean;
  canRelease: boolean;
  busy: boolean;
  partner: Option[];
  dossierOptionen: Option[];
  wissenOptionen: Option[];
  entscheidungOptionen: Option[];
  aufgabenOptionen: Option[];
  onVersion: (input: { body: string; aenderung: string | null }) => void;
  onQuelle: (input: {
    art: FachvermerkQuellenArt;
    label: string;
    refId: string | null;
    externUrl: string | null;
    locator: string | null;
  }) => void;
  onQuelleDelete: (id: string) => void;
  onReview: (ergebnis: "freigegeben" | "aenderungen" | "abgelehnt", hinweis: string | null) => void;
  onRelease: (empfaenger: string[], notiz: string | null) => void;
  onRevoke: (freigabeId: string, grund: string) => void;
  onArchive: () => void;
}) {
  const [body, setBody] = useState("");
  const [aenderung, setAenderung] = useState("");
  const [quelleArt, setQuelleArt] = useState<FachvermerkQuellenArt>("dossier");
  const [quelleLabel, setQuelleLabel] = useState("");
  const [quelleRef, setQuelleRef] = useState("");
  const [quelleUrl, setQuelleUrl] = useState("");
  const [quelleLocator, setQuelleLocator] = useState("");
  const [pruefErgebnis, setPruefErgebnis] =
    useState<"freigegeben" | "aenderungen" | "abgelehnt">("freigegeben");
  const [pruefHinweis, setPruefHinweis] = useState("");
  const [empfaenger, setEmpfaenger] = useState<string[]>([]);
  const [freigabeNotiz, setFreigabeNotiz] = useState("");
  const [widerrufGrund, setWiderrufGrund] = useState("");

  const freigabefaehig = vermerk.art === "argumentation" || vermerk.art === "veroeffentlichung";
  const aktuellFreigegeben = vermerk.pruefungen.some(
    (pruefung) => pruefung.version_id === aktuelleFassung?.id && pruefung.ergebnis === "freigegeben",
  );
  const gesperrt = vermerk.status === "freigegeben" || vermerk.status === "veroeffentlicht";
  const quellenOptionen = (() => {
    switch (quelleArt) {
      case "dossier": return dossierOptionen;
      case "wissensdokument": return wissenOptionen;
      case "entscheidung": return entscheidungOptionen;
      case "aufgabe": return aufgabenOptionen;
      default: return [];
    }
  })();

  function toggleEmpfaenger(id: string) {
    setEmpfaenger((previous) =>
      previous.includes(id) ? previous.filter((entry) => entry !== id) : [...previous, id]);
  }

  function quelleAbsenden() {
    if (!quelleLabel.trim()) return;
    const needsRef = quelleArt !== "extern";
    if (needsRef && !quelleRef) return;
    if (quelleArt === "extern" && !quelleUrl.trim()) return;
    onQuelle({
      art: quelleArt,
      label: quelleLabel.trim(),
      refId: needsRef ? quelleRef : null,
      externUrl: quelleArt === "extern" ? quelleUrl.trim() : null,
      locator: quelleLocator.trim() || null,
    });
    setQuelleLabel("");
    setQuelleRef("");
    setQuelleUrl("");
    setQuelleLocator("");
  }

  return (
    <div className="space-y-4">
      <section className="space-y-3 rounded-lg border p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline">{fachvermerkArtLabel(vermerk.art)}</Badge>
              <Badge variant={gesperrt ? "default" : "secondary"}>
                {fachvermerkStatusLabel(vermerk.status)}
              </Badge>
              <span className="text-xs text-muted-foreground">Fassung {vermerk.aktuelle_version}</span>
            </div>
            <h3 className="text-lg font-semibold">{vermerk.titel}</h3>
            {vermerk.zusammenfassung && (
              <p className="text-sm text-muted-foreground">{vermerk.zusammenfassung}</p>
            )}
            {vermerk.dossier_titel && (
              <p className="text-xs text-muted-foreground">Dossier: {vermerk.dossier_titel}</p>
            )}
          </div>
          {canWrite && vermerk.status !== "archiviert" && (
            <Button variant="ghost" size="sm" disabled={busy} onClick={onArchive}>
              <Archive className="mr-1 h-4 w-4" /> Archivieren
            </Button>
          )}
        </div>
      </section>

      <section className="space-y-3 rounded-lg border p-4">
        <div className="flex items-center gap-2">
          <FileText className="h-4 w-4" />
          <h4 className="font-semibold">Fassungen</h4>
        </div>
        {vermerk.versionen.length === 0 ? (
          <p className="text-sm text-muted-foreground">Noch keine Fassung.</p>
        ) : (
          <ul className="space-y-2">
            {vermerk.versionen.map((fassung) => (
              <li key={fassung.id} className="space-y-1 rounded-md border p-3">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <strong>Fassung {fassung.version}</strong>
                  {fassung.version === vermerk.aktuelle_version && <Badge variant="outline">aktuell</Badge>}
                  <span className="text-xs text-muted-foreground">
                    {formatDateTime(fassung.created_at)} · {shortId(fassung.created_by)}
                  </span>
                </div>
                {fassung.aenderung && <p className="text-xs text-muted-foreground">{fassung.aenderung}</p>}
                <p className="whitespace-pre-wrap text-sm">{fassung.body}</p>
              </li>
            ))}
          </ul>
        )}
        {canWrite && vermerk.status !== "archiviert" && (
          <form className="space-y-2 border-t pt-3"
            onSubmit={(event) => {
              event.preventDefault();
              if (!body.trim()) return;
              onVersion({ body: body.trim(), aenderung: aenderung.trim() || null });
              setBody("");
              setAenderung("");
            }}>
            <Label htmlFor={`fassung-${vermerk.id}`}>Neue Fassung</Label>
            <Textarea id={`fassung-${vermerk.id}`} rows={6} maxLength={20000} value={body}
              placeholder="Fachlicher Text der neuen Fassung"
              onChange={(event) => setBody(event.target.value)} />
            <Input value={aenderung} maxLength={1000} placeholder="Änderungshinweis"
              onChange={(event) => setAenderung(event.target.value)} />
            <Button type="submit" size="sm" disabled={busy || !body.trim()}>Fassung speichern</Button>
          </form>
        )}
      </section>

      <section className="space-y-3 rounded-lg border p-4">
        <div className="flex items-center gap-2">
          <Link2 className="h-4 w-4" />
          <h4 className="font-semibold">Quellenbezüge</h4>
        </div>
        {quellen.length === 0 ? (
          <p className="text-sm text-muted-foreground">Keine Quellen zur aktuellen Fassung.</p>
        ) : (
          <ul className="space-y-2">
            {quellen.map((quelle) => (
              <li key={quelle.id} className="flex flex-wrap items-start justify-between gap-2 rounded border p-2">
                <span className="text-sm">
                  <Badge variant="outline" className="mr-2">{fachvermerkQuelleLabel(quelle.art)}</Badge>
                  {quelle.label}
                  {quelle.locator ? ` · ${quelle.locator}` : ""}
                  {quelle.extern_url ? (
                    <a className="ml-2 underline" href={quelle.extern_url} target="_blank" rel="noreferrer">
                      öffnen
                    </a>
                  ) : null}
                </span>
                {canWrite && !gesperrt && (
                  <Button variant="ghost" size="icon" className="h-6 w-6" aria-label="Quelle entfernen"
                    disabled={busy} onClick={() => onQuelleDelete(quelle.id)}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        {canWrite && !gesperrt && (
          <form className="grid gap-2 border-t pt-3 md:grid-cols-2"
            onSubmit={(event) => { event.preventDefault(); quelleAbsenden(); }}>
            <div className="space-y-1">
              <Label>Art</Label>
              <Select value={quelleArt} onValueChange={(value) => {
                setQuelleArt(value as FachvermerkQuellenArt);
                setQuelleRef("");
              }}>
                <SelectTrigger aria-label="Quellenart"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {QUELLEN_ARTEN_LISTE.filter((entry) =>
                    ["dossier", "wissensdokument", "entscheidung", "aufgabe", "extern"].includes(entry.art),
                  ).map((entry) => (
                    <SelectItem key={entry.art} value={entry.art}>{entry.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor={`quelle-label-${vermerk.id}`}>Angabe</Label>
              <Input id={`quelle-label-${vermerk.id}`} value={quelleLabel} maxLength={300}
                placeholder="z. B. Haushaltsgesetz § 7" required
                onChange={(event) => setQuelleLabel(event.target.value)} />
            </div>
            {quelleArt === "extern" ? (
              <div className="space-y-1 md:col-span-2">
                <Label htmlFor={`quelle-url-${vermerk.id}`}>Adresse</Label>
                <Input id={`quelle-url-${vermerk.id}`} value={quelleUrl} type="url"
                  placeholder="https://…" onChange={(event) => setQuelleUrl(event.target.value)} />
              </div>
            ) : (
              <div className="space-y-1 md:col-span-2">
                <Label>Bezug</Label>
                <OptionSelect options={quellenOptionen} value={quelleRef} onChange={setQuelleRef}
                  label="Bezug der Quelle" placeholder="Kein Bezug verfügbar" disabled={busy} />
              </div>
            )}
            <div className="space-y-1 md:col-span-2">
              <Label htmlFor={`quelle-locator-${vermerk.id}`}>Fundstelle</Label>
              <Input id={`quelle-locator-${vermerk.id}`} value={quelleLocator} maxLength={300}
                placeholder="z. B. S. 12" onChange={(event) => setQuelleLocator(event.target.value)} />
            </div>
            <div className="md:col-span-2">
              <Button type="submit" size="sm" disabled={busy || !quelleLabel.trim()}>Quelle hinzufügen</Button>
            </div>
          </form>
        )}
      </section>

      <section className="space-y-3 rounded-lg border p-4">
        <div className="flex items-center gap-2">
          <ClipboardCheck className="h-4 w-4" />
          <h4 className="font-semibold">Fachliche Prüfung</h4>
        </div>
        {vermerk.pruefungen.length === 0 ? (
          <p className="text-sm text-muted-foreground">Noch nicht geprüft.</p>
        ) : (
          <ul className="space-y-2">
            {vermerk.pruefungen.map((pruefung) => (
              <li key={pruefung.id} className="rounded border p-2 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={pruefung.ergebnis === "freigegeben" ? "default" : "secondary"}>
                    {pruefung.ergebnis === "freigegeben"
                      ? "Freigegeben"
                      : pruefung.ergebnis === "aenderungen" ? "Änderungen erforderlich" : "Abgelehnt"}
                  </Badge>
                  <span className="text-xs text-muted-foreground">
                    {formatDateTime(pruefung.created_at)} · {shortId(pruefung.geprueft_von)}
                  </span>
                </div>
                {pruefung.hinweis && <p className="mt-1 text-muted-foreground">{pruefung.hinweis}</p>}
              </li>
            ))}
          </ul>
        )}
        {canReview && aktuelleFassung && !gesperrt && (
          <form className="space-y-2 border-t pt-3"
            onSubmit={(event) => {
              event.preventDefault();
              if (pruefErgebnis !== "freigegeben" && !pruefHinweis.trim()) return;
              onReview(pruefErgebnis, pruefHinweis.trim() || null);
              setPruefHinweis("");
            }}>
            <div className="grid gap-2 md:grid-cols-2">
              <div className="space-y-1">
                <Label>Ergebnis</Label>
                <Select value={pruefErgebnis}
                  onValueChange={(value) => setPruefErgebnis(value as typeof pruefErgebnis)}>
                  <SelectTrigger aria-label="Prüfergebnis"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="freigegeben">Fachlich freigeben</SelectItem>
                    <SelectItem value="aenderungen">Änderungen erforderlich</SelectItem>
                    <SelectItem value="abgelehnt">Ablehnen</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor={`pruef-hinweis-${vermerk.id}`}>Hinweis</Label>
                <Input id={`pruef-hinweis-${vermerk.id}`} value={pruefHinweis} maxLength={2000}
                  onChange={(event) => setPruefHinweis(event.target.value)} />
              </div>
            </div>
            <Button type="submit" size="sm"
              disabled={busy || (pruefErgebnis !== "freigegeben" && !pruefHinweis.trim())}>
              <CheckCircle2 className="mr-1 h-4 w-4" /> Prüfung festhalten
            </Button>
          </form>
        )}
      </section>

      <section className="space-y-3 rounded-lg border p-4">
        <div className="flex items-center gap-2">
          <Send className="h-4 w-4" />
          <h4 className="font-semibold">Empfängerfreigabe</h4>
        </div>
        {!freigabefaehig ? (
          <p className="text-sm text-muted-foreground">
            Nur Argumentationsbausteine und freigegebene Veröffentlichungen werden an Büros freigegeben.
          </p>
        ) : (
          <>
            {vermerk.freigaben.length === 0 ? (
              <p className="text-sm text-muted-foreground">Noch keine Freigabe an Büros.</p>
            ) : (
              <ul className="space-y-2">
                {vermerk.freigaben.map((freigabe) => (
                  <li key={freigabe.id} className="space-y-1 rounded border p-2 text-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <strong>{freigabe.empfaenger_name}</strong>
                      <Badge variant="outline">Fassung {freigabe.version}</Badge>
                      <span className="text-xs text-muted-foreground">
                        {formatDateTime(freigabe.freigegeben_am)}
                      </span>
                      {freigabe.widerrufen_am && <Badge variant="destructive">widerrufen</Badge>}
                      <span className="text-xs text-muted-foreground">
                        {freigabe.uebernahmen} Übernahme(n)
                      </span>
                    </div>
                    {freigabe.notiz && <p className="text-xs text-muted-foreground">{freigabe.notiz}</p>}
                    {freigabe.widerrufsgrund && (
                      <p className="text-xs text-destructive">Widerruf: {freigabe.widerrufsgrund}</p>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {canRelease && aktuellFreigegeben && vermerk.status !== "archiviert" && (
              <form className="space-y-2 border-t pt-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (empfaenger.length === 0) return;
                  onRelease(empfaenger, freigabeNotiz.trim() || null);
                  setEmpfaenger([]);
                  setFreigabeNotiz("");
                }}>
                <Label>Empfängerbüros</Label>
                {partner.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Kein verknüpftes Büro.</p>
                ) : (
                  <ul className="space-y-1">
                    {partner.map((entry) => (
                      <li key={entry.id}>
                        <label className="flex items-center gap-2 text-sm">
                          <input type="checkbox" checked={empfaenger.includes(entry.id)}
                            onChange={() => toggleEmpfaenger(entry.id)} />
                          {entry.label}
                        </label>
                      </li>
                    ))}
                  </ul>
                )}
                <Input value={freigabeNotiz} maxLength={1000} placeholder="Hinweis an die Büros"
                  onChange={(event) => setFreigabeNotiz(event.target.value)} />
                <Button type="submit" size="sm" disabled={busy || empfaenger.length === 0}>
                  <Send className="mr-1 h-4 w-4" /> Ausdrücklich freigeben
                </Button>
              </form>
            )}
            {canRelease && vermerk.freigaben.some((freigabe) => !freigabe.widerrufen_am) && (
              <div className="space-y-2 border-t pt-3">
                <Label htmlFor={`widerruf-${vermerk.id}`}>Widerruf</Label>
                <Input id={`widerruf-${vermerk.id}`} value={widerrufGrund} maxLength={500}
                  placeholder="Grund des Widerrufs" onChange={(event) => setWiderrufGrund(event.target.value)} />
                <div className="flex flex-wrap gap-2">
                  {vermerk.freigaben.filter((freigabe) => !freigabe.widerrufen_am).map((freigabe) => (
                    <Button key={freigabe.id} variant="outline" size="sm"
                      disabled={busy || !widerrufGrund.trim()}
                      onClick={() => {
                        onRevoke(freigabe.id, widerrufGrund.trim());
                        setWiderrufGrund("");
                      }}>
                      <XCircle className="mr-1 h-4 w-4" /> {freigabe.empfaenger_name} widerrufen
                    </Button>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
        {vermerk.uebernahmen.length > 0 && (
          <div className="space-y-1 border-t pt-3">
            <h5 className="text-sm font-semibold">Übernahmen durch Büros</h5>
            <ul className="space-y-1 text-xs text-muted-foreground">
              {vermerk.uebernahmen.map((uebernahme) => (
                <li key={uebernahme.id}>
                  {formatDateTime(uebernahme.uebernommen_am)} ·{" "}
                  {uebernahme.ziel_art === "brief" ? "Brief" :
                    uebernahme.ziel_art === "rede" ? "Rede" : "Redaktioneller Inhalt"}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <p className="flex items-center gap-2 text-xs text-muted-foreground">
        <BookOpenCheck className="h-3.5 w-3.5" />
        Fachvermerke nutzen Dossiers, Wissen und Normen als Quellen und führen keinen eigenen Wissensbestand.
      </p>
    </div>
  );
}
