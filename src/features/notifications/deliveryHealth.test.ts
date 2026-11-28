import { describe, expect, it } from "vitest";
import {
  URGENT_UNCONFIRMED_GRACE_SECONDS, assessDeliveryHealth, formatAge, normalizeDeliveryHealth,
} from "./deliveryHealth";

const now = Date.parse("2026-11-28T12:00:00.000Z");
const ago = (seconds: number) => new Date(now - seconds * 1000).toISOString();

describe("normalizeDeliveryHealth", () => {
  it("liest fehlende Zeilen als leere, nicht als unbekannte Lage", () => {
    expect(normalizeDeliveryHealth(null, now)).toEqual({
      open: 0, processing: 0, failed: 0, oldestOpenAgeSeconds: null,
      urgentUnconfirmed: 0, urgentUnconfirmedAgeSeconds: null,
    });
    expect(assessDeliveryHealth(normalizeDeliveryHealth(null, now)).level).toBe("green");
  });

  it("verwirft negative und nicht numerische Zähler statt sie weiterzureichen", () => {
    const health = normalizeDeliveryHealth({
      open_count: -3, processing_count: null, failed_count: Number.NaN,
      oldest_open_age_seconds: -5, urgent_unconfirmed_count: 2,
    }, now);
    expect(health.open).toBe(0);
    expect(health.processing).toBe(0);
    expect(health.failed).toBe(0);
    expect(health.oldestOpenAgeSeconds).toBeNull();
    expect(health.urgentUnconfirmed).toBe(2);
  });

  it("berechnet das Alter der ältesten kritischen Meldung aus dem Zeitpunkt der Sicht", () => {
    const health = normalizeDeliveryHealth({ urgent_unconfirmed_count: 1, urgent_unconfirmed_since: ago(600) }, now);
    expect(health.urgentUnconfirmedAgeSeconds).toBe(600);
  });
});

describe("assessDeliveryHealth", () => {
  it("ist grün, solange nichts offen, fehlgeschlagen oder unbestätigt ist", () => {
    const assessment = assessDeliveryHealth(normalizeDeliveryHealth({ open_count: 2, oldest_open_age_seconds: 30 }, now));
    expect(assessment.level).toBe("green");
    expect(assessment.warning).toBeNull();
  });

  it("warnt gelb, solange eine kritische Meldung noch innerhalb der Kulanzzeit zugestellt wird", () => {
    const health = normalizeDeliveryHealth({
      urgent_unconfirmed_count: 1, urgent_unconfirmed_since: ago(URGENT_UNCONFIRMED_GRACE_SECONDS - 60),
    }, now);
    const assessment = assessDeliveryHealth(health);
    expect(assessment.level).toBe("yellow");
    expect(assessment.warning).toBe("Eine kritische Meldung wird seit 4 Min. zugestellt");
  });

  it("meldet eine kritische Meldung ohne Bestätigung nach der Kulanzzeit rot", () => {
    const health = normalizeDeliveryHealth({
      urgent_unconfirmed_count: 1, urgent_unconfirmed_since: ago(URGENT_UNCONFIRMED_GRACE_SECONDS + 120),
    }, now);
    const assessment = assessDeliveryHealth(health);
    expect(assessment.level).toBe("red");
    expect(assessment.warning).toBe("Eine kritische Meldung ist seit 7 Min. ohne Bestätigung");
  });

  it("warnt bei unbekanntem Alter einer unbestätigten kritischen Meldung statt zu entwarren", () => {
    const health = normalizeDeliveryHealth({ urgent_unconfirmed_count: 2, urgent_unconfirmed_since: null }, now);
    const assessment = assessDeliveryHealth(health);
    expect(assessment.level).toBe("red");
    expect(assessment.warning).toBe("2 kritische Meldungen sind ohne Bestätigung, das Alter ist unbekannt");
  });

  it("meldet endgültig fehlgeschlagene Zustellungen immer rot", () => {
    const assessment = assessDeliveryHealth(normalizeDeliveryHealth({ failed_count: 1 }, now));
    expect(assessment.level).toBe("red");
    expect(assessment.warning).toBe("1 Zustellung ist endgültig fehlgeschlagen");
  });

  it("stuft eine lange offene Zustellung ohne Fehler als Prüffall ein", () => {
    const assessment = assessDeliveryHealth(normalizeDeliveryHealth({
      open_count: 1, oldest_open_age_seconds: 1_200,
    }, now));
    expect(assessment.level).toBe("yellow");
    expect(assessment.warning).toBe("Älteste offene Zustellung ist 20 Min. alt");
  });

  it("nennt bei mehreren Gründen zuerst den schwersten", () => {
    const assessment = assessDeliveryHealth(normalizeDeliveryHealth({
      failed_count: 2, urgent_unconfirmed_count: 1, urgent_unconfirmed_since: ago(900),
      open_count: 1, oldest_open_age_seconds: 1_800,
    }, now));
    expect(assessment.level).toBe("red");
    expect(assessment.warning).toBe("2 Zustellungen sind endgültig fehlgeschlagen");
    expect(assessment.reasons).toHaveLength(3);
  });
});

describe("formatAge", () => {
  it("formatiert Sekunden, Minuten, Stunden und Tage lesbar", () => {
    expect(formatAge(null)).toBe("unbekannt");
    expect(formatAge(20)).toBe("unter 1 Min.");
    expect(formatAge(600)).toBe("10 Min.");
    expect(formatAge(3 * 3600 + 5 * 60)).toBe("3 Std. 5 Min.");
    expect(formatAge(2 * 86_400)).toBe("2 Tage");
    expect(formatAge(86_400)).toBe("1 Tag");
  });
});
