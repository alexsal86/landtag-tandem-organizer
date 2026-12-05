import type { ExchangePackageType, ExchangeTenantType } from "./api";

export const EXCHANGE_TITLE_MAX = 200;
export const EXCHANGE_BODY_MAX = 20_000;
export const EXCHANGE_METADATA_KEYS = [
  "decision_id", "decision_title", "decision_result", "decision_date",
  "deadline", "category", "reply_to_package_id",
] as const;

export function exchangeTypesFor(source: ExchangeTenantType): ExchangePackageType[] {
  return source === "fraktion" ? ["mitteilung", "beschlusszusammenfassung"] : ["rueckmeldung"];
}

export function exchangeDirectionAllowed(source: ExchangeTenantType, recipient: ExchangeTenantType) {
  return (source === "fraktion" && recipient === "buero")
    || (source === "buero" && recipient === "fraktion");
}

/**
 * Einzige organisatorische Beziehungsquelle: eine im aktuellen Zeitfenster
 * wirksame Fraktion-Büro-Zuordnung. Eine zusätzliche beidseitig bestätigte
 * Beziehung ist nicht erforderlich. Die Zuordnung ist wie
 * private.active_link_between richtungsunabhängig; die Namen der Argumente legen
 * nur die erwarteten Mandantenarten fest.
 */
export type ExchangeAssignment = {
  fraktion_tenant_id: string;
  buero_tenant_id: string;
  valid_from: string;
  valid_until: string | null;
};

export function exchangeAssignmentActive(
  assignments: ExchangeAssignment[],
  fraktionTenantId: string,
  bueroTenantId: string,
  at: string,
) {
  const now = Date.parse(at);
  if (!fraktionTenantId || !bueroTenantId || fraktionTenantId === bueroTenantId) return false;
  return assignments.some((assignment) => {
    const start = Date.parse(assignment.valid_from);
    const end = assignment.valid_until ? Date.parse(assignment.valid_until) : Number.POSITIVE_INFINITY;
    const linksPair =
      (assignment.fraktion_tenant_id === fraktionTenantId
        && assignment.buero_tenant_id === bueroTenantId)
      || (assignment.fraktion_tenant_id === bueroTenantId
        && assignment.buero_tenant_id === fraktionTenantId);
    return linksPair && start <= now && now < end;
  });
}

export function exchangeTextValid(value: string, max: number) {
  const text = value.trim();
  return text.length > 0 && text.length <= max && !/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(value);
}

export function exchangeMetadataKeysValid(metadata: Record<string, unknown>) {
  return Object.keys(metadata).every((key) =>
    (EXCHANGE_METADATA_KEYS as readonly string[]).includes(key)
    && (metadata[key] === null || ["string", "number", "boolean"].includes(typeof metadata[key])));
}

export function exchangePackageValid(input: {
  source: ExchangeTenantType;
  recipient: ExchangeTenantType;
  packageType: ExchangePackageType;
  title: string;
  body: string;
  metadata?: Record<string, unknown>;
}) {
  return exchangeDirectionAllowed(input.source, input.recipient)
    && exchangeTypesFor(input.source).includes(input.packageType)
    && exchangeTextValid(input.title, EXCHANGE_TITLE_MAX)
    && exchangeTextValid(input.body, EXCHANGE_BODY_MAX)
    && exchangeMetadataKeysValid(input.metadata ?? {});
}
