import { describe, expect, it } from "vitest";
import { buildCaseItemHref, buildSearchHref } from "@/lib/appTargets";
import { LEAVE_APPROVAL_HREF } from "@/features/employees/todayLeaveActions";
import { canReachTarget, unreachableTargets } from "./targetReachability";

const ROLES = ["abgeordneter", "bueroleitung", "mitarbeiter", "praktikant"] as const;

const builderHrefs = (): string[] => ([
  buildCaseItemHref("c1"),
  buildSearchHref("contact", { id: "p1" }),
  buildSearchHref("appointment", { id: "a1", start_time: "2026-12-01T10:00:00+01:00" }),
  buildSearchHref("task", { id: "t1" }),
  buildSearchHref("quickNote", { id: "n1" }),
  buildSearchHref("archivedTask", { id: "t2" }),
  buildSearchHref("document", { id: "doc1" }),
  buildSearchHref("letter", { id: "l1" }),
  buildSearchHref("protocol", { id: "m1" }),
  buildSearchHref("caseFile", { id: "cf1" }),
  buildSearchHref("decision", { id: "d1" }),
  buildSearchHref("archivedDecision", { id: "d2" }),
  buildSearchHref("planning", { id: "e1" }),
]);

describe("Ziel-Erreichbarkeit", () => {
  it("deckt alle Zielarten der zentralen Registry für jede Rolle ab", () => {
    for (const href of builderHrefs()) {
      for (const role of ROLES) {
        expect(canReachTarget(href, role), `${href} für ${role}`).toBe(true);
      }
    }
  });

  it("bindet die Zeiterfassung an die Mitarbeiterrollen", () => {
    expect(canReachTarget("/time", "abgeordneter")).toBe(false);
    expect(canReachTarget("/time", "bueroleitung")).toBe(true);
    expect(canReachTarget("/time", "mitarbeiter")).toBe(true);
    expect(canReachTarget("/time", "praktikant")).toBe(true);
  });

  it("bindet die Urlaubs-Freigabe an die Rolle, die sie erteilen kann", () => {
    expect(canReachTarget(LEAVE_APPROVAL_HREF, "abgeordneter")).toBe(true);
    expect(canReachTarget(LEAVE_APPROVAL_HREF, "bueroleitung")).toBe(false);
    expect(canReachTarget(LEAVE_APPROVAL_HREF, "mitarbeiter")).toBe(false);
    // Die Teamseite selbst bleibt der Büroleitung zugänglich, nur die Freigabe-Übersicht nicht.
    expect(canReachTarget("/employee", "bueroleitung")).toBe(true);
  });

  it("lässt unbekannte Routen und fremde Hosts bewusst durchfallen", () => {
    expect(canReachTarget("/employees?tab=overview", "abgeordneter")).toBe(false);
    expect(canReachTarget("/gibt-es-nicht", "mitarbeiter")).toBe(false);
    expect(canReachTarget("https://example.com/mywork", "mitarbeiter")).toBe(false);
    expect(canReachTarget("/administration", "mitarbeiter")).toBe(false);
    expect(canReachTarget("/mywork", null)).toBe(false);
  });

  it("meldet genau die Link-Ziele, die die Rolle nicht erreicht", () => {
    const entries = [
      { id: "leave:1", target: { kind: "link" as const, href: LEAVE_APPROVAL_HREF } },
      { id: "task:1", target: { kind: "link" as const, href: buildSearchHref("task", { id: "t1" }) } },
      { id: "briefing:1", target: { kind: "briefing" as const, briefing: { id: "b1", title: "Briefing", start_time: "", briefing_due_at: null } } },
    ];
    expect(unreachableTargets(entries, "abgeordneter")).toEqual([]);
    expect(unreachableTargets(entries, "bueroleitung")).toEqual([
      { id: "leave:1", href: "/employee?tab=overview" },
    ]);
  });
});
