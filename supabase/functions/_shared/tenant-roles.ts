export const OFFICE_ROLES = [
  { value: "abgeordneter", label: "Abgeordneter" },
  { value: "bueroleitung", label: "Büroleitung" },
  { value: "mitarbeiter", label: "Mitarbeiter" },
  { value: "praktikant", label: "Praktikant" },
] as const;

export const FRAKTION_ROLES = [
  { value: "fraktionsgeschaeftsfuehrer", label: "Fraktionsgeschäftsführer" },
  { value: "parlamentarischer_berater", label: "Parlamentarischer Berater" },
  { value: "fraktionsverwaltung", label: "Fraktionsverwaltung" },
  { value: "fraktionsmitglied", label: "Fraktionsmitglied" },
] as const;

export type OfficeRole = (typeof OFFICE_ROLES)[number]["value"];
export type FraktionRole = (typeof FRAKTION_ROLES)[number]["value"];

export function isOfficeRole(role: unknown): role is OfficeRole {
  return OFFICE_ROLES.some(({ value }) => value === role);
}

export function isFraktionRole(role: unknown): role is FraktionRole {
  return FRAKTION_ROLES.some(({ value }) => value === role);
}

/** Büroflags dienen ausschließlich der Anzeige vorhandener Bürofunktionen. */
export function officeRoleFlags(role: OfficeRole | null) {
  const isAbgeordneter = role === "abgeordneter";
  const isBueroleitung = role === "bueroleitung";
  return {
    isAdmin: isAbgeordneter || isBueroleitung,
    isAdminClaim: isAbgeordneter,
    hasAdminAccess: isAbgeordneter || isBueroleitung,
    isEmployee: role === "mitarbeiter" || role === "praktikant" || isBueroleitung,
    isAbgeordneter,
    isBueroleitung,
    isBueroleitungClaim: isBueroleitung,
  };
}

/** The selected tenant controls account provisioning; never borrow an office role. */
export function tenantUserRoles(tenantType: unknown) {
  return tenantType === "fraktion" ? FRAKTION_ROLES : tenantType === "buero" ? OFFICE_ROLES : [];
}

export function tenantUserRole(tenantType: unknown, role: unknown): OfficeRole | FraktionRole | null {
  if (tenantType === "fraktion") return isFraktionRole(role) ? role : null;
  if (tenantType === "buero") {
    if (role == null || role === "none") return "mitarbeiter";
    return isOfficeRole(role) ? role : null;
  }
  return null;
}
