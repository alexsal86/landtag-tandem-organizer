import { describe, expect, it } from "vitest";
import {
  LAW_PROCEEDING_RELATIONS,
  chunkLawProceedingTargets,
  clampLawProceedingPageSize,
  describeLawProceedingRelation,
  lawProceedingActionLink,
  lawProceedingTargetKey,
  lawProceedingTargetLabel,
  lawProceedingTargetLawPath,
  lawProceedingTargetsMap,
  normalizeLawProceedingTargets,
  hasLawProceedingFilters,
  lawProceedingAssignmentError,
  lawProceedingCardProceeding,
  lawProceedingLegislatureLabel,
  normalizeLawDetailTab,
  normalizeLawProceedingLegislature,
  readLawProceedingFilters,
  hasLawProceedingDraftErrors,
  isLawProceedingRelationType,
  lawProceedingCreatePayload,
  lawProceedingDraftFrom,
  lawProceedingRelationLabel,
  lawProceedingUpdatePayload,
  normalizeLawProceedingRelationType,
  validateLawProceedingDraft,
} from "./proceedings";
import type { LawProceedingDraft } from "./proceedings";

const draft = (overrides: Partial<LawProceedingDraft> = {}): LawProceedingDraft => ({
  lawId: "law-1",
  legislature: "18",
  vorgangsId: "V-246382",
  relationType: "gesetzentwurf",
  provisionReference: "",
  note: "",
  ...overrides,
});

describe("Vorgangszuordnung: Beziehungstypen", () => {
  it("führt genau die sieben fachlichen Einordnungen", () => {
    expect(LAW_PROCEEDING_RELATIONS.map(relation => relation.value)).toEqual([
      "gesetzentwurf",
      "aenderungsantrag",
      "parlamentarische_anfrage",
      "antrag",
      "stellungnahme",
      "umsetzung_evaluation",
      "sonstiger_bezug",
    ]);
    expect(LAW_PROCEEDING_RELATIONS.map(relation => relation.label)).toEqual([
      "Gesetzentwurf",
      "Änderungsantrag",
      "Parlamentarische Anfrage",
      "Antrag",
      "Stellungnahme",
      "Umsetzung und Evaluation",
      "Sonstiger Bezug",
    ]);
  });

  it("beschreibt jeden Typ, ohne den Verfahrensstatus zu behaupten", () => {
    for (const relation of LAW_PROCEEDING_RELATIONS) {
      expect(relation.description.length).toBeGreaterThan(10);
      expect(relation.description.toLowerCase()).not.toContain("verfahrensstatus");
    }
    expect(describeLawProceedingRelation("antrag")).toContain("Beschluss");
    expect(describeLawProceedingRelation("erfunden")).toBe("");
  });

  it("normalisiert nur bekannte Werte und liefert sonst null", () => {
    expect(normalizeLawProceedingRelationType("  antrag  ")).toBe("antrag");
    expect(normalizeLawProceedingRelationType("Antrag")).toBeNull();
    expect(normalizeLawProceedingRelationType("erfunden")).toBeNull();
    expect(normalizeLawProceedingRelationType(null)).toBeNull();
    expect(isLawProceedingRelationType("umsetzung_evaluation")).toBe(true);
    expect(isLawProceedingRelationType("umsetzung")).toBe(false);
  });

  it("benennt unbekannte Werte sichtbar", () => {
    expect(lawProceedingRelationLabel("aenderungsantrag")).toBe("Änderungsantrag");
    expect(lawProceedingRelationLabel("erfunden")).toBe("Unbekannte Einordnung");
  });
});

