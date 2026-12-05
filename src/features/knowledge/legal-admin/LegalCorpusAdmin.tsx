import { useCallback } from "react";
import { useSearchParams } from "react-router-dom";
import { Scale, ShieldAlert, ShieldCheck } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ActDetail } from "./components/ActDetail";
import { ActsTab } from "./components/ActsTab";
import { ConflictsTab } from "./components/ConflictsTab";
import { HyphenationTab } from "./components/HyphenationTab";
import { ImportHistoryTab } from "./components/ImportHistoryTab";
import { ImportWizard } from "./components/ImportWizard";
import { OverviewTab } from "./components/OverviewTab";
import { QualityTab } from "./components/QualityTab";
import { SourcesTab } from "./components/SourcesTab";
import { UsageTab } from "./components/UsageTab";
import { VersionPreview } from "./components/VersionPreview";
import { isUuid, normalizeAdminTab, type LegalAdminTab } from "./logic";

type Props = {
  isSuperAdmin: boolean;
};

export function LegalCorpusAdmin({ isSuperAdmin }: Props) {
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = normalizeAdminTab(searchParams.get("legalTab"));
  const actParam = searchParams.get("legalAct");
  const actId = isUuid(actParam) ? actParam : null;
  const versionParam = searchParams.get("legalVersion");
  const versionId = isUuid(versionParam) ? versionParam : null;

  const updateParams = useCallback(
    (updates: Record<string, string | null>) => {
      const next = new URLSearchParams(searchParams);
      for (const [key, value] of Object.entries(updates)) {
        if (value === null || value === "") next.delete(key);
        else next.set(key, value);
      }
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams],
  );

  if (!isSuperAdmin) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldAlert className="h-5 w-5" aria-hidden="true" />
            Kein Zugriff auf den Rechtsdatenbestand
          </CardTitle>
          <CardDescription>
            Diese Verwaltung ist ausschließlich für berechtigte Plattform-Superadmins freigegeben.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const openTab = (next: LegalAdminTab) => {
    updateParams({
      legalTab: next,
      ...(next === "acts" ? {} : { legalAct: null, legalVersion: null }),
    });
  };

  const openAct = (id: string) => {
    updateParams({ legalTab: "acts", legalAct: id, legalVersion: null });
  };

  const openVersion = (id: string, selectedVersion: string) => {
    updateParams({ legalTab: "acts", legalAct: id, legalVersion: selectedVersion });
  };

  const closeVersion = () => {
    updateParams({ legalVersion: null });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
            <Scale className="h-6 w-6" aria-hidden="true" />
            Rechtsdatenbestand
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Zentraler Bestand, Import und fachliche Prüfung von Gesetzesfassungen. Imports sind
            unveröffentlicht, bis sie separat geprüft und veröffentlicht werden.
          </p>
        </div>
        <Badge variant="secondary" className="gap-1">
          <ShieldCheck className="h-3 w-3" aria-hidden="true" />
          Nur Superadmins
        </Badge>
      </div>

      <Alert>
        <ShieldCheck className="h-4 w-4" aria-hidden="true" />
        <AlertTitle>Getrennte Schritte</AlertTitle>
        <AlertDescription>
          Ein erfolgreicher Import ist keine fachliche Verifizierung und veröffentlicht nichts.
          Dry Run, Übernahme, Prüfung und Veröffentlichung bleiben getrennte, ausdrücklich
          bestätigte Vorgänge.
        </AlertDescription>
      </Alert>

      <Tabs value={tab} onValueChange={(value) => openTab(normalizeAdminTab(value))}>
        <TabsList className="grid h-auto w-full grid-cols-2 gap-1 sm:grid-cols-4 lg:grid-cols-9">
          <TabsTrigger value="overview">Übersicht</TabsTrigger>
          <TabsTrigger value="acts">Rechtsvorschriften</TabsTrigger>
          <TabsTrigger value="import">Import</TabsTrigger>
          <TabsTrigger value="quality">Qualität</TabsTrigger>
          <TabsTrigger value="conflicts">Konflikte</TabsTrigger>
          <TabsTrigger value="hyphenation">Worttrennung</TabsTrigger>
          <TabsTrigger value="history">Importhistorie</TabsTrigger>
          <TabsTrigger value="usage">Nutzung</TabsTrigger>
          <TabsTrigger value="sources">Datenquellen</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="mt-4">
          <OverviewTab
            onOpenAct={openAct}
            onOpenVersion={openVersion}
            onOpenHistory={() => openTab("history")}
            onStartImport={() => openTab("import")}
          />
        </TabsContent>

        <TabsContent value="acts" className="mt-4">
          {actId ? (
            <ActDetail
              actId={actId}
              onBack={() => updateParams({ legalAct: null, legalVersion: null })}
              onPreview={openVersion}
              onImport={() => openTab("import")}
            />
          ) : (
            <ActsTab onOpenAct={openAct} />
          )}
        </TabsContent>

        <TabsContent value="import" className="mt-4">
          <ImportWizard onOpenVersion={openVersion} />
        </TabsContent>

        <TabsContent value="quality" className="mt-4">
          <QualityTab
            onOpenAct={openAct}
            onOpenVersion={openVersion}
            onOpenConflicts={() => openTab("conflicts")}
          />
        </TabsContent>

        <TabsContent value="conflicts" className="mt-4">
          <ConflictsTab onOpenAct={openAct} onOpenVersion={openVersion} />
        </TabsContent>

        <TabsContent value="hyphenation" className="mt-4">
          <HyphenationTab
            onOpenVersion={(act, version) => updateParams({ legalTab: "acts", legalAct: act, legalVersion: version })}
          />
        </TabsContent>

        <TabsContent value="history" className="mt-4">
          <ImportHistoryTab />
        </TabsContent>

        <TabsContent value="usage" className="mt-4">
          <UsageTab onOpenAct={openAct} />
        </TabsContent>

        <TabsContent value="sources" className="mt-4">
          <SourcesTab />
        </TabsContent>
      </Tabs>

      <Dialog open={Boolean(versionId)} onOpenChange={(open) => (!open ? closeVersion() : undefined)}>
        <DialogContent className="max-h-[90vh] max-w-5xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Fassung prüfen</DialogTitle>
            <DialogDescription>
              Administrative Vorschau mit Herkunft, Gültigkeitszeitraum, Prüfstatus und
              Veröffentlichungsaktion. Dieser Link ist innerhalb der Verwaltung teilbar.
            </DialogDescription>
          </DialogHeader>
          {versionId ? (
            <VersionPreview
              versionId={versionId}
              onClose={closeVersion}
              onOpenVersion={openVersion}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default LegalCorpusAdmin;
