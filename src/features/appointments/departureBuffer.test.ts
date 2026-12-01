import { describe, expect, it } from "vitest";
import { departureBufferChoices, departureBufferOptions } from "./departureBuffer";

describe("Abfahrtspuffer-Auswahl", () => {
  it("bietet die üblichen Werte ohne Dubletten", () => {
    expect(departureBufferChoices(5)).toEqual([...departureBufferOptions]);
    const choices = departureBufferChoices(10);
    expect(new Set(choices).size).toBe(choices.length);
  });

  it("behält einen gespeicherten Sonderwert sichtbar", () => {
    expect(departureBufferChoices(7)).toEqual([0, 5, 7, 10, 15, 20, 30]);
  });

  it("fällt bei ungültigen Werten auf den Standard zurück", () => {
    expect(departureBufferChoices(999)).toContain(5);
    expect(departureBufferChoices(999)).not.toContain(999);
  });
});
