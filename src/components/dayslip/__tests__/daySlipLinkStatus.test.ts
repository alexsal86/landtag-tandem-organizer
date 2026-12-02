import { describe, expect, it } from "vitest";
import { dueDayOf, linkedEntityStatus } from "../daySlipLinkStatus";

describe("Statusregeln verknüpfter Tageszettelzeilen", () => {
  it("hakt nur erledigte Aufgaben ab, nicht abgebrochene oder archivierte", () => {
    expect(linkedEntityStatus("task", { status: "completed" })).toBe("done");
    expect(linkedEntityStatus("task", { status: "todo" })).toBe("open");
    expect(linkedEntityStatus("task", { status: "cancelled" })).toBe("open");
    expect(linkedEntityStatus("task", { status: "archived" })).toBe("open");
  });

  it("unterscheidet gelöschte und archivierte Notizen", () => {
    expect(linkedEntityStatus("note", { deleted_at: "2026-12-01T10:00:00Z" })).toBe("deleted");
    expect(linkedEntityStatus("note", { deleted_at: null, is_archived: true })).toBe("done");
    // Die Notiz-Archivierung setzt auch `archived_at`; beide Wege zählen.
    expect(linkedEntityStatus("note", { deleted_at: null, is_archived: false, archived_at: "2026-12-01T10:00:00Z" })).toBe("done");
    expect(linkedEntityStatus("note", { deleted_at: null, is_archived: false })).toBe("open");
    expect(linkedEntityStatus("note", {})).toBe("open");
  });

  it("wertet erledigte und archivierte Vorgänge als abgeschlossen", () => {
    expect(linkedEntityStatus("case", { status: "erledigt" })).toBe("done");
    expect(linkedEntityStatus("case", { status: "archiviert" })).toBe("done");
    expect(linkedEntityStatus("case", { status: "offen" })).toBe("open");
  });

  it("folgt dem Schema: Entscheidungen sind nur über active/open/archived abschließbar", () => {
    // task_decisions_status_check erlaubt ausschließlich active, open und archived.
    expect(linkedEntityStatus("decision", { status: "open", archived_at: "2026-12-01T10:00:00Z" })).toBe("done");
    expect(linkedEntityStatus("decision", { status: "archived", archived_at: null })).toBe("done");
    expect(linkedEntityStatus("decision", { status: "active", archived_at: null })).toBe("open");
    // Schemawidrige Werte sind kein Erledigungsbeleg.
    expect(linkedEntityStatus("decision", { status: "approved" })).toBe("open");
    expect(linkedEntityStatus("decision", { status: "resolved" })).toBe("open");
  });

  it("liest Fristen als Kalendertag oder Zeitstempel und meldet fehlende Fristen als null", () => {
    expect(dueDayOf("2026-12-02")).toBe("2026-12-02");
    expect(dueDayOf("2026-12-02T23:30:00")).toBe("2026-12-02");
    expect(dueDayOf("")).toBeNull();
    expect(dueDayOf(null)).toBeNull();
    expect(dueDayOf(42)).toBeNull();
    expect(dueDayOf("keine Frist")).toBeNull();
  });
});
