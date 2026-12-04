import { supabase } from "@/integrations/supabase/client";

export type BeraterStatus =
  | "analyse"
  | "entwurf"
  | "festgestellt"
  | "freigabe"
  | "mitzeichnung"
  | "beschluss"
  | "beschlossen"
  | "ueberarbeitung"
  | "veroeffentlicht";

export type BeraterVerfahrensart = "beschluss" | "mitzeichnung" | "fachliche_freigabe";
export type BeraterEbene = "administrativ" | "politisch";
export type BeraterEntscheidung = "offen" | "angenommen" | "abgelehnt" | "unentschieden";

export type BeraterDraft = {
  id: string;
  version: number;
  text: string;
  status: "entwurf" | "festgelegt";
  content_hash: string;
  created_at: string;
};

export type BeraterDecisionResult = {
  outcome?: string;
  accept?: number;
  reject?: number;
  neutral?: number;
  answered?: number;
  participants?: number;
  winner?: { key: string; label: string } | null;
  options?: { key: string; label: string; count?: number }[];
};

export type BeraterRunde = {
  id: string;
  runde: number;
  verfahrensart: BeraterVerfahrensart;
  ebene: BeraterEbene;
  entwurf_id: string;
  entwurf_version: number;
  entwurf_hash: string;
  decision_id: string;
  decision_status: string | null;
  decision_result: BeraterDecisionResult | null;
  entscheidung: BeraterEntscheidung;
  decided_at: string | null;
  created_at: string;
};

export type BeraterVeroeffentlichung = {
  id: string;
  package_id: string;
  recipient_tenant_id: string;
  recipient_name: string;
  package_status: "published" | "revoked" | null;
  published_at: string | null;
  runde: number;
  decision_id: string;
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
  verfahrensart: BeraterVerfahrensart | null;
  decision_status: string | null;
  decided_at: string | null;
  package_id: string | null;
  package_status: "published" | "revoked" | null;
  published_at: string | null;
  recipient_tenant_id: string | null;
  draft_count: number;
  draft: BeraterDraft | null;
  festgelegt: BeraterDraft | null;
  fassungen: BeraterDraft[];
  runden: BeraterRunde[];
  veroeffentlichungen: BeraterVeroeffentlichung[];
  entscheidung: BeraterEntscheidung | null;
  status: BeraterStatus;
  created_at: string;
  updated_at: string;
};

export type BeraterPublicationResult = {
  vorgang_id: string;
  runde: number;
  entscheidung: BeraterEntscheidung;
  decision_outcome: string;
  decision_date: string;
  packages: {
    package_id: string;
    recipient_tenant_id: string;
    status: "published" | "revoked";
    published_at: string | null;
  }[];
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

/**
 * Verknüpft die von der bestehenden Entscheidungsengine angelegte Entscheidung
 * als nächste Runde. Die Bindung an die festgestellte Fassung prüft der Server.
 */
export async function startBeraterRunde(
  tenantId: string,
  vorgangId: string,
  decisionId: string,
): Promise<BeraterRunde> {
  const { data, error } = await supabase
    .rpc("fraktion_berater_entscheidung_verknuepfen", {
      _tenant_id: tenantId,
      _vorgang_id: vorgangId,
      _decision_id: decisionId,
    })
    .setHeader("x-tenant-id", tenantId);
  if (error) fail(error);
  return data as unknown as BeraterRunde;
}

/**
 * Veröffentlicht das festgestellte Ergebnis der letzten politischen Runde an
 * mehrere ausdrücklich ausgewählte Büros. Ergebnis, Beschlussdatum und
 * Fassungsbindung stammen aus der Datenbank; der Text muss ausdrücklich
 * bestätigt werden und wird nie aus dem internen Entwurf übernommen.
 */
export async function publishBeraterVorgang(
  tenantId: string,
  input: {
    vorgangId: string;
    recipientTenantIds: string[];
    titel: string;
    body: string;
    textBestaetigt: boolean;
  },
): Promise<BeraterPublicationResult> {
  const { data, error } = await supabase
    .rpc("fraktion_berater_veroeffentlichen", {
      _tenant_id: tenantId,
      _vorgang_id: input.vorgangId,
      _recipient_tenant_ids: input.recipientTenantIds,
      _titel: input.titel,
      _body: input.body,
      _text_bestaetigt: input.textBestaetigt,
      _idempotency_key: crypto.randomUUID(),
    })
    .setHeader("x-tenant-id", tenantId);
  if (error) fail(error);
  return data as unknown as BeraterPublicationResult;
}
