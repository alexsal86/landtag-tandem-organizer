import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useActionPermission } from "@/hooks/useActionPermission";
import { useTenant } from "@/hooks/useTenant";
import { FreigegebeneFachvermerke } from "./FreigegebeneFachvermerke";
import {
  getExchangeAudit, getExchangePackage, listExchangePackages, listExchangePartners,
  publishExchangePackage, revokeExchangePackage,
  type ExchangePackage, type ExchangePackageType,
} from "./api";
import { adoptDecisionAsOfficeTask } from "@/features/decisions/api";

export function ExchangeWorkspace() {
  const { currentTenant } = useTenant();
  const [searchParams] = useSearchParams();
  const tenantId = currentTenant?.id;
  const isFaction = currentTenant?.tenant_type === "fraktion";
  const queryClient = useQueryClient();
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(() => searchParams.get("package"));
  const [composing, setComposing] = useState(false);
  const [revokeReason, setRevokeReason] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  const [error, setError] = useState<string | null>(null);
  const [adoptMessage, setAdoptMessage] = useState<string | null>(null);
  const [form, setForm] = useState({
    title: "", body: "", recipientTenantId: "", packageType: "mitteilung" as ExchangePackageType,
    decisionOutcome: "", decisionDate: "", responseDeadline: "", supersedesId: "",
  });

  useEffect(() => {
    const linked = searchParams.get("package");
    if (linked) setSelectedId(linked);
  }, [searchParams]);

  const read = useActionPermission(isFaction ? "fraktion.exchange.read" : "office.exchange.read");
  const publish = useActionPermission(isFaction ? "fraktion.exchange.publish" : "office.exchange.respond");
  const revoke = useActionPermission(isFaction ? "fraktion.exchange.revoke" : "office.exchange.revoke");

  const packages = useQuery({
    queryKey: ["exchange-packages", tenantId, query],
    enabled: Boolean(tenantId && read.allowed),
    queryFn: () => listExchangePackages(tenantId!, query),
  });
  const partners = useQuery({
    queryKey: ["exchange-partners", tenantId],
    enabled: Boolean(tenantId && read.allowed && isFaction),
    queryFn: () => listExchangePartners(tenantId!),
  });
  const selected = useQuery({
    queryKey: ["exchange-package", tenantId, selectedId],
    enabled: Boolean(tenantId && selectedId && read.allowed),
    queryFn: () => getExchangePackage(selectedId!, tenantId!),
  });
  const audit = useQuery({
    queryKey: ["exchange-audit", tenantId, selectedId],
    enabled: Boolean(tenantId && selectedId && read.allowed),
    queryFn: () => getExchangeAudit(selectedId!, tenantId!),
  });

  const selectedPackage = selected.data ?? packages.data?.find((item) => item.id === selectedId) ?? null;
  const canCompose = publish.allowed && (isFaction
    ? (partners.data?.length ?? 0) > 0
    : Boolean(selectedPackage?.source_tenant_id && selectedPackage.status === "published"
      && selectedPackage.package_type !== "rueckmeldung"));

  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["exchange-packages", tenantId] }),
      queryClient.invalidateQueries({ queryKey: ["exchange-package", tenantId, selectedId] }),
      queryClient.invalidateQueries({ queryKey: ["exchange-audit", tenantId, selectedId] }),
    ]);
  };

  const adoptKey = useMemo(() => crypto.randomUUID(), [selectedId]);
  const adoptMutation = useMutation({
    mutationFn: async () => {
      if (!tenantId || !selectedPackage) throw new Error("Kein Paket ausgewählt.");
      return adoptDecisionAsOfficeTask({
        tenantId,
        packageId: selectedPackage.id,
        idempotencyKey: adoptKey,
      });
    },
    onSuccess: async (result) => {
      setAdoptMessage(result.created
        ? "Beschluss wurde als lokale Büroaufgabe übernommen."
        : "Der Beschluss war bereits als Büroaufgabe übernommen.");
      await queryClient.invalidateQueries({ queryKey: ["tasks"] });
      await queryClient.invalidateQueries({ queryKey: ["my-work-tasks"] });
    },
    onError: (mutationError) => setAdoptMessage(
      mutationError instanceof Error ? mutationError.message
        : "Die Übernahme als Büroaufgabe ist fehlgeschlagen.",
    ),
  });

  const publishMutation = useMutation({
    mutationFn: async () => {
      if (!tenantId) throw new Error("Kein Mandant ausgewählt.");
      const recipientTenantId = isFaction ? form.recipientTenantId : selectedPackage?.source_tenant_id;
      if (!recipientTenantId) throw new Error("Bitte eine Gegenstelle auswählen.");
      if (!form.title.trim() || !form.body.trim()) throw new Error("Titel und Text sind erforderlich.");
      return publishExchangePackage({
        tenantId,
        recipientTenantId,
        packageType: isFaction ? form.packageType : "rueckmeldung",
        title: form.title,
        body: form.body,
        decisionOutcome: form.packageType === "beschlusszusammenfassung" ? form.decisionOutcome : undefined,
        decisionDate: form.packageType === "beschlusszusammenfassung" ? form.decisionDate : undefined,
        responseDeadline: form.packageType === "beschlusszusammenfassung" ? form.responseDeadline : undefined,
        replyToPackageId: !isFaction ? selectedPackage?.id : undefined,
        supersedesId: isFaction && form.supersedesId ? form.supersedesId : undefined,
        idempotencyKey,
      });
    },
    onSuccess: async (created) => {
      setError(null);
      setComposing(false);
      setSelectedId(created.id);
      setIdempotencyKey(crypto.randomUUID());
      setForm({ title: "", body: "", recipientTenantId: "", packageType: "mitteilung",
        decisionOutcome: "", decisionDate: "", responseDeadline: "", supersedesId: "" });
      await refresh();
    },
    onError: (cause) => setError(cause instanceof Error ? cause.message : "Veröffentlichung fehlgeschlagen."),
  });

  const revokeMutation = useMutation({
    mutationFn: async () => {
      if (!tenantId || !selectedPackage) throw new Error("Kein Paket ausgewählt.");
      if (!revokeReason.trim()) throw new Error("Bitte einen Widerrufsgrund angeben.");
      return revokeExchangePackage(selectedPackage.id, tenantId, revokeReason);
    },
    onSuccess: async () => {
      setError(null);
      setRevokeReason("");
      await refresh();
    },
    onError: (cause) => setError(cause instanceof Error ? cause.message : "Widerruf fehlgeschlagen."),
  });

  const ownPackage = selectedPackage?.source_tenant_id === tenantId;
  const canCorrect = Boolean(ownPackage && selectedPackage?.status === "published" && publish.allowed);

  const thread = useMemo(
    () => (packages.data ?? []).filter((item) => !selectedPackage || item.root_package_id === selectedPackage.root_package_id),
    [packages.data, selectedPackage],
  );

  function startCompose(mode: "new" | "feedback" | "correction") {
    setError(null);
    setIdempotencyKey(crypto.randomUUID());
    setComposing(true);
    if (mode === "feedback" && selectedPackage) {
      setForm({ ...form, packageType: "rueckmeldung", title: `Rückmeldung: ${selectedPackage.title}`,
        recipientTenantId: selectedPackage.source_tenant_id, supersedesId: "" });
    } else if (mode === "correction" && selectedPackage) {
      setForm({ ...form, packageType: selectedPackage.package_type, title: selectedPackage.title,
        body: selectedPackage.body, recipientTenantId: selectedPackage.recipient_tenant_id,
        supersedesId: selectedPackage.id, decisionOutcome: selectedPackage.decision_outcome ?? "",
        decisionDate: selectedPackage.decision_date ?? "",
        responseDeadline: selectedPackage.response_deadline ?? "" });
    } else {
      setForm({ ...form, title: "", body: "", decisionOutcome: "", decisionDate: "",
        responseDeadline: "", supersedesId: "" });
    }
  }

  return (
    <main className="mx-auto max-w-6xl space-y-6 p-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold">Austausch</h1>
        <p className="text-sm text-muted-foreground">
          Freigegebene, versionierte Pakete zwischen Fraktion und Büros. Interne Büroobjekte und Kontaktdaten bleiben außen vor.
        </p>
      </header>

      {!read.isLoading && !read.allowed ? (
        <p role="status">Für diesen Austauschbereich fehlt die Freigabe.</p>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
          <section aria-label="Austauschpakete" className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Input value={query} onChange={(event) => setQuery(event.target.value)}
                placeholder="Titel und Text durchsuchen" aria-label="Austausch durchsuchen" />
              {canCompose && !composing && (
                <Button onClick={() => startCompose("new")}>Neues Paket</Button>
              )}
              {canCompose && !isFaction && selectedPackage && !composing && (
                <Button variant="outline" onClick={() => startCompose("feedback")}>Rückmeldung</Button>
              )}
            </div>
            {packages.isLoading && <p role="status">Pakete werden geladen …</p>}
            {packages.isError && <p role="alert">Pakete konnten nicht geladen werden.</p>}
            {packages.data?.length === 0 && <p>Keine freigegebenen Pakete gefunden.</p>}
            <ul className="space-y-2">
              {packages.data?.map((item) => (
                <li key={item.id}>
                  <button type="button" onClick={() => { setSelectedId(item.id); setComposing(false); setError(null); }}
                    className={`w-full rounded border p-3 text-left ${item.id === selectedId ? "border-primary" : ""}`}>
                    <span className="flex flex-wrap items-center gap-2">
                      <strong>{item.title}</strong>
                      <span className="text-xs text-muted-foreground">Fassung {item.version}</span>
                      {item.status === "revoked" && <span className="text-xs text-destructive">widerrufen</span>}
                      {item.package_type === "rueckmeldung" && <span className="text-xs">Rückmeldung</span>}
                    </span>
                    <span className="mt-1 block text-sm text-muted-foreground">
                      {item.source_name} → {item.recipient_name}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <section aria-label="Paketdetails" className="space-y-4">
            {error && <p role="alert" className="rounded border border-destructive p-3 text-sm">{error}</p>}
            {composing ? (
              <form className="space-y-3 rounded border p-4" onSubmit={(event) => { event.preventDefault(); publishMutation.mutate(); }}>
                <h2 className="text-lg font-medium">{isFaction ? "Paket veröffentlichen" : "Rückmeldung senden"}</h2>
                {isFaction && (
                  <div className="space-y-1">
                    <Label htmlFor="exchange-recipient">Empfängerbüro</Label>
                    <select id="exchange-recipient" required value={form.recipientTenantId}
                      onChange={(event) => setForm({ ...form, recipientTenantId: event.target.value })}
                      className="h-10 w-full rounded-md border bg-background px-3 text-sm">
                      <option value="">Bitte auswählen</option>
                      {partners.data?.map((partner) => (
                        <option key={partner.id} value={partner.id}>{partner.name}</option>
                      ))}
                    </select>
                  </div>
                )}
                {!isFaction && selectedPackage && (
                  <p className="text-sm">Antwort auf <strong>{selectedPackage.title}</strong> an {selectedPackage.source_name}.</p>
                )}
                {isFaction && (
                  <div className="space-y-1">
                    <Label htmlFor="exchange-type">Art</Label>
                    <select id="exchange-type" value={form.packageType}
                      onChange={(event) => setForm({ ...form, packageType: event.target.value as ExchangePackageType })}
                      className="h-10 w-full rounded-md border bg-background px-3 text-sm">
                      <option value="mitteilung">Fraktionsmitteilung</option>
                      <option value="beschlusszusammenfassung">Beschlusszusammenfassung</option>
                    </select>
                  </div>
                )}
                <div className="space-y-1">
                  <Label htmlFor="exchange-title">Titel</Label>
                  <Input id="exchange-title" required maxLength={200} value={form.title}
                    onChange={(event) => setForm({ ...form, title: event.target.value })} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="exchange-body">Freigegebener Text</Label>
                  <Textarea id="exchange-body" required maxLength={20000} rows={7} value={form.body}
                    onChange={(event) => setForm({ ...form, body: event.target.value })} />
                </div>
                {isFaction && form.packageType === "beschlusszusammenfassung" && (
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="space-y-1">
                      <Label htmlFor="exchange-outcome">Ergebnis</Label>
                      <Input id="exchange-outcome" maxLength={500} value={form.decisionOutcome}
                        onChange={(event) => setForm({ ...form, decisionOutcome: event.target.value })} />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="exchange-date">Datum</Label>
                      <Input id="exchange-date" type="date" value={form.decisionDate}
                        onChange={(event) => setForm({ ...form, decisionDate: event.target.value })} />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="exchange-deadline">Frist</Label>
                      <Input id="exchange-deadline" type="datetime-local" value={form.responseDeadline}
                        onChange={(event) => setForm({ ...form, responseDeadline: event.target.value })} />
                    </div>
                  </div>
                )}
                {form.supersedesId && <p className="text-sm">Neue Fassung zu einem veröffentlichten Paket.</p>}
                <div className="flex gap-2">
                  <Button type="submit" disabled={publishMutation.isPending}>
                    {publishMutation.isPending ? "Wird veröffentlicht …" : "Veröffentlichen"}
                  </Button>
                  <Button type="button" variant="outline" onClick={() => setComposing(false)}>Abbrechen</Button>
                </div>
              </form>
            ) : selectedPackage ? (
              <>
                <article className="space-y-3 rounded border p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h2 className="text-lg font-medium">{selectedPackage.title}</h2>
                      <p className="text-sm text-muted-foreground">
                        {selectedPackage.source_name} → {selectedPackage.recipient_name} · Fassung {selectedPackage.version}
                        {selectedPackage.status === "revoked" ? " · widerrufen" : ""}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {canCorrect && <Button variant="outline" onClick={() => startCompose("correction")}>Neue Fassung</Button>}
                    </div>
                  </div>
                  <p className="whitespace-pre-wrap text-sm">{selectedPackage.body}</p>
                  {(selectedPackage.decision_outcome || selectedPackage.decision_date || selectedPackage.response_deadline) && (
                    <dl className="grid gap-2 text-sm sm:grid-cols-3">
                      {selectedPackage.decision_outcome && <div><dt className="font-medium">Ergebnis</dt><dd>{selectedPackage.decision_outcome}</dd></div>}
                      {selectedPackage.decision_date && <div><dt className="font-medium">Datum</dt><dd>{selectedPackage.decision_date}</dd></div>}
                      {selectedPackage.response_deadline && <div><dt className="font-medium">Frist</dt><dd>{new Date(selectedPackage.response_deadline).toLocaleString("de-DE")}</dd></div>}
                    </dl>
                  )}
                  {!isFaction
                    && selectedPackage.package_type === "beschlusszusammenfassung"
                    && selectedPackage.status === "published"
                    && selectedPackage.recipient_tenant_id === tenantId && (
                    <div className="space-y-2 rounded border border-dashed p-3">
                      <p className="text-sm">
                        Dieser festgestellte Beschluss kann ausdrücklich als lokale Büroaufgabe
                        übernommen werden. Der Bearbeitungsstand bleibt im Büro; die Fraktion
                        erhält keine automatische Rückmeldung.
                      </p>
                      <Button variant="outline" disabled={adoptMutation.isPending}
                        onClick={() => { setAdoptMessage(null); adoptMutation.mutate(); }}>
                        {adoptMutation.isPending ? "Wird übernommen …" : "Als Büroaufgabe übernehmen"}
                      </Button>
                      {adoptMessage && <p className="text-sm text-muted-foreground">{adoptMessage}</p>}
                    </div>
                  )}
                  {selectedPackage.status === "revoked" && (
                    <p className="text-sm text-muted-foreground">Widerrufen: {selectedPackage.revocation_reason}</p>
                  )}
                  {selectedPackage.status === "published" && selectedPackage.can_revoke && (
                    <div className="space-y-2 rounded border border-dashed p-3">
                      <Label htmlFor="exchange-revoke-reason">Widerrufsgrund</Label>
                      <Input id="exchange-revoke-reason" maxLength={500} value={revokeReason}
                        onChange={(event) => setRevokeReason(event.target.value)} />
                      <Button variant="outline" disabled={revokeMutation.isPending || !revokeReason.trim()}
                        onClick={() => revokeMutation.mutate()}>
                        {revokeMutation.isPending ? "Wird widerrufen …" : "Paket widerrufen"}
                      </Button>
                    </div>
                  )}
                  {selectedPackage.reply_to_package_id && (
                    <p className="text-sm text-muted-foreground">Rückmeldung zu Paket {selectedPackage.reply_to_package_id}</p>
                  )}
                  <p className="text-xs text-muted-foreground">
                    {selectedPackage.metadata && Object.keys(selectedPackage.metadata).length > 0
                      ? `Fachverweis: ${Object.keys(selectedPackage.metadata).join(", ")}` : "Keine weiteren Fachverweise."}
                  </p>
                </article>
                <section className="space-y-2 rounded border p-4" aria-label="Fassungen">
                  <h3 className="font-medium">Fassungen</h3>
                  <ul className="space-y-1 text-sm">
                    {thread.sort((a, b) => b.version - a.version).map((item) => (
                      <li key={item.id}>
                        <button type="button" className="underline" onClick={() => setSelectedId(item.id)}>
                          Fassung {item.version}{item.status === "revoked" ? " (widerrufen)" : ""}
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
                <section className="space-y-2 rounded border p-4" aria-label="Audit">
                  <h3 className="font-medium">Audit</h3>
                  {audit.isLoading && <p role="status">Audit wird geladen …</p>}
                  {audit.data?.length === 0 && <p className="text-sm">Noch kein Audit-Eintrag.</p>}
                  <ul className="space-y-1 text-xs text-muted-foreground">
                    {audit.data?.map((entry) => (
                      <li key={entry.id}>
                        {new Date(entry.occurred_at).toLocaleString("de-DE")} · {entry.action} · {entry.outcome} · {entry.reason}
                      </li>
                    ))}
                  </ul>
                </section>
              </>
            ) : <p role="status">Wählen Sie ein Paket aus der Liste.</p>}
          </section>
        </div>
      )}

      {!isFaction && tenantId && <FreigegebeneFachvermerke tenantId={tenantId} />}
    </main>
  );
}
