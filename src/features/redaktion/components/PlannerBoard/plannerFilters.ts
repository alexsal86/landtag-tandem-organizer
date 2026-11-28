import { PLANNER_STATUS_DEFINITIONS } from "@/features/redaktion/status";
import { SORT_OPTIONS } from "./constants";
import type { PlannerFormatFilter } from "./types";

export type PlannerSortValue = (typeof SORT_OPTIONS)[number]["value"];

export interface PlannerFilters {
  channel: string;
  owner: string;
  status: string;
  format: PlannerFormatFilter;
  campaign: string;
  pillar: string;
  search: string;
  sort: PlannerSortValue;
}

export const DEFAULT_PLANNER_FILTERS: PlannerFilters = {
  channel: "all",
  owner: "all",
  status: "all",
  format: "all",
  campaign: "all",
  pillar: "all",
  search: "",
  sort: "scheduled",
};

/**
 * URL-Parameter der Board-Ansicht. Sie stehen neben `tab`, `highlight` und den
 * Termin-Feldern, damit Neuladen und geteilte Links dieselbe Ansicht zeigen.
 */
export const PLANNER_FILTER_PARAMS: Record<keyof PlannerFilters, string> = {
  channel: "socialChannel",
  owner: "socialOwner",
  status: "socialStatus",
  format: "socialFormat",
  campaign: "socialCampaign",
  pillar: "socialPillar",
  search: "socialSearch",
  sort: "socialSort",
};

const STATUS_IDS = new Set<string>(PLANNER_STATUS_DEFINITIONS.map((definition) => definition.id));
const SORT_VALUES = new Set<string>(SORT_OPTIONS.map((option) => option.value));

/** Unbekannte oder manipulierte Werte fallen auf die Standardansicht zurück. */
export function parsePlannerFilters(params: URLSearchParams): PlannerFilters {
  const read = (key: keyof PlannerFilters) => params.get(PLANNER_FILTER_PARAMS[key]) ?? "";
  const status = read("status");
  const format = read("format");
  const sort = read("sort");

  return {
    channel: read("channel") || DEFAULT_PLANNER_FILTERS.channel,
    owner: read("owner") || DEFAULT_PLANNER_FILTERS.owner,
    status: STATUS_IDS.has(status) ? status : DEFAULT_PLANNER_FILTERS.status,
    format: format === "story" || format === "feed" ? format : DEFAULT_PLANNER_FILTERS.format,
    campaign: read("campaign") || DEFAULT_PLANNER_FILTERS.campaign,
    pillar: read("pillar") || DEFAULT_PLANNER_FILTERS.pillar,
    search: read("search"),
    sort: SORT_VALUES.has(sort) ? (sort as PlannerSortValue) : DEFAULT_PLANNER_FILTERS.sort,
  };
}

/**
 * Schreibt nur von der Standardansicht abweichende Filter in die URL und lässt
 * alle fremden Parameter (z. B. `tab`, `highlight`) unangetastet.
 */
export function plannerFiltersToSearchParams(filters: PlannerFilters, base?: URLSearchParams): URLSearchParams {
  const next = new URLSearchParams(base);
  (Object.keys(PLANNER_FILTER_PARAMS) as Array<keyof PlannerFilters>).forEach((key) => {
    const param = PLANNER_FILTER_PARAMS[key];
    const value = String(filters[key]).trim();
    if (!value || value === DEFAULT_PLANNER_FILTERS[key]) next.delete(param);
    else next.set(param, value);
  });
  return next;
}

export function hasActivePlannerFilters(filters: PlannerFilters): boolean {
  return (Object.keys(DEFAULT_PLANNER_FILTERS) as Array<keyof PlannerFilters>).some((key) =>
    key === "search"
      ? filters.search.trim().length > 0
      : filters[key] !== DEFAULT_PLANNER_FILTERS[key],
  );
}
