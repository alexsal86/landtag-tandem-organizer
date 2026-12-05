// PGlite-Prüfung der Normänderungs-Auswirkungen auf Wissensbezüge und
// Fraktions-Fachvermerke.
//
// Geprüft werden: Auswertung ausschließlich der bestätigten Norm- und
// Fassungs-IDs, Ausschluss des Bezugs auf die ausgewählte Fassung,
// Unterscheidung von Normbezug und Fassungsbezug, private Wissenseinträge,
// archivierte und zusammengeführte Einträge, Mandantentrennung, die Sichtbarkeit
// von Fraktions-Fachvermerken sowie die Reinheit der Auswertung (keine
// Schreibzugriffe, wiederholte Aufrufe liefern dasselbe Ergebnis).
//
// Die Fraktionssichtbarkeit wird wie in den übrigen PGlite-Tests über die
// vorhandene Auflösungsfunktion eingebunden; der Rechtsdatenbestand selbst
// stammt aus dem gemeinsamen Legal-Harness und den echten Migrationen.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  read,
  owner,
  actor,
  rejectsWith,
  alice,
  bob,
  clara,
  officeA,
  officeB,
} from "./legal-base-db-harness.mjs";

const faction = randomUUID();
const otherFaction = randomUUID();
const landA = randomUUID();
const questionA = randomUUID();
const questionB = randomUUID();
const questionPrivate = randomUUID();
const questionArchived = randomUUID();
const questionMerged = randomUUID();
const actB = randomUUID();
const normB = randomUUID();
const provisionOther = randomUUID();

const impactsOf = async (user, tenant, law, version = null) => {
  await actor(user);
  return (
    await read("SELECT public.law_change_impact_list($1,$2,$3) AS result", [
      tenant,
      law,
      version,
    ])
  )[0].result;
};

