import { describe, expect, it, vi } from "vitest";
import { canonicalizeJson, runLegalActImport, sha256Hex } from "./pipeline";
import { parseLegalActImport, validateLegalActImport } from "./contract";
import { legalActImportFixture } from "./fixtures";

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

describe("legal-act-import/v1 validator", () => {
  it("akzeptiert das synthetische Dokument mit Hierarchie, Absätzen und Herkunft", () => {
    const result = validateLegalActImport(legalActImportFixture);
    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.document.act.canonical_key).toBe("de-bw/synthetic-schulgesetz/2026");
      expect(result.document.provisions[0].children[0].paragraphs).toHaveLength(2);
      expect(result.document.version.content_hash).toHaveLength(64);
    }
  });

  it("weist unbekannte Felder statt sie still zu übernehmen ab", () => {
    const payload = { ...clone(legalActImportFixture), unexpected: true };
    const result = validateLegalActImport(payload);
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.issues.some((issue) => issue.path === "unexpected")).toBe(true);
    }
  });

  it("erkennt doppelte kanonische Normschlüssel", () => {
    const payload = clone(legalActImportFixture);
    payload.provisions[1].canonical_key = payload.provisions[0].children[0].canonical_key;
    const result = validateLegalActImport(payload);
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.issues.some((issue) => issue.message.includes("Doppelter kanonischer Normschlüssel"))).toBe(true);
    }
  });

  it("verlangt bei completeness=complete mindestens eine Norm", () => {
    const payload = clone(legalActImportFixture);
    payload.provisions = [];
    const result = validateLegalActImport(payload);
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.issues.some((issue) => issue.code === "completeness")).toBe(true);
    }
  });

  it("prüft Gültigkeitsintervalle, Aufhebung und Verkündungsangaben", () => {
    const payload = clone(legalActImportFixture);
    payload.version.valid_to = payload.version.valid_from;
    payload.version.status = "repealed";
    payload.provisions[0].valid_to = payload.version.valid_from;
    const result = validateLegalActImport(payload);
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.issues.filter((issue) => issue.code === "interval").length).toBeGreaterThanOrEqual(2);
      expect(result.issues.some((issue) => issue.path.includes("valid_to"))).toBe(true);
    }
  });

  it("wirft beim strikten Parsen mit einem verständlichen Pfad", () => {
    const payload = clone(legalActImportFixture);
    payload.act.canonical_key = "UPPER CASE";
    expect(() => parseLegalActImport(payload)).toThrow(/act.canonical_key/);
  });
});

describe("canonical import hash", () => {
  it("ist unabhängig von der Objektschlüssel-Reihenfolge", async () => {
    const reordered = {
      provisions: legalActImportFixture.provisions,
      version: legalActImportFixture.version,
      act: legalActImportFixture.act,
      source: legalActImportFixture.source,
      schema_version: legalActImportFixture.schema_version,
      format: legalActImportFixture.format,
    };
    expect(canonicalizeJson(reordered)).toBe(canonicalizeJson(legalActImportFixture));
    expect(await sha256Hex(canonicalizeJson(reordered))).toBe(await sha256Hex(canonicalizeJson(legalActImportFixture)));
  });

  it("liefert eine SHA-256-Prüfsumme mit 64 Hexzeichen", async () => {
    const hash = await sha256Hex(canonicalizeJson(legalActImportFixture));
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("runLegalActImport", () => {
  it("validiert, hasht und bleibt standardmäßig im Dry Run", async () => {
    const calls: Array<{ fn: string; args: Record<string, unknown> }> = [];
    const rpc = vi.fn(async (fn: string, args: Record<string, unknown>) => {
      calls.push({ fn, args });
      return {
        data: {
          status: "create",
          applied: false,
          dry_run: true,
          idempotent: false,
          payload_hash: args.p_payload_hash,
          idempotency_key: args.p_idempotency_key,
          change_kind: args.p_change_kind,
        },
        error: null,
      };
    });

    const result = await runLegalActImport(legalActImportFixture, { rpc });
    expect(result.status).toBe("create");
    expect(result.dry_run).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0].fn).toBe("legal_corpus_import");
    expect(calls[0].args.p_dry_run).toBe(true);
    expect(String(calls[0].args.p_payload_hash)).toMatch(/^[0-9a-f]{64}$/);
    expect(calls[0].args.p_payload).toEqual(legalActImportFixture);
  });

  it("verlangt für eine technische Korrektur eine Begründung", async () => {
    const rpc = vi.fn(async () => ({ data: {}, error: null }));
    await expect(
      runLegalActImport(legalActImportFixture, {
        rpc,
        dryRun: false,
        changeKind: "technical_correction",
      }),
    ).rejects.toThrow(/Begründung/);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("gibt Fehler der RPC nicht als erfolgreichen Import aus", async () => {
    const rpc = vi.fn(async () => ({ data: null, error: { code: "42501", message: "kein Zugriff" } }));
    await expect(runLegalActImport(legalActImportFixture, { rpc, dryRun: false })).rejects.toMatchObject({
      name: "LegalActImportError",
      code: "42501",
    });
  });
});
