import { describe, expect, it } from "vitest";
import {
  lawChangeImpactNeedsReview,
  lawChangeImpactSummary,
  lawChangeKnowledgeHint,
  lawChangeLabel,
  parseLawChangeImpacts,
} from "./changeImpacts";

const page = {
  selected_version_id: "version-2",
  selected_version_label: "Fassung 2027",
  selected_valid_from: "2027-01-01",
  previous_version_id: "version-1",
  previous_version_label: "Fassung 2020",
  comparison_available: true,
  affected_norm_count: 1,
  knowledge_impact_count: 1,
  knowledge_link_count: 1,
  knowledge_impacts: [
    {
      link_id: "link-1",
      question_id: "question-1",
      question_title: "Frage zum Schulrecht",
      question_status: "verified",
      provision_id: "provision-1",
      canonical_key: "de-bw/schg/paragraph-1",
      provision_label: "§ 1",
      change: "changed",
      linked_version_id: "provision-version-1",
      linked_version_label: "Fassung 2020",
      version_scope: "previous",
    },
    {
      link_id: "link-2",
      question_id: "question-2",
      question_title: "Frage ohne Fassungsbezug",
      question_status: "needs_review",
      provision_id: "provision-1",
      canonical_key: "de-bw/schg/paragraph-1",
      provision_label: "§ 1",
      change: "inserted",
      linked_version_id: null,
      linked_version_label: null,
    },
  ],
  faction_note_impact_count: 1,
  faction_note_impacts: [
    {
      note_id: "note-1",
      faction_id: "faction-1",
      faction_name: "Testfraktion",
      provision_id: "provision-1",
      canonical_key: "de-bw/schg/paragraph-1",
      provision_label: "§ 1",
      change: "changed",
      revision: 2,
      updated_at: "2026-12-05T10:00:00+00:00",
      author_name: "Beraterin",
      body_excerpt: "Der Wortlaut ist angepasst.",
      body_length: 29,
    },
  ],
};

describe("law change impacts", () => {
  it("liest die RPC-Antwort und behält nur bestätigte Bezüge", () => {
    const result = parseLawChangeImpacts(page);
    expect(result).not.toBeNull();
    expect(result?.selected_version_id).toBe("version-2");
    expect(result?.previous_version_id).toBe("version-1");
    expect(result?.comparison_available).toBe(true);
    expect(result?.knowledge_impacts).toHaveLength(2);
    expect(result?.faction_note_impacts).toHaveLength(1);
    expect(result?.knowledge_impact_count).toBe(2);
    expect(result?.knowledge_link_count).toBe(2);
  });

  it("verwirft Zeilen ohne Link-, Frage- oder Normkennung", () => {
    const result = parseLawChangeImpacts({
      ...page,
      knowledge_impacts: [
        ...page.knowledge_impacts,
        { question_title: "ohne Link" },
        { link_id: "link-3", question_id: "question-3" },
      ],
      faction_note_impacts: [...page.faction_note_impacts, { note_id: "note-2" }],
    });
    expect(result?.knowledge_impacts).toHaveLength(2);
    expect(result?.faction_note_impacts).toHaveLength(1);
  });

  it("liefert ohne ausgewählte Fassung keine Auswertung", () => {
    expect(
      parseLawChangeImpacts({ ...page, selected_version_id: "" }),
    ).toBeNull();
    expect(parseLawChangeImpacts(null)).toBeNull();
    expect(parseLawChangeImpacts([])).toBeNull();
  });

  it("kennzeichnet Änderungsarten und Fassungsbezüge deutsch", () => {
    const parsed = parseLawChangeImpacts(page);
    expect(parsed).not.toBeNull();
    const impact = parsed!.knowledge_impacts[0];
    expect(lawChangeLabel("changed")).toBe("geänderter Wortlaut");
    expect(lawChangeLabel("inserted")).toBe("neu eingefügt");
    expect(lawChangeLabel("removed")).toBe("aufgehoben");
    expect(lawChangeLabel("unknown")).toBe("Änderung unklar");
    expect(
      lawChangeKnowledgeHint({ ...impact, version_scope: "norm" }),
    ).toBe("Bezug ohne Fassungsbindung");
    expect(
      lawChangeKnowledgeHint({ ...impact, version_scope: "previous" }),
    ).toMatch(/frühere Fassung/i);
    expect(
      lawChangeKnowledgeHint({
        ...impact,
        version_scope: "other",
        linked_version_label: "Fassung 2015",
      }),
    ).toMatch(/andere Fassung/i);
  });

  it("fasst den Prüfhinweis zusammen, ohne eine automatische Änderung zu versprechen", () => {
    const result = parseLawChangeImpacts(page);
    expect(result).not.toBeNull();
    expect(lawChangeImpactSummary(result!)).toContain("1 betroffene Norm");
    expect(lawChangeImpactSummary(result!)).toContain("2 Wissensbezüge");
    expect(lawChangeImpactSummary(result!)).toContain("1 Fachvermerk");
    expect(lawChangeImpactNeedsReview(result!)).toBe(true);
    expect(
      lawChangeImpactSummary(
        parseLawChangeImpacts({
          ...page,
          comparison_available: false,
          affected_norm_count: 0,
          knowledge_impacts: [],
          faction_note_impacts: [],
        })!,
      ),
    ).toContain("Kein Fassungsvergleich");
  });

  it("zeigt nicht an, wenn kein Wissensbezug oder Fachvermerk betroffen ist", () => {
    const clean = parseLawChangeImpacts({
      ...page,
      knowledge_impacts: [],
      faction_note_impacts: [],
    });
    expect(lawChangeImpactNeedsReview(clean!)).toBe(false);
  });
});
