// PGlite-Prüfung für Qualitätsdashboard, Importkonflikt-Workflow und die
// erweiterte, datenschutzkonforme Nutzungsstatistik.
import assert from "node:assert/strict";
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

try {
  await owner();
  const created = (
    await read("SELECT * FROM private.legal_selftest_create_act($1,$2,$3,$4)", [
      officeA,
      "Schulgesetz Qualität",
      "SchG-Q",
      "land",
    ])
  )[0];
  const actId = created.id ?? created.act_id;
  const provision = (
    await read(
      "SELECT id FROM public.legal_provisions WHERE act_id = $1 AND canonical_key = 'selftest.paragraph-1'",
      [actId],
    )
  )[0];
  const published = (
    await read(
      "SELECT id, version_kind, valid_from, content_hash FROM public.legal_act_versions WHERE act_id = $1 AND is_published",
      [actId],
    )
  )[0];
  assert.ok(actId && provision?.id && published?.id);

  // Zweite, überlappende Fassung mit anderem Inhalt und ohne Quell-URL.
  const conflicting = (
    await read(
      `INSERT INTO public.legal_act_versions
         (act_id, version_kind, version_label, status, completeness, valid_from,
          source_key, content_hash, is_published, verification_status)
       VALUES ($1,$2,'Zweite Quelle',$3,'partial',$4,'manual/upload-zwei',$5,false,'unverified')
       RETURNING id`,
      [actId, published.version_kind, "in_force", published.valid_from, "b".repeat(64)],
    )
  )[0];
  await read(
    `INSERT INTO public.legal_provision_versions
       (act_id, act_version_id, provision_id, label, text_content, completeness,
        valid_from, source_key, content_hash)
     VALUES ($1,$2,$3,'§ 1','Abweichender Wortlaut.','partial',$4,'manual/upload-zwei',$5)`,
    [actId, conflicting.id, provision.id, published.valid_from, "c".repeat(64)],
  );
  const overlapping = (
    await read(
      `INSERT INTO public.legal_act_versions
         (act_id, version_kind, version_label, status, completeness, valid_from,
          source_key, content_hash, is_published, verification_status)
       VALUES ($1,'consolidated','Dritte Quelle','in_force','complete',$2,
               'manual/upload-drei',$3,false,'unverified')
       RETURNING id`,
      [actId, "2020-06-01", "d".repeat(64)],
    )
  )[0];
  await read(
    `INSERT INTO public.legal_provision_versions
       (act_id, act_version_id, provision_id, label, text_content, completeness,
        valid_from, source_key, content_hash)
     VALUES ($1,$2,$3,'§ 1','Dritter Wortlaut.','complete',$4,'manual/upload-drei',$5)`,
    [actId, overlapping.id, provision.id, "2020-06-01", "e".repeat(64)],
  );
  await actor(alice);
  await read("SELECT public.legal_act_version_publish($1)", [conflicting.id]);
  await read("SELECT public.legal_act_version_publish($1)", [overlapping.id]);

  // 1. Prüffälle ableiten --------------------------------------------------
  const scan = (
    await read("SELECT public.legal_import_conflicts_scan() AS r")
  )[0].r;
  assert.ok(scan.created >= 3, `mindestens drei Prüffälle, erhalten: ${scan.created}`);
  assert.ok(scan.duplicate >= 1 && scan.contradiction >= 1 && scan.incomplete >= 1);

  const secondScan = (
    await read("SELECT public.legal_import_conflicts_scan() AS r")
  )[0].r;
  assert.equal(secondScan.created, 0, "Ein erneuter Scan legt keine Dubletten an");

  const list = (
    await read("SELECT public.legal_import_conflicts_list($1,$2,$3) AS r", [
      "open",
      50,
      null,
    ])
  )[0].r;
  assert.equal(list.limit_cap, 100);
  assert.ok(list.total >= 3);
  const contradiction = list.items.find((item) => item.kind === "contradiction");
  const duplicate = list.items.find((item) => item.kind === "duplicate");
  const incomplete = list.items.find((item) => item.kind === "incomplete");
  assert.ok(contradiction && duplicate && incomplete);
  assert.equal(contradiction.severity, "error");
  assert.equal(contradiction.events[0].event, "opened");
  assert.equal(contradiction.events[0].to_status, "open");

  // 2. Prüfworkflow --------------------------------------------------------
  const inReview = (
    await read(
      "SELECT public.legal_import_conflict_update($1,$2,$3,$4,$5) AS r",
      [contradiction.id, "in_review", null, alice, contradiction.revision],
    )
  )[0].r;
  assert.equal(inReview.status, "in_review");
  assert.equal(inReview.assigned_to, alice);

  await rejectsWith(
    read("SELECT public.legal_import_conflict_update($1,$2,$3,$4,$5)", [
      contradiction.id,
      "resolved",
      null,
      alice,
      inReview.revision,
    ]),
    "22023",
    "Klärung ohne Begründung",
  );

  await rejectsWith(
    read("SELECT public.legal_import_conflict_update($1,$2,$3,$4,$5)", [
      contradiction.id,
      "resolved",
      "Geprüft.",
      alice,
      contradiction.revision,
    ]),
    "40001",
    "Veraltete Revision",
  );

  const resolved = (
    await read(
      "SELECT public.legal_import_conflict_update($1,$2,$3,$4,$5) AS r",
      [
        contradiction.id,
        "resolved",
        "Fassungen fachlich geprüft und getrennt.",
        alice,
        inReview.revision,
      ],
    )
  )[0].r;
  assert.equal(resolved.status, "resolved");
  assert.ok(resolved.resolved_at);

  const afterResolve = (
    await read("SELECT public.legal_import_conflicts_list($1,$2,$3) AS r", [
      "resolved",
      10,
      null,
    ])
  )[0].r;
  const resolvedItem = afterResolve.items.find((item) => item.id === contradiction.id);
  assert.ok(resolvedItem.resolution_note.includes("getrennt"));
  assert.ok(
    resolvedItem.events.some((event) => event.event === "status_changed"),
    "Statuswechsel bleiben im Verlauf nachvollziehbar",
  );

  const reopened = (
    await read(
      "SELECT public.legal_import_conflict_update($1,$2,$3,$4,$5) AS r",
      [contradiction.id, "open", "Erneut zu prüfen.", null, resolved.revision],
    )
  )[0].r;
  assert.equal(reopened.status, "open");
  assert.equal(reopened.resolved_at, null);

  // Ein geklärter Fall wird beim nächsten Scan nicht wieder geöffnet.
  await read(
    "SELECT public.legal_import_conflict_update($1,$2,$3,$4,$5)",
    [duplicate.id, "dismissed", "Bewusste Zweitquelle.", alice, duplicate.revision],
  );
  await read("SELECT public.legal_import_conflicts_scan()");
  await owner();
  const dismissed = (
    await read("SELECT status FROM public.legal_import_conflicts WHERE id = $1", [
      duplicate.id,
    ])
  )[0];
  assert.equal(dismissed.status, "dismissed");

  await actor(bob);
  await rejectsWith(
    read("SELECT public.legal_import_conflicts_scan()"),
    "42501",
    "Scan ohne Superadmin",
  );
  await rejectsWith(
    read("SELECT public.legal_import_conflicts_list(NULL, 10, NULL)"),
    "42501",
    "Konfliktliste ohne Superadmin",
  );

  // 3. Qualitätsdashboard --------------------------------------------------
  await actor(alice);
  const quality = (
    await read("SELECT public.legal_corpus_quality_dashboard(365) AS r")
  )[0].r;
  assert.equal(quality.counts.acts >= 1, true);
  assert.ok(quality.counts.missing_sources >= 1);
  assert.ok(quality.counts.incomplete_versions >= 1);
  assert.ok(quality.counts.unverified_imports >= 1);
  assert.ok(quality.counts.open_conflicts >= 1);
  assert.ok(
    quality.missing_sources.some((row) => row.version_id === conflicting.id),
    "Fehlende Quelle erscheint in der Arbeitsliste",
  );
  assert.ok(
    quality.incomplete_versions.some((row) => row.version_id === conflicting.id),
  );
  assert.ok(
    quality.unverified_imports.some((row) => row.version_id === conflicting.id),
  );
  assert.ok(Array.isArray(quality.update_needed));

  // 4. Anonyme Normaufrufe mit Deduplizierung und Tagesobergrenze ----------
  // Die Statistik bleibt ohne Konto, Büro, Sitzung und IP. Ein zweiter Aufruf
  // im 30-Sekunden-Fenster darf den Zähler nicht erhöhen; erst nach Ablauf
  // des Fensters zählt der nächste Aufruf wieder.
  await actor(clara);
  const recorded = (
    await read("SELECT public.legal_norm_view_record($1) AS r", [provision.id])
  )[0].r;
  assert.equal(recorded.recorded, true);
  assert.equal(recorded.view_count, 1);

  const throttled = (
    await read("SELECT public.legal_norm_view_record($1) AS r", [provision.id])
  )[0].r;
  assert.equal(throttled.recorded, false, "Fensteraufruf zählt nicht doppelt");
  assert.equal(throttled.reason, "rate_limited");
  assert.equal(throttled.view_count, 1);

  await owner();
  await read(
    `UPDATE public.legal_norm_daily_views
     SET last_counted_at = last_counted_at - interval '31 seconds'
     WHERE provision_id = $1 AND view_date = current_date`,
    [provision.id],
  );
  await actor(clara);
  const afterWindow = (
    await read("SELECT public.legal_norm_view_record($1) AS r", [provision.id])
  )[0].r;
  assert.equal(afterWindow.recorded, true);
  assert.equal(afterWindow.view_count, 2);

  await owner();
  await read(
    `UPDATE public.legal_norm_daily_views
     SET last_counted_at = last_counted_at - interval '31 seconds'
     WHERE provision_id = $1 AND view_date = current_date`,
    [provision.id],
  );
  await actor(clara);
  const third = (
    await read("SELECT public.legal_norm_view_record($1) AS r", [provision.id])
  )[0].r;
  assert.equal(third.recorded, true);
  assert.equal(third.view_count, 3);

  await owner();
  await read(
    `UPDATE public.legal_norm_daily_views
     SET view_count = 500,
         last_counted_at = now() - interval '31 seconds'
     WHERE provision_id = $1 AND view_date = current_date`,
    [provision.id],
  );
  await actor(clara);
  const capped = (
    await read("SELECT public.legal_norm_view_record($1) AS r", [provision.id])
  )[0].r;
  assert.equal(capped.recorded, false, "Tagesobergrenze blockiert weitere Zählung");
  assert.equal(capped.reason, "daily_limit");
  assert.equal(capped.view_count, 500);
  assert.equal(capped.daily_limit, 500);

  // Für die Auswertung bleibt der Zähler bei drei echten Aufrufen, damit die
  // Mindestgruppengröße der Top-Normen weiterhin geprüft wird.
  await owner();
  await read(
    `UPDATE public.legal_norm_daily_views
     SET view_count = 3
     WHERE provision_id = $1 AND view_date = current_date`,
    [provision.id],
  );

  const normViewSelftest = (
    await read("SELECT public.legal_corpus_norm_view_selftest() AS r")
  )[0].r;
  assert.equal(
    normViewSelftest.ok,
    true,
    `Normaufruf-Selbsttest: ${JSON.stringify(normViewSelftest.checks)}`,
  );
  assert.equal(normViewSelftest.mode, "rollback");

  await actor(clara);
  await rejectsWith(
    read("SELECT public.legal_norm_view_record($1)", [
      "99999999-9999-4999-8999-999999999999",
    ]),
    "23503",
    "Unbekannte Norm",
  );

  await rejectsWith(
    read("SELECT public.legal_corpus_admin_usage(30)"),
    "42501",
    "Nutzung ohne Superadmin",
  );

  // 5. Suchanfragen, erfolglose Suchen und Datenschutz --------------------
  // Jeder Aufruf über die echte RPC zählt tagesgenau; die Zählung ist vom
  // persönlichen Lebenszeit-Zähler der Suchhistorie entkoppelt.
  await owner();
  await read("DELETE FROM public.legal_search_history");
  await read("DELETE FROM public.legal_search_daily_stats");

  await actor(clara);
  await read("SELECT public.legal_search_history_record($1,'Mietrecht','suche',4)", [officeA]);
  await read("SELECT public.legal_search_history_record($1,'Mietrecht','suche',4)", [officeA]);
  await read(
    "SELECT public.legal_search_history_record($1,'unauffindbarer begriff','suche',0)",
    [officeA],
  );
  await actor(bob);
  await read("SELECT public.legal_search_history_record($1,'Mietrecht','suche',3)", [officeB]);
  await read(
    "SELECT public.legal_search_history_record($1,'unauffindbarer begriff','suche',0)",
    [officeB],
  );

  // Altbestand außerhalb des 30-Tage-Fensters, in zwei Büros, damit nur der
  // Zeitraumfilter und nicht die Mindestgruppengröße den Ausschluss bewirkt.
  await owner();
  await read(
    `INSERT INTO public.legal_search_daily_stats
       (query_key, query, search_date, result_state, search_count, last_used_at)
     VALUES ('altes thema','Altes Thema', current_date - 60, 'empty', 9, now() - interval '60 days'),
            ('altes thema','Altes Thema', current_date - 60, 'hits', 2, now() - interval '60 days')`,
  );
  await read(
    `INSERT INTO public.legal_search_history
       (tenant_id, user_id, query, query_key, result_count, use_count, last_used_at)
     VALUES ($1,$2,'Altes Thema','altes thema',0,9,now() - interval '60 days'),
            ($3,$4,'Altes Thema','altes thema',0,4,now() - interval '60 days')`,
    [officeA, clara, officeB, bob],
  );

  await actor(alice);
  const usage = (
    await read("SELECT public.legal_corpus_admin_usage(30) AS r")
  )[0].r;
  assert.equal(usage.window_days, 30);
  assert.equal(usage.totals.searches, 5, "30 Tage zählen nur die fünf neuen Aufrufe");
  assert.equal(usage.totals.failed_searches, 2);
  assert.ok(usage.totals.norm_views >= 3);
  assert.ok(
    usage.top_queries.some((row) => row.query === "Mietrecht" && row.uses === 3),
    "Mietrecht zählt die drei Aufrufe im Fenster, nicht den Lebenszeit-Zähler",
  );
  assert.ok(
    usage.failed_queries.some(
      (row) => row.query.toLowerCase() === "unauffindbarer begriff" && row.uses === 2,
    ),
  );
  assert.equal(
    usage.top_queries.some((row) => row.query === "Altes Thema"),
    false,
    "Begriffe außerhalb des Fensters erscheinen nicht",
  );
  assert.equal(
    usage.failed_queries.some((row) => row.query === "Altes Thema"),
    false,
  );
  const serialized = JSON.stringify(usage);
  for (const forbidden of ["tenant_id", "user_id", "created_by", "author_name", "question_title"]) {
    assert.equal(
      serialized.includes(forbidden),
      false,
      `Nutzungsstatistik enthält ${forbidden}`,
    );
  }

  // Das 90-Tage-Fenster bezieht den Altbestand mit seinem Tageszähler ein.
  const longWindow = (
    await read("SELECT public.legal_corpus_admin_usage(90) AS r")
  )[0].r;
  assert.equal(longWindow.window_days, 90);
  assert.equal(longWindow.totals.searches, 16);
  assert.equal(longWindow.totals.failed_searches, 11);
  assert.ok(
    longWindow.failed_queries.some(
      (row) => row.query === "Altes Thema" && row.uses === 9,
    ),
    "Der Altbestand zählt im passenden Zeitraum mit seinem Tageswert",
  );

  // Einzelne Büro-Nennung unterbindet die Mindestgruppengröße.
  await owner();
  await read("DELETE FROM public.legal_search_history");
  await read("DELETE FROM public.legal_search_daily_stats");
  await actor(clara);
  await read("SELECT public.legal_search_history_record($1,'nur ein Büro','suche',0)", [officeA]);
  await actor(alice);
  const narrow = (
    await read("SELECT public.legal_corpus_admin_usage(30) AS r")
  )[0].r;
  assert.equal(narrow.totals.searches, 1);
  assert.equal(narrow.totals.failed_searches, 1);
  assert.equal(
    narrow.top_queries.some((row) => row.query === "nur ein Büro"),
    false,
    "Suchbegriff aus nur einem Büro wird nicht ausgeliefert",
  );
  assert.equal(
    narrow.failed_queries.some((row) => row.query === "nur ein Büro"),
    false,
  );

  console.log("[legal-quality] Alle Prüfungen bestanden.");
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}
