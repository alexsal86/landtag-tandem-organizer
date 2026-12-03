import type {
  DiscoveredDocument,
  ExtractContext,
  ExtractedDocument,
  FormatDetection,
  LegalFormat,
  RawArtifact,
  SourceAdapter,
  SourceDescriptor,
} from "../types";
import { detectFormat } from "../formats/detect";
import { formatAdapterFor } from "../formats";

/**
 * Quellenregister. Jeder Eintrag beschreibt Nutzungsgrundlage, Formate und
 * Grenzen. Nur `status: "active"` darf automatisiert abrufen. `prepared` ist
 * eine vorbereitete Konfiguration ohne Adapter und ruft nichts ab;
 * `manual_only` verarbeitet ausschließlich manuell bereitgestellte Dateien;
 * `blocked` ist gesperrt.
 */

const baseExtract = async (artifact: RawArtifact, context: ExtractContext): Promise<ExtractedDocument> => {
  const detection = detectFormat(artifact);
  const format = detection[0]?.format;
  const adapter = format ? formatAdapterFor(format) : null;
  if (!adapter) {
    throw new Error(
      `Das erkannte Format${format ? ` „${format}“` : ""} wird nicht unterstützt. Zulässig sind XML, HTML, PDF, TXT, Markdown, DOCX und ZIP.`,
    );
  }
  return adapter.extract(artifact, context);
};

export const createSourceAdapter = (descriptor: SourceDescriptor): SourceAdapter => ({
  descriptor,
  matches({ url, sourceKey }) {
    if (sourceKey) return sourceKey === descriptor.sourceKey;
    if (!url) return false;
    if (descriptor.urlPatterns?.some((pattern) => pattern.test(url))) return true;
    try {
      const host = new URL(url).hostname.toLowerCase();
      return descriptor.hostPatterns.some((pattern) => host === pattern || host.endsWith(`.${pattern}`));
    } catch {
      return false;
    }
  },
  assertUsable(mode) {
    if (descriptor.status === "blocked") {
      throw new Error(`${descriptor.label} ist gesperrt: ${descriptor.reason ?? "keine Nutzungsgrundlage"}.`);
    }
    if (mode === "remote") {
      if (descriptor.status === "prepared") {
        throw new Error(
          `${descriptor.label} ist nur vorbereitet und besitzt noch keinen freigegebenen Adapter. ${descriptor.reason ?? ""}`.trim(),
        );
      }
      if (descriptor.status === "manual_only" || descriptor.usageClass === "manual_only") {
        throw new Error(`${descriptor.label} darf nur mit manuell bereitgestellten Dateien genutzt werden.`);
      }
      if (descriptor.usageClass === "permission_required") {
        throw new Error(`${descriptor.label} benötigt eine dokumentierte Nutzungsfreigabe.`);
      }
      if (descriptor.usageClass !== "allowed") {
        throw new Error(`${descriptor.label} ist für den automatisierten Abruf nicht freigegeben.`);
      }
    }
  },
  detectFormat(artifact) {
    const detected = detectFormat(artifact)[0] ?? null;
    return detected;
  },
  async acquire({ url, fetch }): Promise<RawArtifact> {
    return fetch(url, descriptor);
  },
  async extract(artifact, context) {
    return baseExtract(artifact, context);
  },
});

export const manualSource: SourceDescriptor = {
  sourceKey: "manual/upload",
  label: "Manuell bereitgestellte Datei oder Text",
  publisher: "Eigene Bereitstellung",
  status: "active",
  usageClass: "allowed",
  usageBasis: "manual-upload",
  hostPatterns: [],
  formats: ["xml", "html", "pdf", "text", "markdown", "json", "docx", "zip"],
  historyScope: "unknown",
  identifierSchemes: ["sha256", "source-doc"],
  attribution: "Manuell bereitgestelltes Dokument.",
};

export const genericWebSource: SourceDescriptor = {
  sourceKey: "web/generic",
  label: "Allgemeine Webseite",
  publisher: "Unbekannter Herausgeber",
  status: "active",
  usageClass: "allowed",
  usageBasis: "public-web-explicit-request",
  hostPatterns: [],
  formats: ["html", "xml", "pdf", "text", "json"],
  historyScope: "unknown",
  identifierSchemes: ["url", "sha256"],
  attribution: "Öffentliche Webseite; Herausgeber und Fundstelle sind zu prüfen.",
  reason:
    "Wird nur auf ausdrückliche Anfrage geladen. robots.txt, Nutzungsbedingungen, Anmeldeschranken und Captchas werden respektiert; bei Zweifeln ist der manuelle Import zu verwenden.",
};

