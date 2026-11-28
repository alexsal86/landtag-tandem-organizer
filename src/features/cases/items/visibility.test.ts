import { describe, expect, it } from "vitest";

import { CASE_VISIBILITY_FORBIDDEN_MESSAGE, canManageCaseItemVisibility } from "./visibility";

describe("Sichtbarkeit eines Vorgangs", () => {
  it("erlaubt Ersteller und zuständiger Person die Änderung", () => {
    expect(canManageCaseItemVisibility({ user_id: "ich", owner_user_id: "andere" }, "ich", false)).toBe(true);
    expect(canManageCaseItemVisibility({ user_id: "andere", owner_user_id: "ich" }, "ich", false)).toBe(true);
  });

  it("erlaubt der Büroleitung die Änderung", () => {
    expect(canManageCaseItemVisibility({ user_id: "andere", owner_user_id: null }, "ich", true)).toBe(true);
  });

  it("verweigert fremden Personen und ohne Anmeldung", () => {
    expect(canManageCaseItemVisibility({ user_id: "andere", owner_user_id: "dritte" }, "ich", false)).toBe(false);
    expect(canManageCaseItemVisibility({ user_id: "ich" }, null, false)).toBe(false);
    expect(CASE_VISIBILITY_FORBIDDEN_MESSAGE).toContain("Büroleitung");
  });
});
