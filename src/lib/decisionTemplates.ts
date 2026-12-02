export interface ResponseOption {
  key: string;
  label: string;
  color: string;
  icon?: string;
  /** Beschlusswert: Zustimmung, Ablehnung oder neutral. Fehlt er, leitet die
   * Auswertung ihn aus dem Schlüssel ab. */
  outcome?: "accept" | "reject" | "neutral";
  requires_comment?: boolean;
  description?: string;
  recommended?: boolean;
  recommendation_reason?: string;
}

export interface DecisionTemplate {
  id: string;
  name: string;
  description: string;
  options: ResponseOption[];
}

export const DECISION_TEMPLATES: Record<string, DecisionTemplate> = {
  yesNoQuestion: {
    id: "yesNoQuestion",
    name: "Ja / Nein / Rückfrage",
    description: "Standard-Abstimmung mit Rückfrage-Option",
    options: [
      { key: "yes", label: "Ja", color: "green", icon: "check", outcome: "accept" },
      { key: "no", label: "Nein", color: "red", icon: "x", outcome: "reject" },
      { key: "question", label: "Rückfrage", color: "orange", icon: "message-circle", requires_comment: true, outcome: "neutral" }
    ]
  },
  yesNo: {
    id: "yesNo",
    name: "Ja / Nein",
    description: "Einfache Ja/Nein-Abstimmung",
    options: [
      { key: "yes", label: "Ja", color: "green", icon: "check", outcome: "accept" },
      { key: "no", label: "Nein", color: "red", icon: "x", outcome: "reject" }
    ]
  },
  rating5: {
    id: "rating5",
    name: "Bewertung 1-5",
    description: "Skala von 1 (schlecht) bis 5 (sehr gut)",
    options: [
      { key: "1", label: "1", color: "red", description: "Schlecht / Nicht geeignet" },
      { key: "2", label: "2", color: "orange", description: "Unterdurchschnittlich / Eher nicht" },
      { key: "3", label: "3", color: "yellow", description: "Neutral / Akzeptabel" },
      { key: "4", label: "4", color: "lime", description: "Gut / Geeignet" },
      { key: "5", label: "5", color: "green", description: "Sehr gut / Vollste Zustimmung" }
    ]
  },
  optionABC: {
    id: "optionABC",
    name: "Option A / B / C",
    description: "Drei alternative Vorschläge",
    options: [
      { key: "a", label: "Option A", color: "blue", description: "Erste Alternative" },
      { key: "b", label: "Option B", color: "purple", description: "Zweite Alternative" },
      { key: "c", label: "Option C", color: "gray", description: "Dritte Alternative" }
    ]
  },
  kenntnisnahme: {
    id: "kenntnisnahme",
    name: "Zur Kenntnisnahme",
    description: "Information teilen – Teilnehmer bestätigen den Erhalt",
    options: [
      { key: "acknowledged", label: "Zur Kenntnis genommen", color: "green", icon: "check", outcome: "accept" }
    ]
  },
  freetext: {
    id: "freetext",
    name: "Nur Freitext",
    description: "Nur eine schriftliche Rückmeldung ohne Abstimmung",
    options: [
      { key: "comment", label: "Rückmeldung", color: "blue", icon: "message-circle", requires_comment: true, outcome: "neutral" }
    ]
  },
  custom: {
    id: "custom",
    name: "Benutzerdefiniert",
    description: "Eigene Antwortoptionen erstellen",
    options: []
  }
};

export const DEFAULT_TEMPLATE_ID = "yesNoQuestion";

export const getTemplateById = (id: string): DecisionTemplate | undefined => {
  return DECISION_TEMPLATES[id];
};

export const getDefaultOptions = (): ResponseOption[] => {
  return DECISION_TEMPLATES.yesNoQuestion.options;
};

// Color mappings for Tailwind classes
export const COLOR_OPTIONS = [
  { value: "green", label: "Grün", bgClass: "bg-palette-green/20", textClass: "text-palette-green", borderClass: "border-palette-green" },
  { value: "red", label: "Rot", bgClass: "bg-palette-red/20", textClass: "text-palette-red", borderClass: "border-palette-red" },
  { value: "orange", label: "Orange", bgClass: "bg-palette-orange/20", textClass: "text-palette-orange", borderClass: "border-palette-orange" },
  { value: "yellow", label: "Gelb", bgClass: "bg-palette-yellow/20", textClass: "text-palette-yellow", borderClass: "border-palette-yellow" },
  { value: "blue", label: "Blau", bgClass: "bg-palette-blue/20", textClass: "text-palette-blue", borderClass: "border-palette-blue" },
  { value: "purple", label: "Lila", bgClass: "bg-palette-purple/20", textClass: "text-palette-purple", borderClass: "border-palette-purple" },
  { value: "lime", label: "Hellgrün", bgClass: "bg-palette-lime/20", textClass: "text-palette-lime", borderClass: "border-palette-lime" },
  { value: "gray", label: "Grau", bgClass: "bg-muted", textClass: "text-foreground/80", borderClass: "border-border" },
];

export const getColorClasses = (color: string) => {
  const colorOption = COLOR_OPTIONS.find(c => c.value === color);
  return colorOption || COLOR_OPTIONS[0];
};
