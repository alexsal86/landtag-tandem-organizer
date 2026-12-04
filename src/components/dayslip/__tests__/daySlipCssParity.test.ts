import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * jsdom wendet keine Kaskade aus index.css an. Dieser Test liest die Regeln
 * deshalb direkt aus den CSS-Dateien und sichert ab, dass Hover und aktive
 * Zeile die Einrückung von Unterpunkten erhalten, statt sie mit einem festen
 * padding-left zu überschreiben.
 */
const readCss = (relativePath: string) => readFileSync(`${process.cwd()}/src/${relativePath}`, 'utf8');

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const ruleBody = (css: string, selector: string): string => {
  const match = css.match(new RegExp(`(?:^|[\\s,}])${escapeRegExp(selector)}\\s*\\{([^}]*)\\}`, 'm'));
  if (!match) throw new Error(`CSS-Regel für ${selector} fehlt`);
  return match[1];
};

const INDENT_CALC = 'calc(var(--day-slip-indent, 0.375rem) + 1.25rem)';
const HOVER_RULE = '.day-slip-editor-content .day-slip-item[data-hover]';
const ACTIVE_RULE = '.day-slip-item[data-active]';

describe('Tageszettel-CSS: Einrückung bei Hover und aktiver Zeile', () => {
  it.each([
    ['Hover', HOVER_RULE],
    ['aktive Zeile', ACTIVE_RULE],
  ])('%s rückt nur um die Button-Breite ein und erhält --day-slip-indent', (_label, selector) => {
    const body = ruleBody(readCss('index.css'), selector);
    const paddingDeclarations = [...body.matchAll(/padding-left\s*:\s*([^;]+);/g)].map((match) => match[1].trim());

    expect(paddingDeclarations).toEqual([INDENT_CALC]);
    expect(body).not.toMatch(/hover:pl-/);
  });

  it('nutzt in den Einrückungsstufen denselben Wert für --day-slip-indent und padding-left', () => {
    const css = readCss('styles/lexical-editor.css');

    expect(ruleBody(css, '.day-slip-item')).toContain('--day-slip-indent: 0.375rem;');

    for (const level of [1, 2, 3]) {
      const body = ruleBody(css, `.day-slip-item[data-indent="${level}"]`);
      const indent = body.match(/--day-slip-indent\s*:\s*([^;]+);/)?.[1].trim();
      const padding = body.match(/padding-left\s*:\s*([^;]+);/)?.[1].trim();

      expect(indent).toBe(padding);
    }
  });
});
