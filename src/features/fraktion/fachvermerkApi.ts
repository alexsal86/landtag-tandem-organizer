import { supabase } from "@/integrations/supabase/client";

/**
 * Strukturierte parlamentarische Fachvermerke. Sie bauen auf dem vorhandenen
 * Wissens- und Dossiersystem auf und bringen nur Struktur, Fassungen, Quellen,
 * Prüfung, Freigabe und Herkunft mit. Ein zweiter Wissensbestand entsteht nicht.
 */
export type FachvermerkArt =
  | "normkommentar"
  | "bewertung"
  | "position"
  | "empfehlung"
  | "argumentation"
  | "veroeffentlichung";

export type FachvermerkStatus =
  | "entwurf"
  | "pruefung"
  | "freigegeben"
  | "veroeffentlicht"
  | "archiviert";

export type FachvermerkQuellenArt =
  | "norm"
  | "dossier"
  | "dossier_eintrag"
  | "wissensdokument"
  | "wissensfrage"
  | "entscheidung"
  | "aufgabe"
  | "extern";

export type FachvermerkVersion = {
  id: string;
  version: number;
  titel: string;
  body: string;
  aenderung: string | null;
  created_by: string;
  created_at: string;
};

export type FachvermerkQuelle = {
  id: string;
  version_id: string;
  art: FachvermerkQuellenArt;
  ref_id: string | null;
  extern_url: string | null;
  label: string;
  locator: string | null;
};

export type FachvermerkPruefung = {
  id: string;
  version_id: string;
  ergebnis: "freigegeben" | "aenderungen" | "abgelehnt";
  hinweis: string | null;
  geprueft_von: string;
  created_at: string;
};

export type FachvermerkFreigabe = {
  id: string;
  version_id: string;
  version: number;
  empfaenger_tenant_id: string;
  empfaenger_name: string;
  notiz: string | null;
  freigegeben_am: string;
  widerrufen_am: string | null;
  widerrufsgrund: string | null;
  uebernahmen: number;
};

export type FachvermerkUebernahme = {
  id: string;
  freigabe_id: string;
  ziel_art: "brief" | "rede" | "redaktionell";
  ziel_id: string;
  buero_tenant_id: string;
  uebernommen_von: string;
  uebernommen_am: string;
  herkunft: Record<string, unknown>;
};

export type Fachvermerk = {
  id: string;
  art: FachvermerkArt;
  titel: string;
  zusammenfassung: string | null;
  status: FachvermerkStatus;
  aktuelle_version: number;
  dossier_id: string | null;
  dossier_titel: string | null;
  act_id: string | null;
  provision_id: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
  versionen: FachvermerkVersion[];
  quellen: FachvermerkQuelle[];
  pruefungen: FachvermerkPruefung[];
  freigaben: FachvermerkFreigabe[];
  uebernahmen: FachvermerkUebernahme[];
};

export type BueroFachvermerkFreigabe = {
  freigabe_id: string;
  vermerk_id: string;
  titel: string;
  art: FachvermerkArt;
  zusammenfassung: string | null;
  version: number;
  body: string;
  aenderung: string | null;
  fraktion_tenant_id: string;
  fraktion_name: string;
  freigegeben_am: string;
  notiz: string | null;
  quellen: Array<{
    art: FachvermerkQuellenArt;
    label: string;
    locator: string | null;
    extern_url: string | null;
  }>;
  uebernahmen: Array<{
    id: string;
    ziel_art: "brief" | "rede" | "redaktionell";
    ziel_id: string;
    uebernommen_am: string;
    herkunft: Record<string, unknown>;
  }>;
};

export type UebernahmeZielArt = "brief" | "rede" | "redaktionell";

const FACHVERMERK_ARTEN: Record<FachvermerkArt, string> = {
  normkommentar: "Normkommentar",
  bewertung: "Interne Bewertung",
  position: "Politische Position",
  empfehlung: "Handlungsempfehlung",
  argumentation: "Argumentationsbaustein",
  veroeffentlichung: "Freigegebene Veröffentlichung",
};

const STATUS_LABELS: Record<FachvermerkStatus, string> = {
  entwurf: "Entwurf",
  pruefung: "In Prüfung",
  freigegeben: "Fachlich freigegeben",
  veroeffentlicht: "An Büros freigegeben",
  archiviert: "Archiviert",
};

const QUELLEN_LABELS: Record<FachvermerkQuellenArt, string> = {
  norm: "Norm",
  dossier: "Dossier",
  dossier_eintrag: "Dossiereintrag",
  wissensdokument: "Wissensdokument",
  wissensfrage: "Wissensfrage",
  entscheidung: "Entscheidung",
  aufgabe: "Aufgabe",
  extern: "Externe Quelle",
};

const ZIEL_LABELS: Record<UebernahmeZielArt, string> = {
  brief: "Brief",
  rede: "Rede",
  redaktionell: "Redaktioneller Inhalt",
};

export const fachvermerkArtLabel = (art: FachvermerkArt) => FACHVERMERK_ARTEN[art];
export const fachvermerkStatusLabel = (status: FachvermerkStatus) => STATUS_LABELS[status];
export const fachvermerkQuelleLabel = (art: FachvermerkQuellenArt) => QUELLEN_LABELS[art];
export const uebernahmeZielLabel = (art: UebernahmeZielArt) => ZIEL_LABELS[art];

export const FACHVERMERK_ARTEN_LISTE = Object.entries(FACHVERMERK_ARTEN).map(([art, label]) => ({
  art: art as FachvermerkArt,
  label,
}));
export const QUELLEN_ARTEN_LISTE = Object.entries(QUELLEN_LABELS).map(([art, label]) => ({
  art: art as FachvermerkQuellenArt,
  label,
}));

