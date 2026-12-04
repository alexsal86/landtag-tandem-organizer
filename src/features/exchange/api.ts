import { supabase } from "@/integrations/supabase/client";

export type ExchangePackageType = "mitteilung" | "beschlusszusammenfassung" | "rueckmeldung";
export type ExchangeTenantType = "buero" | "fraktion";

export interface ExchangePartner {
  id: string;
  name: string;
  tenant_type: ExchangeTenantType;
}

export interface ExchangePackage {
  id: string;
  root_package_id: string;
  version: number;
  supersedes_id: string | null;
  source_tenant_id: string;
  recipient_tenant_id: string;
  package_type: ExchangePackageType;
  title: string;
  body: string;
  decision_outcome: string | null;
  decision_date: string | null;
  response_deadline: string | null;
  reply_to_package_id: string | null;
  metadata: Record<string, unknown>;
  status: "published" | "revoked";
  published_at: string;
  revoked_at: string | null;
  revocation_reason: string | null;
  source_name?: string;
  recipient_name?: string;
  can_revoke?: boolean;
  can_respond?: boolean;
}

export interface ExchangeAuditEntry {
  id: string;
  occurred_at: string;
  actor_id: string;
  action: "publish" | "revoke" | "denied_publish" | "denied_revoke";
  outcome: "allowed" | "denied";
  reason: string;
}

export interface PublishExchangeInput {
  tenantId: string;
  recipientTenantId: string;
  packageType: ExchangePackageType;
  title: string;
  body: string;
  decisionOutcome?: string;
  decisionDate?: string;
  responseDeadline?: string;
  replyToPackageId?: string;
  supersedesId?: string;
  idempotencyKey?: string;
}

function fail(error: { message: string } | null): never {
  throw new Error(error?.message ?? "Der Austauschdienst ist nicht erreichbar.");
}

export function newExchangeIdempotencyKey() {
  return crypto.randomUUID();
}

export async function listExchangePackages(tenantId: string, query?: string) {
  const { data, error } = await supabase.rpc("list_fraktion_exchange_packages", {
    _tenant_id: tenantId,
    _query: query?.trim() || undefined,
  });
  if (error) fail(error);
  return (data ?? []) as unknown as ExchangePackage[];
}

export async function listExchangePartners(tenantId: string) {
  const { data, error } = await supabase.rpc("list_fraktion_exchange_partners", {
    _tenant_id: tenantId,
  });
  if (error) fail(error);
  return (data ?? []) as unknown as ExchangePartner[];
}

export async function getExchangePackage(packageId: string, tenantId: string) {
  const { data, error } = await supabase.rpc("get_fraktion_exchange_package", {
    _package_id: packageId, _tenant_id: tenantId,
  });
  if (error) fail(error);
  return data as unknown as ExchangePackage;
}

export async function getExchangeAudit(packageId: string, tenantId: string) {
  const { data, error } = await supabase.rpc("get_fraktion_exchange_audit", {
    _package_id: packageId, _tenant_id: tenantId,
  });
  if (error) fail(error);
  return (data ?? []) as unknown as ExchangeAuditEntry[];
}

export async function publishExchangePackage(input: PublishExchangeInput) {
  const { data, error } = await supabase.rpc("publish_fraktion_exchange_package", {
    _id: crypto.randomUUID(),
    _source_tenant_id: input.tenantId,
    _recipient_tenant_id: input.recipientTenantId,
    _package_type: input.packageType,
    _title: input.title,
    _body: input.body,
    _idempotency_key: input.idempotencyKey || newExchangeIdempotencyKey(),
    _metadata: {},
    _decision_outcome: input.decisionOutcome || undefined,
    _decision_date: input.decisionDate || undefined,
    _response_deadline: input.responseDeadline || undefined,
    _reply_to_package_id: input.replyToPackageId || undefined,
    _supersedes_id: input.supersedesId || undefined,
  });
  if (error) fail(error);
  return data as unknown as ExchangePackage;
}

export async function revokeExchangePackage(packageId: string, tenantId: string, reason: string) {
  const { data, error } = await supabase.rpc("revoke_fraktion_exchange_package", {
    _package_id: packageId,
    _tenant_id: tenantId,
    _reason: reason,
  });
  if (error) fail(error);
  return data as unknown as { changed: boolean; package: ExchangePackage };
}
