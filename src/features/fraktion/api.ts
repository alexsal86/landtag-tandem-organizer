import { supabase } from "@/integrations/supabase/client";

export type ArbeitskreisRolle = "vorsitz" | "mitglied" | "parlamentarischer_berater";

/**
 * Fachliche Ziele einer Arbeitskreiszuordnung. Die Zuordnung ist ausschließlich
 * ein Verweis auf ein vorhandenes Fachobjekt; sie verleiht keinen Zugriff.
 */
export type ArbeitskreisZielArt =
  | "gesetzesvorhaben"
  | "parlis_vorgang"
  | "dossier"
  | "beratungsvorgang"
  | "fachvermerk"
  | "entscheidung"
  | "aufgabe";

export type ArbeitskreisZiel = {
  id: string;
  ziel_art: ArbeitskreisZielArt;
  ziel_id: string | null;
  ziel_key: string | null;
  bezeichnung: string;
  notiz: string | null;
  created_at?: string;
  erstellt_von?: string;
};

export type ArbeitskreisZustaendigkeitRolle =
  | "federfuehrung"
  | "mitwirkung"
  | "bericht";

export type ArbeitskreisZustaendigkeit = {
  id: string;
  user_id: string;
  rolle: ArbeitskreisZustaendigkeitRolle;
  verknuepfung_id: string | null;
  thema_id: string | null;
};

export type ArbeitskreisFristArt =
  | "stellungnahme"
  | "ausschuss"
  | "kabinett"
  | "parlament"
  | "sonstiges";

export type ArbeitskreisFrist = {
  id: string;
  bezeichnung: string;
  frist_art: ArbeitskreisFristArt;
  faellig_am: string;
  verantwortlich_user_id: string | null;
  notiz: string | null;
  erledigt_am: string | null;
  verknuepfung_id: string | null;
  thema_id: string | null;
  ueberfaellig: boolean;
};

export type ArbeitskreisWiedervorlage = {
  id: string;
  arbeitskreis_id?: string;
  arbeitskreis_name?: string;
  faellig_am: string;
  notiz: string | null;
  erledigt_am: string | null;
  verknuepfung_id: string | null;
  thema_id: string | null;
  ueberfaellig: boolean;
};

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
  verknuepfungen: ArbeitskreisZiel[];
  zustaendigkeiten: ArbeitskreisZustaendigkeit[];
  fristen: ArbeitskreisFrist[];
  /** Persönliche Wiedervorlagen werden ausschließlich der Person geliefert. */
  wiedervorlagen: ArbeitskreisWiedervorlage[];
};

export type ArbeitskreisKandidat = {
  user_id: string;
  rolle: string;
};

export type ArbeitskreisUebersicht = {
  arbeitskreise: Arbeitskreis[];
  kandidaten: ArbeitskreisKandidat[];
  /** Eigene Wiedervorlagen über alle Arbeitskreise des Mandanten. */
  meine_wiedervorlagen: ArbeitskreisWiedervorlage[];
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
    meine_wiedervorlagen: Array.isArray(data?.meine_wiedervorlagen)
      ? data.meine_wiedervorlagen
      : [],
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

export function saveArbeitskreisZiel(
  tenantId: string,
  circleId: string,
  input: {
    id?: string;
    zielArt: ArbeitskreisZielArt;
    zielId?: string | null;
    zielKey?: string | null;
    bezeichnung: string;
    notiz?: string | null;
  },
) {
  return call<string>("fraktion_arbeitskreis_link_save", {
    _tenant_id: tenantId,
    _arbeitskreis_id: circleId,
    _ziel_art: input.zielArt,
    _bezeichnung: input.bezeichnung,
    _ziel_id: input.zielId ?? null,
    _ziel_key: input.zielKey ?? null,
    _notiz: input.notiz ?? null,
    _id: input.id ?? null,
  });
}

export function deleteArbeitskreisZiel(
  tenantId: string,
  circleId: string,
  id: string,
) {
  return call<null>("fraktion_arbeitskreis_link_delete", {
    _tenant_id: tenantId,
    _arbeitskreis_id: circleId,
    _id: id,
  });
}

export function setArbeitskreisZustaendigkeit(
  tenantId: string,
  circleId: string,
  input: {
    userId: string;
    rolle: ArbeitskreisZustaendigkeitRolle;
    verknuepfungId?: string | null;
    themaId?: string | null;
    active: boolean;
  },
) {
  return call<null>("fraktion_arbeitskreis_zustaendigkeit_set", {
    _tenant_id: tenantId,
    _arbeitskreis_id: circleId,
    _user_id: input.userId,
    _rolle: input.rolle,
    _verknuepfung_id: input.verknuepfungId ?? null,
    _thema_id: input.themaId ?? null,
    _active: input.active,
  });
}

export function saveArbeitskreisFrist(
  tenantId: string,
  circleId: string,
  input: {
    id?: string;
    bezeichnung: string;
    fristArt: ArbeitskreisFristArt;
    faelligAm: string;
    verantwortlichUserId?: string | null;
    notiz?: string | null;
    verknuepfungId?: string | null;
    themaId?: string | null;
  },
) {
  return call<string>("fraktion_arbeitskreis_frist_save", {
    _tenant_id: tenantId,
    _arbeitskreis_id: circleId,
    _bezeichnung: input.bezeichnung,
    _frist_art: input.fristArt,
    _faellig_am: input.faelligAm,
    _verantwortlich_user_id: input.verantwortlichUserId ?? null,
    _notiz: input.notiz ?? null,
    _verknuepfung_id: input.verknuepfungId ?? null,
    _thema_id: input.themaId ?? null,
    _id: input.id ?? null,
  });
}

export function completeArbeitskreisFrist(
  tenantId: string,
  circleId: string,
  id: string,
) {
  return call<null>("fraktion_arbeitskreis_frist_erledigen", {
    _tenant_id: tenantId,
    _arbeitskreis_id: circleId,
    _id: id,
  });
}

export function saveArbeitskreisWiedervorlage(
  tenantId: string,
  circleId: string,
  input: {
    id?: string;
    faelligAm: string;
    notiz?: string | null;
    verknuepfungId: string;
  },
) {
  return call<string>("fraktion_arbeitskreis_wiedervorlage_set", {
    _tenant_id: tenantId,
    _arbeitskreis_id: circleId,
    _faellig_am: input.faelligAm,
    _notiz: input.notiz ?? null,
    _verknuepfung_id: input.verknuepfungId,
    _thema_id: null,
    _id: input.id ?? null,
  });
}

export function completeArbeitskreisWiedervorlage(
  tenantId: string,
  circleId: string,
  id: string,
  erledigt = true,
) {
  return call<null>("fraktion_arbeitskreis_wiedervorlage_erledigen", {
    _tenant_id: tenantId,
    _arbeitskreis_id: circleId,
    _id: id,
    _erledigt: erledigt,
  });
}
