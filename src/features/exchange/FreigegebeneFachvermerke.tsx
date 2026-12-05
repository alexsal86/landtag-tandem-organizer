import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useActionPermission } from "@/hooks/useActionPermission";
import { supabase } from "@/integrations/supabase/client";
import {
  adoptFachvermerk,
  fachvermerkArtLabel,
  fachvermerkQuelleLabel,
  fetchBueroFachvermerkFreigaben,
  fetchBueroFachvermerkUebernahmen,
  uebernahmeZielLabel,
  type UebernahmeZielArt,
} from "@/features/fraktion/fachvermerkApi";

type Option = { id: string; label: string };

const ZIEL_ARTEN: Array<{ art: UebernahmeZielArt; label: string }> = [
  { art: "brief", label: "Brief" },
  { art: "rede", label: "Rede" },
  { art: "redaktionell", label: "Redaktioneller Inhalt" },
];

function formatDateTime(value: string) {
  return new Date(value).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" });
}

/**
 * Büroseite der Fachvermerke: ausschließlich freigegebene Argumentationsbausteine
 * und Veröffentlichungen. Die Übernahme ist ausdrücklich, verändert den Zielinhalt
 * nicht und dokumentiert die Herkunft.
 */
export function FreigegebeneFachvermerke({ tenantId }: { tenantId: string }) {
  const queryClient = useQueryClient();
  const read = useActionPermission("office.fachvermerke.read");
  const adopt = useActionPermission("office.fachvermerke.adopt");
  const [zielArt, setZielArt] = useState<UebernahmeZielArt>("brief");
  const [zielId, setZielId] = useState("");
  const [bestaetigt, setBestaetigt] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const freigaben = useQuery({
    queryKey: ["buero-fachvermerke", tenantId],
    enabled: Boolean(tenantId && read.allowed),
    queryFn: () => fetchBueroFachvermerkFreigaben(tenantId),
  });
  const uebernahmen = useQuery({
    queryKey: ["buero-fachvermerk-uebernahmen", tenantId],
    enabled: Boolean(tenantId && read.allowed),
    queryFn: () => fetchBueroFachvermerkUebernahmen(tenantId),
  });
  const briefe = useQuery({
    queryKey: ["buero-fachvermerk-briefe", tenantId],
    enabled: Boolean(tenantId && read.allowed && adopt.allowed),
    queryFn: async () => {
      const { data, error: queryError } = await supabase
        .from("letters").select("id, title").eq("tenant_id", tenantId).order("updated_at", { ascending: false }).limit(100);
      if (queryError) throw queryError;
      return (data ?? []).map((entry) => ({ id: entry.id, label: entry.title ?? "Ohne Titel" }));
    },
  });
  const reden = useQuery({
    queryKey: ["buero-fachvermerk-reden", tenantId],
    enabled: Boolean(tenantId && read.allowed && adopt.allowed),
    queryFn: async () => {
      const { data, error: queryError } = await supabase
        .from("documents").select("id, title").eq("tenant_id", tenantId).order("updated_at", { ascending: false }).limit(100);
      if (queryError) throw queryError;
      return (data ?? []).map((entry) => ({ id: entry.id, label: entry.title ?? "Ohne Titel" }));
    },
  });
  const redaktion = useQuery({
    queryKey: ["buero-fachvermerk-redaktion", tenantId],
    enabled: Boolean(tenantId && read.allowed && adopt.allowed),
    queryFn: async () => {
      const { data, error: queryError } = await supabase
        .from("social_content_items").select("id, hook, core_message")
        .eq("tenant_id", tenantId).order("created_at", { ascending: false }).limit(100);
      if (queryError) throw queryError;
      return (data ?? []).map((entry: { id: string; hook: string | null; core_message: string | null }) => ({
        id: entry.id,
        label: entry.hook ?? entry.core_message ?? entry.id.slice(0, 8),
      }));
    },
  });

  const zielOptionen = zielArt === "brief"
    ? briefe.data ?? []
    : zielArt === "rede"
      ? reden.data ?? []
      : redaktion.data ?? [];

  async function adoptieren(freigabeId: string) {
    if (!bestaetigt || !zielId) return;
    setBusy(true);
    setError(null);
    try {
      await adoptFachvermerk(tenantId, freigabeId, zielArt, zielId);
      await queryClient.invalidateQueries({ queryKey: ["buero-fachvermerke", tenantId] });
      await queryClient.invalidateQueries({ queryKey: ["buero-fachvermerk-uebernahmen", tenantId] });
      setBestaetigt(false);
      setZielId("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Die Übernahme ist fehlgeschlagen.");
    } finally {
      setBusy(false);
    }
  }

  if (!read.allowed) {
    return null;
  }

  return (
    <section aria-label="Freigegebene Fachvermerke" className="space-y-3 rounded-lg border p-4">
      <div>
        <h2 className="text-lg font-medium">Freigegebene Fachvermerke</h2>
        <p className="text-sm text-muted-foreground">
          Argumentationsbausteine und Veröffentlichungen, die Ihre Fraktion ausdrücklich für Ihr Büro
          freigegeben hat. Die Übernahme in Brief, Rede oder redaktionellen Inhalt erfolgt ausdrücklich
          und hält Herkunft, Fassung und Quellen fest; der Zielinhalt wird nicht verändert.
        </p>
      </div>

      {error && <p role="alert" className="rounded border border-destructive/40 p-3 text-sm text-destructive">{error}</p>}
      {freigaben.isLoading && <p role="status">Freigaben werden geladen …</p>}
      {freigaben.isError && <p role="alert">Freigaben konnten nicht geladen werden.</p>}
      {freigaben.data?.length === 0 && (
        <p className="text-sm text-muted-foreground">Keine freigegebenen Fachvermerke.</p>
      )}

      <ul className="space-y-3">
        {freigaben.data?.map((freigabe) => (
          <li key={freigabe.freigabe_id} className="space-y-2 rounded border p-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline">{fachvermerkArtLabel(freigabe.art)}</Badge>
              <strong>{freigabe.titel}</strong>
              <Badge variant="secondary">Fassung {freigabe.version}</Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              {freigabe.fraktion_name} · freigegeben {formatDateTime(freigabe.freigegeben_am)}
            </p>
            {freigabe.zusammenfassung && <p className="text-sm">{freigabe.zusammenfassung}</p>}
            <p className="whitespace-pre-wrap text-sm">{freigabe.body}</p>
            {freigabe.quellen.length > 0 && (
              <div className="space-y-1">
                <p className="text-xs font-medium">Quellen</p>
                <ul className="space-y-0.5 text-xs text-muted-foreground">
                  {freigabe.quellen.map((quelle, index) => (
                    <li key={`${freigabe.freigabe_id}-${index}`}>
                      {fachvermerkQuelleLabel(quelle.art)}: {quelle.label}
                      {quelle.locator ? ` · ${quelle.locator}` : ""}
                      {quelle.extern_url ? " · externe Quelle" : ""}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {freigabe.uebernahmen.length > 0 && (
              <div className="space-y-1">
                <p className="text-xs font-medium">Bereits übernommen</p>
                <ul className="space-y-0.5 text-xs text-muted-foreground">
                  {freigabe.uebernahmen.map((uebernahme) => (
                    <li key={uebernahme.id}>
                      {uebernahmeZielLabel(uebernahme.ziel_art)} · {formatDateTime(uebernahme.uebernommen_am)}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {adopt.allowed && (
              <div className="space-y-2 rounded border border-dashed p-3">
                <Label>Ausdrückliche Übernahme</Label>
                <div className="grid gap-2 sm:grid-cols-2">
                  <Select value={zielArt} onValueChange={(value) => {
                    setZielArt(value as UebernahmeZielArt);
                    setZielId("");
                  }}>
                    <SelectTrigger aria-label="Zielart"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {ZIEL_ARTEN.map((entry) => (
                        <SelectItem key={entry.art} value={entry.art}>{entry.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Select value={zielId} onValueChange={setZielId}
                    disabled={zielOptionen.length === 0}>
                    <SelectTrigger aria-label="Ziel"><SelectValue placeholder="Ziel wählen" /></SelectTrigger>
                    <SelectContent>
                      {zielOptionen.map((option) => (
                        <SelectItem key={option.id} value={option.id}>{option.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <label className="flex items-start gap-2 text-sm">
                  <input type="checkbox" className="mt-1" checked={bestaetigt}
                    onChange={(event) => setBestaetigt(event.target.checked)} />
                  <span>
                    Ich übernehme diesen Baustein ausdrücklich in das gewählte Ziel und dokumentiere
                    Herkunft, Fassung und Quellen.
                  </span>
                </label>
                <Button size="sm" disabled={busy || !bestaetigt || !zielId}
                  onClick={() => void adoptieren(freigabe.freigabe_id)}>
                  {busy ? "Wird übernommen …" : "Übernehmen"}
                </Button>
              </div>
            )}
          </li>
        ))}
      </ul>

      {(uebernahmen.data?.length ?? 0) > 0 && (
        <div className="space-y-1 border-t pt-3">
          <h3 className="text-sm font-medium">Herkunftsnachweise</h3>
          <ul className="space-y-1 text-xs text-muted-foreground">
            {uebernahmen.data?.map((uebernahme) => {
              const herkunft = uebernahme.herkunft as {
                fraktion_name?: string;
                fachvermerk_titel?: string;
                version?: number;
                autor_name?: string;
                ziel_titel?: string;
              };
              return (
                <li key={uebernahme.id}>
                  {uebernahmeZielLabel(uebernahme.ziel_art)}:{" "}
                  <strong>{herkunft.ziel_titel ?? uebernahme.ziel_id.slice(0, 8)}</strong> ·{" "}
                  {herkunft.fraktion_name ?? "Fraktion"} · {herkunft.fachvermerk_titel ?? "Fachvermerk"}{" "}
                  (Fassung {herkunft.version ?? "?"}
                  {herkunft.autor_name ? `, ${herkunft.autor_name}` : ""}) ·{" "}
                  {formatDateTime(uebernahme.uebernommen_am)}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
