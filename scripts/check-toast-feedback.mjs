import fs from "node:fs";
import path from "node:path";

/**
 * Prüft, dass alle Module ihre Rückmeldungen über das eine Toast-System geben
 * und keine scheinbaren Fortschrittsmeldungen ("Bitte warten …") stehen lassen.
 *
 * Regeln:
 * 1. `sonner` wird nur von den vorgesehenen Stellen importiert (zentrale
 *    Fassade, Toaster-Komponente, Notifications-Modul).
 * 2. Kein `window.alert`/`alert` für Rückmeldungen.
 * 3. Keine statischen Warte-Toasts; laufende Aktionen nutzen `notify.progress`.
 * 4. Genau ein `<Toaster` wird gerendert.
 *
 * Zusätzlich wird berichtet, wie viele Dateien noch die schmale
 * Übergangsschnittstelle `@/hooks/use-toast` nutzen (sie leitet auf notify
 * weiter, soll aber nicht weiter wachsen).
 */

const ROOT = "src";
const SONNER_ALLOWLIST = [
  "src/lib/notify.ts",
  "src/components/ui/sonner.tsx",
];
const isAllowedSonnerImport = (file) =>
  SONNER_ALLOWLIST.includes(file) ||
  file.startsWith("src/features/notifications/");

const files = [];
const walk = (dir) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name).replaceAll("\\", "/");
    if (entry.isDirectory()) walk(full);
    else if (/\.(ts|tsx)$/.test(entry.name)) files.push(full);
  }
};
walk(ROOT);

const violations = [];
const legacyShimFiles = new Set();
const notifyFiles = new Set();
let toasterMounts = 0;
let sonnerImports = 0;

for (const file of files) {
  if (/\.test\.(ts|tsx)$/.test(file)) continue;
  const source = fs.readFileSync(file, "utf8");
  const lines = source.split("\n");

  const sonnerImport = /from\s+["']sonner["']/.test(source);
  if (sonnerImport) {
    sonnerImports += 1;
    if (!isAllowedSonnerImport(file)) {
      violations.push(`${file}: importiert sonner direkt; Rückmeldungen laufen über @/lib/notify.`);
    }
  }

  if (/\bwindow\.alert\s*\(/.test(source)) {
    violations.push(`${file}: nutzt window.alert() statt notify.`);
  }

  if (/@\/hooks\/use-toast|components\/ui\/use-toast/.test(source)) legacyShimFiles.add(file);
  if (/\bnotify\./.test(source)) notifyFiles.add(file);

  if (/<Toaster\b/.test(source)) toasterMounts += 1;

  // Nur Toasts zählen: Beschriftungen wie „Wird erstellt…“ an Schaltflächen oder
  // Ladehinweise in der Ansicht sind erwünschte Inline-Rückmeldungen.
  lines.forEach((line, index) => {
    const isToastLine = /\b(?:title|description)\s*:/.test(line) || /\bnotify\.(?:info|warning|success|error)\s*\(/.test(line);
    if (!isToastLine) return;
    const isWaitingText = /Bitte warten|wird (?:erstellt|gespeichert|geladen|übertragen|exportiert|importiert)[^.…]*(\.\.\.|…)/i.test(line);
    if (!isWaitingText) return;
    if (/notify\.progress/.test(source)) return;
    violations.push(`${file}:${index + 1}: statischer Warte-Toast; nutze notify.progress(...) und schließe ihn mit success/error ab.`);
  });
}

if (toasterMounts !== 1) {
  violations.push(`Es müssen genau ein <Toaster /> gerendert werden, gefunden: ${toasterMounts}.`);
}

// Ein Import der Übergangsschnittstelle darf nie zusätzlich sonner ziehen.
for (const file of legacyShimFiles) {
  if (file === "src/hooks/use-toast.ts" || file === "src/components/ui/use-toast.ts") continue;
  const source = fs.readFileSync(file, "utf8");
  if (/from\s+["']sonner["']/.test(source)) {
    violations.push(`${file}: mischt die use-toast-Schnittstelle mit sonner; nutze nur notify.`);
  }
}

const report = [
  `Toast-Feedback: ${files.length} Dateien geprüft.`,
  `  notify-Nutzer: ${notifyFiles.size}`,
  `  sonner-Importe: ${sonnerImports} (erlaubt: ${SONNER_ALLOWLIST.join(", ")}, src/features/notifications/*)`,
  `  Übergangsschnittstelle @/hooks/use-toast: ${legacyShimFiles.size}`,
  `  <Toaster />-Mounts: ${toasterMounts}`,
];

if (violations.length > 0) {
  console.error(report.join("\n"));
  console.error(`\n${violations.length} Verstoß/Verstöße:`);
  for (const violation of violations) console.error(`- ${violation}`);
  process.exit(1);
}

console.log(report.join("\n"));
console.log("OK: alle Rückmeldungen laufen über das eine Toast-System, ohne statische Warte-Meldungen.");