export const giiSource: SourceDescriptor = {
  sourceKey: "gii",
  label: "Gesetze im Internet",
  publisher: "Bundesministerium der Justiz und Bundesamt für Justiz",
  status: "active",
  usageClass: "allowed",
  usageBasis: "gii-free-reuse",
  termsUrl: "https://www.gesetze-im-internet.de/hinweise.html",
  hostPatterns: ["gesetze-im-internet.de"],
  formats: ["xml", "html", "pdf"],
  historyScope: "current",
  identifierSchemes: ["jurabk", "doknr", "gii-url"],
  attribution:
    "Quelle: Gesetze im Internet (Bundesministerium der Justiz/Bundesamt für Justiz). Konsolidierte, nicht amtliche Fassung; maßgeblich ist das Bundesgesetzblatt.",
  defaultFormat: "xml",
  supportsDirectoryListing: true,
  reason: "Nur Bundesrecht; die Seite liefert den aktuellen konsolidierten Stand, keine amtliche Historie.",
};

export const bwLandesrechtSource: SourceDescriptor = {
  sourceKey: "bw-landesrecht",
  label: "Landesrecht Baden-Württemberg",
  publisher: "Land Baden-Württemberg (juris GmbH)",
  status: "blocked",
  usageClass: "permission_required",
  usageBasis: "permission-required",
  termsUrl: "https://www.landesrecht-bw.de/",
  hostPatterns: ["landesrecht-bw.de"],
  formats: ["html", "pdf"],
  historyScope: "since-2010",
  identifierSchemes: ["jlr", "jportal-perma", "gliederungsnummer"],
  attribution: "Landesrecht BW; konsolidierte Fassung, nicht amtlich.",
  reason:
    "Die robots.txt erlaubt den Abruf nur namentlich genannten Suchmaschinen; die Nutzungsbedingungen verlangen für eine darüber hinausgehende Nutzung eine ausdrückliche Genehmigung. Es wird kein automatisierter Abruf angeboten.",
};

export const bwGesetzblattSource: SourceDescriptor = {
  sourceKey: "bw-gesetzblatt",
  label: "Digitales Gesetzblatt Baden-Württemberg",
  publisher: "Staatsministerium Baden-Württemberg",
  status: "manual_only",
  usageClass: "manual_only",
  usageBasis: "manual-official-pdf",
  termsUrl: "https://www.baden-wuerttemberg.de/de/service/gesetze-und-verordnungen/gesetzblatt",
  hostPatterns: ["baden-wuerttemberg.de"],
  formats: ["pdf", "html"],
  historyScope: "gazette-since-2024",
  identifierSchemes: ["gbl-nummer", "sha256"],
  attribution: "Amtliche Verkündung im Gesetzblatt für Baden-Württemberg.",
  reason:
    "Amtliche PDFs werden nur einzeln und manuell bereitgestellt; kein Crawler und keine Massen-Spiegelung. Die SHA-256-Prüfsumme wird protokolliert.",
};

export const rechtBundSource: SourceDescriptor = {
  sourceKey: "recht-bund",
  label: "recht.bund.de (Verkündungsplattform des Bundes)",
  publisher: "Bundesministerium der Justiz",
  status: "prepared",
  usageClass: "manual_only",
  usageBasis: "prepared-no-documented-api",
  hostPatterns: ["recht.bund.de"],
  formats: ["html", "pdf"],
  historyScope: "current",
  identifierSchemes: ["bgbl-fundstelle"],
  attribution: "Verkündungsplattform des Bundes.",
  reason:
    "Es ist keine dokumentierte, für die automatische Übernahme freigegebene Schnittstelle hinterlegt. Die Quelle ist vorbereitet, aber nicht als automatischer Adapter freigeschaltet.",
};