describe("Vorgangszuordnung: Eingabeprüfung", () => {
  it("akzeptiert eine vollständige Eingabe", () => {
    expect(validateLawProceedingDraft(draft())).toEqual({});
    expect(hasLawProceedingDraftErrors({})).toBe(false);
  });

  it("verlangt Gesetz, Wahlperiode und fachliche Einordnung", () => {
    const errors = validateLawProceedingDraft(
      draft({ lawId: " ", legislature: "", relationType: "" }),
    );
    expect(errors.lawId).toBeDefined();
    expect(errors.legislature).toBeDefined();
    expect(errors.relationType).toBeDefined();
    expect(hasLawProceedingDraftErrors(errors)).toBe(true);
  });

  it("weist ungültige Wahlperioden ab", () => {
    for (const legislature of ["0", "-3", "18,5", "abc", "1000"]) {
      expect(validateLawProceedingDraft(draft({ legislature })).legislature).toBeDefined();
    }
    expect(validateLawProceedingDraft(draft({ legislature: "17" })).legislature).toBeUndefined();
  });

  it("verlangt eine exakte, ungetrimmte PARLIS-ID", () => {
    expect(validateLawProceedingDraft(draft({ vorgangsId: "" })).vorgangsId).toBeDefined();
    expect(validateLawProceedingDraft(draft({ vorgangsId: " V-1" })).vorgangsId).toBeDefined();
    expect(validateLawProceedingDraft(draft({ vorgangsId: "V-1 " })).vorgangsId).toBeDefined();
    expect(
      validateLawProceedingDraft(draft({ vorgangsId: `V-${"1".repeat(120)}` })).vorgangsId,
    ).toBeDefined();
    expect(
      validateLawProceedingDraft(draft({ vorgangsId: "V-1\u0000" })).vorgangsId,
    ).toBeDefined();
    expect(validateLawProceedingDraft(draft({ vorgangsId: "V-246382" })).vorgangsId).toBeUndefined();
  });

  it("begrenzt Normbezug und Notiz", () => {
    expect(
      validateLawProceedingDraft(draft({ provisionReference: "§".repeat(201) })).provisionReference,
    ).toBeDefined();
    expect(
      validateLawProceedingDraft(draft({ note: "x".repeat(2001) })).note,
    ).toBeDefined();
    expect(
      validateLawProceedingDraft(draft({ note: "Zeile\u0007" })).note,
    ).toBeDefined();
    expect(
      validateLawProceedingDraft(draft({ note: "x".repeat(2000) })).note,
    ).toBeUndefined();
  });
});

describe("Vorgangszuordnung: RPC-Nutzlast", () => {
  it("trimmt Normbezug und Notiz und lässt leere Angaben weg", () => {
    const payload = lawProceedingCreatePayload(
      draft({
        lawId: " law-1 ",
        relationType: " antrag ",
        provisionReference: "  Art. 1  ",
        note: "  Hinweis  ",
      }),
    );
    expect(payload).toEqual({
      p_law: "law-1",
      p_legislature: 18,
      p_vorgangs_id: "V-246382",
      p_relation_type: "antrag",
      p_provision_reference: "Art. 1",
      p_note: "Hinweis",
    });
    expect(
      lawProceedingCreatePayload(draft({ provisionReference: "   ", note: "   " })),
    ).not.toHaveProperty("p_provision_reference");
    expect(
      lawProceedingCreatePayload(draft({ provisionReference: "", note: "" })),
    ).not.toHaveProperty("p_note");
  });

  it("liefert bei unbekanntem Typ oder ungültiger Wahlperiode null", () => {
    expect(lawProceedingCreatePayload(draft({ relationType: "erfunden" }))).toBeNull();
    expect(lawProceedingCreatePayload(draft({ legislature: "abc" }))).toBeNull();
    expect(lawProceedingUpdatePayload({ relationType: "erfunden", provisionReference: "", note: "" })).toBeNull();
  });

  it("baut die Aktualisierungsnutzlast ohne Identitätsfelder", () => {
    expect(
      lawProceedingUpdatePayload({
        relationType: "umsetzung_evaluation",
        provisionReference: "  § 9  ",
        note: "  Beobachtung  ",
      }),
    ).toEqual({
      p_relation_type: "umsetzung_evaluation",
      p_provision_reference: "§ 9",
      p_note: "Beobachtung",
    });
  });

  it("übernimmt bestehende Zeilen verlustfrei in das Formular", () => {
    expect(
      lawProceedingDraftFrom({
        legal_act_id: "law-1",
        legislature: 18,
        vorgangs_id: "V-1",
        relation_type: "antrag",
        provision_reference: "§ 7",
        note: null,
      }),
    ).toEqual({
      lawId: "law-1",
      legislature: "18",
      vorgangsId: "V-1",
      relationType: "antrag",
      provisionReference: "§ 7",
      note: "",
    });
  });
});

