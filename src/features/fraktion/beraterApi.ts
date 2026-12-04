import { supabase } from "@/integrations/supabase/client";

export type BeraterStatus =
  | "analyse"
  | "entwurf"
  | "festgestellt"
  | "mitzeichnung"
  | "beschluss"
  | "freigabe"
  | "beschlossen"
  | "veroeffentlicht";

export type BeraterDraft = {
  id: string;
  version: number;
  text: string;
  status: "entwurf" | "festgelegt";
  content_hash: string;
  created_at: string;
};

export type BeraterVorgang = {
  id: string;
  titel: string;
  dossier_id: string;
  dossier_titel: string;
  dossier_status: string;
  topic_id: string | null;
  rechtsakt_id: string | null;
  rechtsakt_titel: string | null;
  rechtsakt_abkuerzung: string | null;
  parlis_referenz: string | null;
  decision_id: string | null;
  verfahrensart: "beschluss" | "mitzeichnung" | "fachliche_freigabe" | null;
  decision_status: string | null;
  decided_at: string | null;
  package_id: string | null;
  package_status: "published" | "revoked" | null;
  published_at: string | null;
  recipient_tenant_id: string | null;
  draft_count: number;
  draft: BeraterDraft | null;
  status: BeraterStatus;
  created_at: string;
  updated_at: string;
};

function fail(error: { message: string } | null): never {
  throw new Error(error?.message ?? "Die Berater-Werkbank ist nicht erreichbar.");
}

export async function fetchBeraterOverview(tenantId: string): Promise<BeraterVorgang[]> {
  const { data, error } = await supabase
    .rpc("fraktion_berater_overview", { _tenant_id: tenantId })
    .setHeader("x-tenant-id", tenantId);
  if (error) fail(error);
  const value = data as unknown as { vorgaenge?: BeraterVorgang[] } | null;
  return Array.isArray(value?.vorgaenge) ? value.vorgaenge : [];
}

export async function saveBeraterVorgang(
  tenantId: string,
  input: {
    id?: string;
    titel: string;
    dossierId: string;
    rechtsaktId?: string | null;
    parlisReferenz?: string | null;
  },
): Promise<string> {
  const { data, error } = await supabase
    .rpc("fraktion_berater_save", {
      _tenant_id: tenantId,
      _id: input.id,
      _titel: input.titel,
      _dossier_id: input.dossierId,
      _rechtsakt_id: input.rechtsaktId ?? undefined,
      _parlis_referenz: input.parlisReferenz?.trim() || undefined,
    })
    .setHeader("x-tenant-id", tenantId);
  if (error) fail(error);
  return data as string;
}

export async function saveBeraterEntwurf(
  tenantId: string,
  vorgangId: string,
  text: string,
): Promise<BeraterDraft> {
  const { data, error } = await supabase
    .rpc("fraktion_berater_entwurf_save", {
      _tenant_id: tenantId,
      _vorgang_id: vorgangId,
      _text: text,
    })
    .setHeader("x-tenant-id", tenantId);
  if (error) fail(error);
  return data as unknown as BeraterDraft;
}

export async function lockBeraterEntwurf(
  tenantId: string,
  vorgangId: string,
  entwurfId: string,
): Promise<BeraterDraft> {
  const { data, error } = await supabase
    .rpc("fraktion_berater_entwurf_feststellen", {
      _tenant_id: tenantId,
      _vorgang_id: vorgangId,
      _entwurf_id: entwurfId,
    })
    .setHeader("x-tenant-id", tenantId);
  if (error) fail(error);
  return data as unknown as BeraterDraft;
}

export async function linkBeraterDecision(
  tenantId: string,
  vorgangId: string,
  decisionId: string,
): Promise<void> {
  const { error } = await supabase
    .rpc("fraktion_berater_entscheidung_verknuepfen", {
      _tenant_id: tenantId,
      _vorgang_id: vorgangId,
      _decision_id: decisionId,
    })
    .setHeader("x-tenant-id", tenantId);
  if (error) fail(error);
}

export async function publishBeraterVorgang(
  tenantId: string,
  input: {
    vorgangId: string;
    recipientTenantId: string;
    titel: string;
    body: string;
    decisionOutcome: string;
    decisionDate: string;
  },
) {
  const { data, error } = await supabase
    .rpc("fraktion_berater_veroeffentlichen", {
      _tenant_id: tenantId,
      _vorgang_id: input.vorgangId,
      _recipient_tenant_id: input.recipientTenantId,
      _titel: input.titel,
      _body: input.body,
      _decision_outcome: input.decisionOutcome,
      _decision_date: input.decisionDate,
      _idempotency_key: crypto.randomUUID(),
    })
    .setHeader("x-tenant-id", tenantId);
  if (error) fail(error);
  return data as unknown as { id: string; status: string; published_at: string };
}