type RpcResponse<T> = { data: T | null; error: { message: string } | null };

const rpcWithTenant = supabase.rpc as unknown as <T>(
  name: string,
  args: Record<string, unknown>,
) => { setHeader: (key: string, value: string) => Promise<RpcResponse<T>> };

async function call<T>(name: string, args: Record<string, unknown>, tenantId: string) {
  const { data, error } = await rpcWithTenant<T>(name, args).setHeader("x-tenant-id", tenantId);
  if (error) throw new Error(error.message);
  return data as T;
}

function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

function jsonValue(value: unknown): Record<string, unknown> {
  if (typeof value === "string") {
    try {
      return JSON.parse(value) as Record<string, unknown>;
    } catch {
      return {};
    }
  }
  return (value as Record<string, unknown>) ?? {};
}

export async function fetchFachvermerke(tenantId: string): Promise<Fachvermerk[]> {
  const data = await call<unknown>("fraktion_fachvermerk_overview", { _tenant_id: tenantId }, tenantId);
  const value = jsonValue(data);
  return asArray<Fachvermerk>(value.fachvermerke);
}

export function saveFachvermerk(
  tenantId: string,
  input: {
    id?: string;
    art: FachvermerkArt;
    titel: string;
    zusammenfassung?: string | null;
    dossierId?: string | null;
    actId?: string | null;
    provisionId?: string | null;
  },
) {
  return call<string>("fraktion_fachvermerk_save", {
    _tenant_id: tenantId,
    _id: input.id ?? null,
    _art: input.art,
    _titel: input.titel,
    _zusammenfassung: input.zusammenfassung ?? null,
    _dossier_id: input.dossierId ?? null,
    _act_id: input.actId ?? null,
    _provision_id: input.provisionId ?? null,
  }, tenantId);
}

export function saveFachvermerkVersion(
  tenantId: string,
  vermerkId: string,
  input: { body: string; aenderung?: string | null; titel?: string | null },
) {
  return call<number>("fraktion_fachvermerk_version_save", {
    _tenant_id: tenantId,
    _vermerk_id: vermerkId,
    _body: input.body,
    _aenderung: input.aenderung ?? null,
    _titel: input.titel ?? null,
  }, tenantId);
}

export function saveFachvermerkQuelle(
  tenantId: string,
  vermerkId: string,
  input: {
    id?: string;
    art: FachvermerkQuellenArt;
    label: string;
    refId?: string | null;
    externUrl?: string | null;
    locator?: string | null;
  },
) {
  return call<string>("fraktion_fachvermerk_quelle_save", {
    _tenant_id: tenantId,
    _vermerk_id: vermerkId,
    _id: input.id ?? null,
    _art: input.art,
    _label: input.label,
    _ref_id: input.refId ?? null,
    _extern_url: input.externUrl ?? null,
    _locator: input.locator ?? null,
  }, tenantId);
}

export function deleteFachvermerkQuelle(tenantId: string, vermerkId: string, id: string) {
  return call<null>("fraktion_fachvermerk_quelle_delete", {
    _tenant_id: tenantId,
    _vermerk_id: vermerkId,
    _id: id,
  }, tenantId);
}

export function reviewFachvermerk(
  tenantId: string,
  vermerkId: string,
  ergebnis: "freigegeben" | "aenderungen" | "abgelehnt",
  hinweis?: string | null,
) {
  return call<string>("fraktion_fachvermerk_pruefen", {
    _tenant_id: tenantId,
    _vermerk_id: vermerkId,
    _ergebnis: ergebnis,
    _hinweis: hinweis ?? null,
  }, tenantId);
}

export function releaseFachvermerk(
  tenantId: string,
  vermerkId: string,
  empfaengerTenantIds: string[],
  notiz?: string | null,
) {
  return call<{ vermerk_id: string; version: number; freigaben: string[] }>(
    "fraktion_fachvermerk_freigeben",
    {
      _tenant_id: tenantId,
      _vermerk_id: vermerkId,
      _empfaenger_tenant_ids: empfaengerTenantIds,
      _notiz: notiz ?? null,
    },
    tenantId,
  );
}

export function revokeFachvermerkFreigabe(tenantId: string, freigabeId: string, grund: string) {
  return call<null>("fraktion_fachvermerk_freigabe_widerrufen", {
    _tenant_id: tenantId,
    _id: freigabeId,
    _grund: grund,
  }, tenantId);
}

export function archiveFachvermerk(tenantId: string, vermerkId: string) {
  return call<null>("fraktion_fachvermerk_archivieren", {
    _tenant_id: tenantId,
    _vermerk_id: vermerkId,
  }, tenantId);
}

export async function fetchBueroFachvermerkFreigaben(
  bueroTenantId: string,
): Promise<BueroFachvermerkFreigabe[]> {
  const data = await call<unknown>(
    "buero_fachvermerk_freigaben",
    { _buero_tenant_id: bueroTenantId },
    bueroTenantId,
  );
  return asArray<BueroFachvermerkFreigabe>(jsonValue(data).freigaben);
}

export function adoptFachvermerk(
  bueroTenantId: string,
  freigabeId: string,
  zielArt: UebernahmeZielArt,
  zielId: string,
) {
  return call<string>("buero_fachvermerk_uebernehmen", {
    _buero_tenant_id: bueroTenantId,
    _freigabe_id: freigabeId,
    _ziel_art: zielArt,
    _ziel_id: zielId,
  }, bueroTenantId);
}

export async function fetchBueroFachvermerkUebernahmen(bueroTenantId: string) {
  const data = await call<unknown>(
    "buero_fachvermerk_uebernahmen",
    { _buero_tenant_id: bueroTenantId },
    bueroTenantId,
  );
  return Array.isArray(data) ? (data as FachvermerkUebernahme[]) : [];
}