describe("Vorgangszuordnung: Reiter, Filter und URL-State", () => {
  it("öffnet standardmäßig Fachwissen und nur explizit die Vorgänge", () => {
    expect(normalizeLawDetailTab(null)).toBe("fachwissen");
    expect(normalizeLawDetailTab("")).toBe("fachwissen");
    expect(normalizeLawDetailTab("vorgaenge")).toBe("vorgaenge");
    expect(normalizeLawDetailTab("Vorgaenge")).toBe("fachwissen");
  });

  it("akzeptiert nur gültige Wahlperioden", () => {
    expect(normalizeLawProceedingLegislature("18")).toBe(18);
    expect(normalizeLawProceedingLegislature(" 9 ")).toBe(9);
    expect(normalizeLawProceedingLegislature("999")).toBe(999);
    expect(normalizeLawProceedingLegislature("0")).toBeNull();
    expect(normalizeLawProceedingLegislature("-3")).toBeNull();
    expect(normalizeLawProceedingLegislature("18.5")).toBeNull();
    expect(normalizeLawProceedingLegislature("1000")).toBeNull();
    expect(normalizeLawProceedingLegislature("abc")).toBeNull();
    expect(normalizeLawProceedingLegislature(null)).toBeNull();
  });

  it("liest gültige Filter aus der URL und verwirft ungültige", () => {
    expect(
      readLawProceedingFilters(
        new URLSearchParams("reiter=vorgaenge&wahlperiode=18&beziehung=antrag"),
      ),
    ).toEqual({ legislature: 18, relationType: "antrag" });
    expect(
      readLawProceedingFilters(
        new URLSearchParams("wahlperiode=0&beziehung=erfunden"),
      ),
    ).toEqual({ legislature: null, relationType: null });
    expect(readLawProceedingFilters(new URLSearchParams(""))).toEqual({
      legislature: null,
      relationType: null,
    });
  });

  it("beschriftet Wahlperioden und erkennt aktive Filter", () => {
    expect(lawProceedingLegislatureLabel(18)).toBe("18. Wahlperiode");
    expect(
      hasLawProceedingFilters({ legislature: null, relationType: null }),
    ).toBe(false);
    expect(
      hasLawProceedingFilters({ legislature: 17, relationType: null }),
    ).toBe(true);
    expect(
      hasLawProceedingFilters({ legislature: null, relationType: "antrag" }),
    ).toBe(true);
  });

  it("begrenzt die Seitengröße auf 1 bis 50", () => {
    expect(clampLawProceedingPageSize(undefined)).toBe(20);
    expect(clampLawProceedingPageSize(999)).toBe(50);
    expect(clampLawProceedingPageSize(0)).toBe(1);
    expect(clampLawProceedingPageSize(-5)).toBe(1);
    expect(clampLawProceedingPageSize(12.9)).toBe(12);
  });
});

describe("Vorgangszuordnung: Anzeige und Rückmeldung", () => {
  const item = {
    id: "link-1",
    tenant_id: "office-1",
    legal_act_id: "law-1",
    legislature: 18,
    vorgangs_id: "V-1",
    relation_type: "antrag",
    provision_reference: "§ 7",
    note: "Hinweis",
    created_by: "user-1",
    updated_by: "user-1",
    created_at: "2026-05-02T10:00:00Z",
    updated_at: "2026-05-02T10:00:00Z",
    revision: 1,
    proceeding: {
      vorgangs_id: "V-1",
      legislature: 18,
      titel: "Antrag zur Bauordnung",
      drucksache: "18/1",
      vorgangstyp: "Antrag",
      datum: "2026-05-02",
      urheber: "Fraktion",
      ressort: "Ministerium",
      deskriptoren: "Bau; Wohnen",
      url: "https://www.landtag-bw.de/files/18_1.pdf",
      deputies: [["deputy-1", "Alice"]] as [string, string][],
    },
  };

  it("reicht der DocumentCard nur PARLIS-Kopfdaten weiter", () => {
    expect(lawProceedingCardProceeding(item)).toEqual({
      vorgangs_id: "V-1",
      titel: "Antrag zur Bauordnung",
      drucksache: "18/1",
      vorgangstyp: "Antrag",
      datum: "2026-05-02",
      urheber: "Fraktion",
      ressort: "Ministerium",
      deskriptoren: "Bau; Wohnen",
      url: "https://www.landtag-bw.de/files/18_1.pdf",
      deputies: [["deputy-1", "Alice"]],
    });
  });

  it("erklärt Servermeldungen ohne rohe Fehlercodes", () => {
    expect(
      lawProceedingAssignmentError(
        "Dieser Vorgang ist dem Gesetz bereits mit diesem Beziehungstyp zugeordnet.",
      ),
    ).toContain("bereits zugeordnet");
    expect(
      lawProceedingAssignmentError(
        "Der PARLIS-Vorgang existiert in dieser Wahlperiode nicht.",
      ),
    ).toContain("nicht gefunden");
    expect(
      lawProceedingAssignmentError(
        "Archivierte Gesetze erhalten keine neuen Vorgangszuordnungen.",
      ),
    ).toContain("Archivierte Gesetze");
    expect(
      lawProceedingAssignmentError("Keine Schreibberechtigung für Gesetzeszuordnungen."),
    ).toContain("keine Berechtigung");
    expect(
      lawProceedingAssignmentError(
        "Die Vorgangszuordnung wurde inzwischen geändert.",
      ),
    ).toContain("inzwischen geändert");
    expect(lawProceedingAssignmentError("")).toContain("nicht zugeordnet");
    expect(
      lawProceedingAssignmentError("", "Die Zuordnung konnte nicht entfernt werden."),
    ).toContain("nicht entfernt");
  });
});

