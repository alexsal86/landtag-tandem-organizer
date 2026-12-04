// PGlite-Prüfung für Markierungen, private Notizen, Notizhistorie,
// Erwähnungen und Aufgabenbezüge im Gesetzesbereich.
import assert from "node:assert/strict";
import {
  read,
  owner,
  actor,
  rejectsWith,
  alice,
  clara,
  officeA,
  officeB,
} from "./legal-base-db-harness.mjs";

const act = async (title, shortTitle) => {
  await owner();
  const rows = await read(
    "SELECT * FROM private.legal_selftest_create_act($1,$2,$3,$4)",
    [officeA, title, shortTitle, "land"],
  );
  return rows[0];
};

try {
  const created = await act("Schulgesetz Notizen", "SchG");
  const actId = created.id ?? created.act_id;
  const provision = (
    await read(
      "SELECT id FROM public.legal_provisions WHERE act_id = $1 AND canonical_key = 'selftest.paragraph-1'",
      [actId],
    )
  )[0];
  const version = (
    await read(
      "SELECT id, version_label FROM public.legal_act_versions WHERE act_id = $1 AND is_published",
      [actId],
    )
  )[0];
  assert.ok(actId && provision?.id && version?.id);

  await actor(clara);

  // 1. Persönliche Markierungen ------------------------------------------
  const first = (
    await read(
      "SELECT public.law_text_highlight_save($1,$2,$3,$4,$5,NULL,NULL,NULL) AS r",
      [officeA, actId, provision.id, version.id, "Selbsttestnorm"],
    )
  )[0].r;
  assert.ok(first.id);

  const again = (
    await read(
      "SELECT public.law_text_highlight_save($1,$2,$3,$4,$5,NULL,NULL,NULL) AS r",
      [officeA, actId, provision.id, version.id, "Selbsttestnorm"],
    )
  )[0].r;
  assert.equal(again.id, first.id, "Dieselbe Markierung wird nicht doppelt angelegt");

  const second = (
    await read(
      "SELECT public.law_text_highlight_save($1,$2,$3,$4,$5,$6,NULL,NULL) AS r",
      [officeA, actId, provision.id, version.id, "Selbsttestnorm", "(2)"],
    )
  )[0].r;
  assert.ok(second.id && second.id !== first.id);

  const list = (
    await read("SELECT public.law_text_highlights_list($1,$2,$3,$4) AS r", [
      officeA,
      actId,
      provision.id,
      version.id,
    ])
  )[0].r;
  assert.equal(list.total, 2);
  assert.equal(list.items[0].version_id, version.id);
  assert.equal(list.items[0].is_other_version, false);

  await actor(alice);
  const aliceList = (
    await read("SELECT public.law_text_highlights_list($1,$2,$3,$4) AS r", [
      officeA,
      actId,
      provision.id,
      version.id,
    ])
  )[0].r;
  assert.equal(aliceList.total, 0, "Fremde Markierungen bleiben unsichtbar");

  await actor(clara);
  await rejectsWith(
    read(
      "SELECT public.law_text_highlight_save($1,$2,$3,$4,$5,NULL,NULL,NULL)",
      [officeB, actId, provision.id, version.id, "Fremd"],
    ),
    "42501",
    "Markieren in einem fremden Büro",
  );

  // Übernahme nur bei vorhandenem Wortlaut
  const carried = (
    await read("SELECT public.law_text_highlight_carry($1,$2,$3) AS r", [
      officeA,
      first.id,
      version.id,
    ])
  )[0].r;
  assert.equal(carried.version_id, version.id);

  const missing = (
    await read(
      "SELECT public.law_text_highlight_save($1,$2,$3,$4,$5,NULL,NULL,NULL) AS r",
      [officeA, actId, provision.id, version.id, "Dieser Wortlaut fehlt"],
    )
  )[0].r;
  await rejectsWith(
    read("SELECT public.law_text_highlight_carry($1,$2,$3)", [
      officeA,
      missing.id,
      version.id,
    ]),
    "22023",
    "Übernahme ohne Wortlaut",
  );

  // 2. Private Notizen ---------------------------------------------------
  const note = (
    await read(
      "SELECT public.law_private_note_save($1,$2,$3,$4,$5,$6,$7,NULL,NULL) AS r",
      [
        officeA,
        actId,
        provision.id,
        "Private Überlegung.",
        version.id,
        "(2)",
        first.id,
      ],
    )
  )[0].r;
  assert.equal(note.revision, 1);

  const noteList = (
    await read("SELECT public.law_private_notes_list($1,$2,$3,$4) AS r", [
      officeA,
      actId,
      provision.id,
      version.id,
    ])
  )[0].r;
  assert.equal(noteList.total, 1);
  assert.equal(noteList.items[0].paragraph_label, "(2)");
  assert.equal(noteList.items[0].highlight_id, first.id);

  await actor(alice);
  const aliceNotes = (
    await read("SELECT public.law_private_notes_list($1,$2,$3,$4) AS r", [
      officeA,
      actId,
      provision.id,
      version.id,
    ])
  )[0].r;
  assert.equal(aliceNotes.total, 0, "Private Notizen bleiben personengebunden");

  await actor(clara);
  const updated = (
    await read(
      "SELECT public.law_private_note_save($1,$2,$3,$4,$5,$6,$7,$8,$9) AS r",
      [
        officeA,
        actId,
        provision.id,
        "Private Überlegung, ergänzt.",
        version.id,
        "(2)",
        first.id,
        note.id,
        1,
      ],
    )
  )[0].r;
  assert.equal(updated.revision, 2);
  await rejectsWith(
    read("SELECT public.law_private_note_save($1,$2,$3,$4,$5,$6,$7,$8,$9)", [
      officeA,
      actId,
      provision.id,
      "Veraltete Änderung.",
      version.id,
      "(2)",
      first.id,
      note.id,
      1,
    ]),
    "40001",
    "Veraltete Revision",
  );
  assert.equal(
    (
      await read("SELECT public.law_private_note_delete($1,$2) AS r", [
        officeA,
        note.id,
      ])
    )[0].r,
    true,
  );

  // 3. Gemeinsame Notiz: Absatz, Historie, Erwähnung ---------------------
  const mention = `Wichtig für @[Alice Beispiel](${alice}) zum Absatz.`;
  const shared = (
    await read(
      "SELECT public.law_provision_note_save($1,$2,$3,$4,NULL,$5,NULL,NULL,$6) AS r",
      [officeA, actId, provision.id, version.id, mention, "(2)"],
    )
  )[0].r;
  assert.ok(shared.id);
  assert.equal(shared.paragraph_label, "(2)");

  const history = async () =>
    (
      await read("SELECT public.law_provision_note_history_list($1,$2,$3) AS r", [
        officeA,
        shared.id,
        20,
      ])
    )[0].r.items;
  let entries = await history();
  assert.equal(entries.length, 1);
  assert.equal(entries[0].event, "created");
  assert.equal(entries[0].paragraph_label, "(2)");

  const mentionRows = await read(
    "SELECT mentioned_user_id FROM public.law_provision_note_mentions WHERE note_id = $1",
    [shared.id],
  );
  assert.deepEqual(
    mentionRows.map((row) => row.mentioned_user_id),
    [alice],
    "Erwähnung wird aus dem Notiztext abgeleitet",
  );
  await owner();
  const notifications = await read(
    "SELECT user_id, notification_type_id FROM public.notifications WHERE data->>'note_id' = $1",
    [shared.id],
  );
  assert.equal(notifications.length, 1);
  assert.equal(notifications[0].user_id, alice);
  const notificationType = await read(
    "SELECT name FROM public.notification_types WHERE id = $1",
    [notifications[0].notification_type_id],
  );
  assert.equal(notificationType[0].name, "law_note_mention");

  await actor(clara);
  await read(
    "SELECT public.law_provision_note_save($1,$2,$3,$4,NULL,$5,$6,$7,$8)",
    [
      officeA,
      actId,
      provision.id,
      version.id,
      `${mention} Ergänzt.`,
      shared.id,
      1,
      "(2)",
    ],
  );
  entries = await history();
  assert.equal(entries.length, 2);
  assert.equal(entries[0].event, "updated");

  await owner();
  await read("DELETE FROM public.law_provision_notes WHERE id = $1", [shared.id]);
  await actor(clara);
  entries = await history();
  assert.equal(entries.length, 3);
  assert.equal(entries[0].event, "deleted");
  assert.ok(entries[0].body.includes("Wichtig für"));
  assert.equal(
    (
      await read(
        "SELECT count(*)::int AS n FROM public.law_provision_note_mentions WHERE note_id = $1",
        [shared.id],
      )
    )[0].n,
    0,
    "Erwähnungen der gelöschten Notiz werden entfernt",
  );

  // 4. Aufgabenbezüge ----------------------------------------------------
  await owner();
  const task = (
    await read(
      "INSERT INTO public.tasks (tenant_id, user_id, title) VALUES ($1,$2,$3) RETURNING id",
      [officeA, clara, "Normaufgabe aus Markierung"],
    )
  )[0];
  const foreignTask = (
    await read(
      "INSERT INTO public.tasks (tenant_id, user_id, title) VALUES ($1,$2,$3) RETURNING id",
      [officeA, alice, "Fremde Aufgabe"],
    )
  )[0];

  await actor(clara);
  const link = (
    await read("SELECT public.law_task_link_create($1,$2,$3,$4,$5,$6) AS r", [
      officeA,
      task.id,
      actId,
      provision.id,
      version.id,
      "(2)",
    ])
  )[0].r;
  assert.equal(link.task_id, task.id);

  const tasks = (
    await read("SELECT public.law_provision_tasks_list($1,$2,$3,20) AS r", [
      officeA,
      actId,
      provision.id,
    ])
  )[0].r;
  assert.equal(tasks.total, 1);
  assert.equal(tasks.items[0].title, "Normaufgabe aus Markierung");
  assert.equal(tasks.items[0].paragraph_label, "(2)");

  await rejectsWith(
    read("SELECT public.law_task_link_create($1,$2,$3,$4,$5,$6)", [
      officeA,
      foreignTask.id,
      actId,
      provision.id,
      version.id,
      null,
    ]),
    "42501",
    "Fremde Aufgabe verknüpfen",
  );

  await owner();
  await read("UPDATE public.tasks SET status = 'completed' WHERE id = $1", [task.id]);
  const doneTasks = (
    await read("SELECT public.law_provision_tasks_list($1,$2,$3,20) AS r", [
      officeA,
      actId,
      provision.id,
    ])
  )[0].r;
  assert.equal(doneTasks.items[0].is_done, true);

  console.log("[law-annotations] Alle Prüfungen bestanden.");
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}
