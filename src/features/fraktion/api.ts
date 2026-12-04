import { supabase } from "@/integrations/supabase/client";

export type ArbeitskreisRolle = "vorsitz" | "mitglied" | "parlamentarischer_berater";

export type ArbeitskreisThema = {
  id: string;
  bezeichnung: string;
  beschreibung: string | null;
  sort_order: number;
};

export type ArbeitskreisMitglied = {
  id: string;
  user_id: string;
  rolle: ArbeitskreisRolle;
};

export type ArbeitskreisSprecher = {
  id: string;
  thema_id: string;
  user_id: string;
};

export type Arbeitskreis = {
  id: string;
  name: string;
  beschreibung: string | null;
  is_active: boolean;
  themen: ArbeitskreisThema[];
  mitglieder: ArbeitskreisMitglied[];
  sprecher: ArbeitskreisSprecher[];
};

export type ArbeitskreisKandidat = {
  user_id: string;
  rolle: string;
};

export type ArbeitskreisUebersicht = {
  arbeitskreise: Arbeitskreis[];
  kandidaten: ArbeitskreisKandidat[];
};

type RpcResponse<T> = {
  data: T | null;
  error: { message: string } | null;
};

const rpc = supabase.rpc.bind(supabase) as unknown as <T>(
  name: string,
  args?: Record<string, unknown>,
) => Promise<RpcResponse<T>>;

async function call<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await rpc<T>(name, args);
  if (error) throw new Error(error.message);
  return data as T;
}

export async function fetchArbeitskreisUebersicht(
  tenantId: string,
): Promise<ArbeitskreisUebersicht> {
  const data = await call<ArbeitskreisUebersicht>("fraktion_arbeitskreis_overview", {
    _tenant_id: tenantId,
  });
  return {
    arbeitskreise: Array.isArray(data?.arbeitskreise) ? data.arbeitskreise : [],
    kandidaten: Array.isArray(data?.kandidaten) ? data.kandidaten : [],
  };
}

export function saveArbeitskreis(
  tenantId: string,
  input: { id?: string; name: string; beschreibung?: string | null; isActive?: boolean },
) {
  return call<string>("fraktion_arbeitskreis_save", {
    _tenant_id: tenantId,
    _id: input.id ?? null,
    _name: input.name,
    _beschreibung: input.beschreibung ?? null,
    _is_active: input.isActive ?? true,
  });
}

export function deleteArbeitskreis(tenantId: string, id: string) {
  return call<null>("fraktion_arbeitskreis_delete", { _tenant_id: tenantId, _id: id });
}

export function saveArbeitskreisThema(
  tenantId: string,
  circleId: string,
  input: { id?: string; bezeichnung: string; beschreibung?: string | null; sortOrder?: number },
) {
  return call<string>("fraktion_arbeitskreis_thema_save", {
    _tenant_id: tenantId,
    _arbeitskreis_id: circleId,
    _id: input.id ?? null,
    _bezeichnung: input.bezeichnung,
    _beschreibung: input.beschreibung ?? null,
    _sort_order: input.sortOrder ?? 0,
  });
}

export function deleteArbeitskreisThema(
  tenantId: string,
  circleId: string,
  themaId: string,
) {
  return call<null>("fraktion_arbeitskreis_thema_delete", {
    _tenant_id: tenantId,
    _arbeitskreis_id: circleId,
    _id: themaId,
  });
}

export function setArbeitskreisMitglied(
  tenantId: string,
  circleId: string,
  userId: string,
  rolle: ArbeitskreisRolle,
  active: boolean,
) {
  return call<null>("fraktion_arbeitskreis_mitglied_set", {
    _tenant_id: tenantId,
    _arbeitskreis_id: circleId,
    _user_id: userId,
    _rolle: rolle,
    _active: active,
  });
}

export function setArbeitskreisSprecher(
  tenantId: string,
  circleId: string,
  themaId: string,
  userId: string | null,
) {
  return call<null>("fraktion_arbeitskreis_sprecher_set", {
    _tenant_id: tenantId,
    _arbeitskreis_id: circleId,
    _thema_id: themaId,
    _user_id: userId,
  });
}
