import { afterEach, describe, expect, it, vi } from "vitest";

type FetchInput = Parameters<typeof fetch>[0];
import {
  clearTransitCache,
  dbNavigatorLink,
  fetchTransitJourneys,
  pickBestTransitConnection,
  transitLineType,
} from "./transportRest";

const departure = new Date("2026-12-06T07:30:00+01:00");

const journey = (line: string, extra: {
  departure?: string; arrival?: string; platform?: string; delaySeconds?: number;
  transfers?: number; cancelled?: boolean; product?: string;
} = {}) => ({
  departure: extra.departure ?? "2026-12-06T07:40:00+01:00",
  arrival: extra.arrival ?? "2026-12-06T09:20:00+01:00",
  transfers: extra.transfers ?? 0,
  legs: [{
    departure: extra.departure ?? "2026-12-06T07:40:00+01:00",
    arrival: extra.arrival ?? "2026-12-06T09:20:00+01:00",
    departurePlatform: extra.platform ?? null,
    departureDelay: extra.delaySeconds ?? null,
    cancelled: extra.cancelled ?? false,
    line: { name: line, product: extra.product },
  }],
});

afterEach(() => {
  vi.unstubAllGlobals();
  clearTransitCache();
});

describe("pickBestTransitConnection", () => {
  it("wählt pünktlich vor verspätet, wenige Umstiege vor vielen", () => {
    const best = pickBestTransitConnection({
      journeys: [
        journey("IRE 1", { delaySeconds: 600, transfers: 2, platform: "3" }),
        journey("ICE 12", { delaySeconds: 1200, transfers: 1, platform: "7", product: "nationalExpress" }),
      ],
    }, "Karlsruhe Hbf", "Mannheim Hbf", departure);

    expect(best).toMatchObject({
      line: "IRE 1",
      lineType: "IRE",
      platform: "3",
      transfers: 2,
      delayMinutes: 10,
      status: "+10 Min.",
    });
    expect(best?.navigatorUrl).toContain("bahn.de/buchung/fahrplan/suche");
  });

  it("meldet pünktliche Verbindungen ausdrücklich als Pünktlich", () => {
    const best = pickBestTransitConnection({ journeys: [journey("RE 4", { delaySeconds: 0 })] },
      "Büro", "Landtag", departure);
    expect(best?.status).toBe("Pünktlich");
    expect(best?.minutes).toBe(100);
  });

  it("bevorzugt pünktliche, meldet Ausfälle und verwirft kaputte Antworten", () => {
    expect(pickBestTransitConnection({ journeys: [journey("ICE 12", { cancelled: true })] },
      "Büro", "Landtag", departure)?.status).toBe("Fällt aus");
    expect(pickBestTransitConnection({ journeys: [] }, "Büro", "Landtag", departure)).toBeNull();
    expect(pickBestTransitConnection("kaputt", "Büro", "Landtag", departure)).toBeNull();
  });

  it("leitet den Zugtyp aus Linie und Produkt ab", () => {
    expect(transitLineType("IRE 1")).toBe("IRE");
    expect(transitLineType("S 2")).toBe("S-Bahn");
    expect(transitLineType("X 5", "nationalExpress")).toBe("ICE");
  });
});

describe("fetchTransitJourneys", () => {
  it("fragt transport.rest an und cached dieselbe Verbindung", async () => {
    const fetchMock = vi.fn((_input: FetchInput) => Promise.resolve(new Response(JSON.stringify({
      journeys: [journey("IRE 1", { delaySeconds: 600, platform: "3" })],
    }), { status: 200, headers: { "content-type": "application/json" } })));
    vi.stubGlobal("fetch", fetchMock);

    const first = await fetchTransitJourneys("Karlsruhe Hbf", "Mannheim Hbf", departure);
    const second = await fetchTransitJourneys("Karlsruhe Hbf", "Mannheim Hbf", departure);

    expect(first?.line).toBe("IRE 1");
    expect(second?.status).toBe("+10 Min.");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]?.[0] ?? "")).toContain("v6.db.transport.rest/journeys");
  });

  it("bündelt gleichzeitige Aufrufe zu einer Anfrage", async () => {
    let resolve: (response: Response) => void = () => {};
    const fetchMock = vi.fn(() => new Promise<Response>(done => { resolve = done; }));
    vi.stubGlobal("fetch", fetchMock);

    const calls = Promise.all([
      fetchTransitJourneys("Büro", "Landtag", departure),
      fetchTransitJourneys("Büro", "Landtag", departure),
    ]);
    resolve(new Response(JSON.stringify({ journeys: [journey("RE 4")] }), { status: 200 }));

    await expect(calls).resolves.toEqual([
      expect.objectContaining({ line: "RE 4" }),
      expect.objectContaining({ line: "RE 4" }),
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("fällt bei Netzwerkfehlern still auf null zurück und bremst nicht erneut", async () => {
    const fetchMock = vi.fn(async () => { throw new Error("offline"); });
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchTransitJourneys("Büro", "Landtag", departure)).resolves.toBeNull();
    await expect(fetchTransitJourneys("Büro", "Landtag", departure)).resolves.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("liefert bei HTTP-Fehlern null, ohne zu werfen", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("kaputt", { status: 503 })));
    await expect(fetchTransitJourneys("Büro", "Landtag", departure)).resolves.toBeNull();
  });

  it("erzeugt einen DB-Navigator-Deeplink mit Start, Ziel und Abfahrt", () => {
    const link = dbNavigatorLink("Karlsruhe Hbf", "Mannheim Hbf", departure);
    expect(link).toContain("https://www.bahn.de/buchung/fahrplan/suche#");
    expect(link).toContain("so=Karlsruhe");
    expect(link).toContain("zo=Mannheim");
    expect(link).toContain("hd=2026-12-06T07%3A30%3A00");
  });
});
