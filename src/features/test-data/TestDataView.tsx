import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Briefcase,
  Calendar,
  CalendarPlus,
  CheckSquare,
  Clock,
  Database,
  ExternalLink,
  FileText,
  Handshake,
  Loader2,
  Mail,
  Megaphone,
  Receipt,
  Share2,
  Sparkles,
  StickyNote,
  Trash2,
  Users,
  UsersRound,
  Vote,
} from "lucide-react";
import { Link } from "react-router-dom";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/hooks/useAuth";
import { useTenant } from "@/hooks/useTenant";
import { notify } from "@/lib/notify";
import { DEMO_AREAS, DEMO_EXCLUSIONS, DEMO_PREFIX, summarizeRuns, type DemoArea, type DemoAreaId } from "./catalog";
import { readDemoRuns, type DemoRun } from "./runStore";
import {
  cleanupAllDemoData,
  cleanupDemoArea,
  readDemoDataState,
  seedDemoArea,
  type DemoCleanupResult,
} from "./seed";

const icons: Record<DemoArea["icon"], React.ComponentType<{ className?: string }>> = {
  contacts: Users,
  tasks: CheckSquare,
  calendar: Calendar,
  decisions: Vote,
  meetings: UsersRound,
  cases: Briefcase,
  letters: Mail,
  documents: FileText,
  notes: StickyNote,
  eventplanning: CalendarPlus,
  team: Megaphone,
  expenses: Receipt,
  time: Clock,
  redaktion: Share2,
  collaboration: Handshake,
};

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function TestDataView() {
  const { user } = useAuth();
  const { currentTenant } = useTenant();
  const tenantId = currentTenant?.id ?? "";
  const userId = user?.id ?? "";
  const [runs, setRuns] = useState<DemoRun[]>([]);
  const [loadingData, setLoadingData] = useState(true);
  const [dataWarnings, setDataWarnings] = useState<string[]>([]);
  const [busy, setBusy] = useState<DemoAreaId | "all" | "delete-all" | "">("");
  const [progress, setProgress] = useState("");
  const [result, setResult] = useState<{ tone: "ok" | "error"; text: string; details?: string[] } | null>(null);

  /**
   * Lädt die Laufakte **und** die in der Datenbank erkannten Demo-Zeilen. Ohne
   * die Erkennung gingen Daten verloren, sobald der Browser-Speicher sie nicht
   * mehr kennt (anderes Gerät, geleerter Speicher, gesperrte Vorschau).
   */
  const refresh = useCallback(async () => {
    if (!tenantId || !userId) {
      setRuns([]);
      setDataWarnings([]);
      setLoadingData(false);
      return;
    }
    try {
      const state = await readDemoDataState({ tenantId, userId });
      setRuns(state.runs);
      setDataWarnings(state.warnings);
    } catch (error) {
      setRuns(readDemoRuns(tenantId, userId));
      setDataWarnings([errorText(error)]);
    } finally {
      setLoadingData(false);
    }
  }, [tenantId, userId]);

  useEffect(() => { void refresh(); }, [refresh]);

  const summary = useMemo(() => summarizeRuns(runs), [runs]);
  const totalRecords = summary.reduce((sum, entry) => sum + entry.records, 0);
  const totalFiles = summary.reduce((sum, entry) => sum + entry.files, 0);
  const populatedAreas = summary.filter((entry) => entry.populated).length;

  const showResult = (next: DemoCleanupResult, areaTitle?: string) => {
    if (next.ok) {
      setResult({ tone: "ok", text: areaTitle ? `${areaTitle}: ${next.message}` : next.message });
      notify.success("Testdaten aktualisiert", { description: next.message });
    } else {
      setResult({ tone: "error", text: areaTitle ? `${areaTitle}: ${next.message}` : next.message, details: next.errors });
      notify.error("Testdaten nicht vollständig entfernt", { description: "Die Meldung nennt die verbliebenen Datensätze und Fehler." });
    }
  };

  const createArea = async (area: DemoArea) => {
    if (!tenantId || !userId || busy) return;
    if (!window.confirm(`Testdaten für „${area.title}“ im Büro „${currentTenant?.name}“ anlegen?\n\n${area.contents}. Die Daten sind anschließend über diesen Bereich wieder löschbar.`)) return;
    setBusy(area.id);
    setResult(null);
    try {
      const run = await seedDemoArea(area.id, { tenantId, userId });
      await refresh();
      const notes = run.notes ?? [];
      const details = [
        ...(run.persisted === false
          ? ["Der Browser-Speicher war nicht beschreibbar. Die Daten bleiben über ihre Demo-Kennung in der Datenbank sichtbar und löschbar."]
          : []),
        ...notes,
      ];
      setResult({
        tone: "ok",
        text: notes.length
          ? `„${area.title}“ wurde mit Testdaten befüllt – mit Einschränkung.`
          : `„${area.title}“ wurde mit Testdaten befüllt.`,
        details: details.length ? details : undefined,
      });
      notify.success("Testdaten angelegt", { description: notes.length ? `${area.title} – eingeschränkt` : area.title });
    } catch (error) {
      await refresh();
      const text = errorText(error);
      setResult({ tone: "error", text, details: ["Bereits angelegte Datensätze bleiben aufgezeichnet und können über „Testdaten löschen“ entfernt werden."] });
      notify.error("Testdaten unvollständig", { description: text });
    } finally {
      setBusy("");
    }
  };

  const deleteArea = async (area: DemoArea) => {
    if (!tenantId || !userId || busy) return;
    const entry = summary.find((candidate) => candidate.area.id === area.id);
    if (!entry?.populated) return;
    if (!window.confirm(`Alle Testdaten für „${area.title}“ löschen?\n\n${entry.records} Datensätze und ${entry.files} Dateien werden entfernt, zugehörige In-App-Benachrichtigungen im gesamten Büro – auch bei Kolleginnen und Kollegen – mit. Andere Bereiche bleiben unverändert.`)) return;
    setBusy(area.id);
    setResult(null);
    try {
      showResult(await cleanupDemoArea(area.id, { tenantId, userId }), area.title);
    } catch (error) {
      setResult({ tone: "error", text: errorText(error) });
    } finally {
      await refresh();
      setBusy("");
    }
  };

  const fillAll = async () => {
    if (!tenantId || !userId || busy) return;
    const missing = summarizeRuns(runs).filter((entry) => !entry.populated).map((entry) => entry.area);
    if (missing.length === 0) {
      notify.info("Alle Bereiche sind bereits befüllt");
      return;
    }
    if (!window.confirm(`Testdaten für ${missing.length} Bereich(e) im Büro „${currentTenant?.name}“ anlegen?\n\nBereits befüllte Bereiche werden nicht erneut angelegt. Chat, Wissen und externe Quellen sind ausgenommen.`)) return;
    setBusy("all");
    setResult(null);
    const errors: string[] = [];
    const notices: string[] = [];
    for (let index = 0; index < missing.length; index += 1) {
      const area = missing[index];
      setProgress(`${index + 1}/${missing.length}: ${area.title}`);
      try {
        const run = await seedDemoArea(area.id, { tenantId, userId });
        for (const note of run.notes ?? []) notices.push(`${area.title}: ${note}`);
      } catch (error) {
        errors.push(`${area.title}: ${errorText(error)}`);
      }
    }
    await refresh();
    setProgress("");
    setBusy("");
    if (errors.length) {
      setResult({ tone: "error", text: `${missing.length - errors.length} von ${missing.length} Bereichen befüllt.`, details: errors });
      notify.error("Nicht alle Bereiche befüllt", { description: `${errors.length} Bereich(e) mit Fehlern.` });
    } else {
      setResult({
        tone: "ok",
        text: notices.length
          ? `${missing.length} Bereich(e) mit Testdaten befüllt – mit Einschränkung.`
          : `${missing.length} Bereich(e) mit Testdaten befüllt.`,
        details: notices.length ? notices : undefined,
      });
      notify.success("Testdaten angelegt", { description: "Alle fehlenden Bereiche wurden befüllt." });
    }
  };

  const deleteAll = async () => {
    if (!tenantId || !userId || busy) return;
    if (runs.length === 0) {
      notify.info("Keine Testdaten vorhanden");
      return;
    }
    if (!window.confirm(`Alle Testdaten im Büro „${currentTenant?.name}“ löschen?\n\n${totalRecords} Datensätze und ${totalFiles} Dateien aus ${runs.length} erkannten Läufen werden entfernt, zugehörige In-App-Benachrichtigungen im gesamten Büro – auch bei Kolleginnen und Kollegen – mit. Normale Bürodaten bleiben unverändert.`)) return;
    setBusy("delete-all");
    setResult(null);
    try {
      showResult(await cleanupAllDemoData({ tenantId, userId }));
    } catch (error) {
      setResult({ tone: "error", text: errorText(error) });
    } finally {
      await refresh();
      setBusy("");
    }
  };

  if (!tenantId) {
    return <p role="status">Bitte wählen Sie ein Büro aus.</p>;
  }

  return (
    <div className="space-y-6" data-testid="test-data-view" data-tenant-id={tenantId}>
      <div>
        <h1 className="text-2xl font-bold">Testdaten</h1>
        <p className="mt-1 text-muted-foreground">
          Befüllt die lokalen Fachbereiche mit klar markierten Demo-Datensätzen und entfernt genau diese wieder. Jeder Bereich und das gesamte Büro lassen sich einzeln anlegen und löschen.
        </p>
      </div>

      <Alert>
        <Database className="h-4 w-4" />
        <AlertTitle>Nur Demo-Daten im aktuellen Büro</AlertTitle>
        <AlertDescription>
          Alle Datensätze tragen „{DEMO_PREFIX}“ im Titel bzw. eine Demo-Kennung und werden beim Löschen einzeln geprüft. Die Aktion versendet keine E-Mails und keine Matrix-Nachrichten. Trigger-erzeugte In-App-Benachrichtigungen werden vor den Fachzeilen über einen serverseitigen Aufräumweg im gesamten Büro – auch bei Kolleginnen und Kollegen – entfernt und anschließend nachgeprüft; Audit-Einträge bleiben bewusst erhalten. Gelöscht werden ausschließlich die hier aufgezeichneten Datensätze; andere Bürodaten bleiben unverändert.
        </AlertDescription>
      </Alert>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card><CardHeader className="pb-2"><CardDescription>Bereiche</CardDescription><CardTitle className="text-2xl">{populatedAreas} / {DEMO_AREAS.length}</CardTitle></CardHeader></Card>
        <Card><CardHeader className="pb-2"><CardDescription>Aufgezeichnete Datensätze</CardDescription><CardTitle className="text-2xl">{totalRecords}</CardTitle></CardHeader></Card>
        <Card><CardHeader className="pb-2"><CardDescription>Dateien</CardDescription><CardTitle className="text-2xl">{totalFiles}</CardTitle></CardHeader></Card>
        <Card><CardHeader className="pb-2"><CardDescription>Aktives Büro</CardDescription><CardTitle className="truncate text-lg">{currentTenant?.name}</CardTitle></CardHeader></Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Gesamtes Büro</CardTitle>
          <CardDescription>Alle fehlenden Bereiche auf einmal befüllen oder sämtliche aufgezeichneten Testdaten entfernen.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-3">
            <Button onClick={fillAll} disabled={loadingData || Boolean(busy) || populatedAreas === DEMO_AREAS.length}>
              {busy === "all" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}
              Alle Bereiche befüllen
            </Button>
            <Button variant="destructive" onClick={deleteAll} disabled={loadingData || Boolean(busy) || runs.length === 0}>
              {busy === "delete-all" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Trash2 className="mr-2 h-4 w-4" />}
              Alle Testdaten löschen
            </Button>
          </div>
          <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
            {progress || (loadingData ? "Prüfe vorhandene Testdaten im Büro …" : result ? result.text : runs.length ? `${runs.length} erkannte(r) Lauf/Läufe in diesem Büro.` : "Noch keine Testdaten in diesem Büro.")}
          </p>
          {result && (
            <div className={result.tone === "error" ? "rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm" : "rounded-md border bg-muted/30 p-3 text-sm"}>
              <p>{result.text}</p>
              {result.details?.length ? <ul className="mt-2 list-disc space-y-1 pl-5 text-xs">{result.details.map((detail) => <li key={detail} className="break-words">{detail}</li>)}</ul> : null}
            </div>
          )}
          {!loadingData && dataWarnings.length > 0 && (
            <div className="rounded-md border border-amber-500/40 bg-amber-500/5 p-3 text-xs">
              <p>Einige Tabellen konnten nicht geprüft werden; dort können Demo-Zeilen unentdeckt bleiben.</p>
              <ul className="mt-1 list-disc space-y-1 pl-5">{dataWarnings.map((warning) => <li key={warning} className="break-words">{warning}</li>)}</ul>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {summary.map(({ area, records, files, populated, notes }) => {
          const Icon = icons[area.icon];
          const areaBusy = busy === area.id;
          return (
            <Card key={area.id} data-testid={`test-data-area-${area.id}`}>
              <CardHeader>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 gap-3">
                    <div className="rounded-md bg-muted p-2"><Icon className="h-5 w-5" /></div>
                    <div className="min-w-0">
                      <CardTitle className="text-base">{area.title}</CardTitle>
                      <CardDescription className="mt-1">{area.description}</CardDescription>
                    </div>
                  </div>
                  <Badge variant={populated ? "default" : "secondary"}>{populated ? "Befüllt" : "Leer"}</Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="text-xs text-muted-foreground">{area.contents}</p>
                <p className="text-xs text-muted-foreground">
                  {populated ? `${records} Datensätze${files ? ` · ${files} Datei(en)` : ""} aufgezeichnet` : "Noch keine aufgezeichneten Datensätze"}
                </p>
                {populated && notes.length > 0 && (
                  <div className="rounded-md border border-amber-500/40 bg-amber-500/5 p-2 text-xs">
                    <p className="font-medium">Eingeschränkt befüllt</p>
                    <ul className="mt-1 list-disc space-y-1 pl-4">
                      {notes.map((note) => <li key={note} className="break-words">{note}</li>)}
                    </ul>
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  {populated ? (
                    <Button size="sm" variant="destructive" onClick={() => deleteArea(area)} disabled={loadingData || Boolean(busy)}>
                      {areaBusy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Trash2 className="mr-2 h-4 w-4" />}
                      Testdaten löschen
                    </Button>
                  ) : (
                    <Button size="sm" onClick={() => createArea(area)} disabled={loadingData || Boolean(busy)}>
                      {areaBusy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}
                      Testdaten anlegen
                    </Button>
                  )}
                  <Button asChild size="sm" variant="outline">
                    <Link to={area.route}><ExternalLink className="mr-2 h-4 w-4" />Bereich öffnen</Link>
                  </Button>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Bewusst nicht befüllt oder nicht mitgelöscht</CardTitle>
          <CardDescription>Diese Bereiche haben keine frei löschbaren lokalen Demo-Daten; Audit-Einträge bleiben als Trigger-Folge erhalten.</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
            {DEMO_EXCLUSIONS.map((entry) => <li key={entry}>{entry}</li>)}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
