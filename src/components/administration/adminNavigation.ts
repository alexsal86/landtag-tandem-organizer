import { adminMenuItems } from "./AdminSidebar";
import { resolveAutomationDestination } from "./automationNavigation";

const DEFAULT_SUB_SECTION: Record<string, string> = {
  security: "general",
  finance: "expense",
  users: "status",
  calendar: "config",
  content: "topics",
  templates: "letters",
  politics: "associations",
  automation: "rules",
  superadmin: "tenants",
};

const personalSettingsTabs: Readonly<Record<string, string>> = {
  matrix: "kommunikation",
  archiving: "sicherheit",
  celebrations: "erscheinungsbild",
};

export const resolveNavigationState = (
  section: string | null,
  subSection: string | null,
  isSuperAdmin: boolean,
) : { section: string; subSection: string } => {
  // Preserve saved links when moving administration settings.
  if (section === "templates" && subSection === "press-occasions") subSection = "press-templates";
  if (section === "templates" && subSection === "occasions") subSection = "letters";
  if (section === "automation") subSection = resolveAutomationDestination(subSection);
  if (section === "security" && subSection === "expense") section = "finance";
  if ((section === "users" && subSection === "matrix") || ((section === "content" || section === "security") && subSection === "archiving") || (section === "templates" && subSection === "celebrations")) section = "personal";
  if (section === "personal") {
    return { section, subSection: subSection && Object.hasOwn(personalSettingsTabs, subSection) ? subSection : "matrix" };
  }
  const visibleSections = adminMenuItems.filter((item) => !item.superAdminOnly || isSuperAdmin);
  const fallbackSection = visibleSections[0]?.id ?? "security";
  const matchedSection = visibleSections.find((item) => item.id === section) ??
    visibleSections.find((item) => item.id === fallbackSection);

  const nextSection = matchedSection?.id ?? "security";
  const visibleSubSections = matchedSection?.children?.filter((child) => !child.superAdminOnly || isSuperAdmin) ?? [];
  const fallbackSubSection =
    visibleSubSections.find((child) => child.id === DEFAULT_SUB_SECTION[nextSection])?.id ??
    visibleSubSections[0]?.id ??
    "";
  const nextSubSection = visibleSubSections.find((child) => child.id === subSection)?.id ?? fallbackSubSection;

  return { section: nextSection, subSection: nextSubSection };
};


export function getPersonalSettingsHref(section: string, subSection: string) {
  if (section !== "personal") return undefined;
  const tab = personalSettingsTabs[subSection];
  return tab ? `/settings?tab=${tab}` : "/settings";
}