try {
  await owner();

  await read(
    `INSERT INTO public.tenants (id) VALUES ($1), ($2)`,
    [faction, otherFaction],
  );

  // Solange die Fraktions-Auflösung im Teil-Harness nicht Teil des
  // Rechtsdatenbestands ist, wird sie für den Bürobezug ausdrücklich
  // eingesetzt. Die echte Funktion wird von den Fraktions- und
  // Rollenprüfungen abgedeckt.
  await read(`
    CREATE OR REPLACE FUNCTION private.law_fraktion_note_context(p_tenant uuid)
    RETURNS TABLE (fraktion_tenant_id uuid, fraktion_name text, can_write boolean)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
      SELECT CASE WHEN p_tenant = '${officeA}' THEN '${faction}'::uuid END,
             CASE WHEN p_tenant = '${officeA}' THEN 'Testfraktion' END,
             false
    $$;
  `);

  const actA = (
    await read("SELECT * FROM private.legal_selftest_create_act($1,$2,$3)", [
      officeA,
      "Normänderungsgesetz",
      "NÄG",
    ])
  )[0];
  assert.ok(actA.id, "Selbsttest-Rechtsakt wurde angelegt");

  const previousVersion = (
    await read(
      `SELECT id FROM public.legal_act_versions
       WHERE act_id = $1 AND is_published
       ORDER BY valid_from DESC, id DESC LIMIT 1`,
      [actA.id],
    )
  )[0].id;
  const provision = (
    await read(
      "SELECT id FROM public.legal_provisions WHERE act_id = $1 LIMIT 1",
      [actA.id],
    )
  )[0].id;
  const previousProvisionVersion = (
    await read(
      `SELECT id FROM public.legal_provision_versions
       WHERE act_version_id = $1 AND provision_id = $2`,
      [previousVersion, provision],
    )
  )[0].id;

  const currentVersion = (
    await read(
      `INSERT INTO public.legal_act_versions
         (act_id, version_kind, version_label, status, completeness, valid_from,
          source_key, content_hash, imported_by)
       VALUES ($1,'consolidated','Fassung 2027','in_force','complete',
               DATE '2027-01-01','change-impact',$2,$3)
       RETURNING id`,
      [actA.id, "e".repeat(64), alice],
    )
  )[0].id;
  await read(
    `INSERT INTO public.legal_provision_versions
       (act_id, act_version_id, provision_id, label, text_content, completeness,
        valid_from, source_key, content_hash, imported_by)
     VALUES ($1,$2,$3,'§ 1','Geänderter Wortlaut.','complete',
             DATE '2027-01-01','change-impact',$4,$5)`,
    [actA.id, currentVersion, provision, "f".repeat(64), alice],
  );
  const currentProvisionVersion = (
    await read(
      `SELECT id FROM public.legal_provision_versions
       WHERE act_version_id = $1 AND provision_id = $2`,
      [currentVersion, provision],
    )
  )[0].id;
  await actor(alice);
  await read("SELECT public.legal_act_version_publish($1)", [currentVersion]);
  await owner();

  // Eine weitere Akte und Norm dienen der Prüfung, dass Bezüge auf fremde
  // Normen nicht als betroffen gelten.
  await read(
    `INSERT INTO public.legal_acts
       (id, jurisdiction, canonical_key, title, short_title, official_abbreviation,
        official_reference, description, created_by, updated_by)
     VALUES ($1,'land','change-impact.other','Anderes Gesetz','AndG','AndG',
             'GBl. 1','', $2, $2)`,
    [actB, alice],
  );
  await read(
    `INSERT INTO public.legal_provisions
       (id, act_id, canonical_key, provision_type, created_by)
     VALUES ($1,$2,'change-impact.other-1','paragraph',$3)`,
    [normB, actB, alice],
  );
  // Eine weitere Norm derselben Akte bleibt unverändert und darf daher nicht
  // als betroffen gelten.
  await read(
    `INSERT INTO public.legal_provisions
       (id, act_id, canonical_key, provision_type, created_by)
     VALUES ($1,$2,'selftest.paragraph-2','paragraph',$3)`,
    [provisionOther, actA.id, alice],
  );

  const insertQuestions = async (rows) => {
    for (const [id, title, archived, merged] of rows) {
      await read(
        `INSERT INTO public.knowledge_questions
           (id, tenant_id, title, description, created_by, updated_by,
            answered_at, archived_at, merged_into)
         VALUES ($1,$2,$3,'',$4,$4,now(),$5,$6)`,
        [id, officeA, title, alice, archived ? new Date() : null, merged ?? null],
      );
    }
  };
  await insertQuestions([
    [questionA, "Frage zum geänderten Wortlaut", false, null],
    [questionB, "Zweite Frage ohne Fassungsbezug", false, null],
    [questionPrivate, "[PRIVATE] Frage der Büroleitung", false, null],
    [questionArchived, "Archivierte Frage", true, null],
    [questionMerged, "Zusammengeführte Frage", false, questionA],
  ]);

  const insertLink = (question, version, provisionId = provision, act = actA.id) =>
    read(
      `INSERT INTO public.knowledge_law_links
         (tenant_id, legal_act_id, legal_provision_id,
          legal_provision_version_id, question_id, created_by)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [officeA, act, provisionId, version, question, alice],
    );
  await insertLink(questionA, previousProvisionVersion);
  await insertLink(questionB, null);
  await insertLink(questionPrivate, null);
  await insertLink(questionArchived, previousProvisionVersion);
  await insertLink(questionMerged, previousProvisionVersion);
  // Ein Bezug auf die ausgewählte Fassung ist bereits aktuell und kein
  // offener Prüfhinweis.
  await insertLink(questionA, currentProvisionVersion);
  // Ein Bezug auf eine unveränderte Norm derselben Akte bleibt
  // unberücksichtigt.
  await insertLink(questionB, null, provisionOther);

  await read(
    `INSERT INTO public.law_fraktion_notes
       (fraktion_tenant_id, act_id, provision_id, body, created_by, updated_by)
     VALUES ($1,$2,$3,'Fraktionshinweis zum geänderten Wortlaut.',$4,$4)`,
    [faction, actA.id, provision, alice],
  );
  await read(
    `INSERT INTO public.law_fraktion_notes
       (fraktion_tenant_id, act_id, provision_id, body, created_by, updated_by)
     VALUES ($1,$2,$3,'Hinweis einer anderen Fraktion.',$4,$4)`,
    [otherFaction, actA.id, provision, alice],
  );

  const manager = await impactsOf(alice, officeA, actA.id);
  assert.equal(manager.affected_norm_count, 1, "genau eine betroffene Norm");
  assert.equal(manager.affected_norms[0].provision_id, provision);
  assert.equal(manager.affected_norms[0].change, "changed");
  assert.equal(manager.previous_version_id, previousVersion);
  assert.equal(manager.selected_version_id, currentVersion);
  assert.equal(manager.comparison_available, true);
  assert.deepEqual(
    manager.knowledge_impacts.map((impact) => impact.question_id).sort(),
    [questionA, questionB, questionPrivate].sort(),
    "private Wissenseinträge bleiben der Büroleitung vorbehalten",
  );
  assert.ok(
    manager.knowledge_impacts.some(
      (impact) => impact.version_scope === "previous",
    ),
    "ein Bezug auf die vorherige Fassung wird ausgewiesen",
  );
  assert.ok(
    manager.knowledge_impacts.some((impact) => impact.version_scope === "norm"),
    "ein Bezug ohne Fassung bleibt ein offener Prüfhinweis",
  );
  assert.ok(
    !manager.knowledge_impacts.some(
      (impact) => impact.question_id === questionArchived,
    ),
    "archivierte Wissenseinträge werden nicht ausgewertet",
  );
  assert.ok(
    !manager.knowledge_impacts.some(
      (impact) => impact.question_id === questionMerged,
    ),
    "zusammengeführte Wissenseinträge werden nicht ausgewertet",
  );
  assert.equal(manager.faction_note_impact_count, 1);
  assert.equal(
    manager.faction_note_impacts[0].faction_id,
    faction,
    "nur der Fraktionsbezug der eigenen Fraktion wird ausgewertet",
  );
  assert.equal(
    manager.knowledge_link_count,
    manager.knowledge_impacts.length,
    "Linkzahl zählt gelieferte, nicht alle Rohzeilen",
  );

  const staff = await impactsOf(clara, officeA, actA.id);
  assert.deepEqual(
    staff.knowledge_impacts.map((impact) => impact.question_id).sort(),
    [questionA, questionB].sort(),
    "private Wissenseinträge bleiben ohne knowledge.manage verborgen",
  );

  // Wiederholter Aufruf ist rein lesend und liefert dasselbe Ergebnis.
  await owner();
  const rowsBefore = (
    await read(
      `SELECT (SELECT count(*) FROM public.knowledge_law_links)::integer
         + (SELECT count(*) FROM public.law_fraktion_notes)::integer AS n`,
    )
  )[0].n;
  const again = await impactsOf(alice, officeA, actA.id);
  assert.deepEqual(again, manager, "wiederholter Aufruf bleibt unverändert");
  await owner();
  const rowsAfter = (
    await read(
      `SELECT (SELECT count(*) FROM public.knowledge_law_links)::integer
         + (SELECT count(*) FROM public.law_fraktion_notes)::integer AS n`,
    )
  )[0].n;
  assert.equal(rowsAfter, rowsBefore, "die Auswertung schreibt keine Zeilen");

  // Die erste veröffentlichte Fassung hat keinen Vorgänger.
  await actor(alice);
  const original = (
    await read(
      "SELECT public.law_change_impact_list($1,$2,$3) AS result",
      [officeA, actA.id, previousVersion],
    )
  )[0].result;
  assert.equal(original.comparison_available, false);
  assert.equal(original.affected_norm_count, 0);

  // Fremde Mandanten und direkte Tabellenzugriffe bleiben gesperrt.
  await actor(bob);
  await rejectsWith(
    read("SELECT public.law_change_impact_list($1,$2,$3)", [
      officeA,
      actA.id,
      currentVersion,
    ]),
    "42501",
    "Auswertung eines fremden Büros",
  );
  await actor(clara);
  await rejectsWith(
    read("SELECT count(*) FROM public.law_fraktion_notes"),
    "42501",
    "direkter Zugriff auf Fachvermerke",
  );

  // Eine unveröffentlichte Fassung wird nicht ausgewertet.
  await owner();
  const draft = (
    await read(
      `INSERT INTO public.legal_act_versions
         (act_id, version_kind, version_label, status, completeness, valid_from,
          source_key, content_hash, imported_by)
       VALUES ($1,'consolidated','Entwurf','draft','unknown',DATE '2027-06-01',
               'change-impact-draft',$2,$3)
       RETURNING id`,
      [actA.id, "d".repeat(64), alice],
    )
  )[0].id;
  await actor(alice);
  await rejectsWith(
    read("SELECT public.law_change_impact_list($1,$2,$3)", [
      officeA,
      actA.id,
      draft,
    ]),
    "22023",
    "Entwurf ist keine veröffentlichte Fassung",
  );

  // Keine veröffentlichte Fassung (Akte ohne veröffentlichten Stand).
  await owner();
  await read(
    `INSERT INTO public.legal_acts
       (id, jurisdiction, canonical_key, title, short_title, official_abbreviation,
        official_reference, description, created_by, updated_by)
     VALUES ($1,'land','change-impact.without-version','Ohne Fassung','OhneF',
             'OhneF','GBl. 2','',$2,$2)`,
    [landA, alice],
  );
  await actor(alice);
  await rejectsWith(
    read("SELECT public.law_change_impact_list($1,$2,$3)", [
      officeA,
      landA,
      null,
    ]),
    "22023",
    "Akte ohne veröffentlichte Fassung",
  );
  // 9. Reine Whitespace-/Unicode-Formatänderung ist keine betroffene Norm.
  // Die Erkennung verwendet denselben normalisierten sichtbaren Text wie
  // compare.ts; Leerzeichenvarianten und unsichtbare Zeichen zählen nicht.
  await owner();
  const currentText = (
    await read(
      "SELECT text_content FROM public.legal_provision_versions WHERE id = $1",
      [currentProvisionVersion],
    )
  )[0].text_content;
  const formatVersion = (
    await read(
      `INSERT INTO public.legal_act_versions
         (act_id, version_kind, version_label, status, completeness, valid_from,
          source_key, content_hash, imported_by)
       VALUES ($1,'consolidated','Fassung 2027 mit reiner Formatänderung',
               'in_force','complete',DATE '2027-02-01',
               'change-impact-format',$2,$3)
       RETURNING id`,
      [actA.id, "c".repeat(64), alice],
    )
  )[0].id;
  const formattedText = `${currentText.replaceAll(" ", "\u00a0")}\u200b`;
  await read(
    `INSERT INTO public.legal_provision_versions
       (act_id, act_version_id, provision_id, label, text_content, completeness,
        valid_from, source_key, content_hash, imported_by)
     VALUES ($1,$2,$3,'§ 1',$4,'complete',DATE '2027-02-01',
             'change-impact-format',$5,$6)`,
    [
      actA.id,
      formatVersion,
      provision,
      formattedText,
      "b".repeat(64),
      alice,
    ],
  );
  await actor(alice);
  await read("SELECT public.legal_act_version_publish($1)", [formatVersion]);
  const formatOnly = await impactsOf(alice, officeA, actA.id, formatVersion);
  assert.equal(formatOnly.comparison_available, true);
  assert.equal(
    formatOnly.affected_norm_count,
    0,
    "reine Whitespace-/Unicode-Formatänderung ist keine betroffene Norm",
  );
  assert.deepEqual(
    formatOnly.affected_norms,
    [],
    "Formatänderung liefert keine betroffene Norm",
  );

  console.log(
    "[test:law-change-impacts:db] OK: Normänderungen werden nur über bestätigte Norm- und Fassungs-IDs auf sichtbare Wissensbezüge und Fraktions-Fachvermerke abgebildet; reine Formatänderungen zählen nicht.",
  );
  process.exitCode = 0;
} catch (error) {
  console.error("[test:law-change-impacts:db] FEHLER:", error.message);
  process.exitCode = 1;
}
