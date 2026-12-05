/**
 * Worttrennung an Zeilen-, Seiten-, Spalten- und Absatzgrenzen.
 *
 * Das PDF unterscheidet nicht, ob ein Zeilenend-Bindestrich eine Silbentrennung
 * („Verfassungsän-“ + „derung“) oder ein echter Bindestrich einer
 * Zusammensetzung („Anti-“ + „diskriminierung“, „E-“ + „Mail“) ist. Der
 * sichere Teil ist entscheidbar: vor einem großen Wort bleibt der Bindestrich
 * stehen, vor einem kleinen Wort wird er ohne Leerzeichen zusammengeführt.
 *
 * Unklar bleibt der kleine Fall nach einem kurzen oder belegten Präfix: Aus
 * dem PDF ist nicht erkennbar, ob „E-“ + „Mail“ ein echtes „E-Mail“ oder eine
 * Trennung von „EMail“-artigem Wortlaut ist. Solche Fälle werden bewusst
 * nicht automatisch verklebt, sondern mit Prüfhinweis zur manuellen Kontrolle
 * gekennzeichnet. Dieselbe Kennzeichnung erhält ein Bindestrich, der an einer
 * Spalten-, Seiten- oder Absatzgrenze ohne Fortsetzung endet.
 */

export type HyphenationKind = "line_break" | "hyphenation" | "compound_hyphen";

export type HyphenationIssueCode =
  | "hyphenation_short_prefix"
  | "hyphenation_known_prefix"
  | "hyphenation_uppercase_continuation"
  | "hyphenation_space"
  | "hyphenation_missing"
  | "hyphenation_split_word"
  | "hyphenation_dangling";

export type HyphenationDecision = {
  kind: HyphenationKind;
  /** Zusammengeführter Text; bei compound_hyphen bleibt der Bindestrich stehen. */
  text: string;
  ambiguous: boolean;
  issue: HyphenationIssueCode | null;
};

export type HyphenationIssue = {
  code: HyphenationIssueCode;
  matched: string;
  index: number;
};

const TRAILING_HYPHEN = /\p{L}-$/u;
const LOWER_START = /^[a-zäöüß]/;
const UPPER_START = /^[A-ZÄÖÜ]/;

/**
 * Belegte Zusammensetzungen mit echtem Bindestrich. Vor einem kleinen Wort
 * darf der Bindestrich nicht automatisch verschwinden.
 */
const COMPOUND_PREFIXES: ReadonlySet<string> = new Set([
  "anti",
  "pro",
  "contra",
  "ex",
  "non",
  "co",
  "re",
  "de",
  "prä",
  "post",
  "inter",
  "intra",
  "multi",
  "semi",
  "mini",
  "maxi",
  "mikro",
  "makro",
  "bio",
  "öko",
  "geo",
  "sozial",
  "cdu",
  "csu",
  "spd",
  "fdp",
  "grüne",
  "linke",
  "afd",
  "bsw",
  "eu",
  "un",
  "who",
  "oecd",
  "g7",
  "g20",
  "ki",
  "hiv",
  "covid",
  "gmbh",
  "ag",
  "kg",
  "ohg",
  "gbr",
  "abs",
  "art",
  "nr",
  "sog",
  "bspw",
  "inkl",
  "exkl",
  "sog",
]);

const lastWord = (value: string): string => value.trim().split(/\s+/).pop() ?? "";

/** Das Wortstück vor dem Zeilenend-Bindestrich; ohne Bindestrich null. */
export const hyphenPrefix = (value: string): string | null => {
  const word = lastWord(value);
  if (!/-\p{L}*$|-$/u.test(word)) return null;
  return word.replace(/-$/u, "");
};

const normalizedPrefix = (value: string): string =>
  value
    .toLowerCase()
    .replace(/[^a-zäöüß0-9]/g, "");

/** Ein einzelner Buchstabe oder ein belegtes Präfix trägt oft einen echten Bindestrich. */
export const isAmbiguousCompoundPrefix = (prefix: string): HyphenationIssueCode | null => {
  const normalized = normalizedPrefix(prefix);
  if (normalized.length === 0) return null;
  if (normalized.length === 1) return "hyphenation_short_prefix";
  if (COMPOUND_PREFIXES.has(normalized)) return "hyphenation_known_prefix";
  return null;
};

