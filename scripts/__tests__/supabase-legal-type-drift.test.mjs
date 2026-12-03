import { test } from "node:test";
import assert from "node:assert/strict";
import { compareContracts, parseTypeContract } from "../check-supabase-legal-type-drift.mjs";

const TYPES = `
export type Database = {
  public: {
    Tables: {
      law_provision_notes: {
        Row: { id: string; body: string; tenant_id: string }
        Insert: {}
        Update: {}
        Relationships: []
      }
      unrelated_table: {
        Row: { id: string }
        Insert: {}
        Update: {}
        Relationships: []
      }
    }
    Functions: {
      law_provision_note_save: {
        Args: { p_note?: string | null; p_body?: string; p_tenant: string }
        Returns: unknown
      }
      unrelated_rpc: { Args: { p_id: string }; Returns: unknown }
    }
    Enums: {}
  }
}
`;

const types = parseTypeContract(TYPES);

test("liest nur den Rechtsdatenbestand aus den Typen", () => {
  assert.deepEqual([...types.tables.keys()], ["law_provision_notes"]);
  assert.deepEqual([...types.functions.keys()], ["law_provision_note_save"]);
  assert.deepEqual(types.tables.get("law_provision_notes"), [
    "body",
    "id",
    "tenant_id",
  ]);
});

test("meldet fehlende Tabellen und Spalten", () => {
  const errors = compareContracts(
    {
      tables: new Map([
        ["law_provision_notes", ["body", "id", "question_id", "tenant_id"]],
        ["law_missing", ["id"]],
      ]),
      functions: new Map(),
    },
    types,
  );
  assert.ok(errors.some((error) => error.includes("law_missing")));
  assert.ok(errors.some((error) => error.includes("question_id")));
});

test("meldet fehlende und zusätzliche Funktionsargumente", () => {
  const errors = compareContracts(
    {
      tables: new Map(),
      functions: new Map([
        ["law_provision_note_save", ["p_body", "p_tenant", "p_version"]],
      ]),
    },
    types,
  );
  assert.ok(errors.some((error) => error.includes("p_version")));
  assert.ok(errors.some((error) => error.includes("p_note")));
});

test("ignoriert zusätzliche Typenspalten aus dem Teil-Harness", () => {
  const errors = compareContracts(
    {
      tables: new Map([["law_provision_notes", ["body", "id", "tenant_id"]]]),
      functions: new Map([
        ["law_provision_note_save", ["p_body", "p_note", "p_tenant"]],
      ]),
    },
    types,
  );
  assert.deepEqual(errors, []);
});

test("meldet Funktionen ohne Typeneintrag nicht als Fehler", () => {
  const errors = compareContracts(
    {
      tables: new Map(),
      functions: new Map([["legal_internal_helper", ["p_id"]]]),
    },
    types,
  );
  assert.deepEqual(errors, []);
});
