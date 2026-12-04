import { describe, expect, it } from "vitest";
import { formatCaseDaySlipText } from "./daySlipBridge";

describe("Vorgänge auf dem Tageszettel", () => {
  it("benennt Vorgang und Schritt klar", () => {
    const text = formatCaseDaySlipText(" Bürgeranfrage ", " Antwort nachhalten ");
    expect(text).toBe("Vorgang: Bürgeranfrage | Schritt: Antwort nachhalten");
  });
  it("erfindet keinen Schritt", () => {
    expect(formatCaseDaySlipText("Bürgeranfrage", "")).toBe("Vorgang: Bürgeranfrage | Schritt: Noch kein Schritt festgelegt");
  });
});
