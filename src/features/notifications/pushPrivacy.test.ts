import { describe, expect, it } from "vitest";

import {
  applyPushPrivacy,
  NEUTRAL_PUSH_MESSAGE,
  NEUTRAL_PUSH_TITLE,
  resolvePushPrivacyMode,
} from "../../../supabase/functions/_shared/pushPrivacy";

describe("Push-Vertraulichkeit ohne geöffnete App", () => {
  it("gibt Inhalte nur im ausdrücklichen Modus full frei", () => {
    expect(applyPushPrivacy("full", "Geheime Sitzung", "Details zum Vorgang"))
      .toEqual({ title: "Geheime Sitzung", message: "Details zum Vorgang" });
  });

  it("neutralisiert den Standard und unbekannte Modi", () => {
    for (const mode of [undefined, null, "", "auto", "generic", "unbekannt"]) {
      expect(applyPushPrivacy(mode, "Geheime Sitzung", "Details zum Vorgang"))
        .toEqual({ title: NEUTRAL_PUSH_TITLE, message: NEUTRAL_PUSH_MESSAGE });
    }
  });

  it("zeigt im Modus hidden nur den neutralen Titel", () => {
    expect(applyPushPrivacy("hidden", "Geheime Sitzung", "Details zum Vorgang"))
      .toEqual({ title: NEUTRAL_PUSH_TITLE, message: "" });
  });

  it("fällt bei fehlender oder ungültiger Angabe auf generic zurück", () => {
    expect(resolvePushPrivacyMode("full")).toBe("full");
    expect(resolvePushPrivacyMode("hidden")).toBe("hidden");
    expect(resolvePushPrivacyMode(undefined)).toBe("generic");
    expect(resolvePushPrivacyMode("FULL")).toBe("generic");
  });
});
