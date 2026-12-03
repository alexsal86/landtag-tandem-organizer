import { describe, expect, it } from "vitest";
import { mergeDaySlips, mergeDaySlipsWithBase } from "../daySlipMerge";
import { extractLinesFromHtml, toParagraphHtml, type DaySlipDayData } from "../dayslipTypes";

const day = (html: string, extra: Partial<DaySlipDayData> = {}): DaySlipDayData => ({
  html,
  plainText: extractLinesFromHtml(html).map(line => line.text).join("\n"),
  ...extra,
});

const lines = (data: DaySlipDayData) => extractLinesFromHtml(data.html);

describe("Tageszettel-Zusammenführung", () => {
  it("behält Zeilen beider Geräte und ordnet lokale Zeilen an ihrer Position ein", () => {
    const local = day(toParagraphHtml({ id: "a", text: "A" }) + toParagraphHtml({ id: "c", text: "C" }));
    const remote = day(toParagraphHtml({ id: "a", text: "A" }) + toParagraphHtml({ id: "b", text: "B" }));

    const { day: merged, stats } = mergeDaySlips(local, remote);

    expect(lines(merged).map(line => line.id)).toEqual(["a", "c", "b"]);
    expect(lines(merged).map(line => line.text)).toEqual(["A", "C", "B"]);
    expect(stats).toEqual({ added: 1, conflicts: 0 });
  });

  it("verliert bei derselben Zeile keine der beiden Fassungen", () => {
    const local = day(toParagraphHtml({ id: "x", text: "Fassung Büro" }));
    const remote = day(toParagraphHtml({ id: "x", text: "Fassung unterwegs" }));

    const { day: merged, stats } = mergeDaySlips(local, remote);

    expect(lines(merged).map(line => line.text)).toEqual(["Fassung Büro", "Fassung unterwegs"]);
    // Die lokale Fassung bleibt an der Zeile, die fremde steht als Kopie daneben.
    expect(lines(merged)[0].id).toBe("x");
    const copy = new DOMParser().parseFromString(merged.html, "text/html").querySelector('p[data-merge-copy="1"]');
    expect(copy?.textContent).toBe("Fassung unterwegs");
    expect(stats.conflicts).toBe(1);
  });

  it("führt Haken, Links und Metadaten beider Stände zusammen", () => {
    const local = day(toParagraphHtml({ id: "a", text: "A" }) + toParagraphHtml({ id: "c", text: "C" }), {
      nodes: "{\"local\":true}",
      struckLineIds: ["c"],
      sources: { c: { type: "note", id: "n1" } },
      dayMood: 3,
      recurringInjected: true,
    });
    const remote = day(toParagraphHtml({ id: "a", text: "A" }) + toParagraphHtml({ id: "b", text: "B" }), {
      struckLineIds: ["a"],
      sources: { a: { type: "task", id: "t1" } },
      resolved: [{ lineId: "b", text: "B", target: "task" }],
      dayMood: 5,
      dayTemplateInjected: true,
    });

    const { day: merged } = mergeDaySlips(local, remote);

    expect(new Set(merged.struckLineIds)).toEqual(new Set(["a", "c"]));
    expect(merged.sources).toEqual({ a: { type: "task", id: "t1" }, c: { type: "note", id: "n1" } });
    expect(merged.resolved?.map(item => item.lineId)).toEqual(["b"]);
    expect(merged.dayMood).toBe(3);
    expect(merged.recurringInjected).toBe(true);
    expect(merged.dayTemplateInjected).toBe(true);
    // Der Editor baut seinen Zustand aus dem vereinigten HTML neu auf.
    expect(merged.nodes).toBeUndefined();
  });

  it("behält die dauerhafte Antwort auf „Noch aktuell?“ beim Zusammenführen", () => {
    const html = toParagraphHtml({ id: "a", text: "A" });
    const base = day(html);
    const local = day(html, { agePromptAnsweredAt: "2026-12-03T10:00:00.000Z" });
    const remote = day(html);

    expect(mergeDaySlipsWithBase(base, local, remote).day.agePromptAnsweredAt).toBe("2026-12-03T10:00:00.000Z");
    // Auch wenn die Antwort nur vom anderen Gerät kommt.
    expect(mergeDaySlipsWithBase(base, remote, local).day.agePromptAnsweredAt).toBe("2026-12-03T10:00:00.000Z");
  });

  it("lässt eine ausdrücklich zurückgenommene Antwort nicht aus dem anderen Stand wieder aufleben", () => {
    const html = toParagraphHtml({ id: "a", text: "A" });
    const base = day(html, { agePromptAnsweredAt: "2026-12-03T10:00:00.000Z" });
    const undone = day(html);
    const remote = day(html, { agePromptAnsweredAt: "2026-12-03T10:00:00.000Z" });

    expect(mergeDaySlipsWithBase(base, undone, remote).day.agePromptAnsweredAt).toBeUndefined();
  });

  it("übernimmt einen lokal gesetzten Haken, auch wenn das andere Gerät die Zeile unverändert schrieb", () => {
    const local = day(`<p data-line-id="a" data-done="true">A</p>`);
    const remote = day(toParagraphHtml({ id: "a", text: "A" }));

    const { day: merged } = mergeDaySlips(local, remote);

    const node = new DOMParser().parseFromString(merged.html, "text/html").querySelector('p[data-line-id="a"]');
    expect(node?.getAttribute("data-done")).toBe("true");
  });

  it("übernimmt bei bekannter Grundlage die fremde Fassung einer lokal unveränderten Zeile, ohne eine veraltete Kopie zu behalten", () => {
    const base = day(toParagraphHtml({ id: "a", text: "A" }) + toParagraphHtml({ id: "b", text: "B" }));
    // Lokal wurde nur eine Zeile ergänzt; "a" ist unverändert und darf nicht als
    // veralteter Stand gegen die Serverfassung geschrieben werden.
    const local = day(toParagraphHtml({ id: "a", text: "A" }) + toParagraphHtml({ id: "b", text: "B" }) + toParagraphHtml({ id: "c", text: "C" }));
    const remote = day(toParagraphHtml({ id: "a", text: "A neu" }) + toParagraphHtml({ id: "b", text: "B" }));

    const { day: merged, stats } = mergeDaySlipsWithBase(base, local, remote);

    expect(lines(merged).map(line => line.text)).toEqual(["A neu", "B", "C"]);
    expect(stats.conflicts).toBe(0);
  });

  it("behält bei beidseitiger Änderung derselben Zeile beide Fassungen und respektiert lokale Löschungen", () => {
    const base = day(toParagraphHtml({ id: "a", text: "A" }) + toParagraphHtml({ id: "delete-me", text: "weg" }));
    const local = day(toParagraphHtml({ id: "a", text: "A vom Büro" }));
    const remote = day(toParagraphHtml({ id: "a", text: "A unterwegs" }) + toParagraphHtml({ id: "delete-me", text: "weg" }));

    const { day: merged, stats } = mergeDaySlipsWithBase(base, local, remote);

    expect(lines(merged).map(line => line.text)).toEqual(["A vom Büro", "A unterwegs"]);
    expect(stats.conflicts).toBe(1);
  });

  it("löscht eine Zeile nur, wenn die andere Seite sie nicht verändert hat", () => {
    const base = day(toParagraphHtml({ id: "a", text: "A" }) + toParagraphHtml({ id: "b", text: "B" }));

    // Lokal gelöscht, Server unverändert: die Löschung gilt.
    const locallyDeleted = mergeDaySlipsWithBase(
      base,
      day(toParagraphHtml({ id: "a", text: "A" })),
      base,
    );
    expect(lines(locallyDeleted.day).map(line => line.id)).toEqual(["a"]);

    // Server gelöscht, lokal verändert: die lokale Bearbeitung bleibt erhalten.
    const remoteDeleted = mergeDaySlipsWithBase(
      base,
      day(toParagraphHtml({ id: "a", text: "A" }) + toParagraphHtml({ id: "b", text: "B lokal" })),
      day(toParagraphHtml({ id: "a", text: "A" })),
    );
    expect(lines(remoteDeleted.day).map(line => line.text)).toEqual(["A", "B lokal"]);

    // Lokal gelöscht, Server verändert: die veraltete lokale Löschung holt die alte
    // Zeile nicht zurück, aber die fremde Bearbeitung bleibt erhalten.
    const remoteChanged = mergeDaySlipsWithBase(
      base,
      day(toParagraphHtml({ id: "a", text: "A" })),
      day(toParagraphHtml({ id: "a", text: "A" }) + toParagraphHtml({ id: "b", text: "B remote" })),
    );
    expect(lines(remoteChanged.day).map(line => line.text)).toEqual(["A", "B remote"]);
  });

  it("übernimmt Formatierungsänderungen und bewahrt bei beidseitiger Formatierung beide Fassungen", () => {
    const plain = day('<p data-line-id="a">A</p>');
    const bold = day('<p data-line-id="a"><strong>A</strong></p>');
    const italic = day('<p data-line-id="a"><em>A</em></p>');

    // Nur eine Seite formatiert: diese Formatierung gilt, obwohl der Text gleich bleibt.
    const formatted = mergeDaySlipsWithBase(plain, bold, plain).day;
    expect(formatted.html).toContain("<strong>A</strong>");

    // Beide formatieren unterschiedlich: keine Fassung geht verloren.
    const both = mergeDaySlipsWithBase(plain, bold, italic);
    const nodes = Array.from(new DOMParser().parseFromString(both.day.html, "text/html").querySelectorAll("p"));
    expect(nodes).toHaveLength(2);
    expect(nodes[0].innerHTML).toContain("<strong>A</strong>");
    expect(nodes[1].getAttribute("data-merge-copy")).toBe("1");
    expect(nodes[1].innerHTML).toContain("<em>A</em>");
    expect(both.stats.conflicts).toBe(1);
  });

  it("übernimmt Reihenfolgeänderungen der einen Seite und verliert bei widersprüchlichen Bewegungen keine Zeile", () => {
    const base = day(toParagraphHtml({ id: "a", text: "A" }) + toParagraphHtml({ id: "b", text: "B" }));
    const moved = day(toParagraphHtml({ id: "b", text: "B" }) + toParagraphHtml({ id: "a", text: "A" }));

    expect(lines(mergeDaySlipsWithBase(base, base, moved).day).map(line => line.id)).toEqual(["b", "a"]);
    expect(lines(mergeDaySlipsWithBase(base, moved, base).day).map(line => line.id)).toEqual(["b", "a"]);

    const three = day(
      toParagraphHtml({ id: "a", text: "A" })
        + toParagraphHtml({ id: "b", text: "B" })
        + toParagraphHtml({ id: "c", text: "C" }),
    );
    const localOrder = day(
      toParagraphHtml({ id: "b", text: "B" })
        + toParagraphHtml({ id: "c", text: "C" })
        + toParagraphHtml({ id: "a", text: "A" }),
    );
    const remoteOrder = day(
      toParagraphHtml({ id: "c", text: "C" })
        + toParagraphHtml({ id: "a", text: "A" })
        + toParagraphHtml({ id: "b", text: "B" }),
    );
    const disputed = lines(mergeDaySlipsWithBase(three, localOrder, remoteOrder).day).map(line => line.id);
    expect(new Set(disputed)).toEqual(new Set(["a", "b", "c"]));
    expect(disputed).toHaveLength(3);
  });

  it("behält Einfügungen beider Seiten an ihrer jeweiligen Position", () => {
    const base = day(toParagraphHtml({ id: "a", text: "A" }));
    const local = day(
      toParagraphHtml({ id: "a", text: "A" }) + toParagraphHtml({ id: "c", text: "C" }),
    );
    const remote = day(
      toParagraphHtml({ id: "d", text: "D" }) + toParagraphHtml({ id: "a", text: "A" }),
    );

    const merged = mergeDaySlipsWithBase(base, local, remote).day;
    expect(lines(merged).map(line => line.id)).toEqual(["d", "a", "c"]);
  });

  it("führt Wiedereröffnung, Erledigt-Zustand und automatische Haken dreiseitig", () => {
    const base = day(toParagraphHtml({ id: "a", text: "A" }), {
      struckLineIds: ["a"],
      linkSyncedDone: ["a"],
      completedAt: "2026-12-01T18:00:00.000Z",
      lineTimestamps: { a: { addedAt: "2026-12-01T08:00:00.000Z", checkedAt: "2026-12-01T18:00:00.000Z" } },
    });
    const reopened = day(toParagraphHtml({ id: "a", text: "A" }));

    // Lokal wieder geöffnet, Server unverändert: die Wiedereröffnung gilt.
    const localReopen = mergeDaySlipsWithBase(base, reopened, base).day;
    expect(localReopen.struckLineIds).toEqual([]);
    expect(localReopen.linkSyncedDone).toBeUndefined();
    expect(localReopen.completedAt).toBeUndefined();
    expect(localReopen.lineTimestamps?.a).toEqual({ addedAt: "2026-12-01T08:00:00.000Z" });
    expect(localReopen.html).not.toContain("data-done");

    // Lokal unverändert, Server wieder geöffnet: ebenfalls keine Wiederherstellung.
    const remoteReopen = mergeDaySlipsWithBase(base, base, reopened).day;
    expect(remoteReopen.struckLineIds).toEqual([]);
    expect(remoteReopen.completedAt).toBeUndefined();

    // Ausgangsstand offen, Server hakt ab: das Häkchen bleibt.
    const open = day(toParagraphHtml({ id: "a", text: "A" }));
    const checked = day(toParagraphHtml({ id: "a", text: "A" }), {
      struckLineIds: ["a"],
      lineTimestamps: { a: { addedAt: "2026-12-01T08:00:00.000Z", checkedAt: "2026-12-01T19:00:00.000Z" } },
    });
    const remoteCheck = mergeDaySlipsWithBase(open, open, checked).day;
    expect(remoteCheck.struckLineIds).toEqual(["a"]);
    expect(remoteCheck.lineTimestamps?.a?.checkedAt).toBe("2026-12-01T19:00:00.000Z");
  });

  it("führt Stimmung, Abschluss, Flags, Quellen, Auflösungen und Zuordnungen ohne Wiederherstellung", () => {
    const base = day(toParagraphHtml({ id: "a", text: "A" }), {
      dayMood: 3,
      completedAt: "2026-12-01T18:00:00.000Z",
      dayTemplateInjected: true,
      sources: { a: { type: "task", id: "t1" } },
      resolved: [{ lineId: "a", text: "A", target: "task", persisted: true }],
      carriedTo: { a: "2026-12-02" },
      deadlineLineMap: { a: "2026-12-03" },
    });
    const local = day(toParagraphHtml({ id: "a", text: "A" }), {
      dayMood: 4,
      completedAt: "2026-12-01T17:00:00.000Z",
      dayTemplateInjected: true,
      sources: { a: { type: "note", id: "n-local" } },
      resolved: [{ lineId: "a", text: "A", target: "note", persisted: true }],
      carriedTo: { a: "2026-12-03" },
      deadlineLineMap: { a: "2026-12-06" },
    });
    const remote = day(toParagraphHtml({ id: "a", text: "A" }), {
      dayMood: 5,
      completedAt: "2026-12-01T19:00:00.000Z",
      sources: { a: { type: "note", id: "n1" } },
      resolved: [{ lineId: "a", text: "A", target: "note", persisted: true }],
      carriedTo: { a: "2026-12-04" },
      deadlineLineMap: { a: "2026-12-05" },
    });

    const merged = mergeDaySlipsWithBase(base, local, remote).day;
    // Lokal geänderte Werte gewinnen; lokal unveränderte übernehmen den Serverstand.
    expect(merged.dayMood).toBe(4);
    expect(merged.completedAt).toBe("2026-12-01T17:00:00.000Z");
    expect(merged.sources?.a).toEqual({ type: "note", id: "n-local" });
    expect(merged.resolved?.[0]).toMatchObject({ target: "note", persisted: true });
    expect(merged.carriedTo).toEqual({ a: "2026-12-03" });
    expect(merged.deadlineLineMap).toEqual({ a: "2026-12-06" });

    // Der Server hat die Vorlagenentscheidung nicht mehr: lokal unverändert heißt
    // gelöscht, nicht "einmal gesetzt bleibt für immer".
    expect(merged.dayTemplateInjected).toBeUndefined();

    // Eine gelöschte Zeile nimmt ihre Metadaten mit und wird nicht wiederhergestellt.
    const deletedBase = day(
      toParagraphHtml({ id: "a", text: "A" }) + toParagraphHtml({ id: "b", text: "B" }),
      { sources: { b: { type: "task", id: "t2" } }, resolved: [{ lineId: "b", text: "B", target: "task" }] },
    );
    const deleted = mergeDaySlipsWithBase(
      deletedBase,
      day(toParagraphHtml({ id: "a", text: "A" })),
      deletedBase,
    ).day;
    expect(deleted.html).not.toContain("B");
    expect(deleted.sources).toBeUndefined();
    expect(deleted.resolved).toBeUndefined();
  });

  it("ist wiederholbar: erneutes Zusammenführen erzeugt keine Dubletten", () => {
    const local = day(toParagraphHtml({ id: "a", text: "A" }) + toParagraphHtml({ id: "c", text: "C" }));
    const remote = day(toParagraphHtml({ id: "a", text: "A" }) + toParagraphHtml({ id: "b", text: "B" }));

    const first = mergeDaySlips(local, remote);
    const second = mergeDaySlips(first.day, remote);

    expect(second.day.html).toBe(first.day.html);
    expect(second.stats.conflicts).toBe(0);
    expect(lines(second.day).map(line => line.id)).toEqual(["a", "c", "b"]);
  });
});
