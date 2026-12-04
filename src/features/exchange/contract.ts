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