describe("Gesetzesbezüge in der PARLIS-Ansicht", () => {
  it("dedupliziert und verwirft ungültige Vorgangsziele", () => {
    const targets = normalizeLawProceedingTargets([
      { legislature: 18, vorgangs_id: "V-1" },
      { legislature: 18, vorgangs_id: "V-1" },
      { legislature: 17, vorgangs_id: "V-1" },
      { legislature: 0, vorgangs_id: "V-2" },
      { legislature: 18, vorgangs_id: " V-3" },
      { legislature: 18, vorgangs_id: "" },
      { legislature: 18, vorgangs_id: "V-4\u0000" },
    ]);
    expect(targets).toEqual([
      { legislature: 18, vorgangs_id: "V-1" },
      { legislature: 17, vorgangs_id: "V-1" },
    ]);
  });

  it("teilt lange PARLIS-Listen in begrenzte Blöcke", () => {
    const targets = Array.from({ length: 205 }, (_, index) => ({
      legislature: 18,
      vorgangs_id: `V-${index + 1}`,
    }));
    const chunks = chunkLawProceedingTargets(targets);
    expect(chunks.map((chunk) => chunk.length)).toEqual([100, 100, 5]);
    expect(chunks.flat()).toHaveLength(205);
    const single = chunkLawProceedingTargets(targets, 0);
    expect(single).toHaveLength(205);
    expect(single.every((chunk) => chunk.length === 1)).toBe(true);
  });

  it("gruppiert Bezüge und baut den teilbaren Aktenpfad", () => {
    const link = {
      id: "link-1",
      legal_act_id: "law-1",
      legislature: 18,
      vorgangs_id: "V-1",
      relation_type: "gesetzentwurf",
      provision_reference: "§ 7",
      note: "Intern",
      revision: 1,
      legal_act: {
        id: "law-1",
        title: "Schulgesetz",
        short_title: "SchulG",
        archived_at: null,
      },
    };
    const map = lawProceedingTargetsMap([
      link,
      { ...link, id: "link-2", relation_type: "antrag" },
    ]);
    expect(lawProceedingTargetKey(18, "V-1")).toBe("18:V-1");
    expect(map.get("18:V-1")).toHaveLength(2);
    expect(map.get("17:V-1")).toBeUndefined();
    expect(lawProceedingTargetLabel(link)).toBe("SchulG · Gesetzentwurf");
    expect(lawProceedingTargetLawPath(link)).toBe(
      "/wissen/gesetze/law-1?reiter=vorgaenge&wahlperiode=18&beziehung=gesetzentwurf#vorgang-link-1",
    );
  });

  it("reicht Vorgangskontext und Revision an die Pflegeaktion weiter", () => {
    const link = {
      id: "link-1",
      legal_act_id: "law-1",
      legislature: 18,
      vorgangs_id: "V-1",
      relation_type: "gesetzentwurf",
      provision_reference: "§ 7",
      note: "Intern",
      revision: 4,
      legal_act: {
        id: "law-1",
        title: "Schulgesetz",
        short_title: "SchulG",
        archived_at: null,
      },
    };
    const action = lawProceedingActionLink(link, {
      titel: "Gesetzentwurf Schulgesetz",
      drucksache: "18/1",
    });

    expect(action).toMatchObject({
      id: "link-1",
      revision: 4,
      relation_type: "gesetzentwurf",
      proceeding: {
        titel: "Gesetzentwurf Schulgesetz",
        drucksache: "18/1",
      },
      legal_act: link.legal_act,
    });
    expect(action).not.toBe(link);
  });
});