/**
 * Entscheidet eine Fortsetzung zwischen zwei Zeilen.
 *
 * - kein Zeilenend-Bindestrich: gewöhnlicher Umbruch mit Leerzeichen,
 * - Bindestrich und kleines Wort: Silbentrennung ohne Leerzeichen, außer bei
 *   kurzem oder belegtem Präfix — dann bleibt der Bindestrich mit Hinweis,
 * - Bindestrich und großes Wort: echter Bindestrich bleibt ohne Leerzeichen,
 *   wird aber als unklar markiert, weil auch eine falsche Großschreibung
 *   vorliegen kann.
 */
export const decideHyphenation = (previous: string, next: string): HyphenationDecision => {
  const trimmedNext = next.trim();
  if (!trimmedNext) {
    return { kind: "line_break", text: previous, ambiguous: false, issue: null };
  }

  if (!TRAILING_HYPHEN.test(previous)) {
    return {
      kind: "line_break",
      text: `${previous} ${trimmedNext}`.replace(/\s+/g, " "),
      ambiguous: false,
      issue: null,
    };
  }

  const prefix = hyphenPrefix(previous) ?? "";
  const joined = `${previous.slice(0, -1)}${trimmedNext}`;
  const compound: HyphenationDecision = {
    kind: "compound_hyphen",
    text: `${previous}${trimmedNext}`,
    ambiguous: false,
    issue: null,
  };

  // Ein einzelner Buchstabe oder ein belegtes Präfix trägt oft einen echten
  // Bindestrich (E-Mail, Anti-diskriminierung) — unabhängig von der
  // Groß-/Kleinschreibung der Fortsetzung.
  const prefixIssue = isAmbiguousCompoundPrefix(prefix);
  if (prefixIssue) {
    return { ...compound, ambiguous: true, issue: prefixIssue };
  }

  if (LOWER_START.test(trimmedNext)) {
    return { kind: "hyphenation", text: joined, ambiguous: false, issue: null };
  }

  return UPPER_START.test(trimmedNext)
    ? { ...compound, ambiguous: true, issue: "hyphenation_uppercase_continuation" }
    : compound;
};

/** Grenze ohne Fortsetzung: ein offener Bindestrich bleibt unklar. */
export const boundaryHyphenIssue = (value: string): HyphenationIssueCode | null =>
  TRAILING_HYPHEN.test(value) ? "hyphenation_dangling" : null;

const SPLIT_SUFFIXES =
  /(derung|keit|heit|ung|schaft|lich|isch|tion|sion|ierung|weise|barkeit|fähigkeit|mäßig|lichen|licher|isches|ischen|jahre|jährig)/;

/**
 * Sucht bereits im Text sichtbare Trennfehler: Bindestrich plus Leerzeichen,
 * fehlender Bindestrich zwischen klein/groß, getrenntes Wort vor einem
 * typischen Wortende und einen offenen Bindestrich am Textende.
 *
 * Die Suche ist bewusst eine Prüfliste, keine automatische Korrektur. Treffer
 * werden zur manuellen Kontrolle gekennzeichnet.
 */
export const findHyphenationIssues = (text: string): HyphenationIssue[] => {
  if (!text) return [];
  const issues: HyphenationIssue[] = [];
  const add = (code: HyphenationIssueCode, matched: string, index: number): void => {
    issues.push({ code, matched, index });
  };

  const spaced = /\p{L}+-[ \t]+\p{L}[\p{L}-]*/gu;
  for (const match of text.matchAll(spaced)) {
    add("hyphenation_space", match[0], match.index ?? 0);
  }

  const missing = /\p{Ll}\p{Lu}\p{Ll}\p{L}*/gu;
  for (const match of text.matchAll(missing)) {
    if (match[0].length >= 6) add("hyphenation_missing", match[0], match.index ?? 0);
  }

  const split = /\p{L}{5,}\s+((?:derung|keit|heit|ung|schaft|lich|isch|tion|sion|ierung|weise|barkeit|fähigkeit|mäßig|lichen|licher|isches|ischen|jahre|jährig))\b/giu;
  for (const match of text.matchAll(split)) {
    const suffix = match[1] ?? "";
    if (suffix && SPLIT_SUFFIXES.test(suffix)) add("hyphenation_split_word", match[0], match.index ?? 0);
  }

  const trimmed = text.trimEnd();
  if (TRAILING_HYPHEN.test(trimmed)) {
    add("hyphenation_dangling", trimmed.split(/\s+/).pop() ?? "", trimmed.length - 1);
  }

  return issues;
};
