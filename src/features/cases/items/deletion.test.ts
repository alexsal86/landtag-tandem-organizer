import { describe, expect, it } from "vitest";

import { CASE_DELETE_FORBIDDEN_MESSAGE, canDeleteCaseItem } from "./deletion";

describe("Vorgang löschen", () => {
  it("erlaubt Löschen nur dem Ersteller", () => {
    expect(canDeleteCaseItem({ user_id: "ersteller" }, "ersteller")).toBe(true);
    expect(canDeleteCaseItem({ user_id: "ersteller" }, "kollegin")).toBe(false);
    expect(canDeleteCaseItem({ user_id: null }, "kollegin")).toBe(false);
    expect(canDeleteCaseItem({}, "kollegin")).toBe(false);
  });

  it("verweigert ohne Anmeldung", () => {
    expect(canDeleteCaseItem({ user_id: "ersteller" }, null)).toBe(false);
    expect(canDeleteCaseItem({ user_id: "ersteller" }, undefined)).toBe(false);
  });

  it("verweist auf das Archiv als Alternative", () => {
    expect(CASE_DELETE_FORBIDDEN_MESSAGE).toContain("Archivieren");
  });
});