export const eurLexSource: SourceDescriptor = {
  sourceKey: "eur-lex",
  label: "EUR-Lex",
  publisher: "Europäische Union",
  status: "prepared",
  usageClass: "manual_only",
  usageBasis: "prepared-cellar-review",
  hostPatterns: ["eur-lex.europa.eu", "europa.eu"],
  formats: ["html", "xml", "pdf"],
  historyScope: "unknown",
  identifierSchemes: ["eli", "celex"],
  attribution: "EUR-Lex; amtlich ist die Veröffentlichung im Amtsblatt der Europäischen Union.",
  reason:
    "Ein automatisierter Zugang (Cellar/SPARQL) erfordert eine eigene fachliche und rechtliche Prüfung. Bis dahin ist nur der manuelle Dateiimport vorgesehen.",
};

export const municipalSource: SourceDescriptor = {
  sourceKey: "kommunal",
  label: "Kommunale Rechtsdatenbanken",
  publisher: "Gemeinden und Städte (uneinheitlich)",
  status: "manual_only",
  usageClass: "manual_only",
  usageBasis: "manual-municipal",
  hostPatterns: [],
  formats: ["html", "pdf"],
  historyScope: "unknown",
  identifierSchemes: ["satzungsnummer", "url"],
  attribution: "Kommunale Satzung; Herausgeber und Fundstelle sind zu prüfen.",
  reason:
    "Kommunale Portale sind technisch und rechtlich uneinheitlich. Es gibt keinen pauschalen automatisierten Adapter.",
};

export const sourceRegistry: SourceDescriptor[] = [
  giiSource,
  bwLandesrechtSource,
  bwGesetzblattSource,
  rechtBundSource,
  eurLexSource,
  municipalSource,
  genericWebSource,
  manualSource,
];

export const sourceAdapters: SourceAdapter[] = sourceRegistry.map(createSourceAdapter);

export const findSourceAdapter = (input: { url?: string | null; sourceKey?: string | null }): SourceAdapter => {
  if (input.sourceKey) {
    const explicit = sourceAdapters.find((adapter) => adapter.descriptor.sourceKey === input.sourceKey);
    if (!explicit) throw new Error(`Unbekannte Quelle: ${input.sourceKey}`);
    return explicit;
  }
  if (input.url) {
    const byHost = sourceAdapters.find(
      (adapter) => adapter.descriptor.sourceKey !== "web/generic" && adapter.matches({ url: input.url }),
    );
    if (byHost) return byHost;
    return sourceAdapters.find((adapter) => adapter.descriptor.sourceKey === "web/generic") as SourceAdapter;
  }
  return sourceAdapters.find((adapter) => adapter.descriptor.sourceKey === "manual/upload") as SourceAdapter;
};

export const sourcesByFormat = (format: LegalFormat): SourceDescriptor[] =>
  sourceRegistry.filter((source) => source.formats.includes(format));

/** GII-Inhaltsverzeichnis in einzelne Dokumentverweise auflösen. */
export const parseGiiToc = (xml: string, baseUrl = "https://www.gesetze-im-internet.de/"): DiscoveredDocument[] => {
  const document = new DOMParser().parseFromString(xml, "application/xml");
  if (document.getElementsByTagName("parsererror").length > 0) {
    throw new Error("Das GII-Inhaltsverzeichnis ist nicht wohlgeformt.");
  }
  const items = Array.from(document.getElementsByTagName("item"));
  return items.slice(0, 500).map((item) => {
    const value = (name: string): string => item.getElementsByTagName(name)[0]?.textContent?.trim() ?? "";
    const link = value("link");
    const abbreviation = value("jurabk");
    const format: LegalFormat = /\.zip$/i.test(link) ? "zip" : /\.pdf$/i.test(link) ? "pdf" : "html";
    return {
      url: link ? new URL(link, baseUrl).href : "",
      title: value("titel") || abbreviation || undefined,
      sourceDocumentId: abbreviation || link || undefined,
      format,
    };
  }).filter((entry) => entry.url);
};

export const sourceAdapterForArtifact = (
  artifact: RawArtifact,
  fallback: SourceAdapter,
): SourceAdapter => {
  const detected = detectFormat(artifact)[0];
  if (detected?.format === "xml" && fallback.descriptor.sourceKey === "gii") return fallback;
  return fallback;
};

export const detectSourceFormat = (artifact: RawArtifact): FormatDetection | null => detectFormat(artifact)[0] ?? null;
