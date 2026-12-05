import type { Json } from "@/integrations/supabase/types";

const toJsonValue = (value: unknown): Json | undefined => {
  if (value === null || typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((entry) => toJsonValue(entry) ?? null);
  }
  if (typeof value === "object") {
    const result: { [key: string]: Json | undefined } = {};
    for (const [key, entry] of Object.entries(value)) {
      result[key] = toJsonValue(entry);
    }
    return result;
  }
  return undefined;
};

/**
 * Converts editor values into the JSON shape expected by PostgREST. Unsupported
 * values (functions, symbols, undefined) are not sent and therefore cannot cause
 * a runtime serialization failure after TypeScript accepted the payload.
 */
export const toJson = (value: unknown): Json => toJsonValue(value) ?? null;

export const toJsonObject = (value: unknown): NonNullable<Json> => toJson(value) ?? {};

export const toStringArray = (value: Json | null): string[] => {
  if (!Array.isArray(value)) return [];
  return value.filter((entry): entry is string => typeof entry === "string");
};

export const toRecord = (value: Json | null): Record<string, Json> => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const result: Record<string, Json> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (entry !== undefined) result[key] = entry;
  }
  return result;
};

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);
