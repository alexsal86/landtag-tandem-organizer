import { useState } from "react";
import { debugConsole } from '@/utils/debugConsole';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Loader2, FileText, Map, Users, Globe } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { isFeatureCollection } from "@/types/geoDomain";
import { notify } from "@/lib/notify";

export function GeoDataImport() {
  const [importing, setImporting] = useState(false);
  const [importingBoundaries, setImportingBoundaries] = useState(false);
  const [importingPartyAssociations, setImportingPartyAssociations] = useState(false);
  const [importingKarlsruhe, setImportingKarlsruhe] = useState(false);

  const handleImportWahlkreise = async () => {
    const progress = notify.progress("Wahlkreise werden importiert", {
      category: "system",
      description: "GeoJSON wird geladen",
      progress: 10,
    });
    try {
      setImporting(true);
      const res = await fetch('/data/LTWahlkreise2021-BW.geojson');
      const text = await res.text();
      progress.update({ description: "Wahlkreise werden gespeichert", progress: 45 });
      const { data, error } = await supabase.functions.invoke('import-election-districts', {
        body: { geojson: text }
      });
      if (error) throw error;
      progress.success("Wahlkreise importiert", { description: `${data?.imported ?? 0} Wahlkreise übernommen.` });
    } catch (error: unknown) {
      debugConsole.error(error);
      progress.error("Wahlkreis-Import fehlgeschlagen", {
        description: "Die Wahlkreise wurden nicht übernommen. Prüfen Sie die Datei und versuchen Sie es erneut.",
      });
    } finally {
      setImporting(false);
    }
  };

  const handleImportBoundaries = async () => {
    const progress = notify.progress("Verwaltungsgrenzen werden importiert", {
      category: "system",
      description: "GeoJSON wird geladen",
      progress: 10,
    });
    try {
      setImportingBoundaries(true);
      const response = await fetch('/data/kreise_bw.json');
      if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
      const geoJsonData: unknown = await response.json();
      if (!isFeatureCollection(geoJsonData)) {
        throw new Error('Ungültiges GeoJSON: Erwartet wurde eine FeatureCollection.');
      }
      progress.update({ description: "Verwaltungsgrenzen werden gespeichert", progress: 45 });
      const { data, error } = await supabase.functions.invoke('import-administrative-boundaries', {
        body: { geoJsonData }
      });
      if (error) throw error;
      progress.success("Verwaltungsgrenzen importiert", { description: `${data?.data?.length || 0} Grenzen übernommen.` });
    } catch (error: unknown) {
      debugConsole.error(error);
      progress.error("Grenz-Import fehlgeschlagen", {
        description: "Die Verwaltungsgrenzen wurden nicht übernommen. Prüfen Sie die Datei und versuchen Sie es erneut.",
      });
    } finally {
      setImportingBoundaries(false);
    }
  };

  const handleImportRepresentatives = async () => {
    const progress = notify.progress("Abgeordnete werden importiert", {
      category: "system",
      description: "Daten werden vorbereitet",
      progress: 15,
    });
    try {
      setImporting(true);
      progress.update({ description: "Abgeordnete werden gespeichert", progress: 45 });
      const { data, error } = await supabase.functions.invoke('import-representatives');
      if (error) throw error;
      progress.success("Abgeordnete importiert", { description: data?.message || 'Die Abgeordneten wurden übernommen.' });
    } catch (error: unknown) {
      debugConsole.error(error);
      progress.error("Abgeordneten-Import fehlgeschlagen", {
        description: "Die Abgeordneten wurden nicht übernommen. Prüfen Sie die Verbindung und versuchen Sie es erneut.",
      });
    } finally {
      setImporting(false);
    }
  };

  const handleImportPartyAssociations = async () => {
    const progress = notify.progress("Kreisverbände werden importiert", {
      category: "system",
      description: "Zuordnungen werden vorbereitet",
      progress: 15,
    });
    try {
      setImportingPartyAssociations(true);
      progress.update({ description: "Kreisverbände werden gespeichert", progress: 45 });
      const { error } = await supabase.functions.invoke('import-party-associations');
      if (error) throw error;
      progress.success("Kreisverbände importiert", { description: "Die Kreisverbände wurden übernommen." });
    } catch (error: unknown) {
      debugConsole.error(error);
      progress.error("Import der Kreisverbände fehlgeschlagen", {
        description: "Die Kreisverbände wurden nicht übernommen. Prüfen Sie die Verbindung und versuchen Sie es erneut.",
      });
    } finally {
      setImportingPartyAssociations(false);
    }
  };

  const handleImportKarlsruheDistricts = async () => {
    const progress = notify.progress("Karlsruher Stadtteile werden importiert", {
      category: "system",
      description: "Stadtteildaten werden vorbereitet",
      progress: 15,
    });
    try {
      setImportingKarlsruhe(true);
      progress.update({ description: "Stadtteile werden gespeichert", progress: 45 });
      const { error } = await supabase.functions.invoke('import-karlsruhe-districts');
      if (error) throw error;
      progress.success("Karlsruher Stadtteile importiert", { description: "Die Stadtteile wurden übernommen." });
    } catch (error: unknown) {
      debugConsole.error(error);
      progress.error("Stadtteil-Import fehlgeschlagen", {
        description: "Die Karlsruher Stadtteile wurden nicht übernommen. Prüfen Sie die Verbindung und versuchen Sie es erneut.",
      });
    } finally {
      setImportingKarlsruhe(false);
    }
  };

  const anyImporting = importing || importingBoundaries || importingPartyAssociations || importingKarlsruhe;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Globe className="h-5 w-5" />
            Geo-Datenimport
          </CardTitle>
          <CardDescription>
            Importiere geographische Daten wie Wahlkreise, Verwaltungsgrenzen und Stadtteile.
            Diese Daten gelten für alle Tenants.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Button
              variant="outline"
              disabled={anyImporting}
              onClick={handleImportWahlkreise}
              className="w-full justify-start"
            >
              {importing ? (
                <span className="flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Importiere Wahlkreise...
                </span>
              ) : (
                <span className="flex items-center gap-2">
                  <FileText className="h-4 w-4" />
                  Wahlkreise importieren
                </span>
              )}
            </Button>

            <Button
              variant="outline"
              disabled={anyImporting}
              onClick={handleImportBoundaries}
              className="w-full justify-start"
            >
              {importingBoundaries ? (
                <span className="flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Importiere Grenzen...
                </span>
              ) : (
                <span className="flex items-center gap-2">
                  <Map className="h-4 w-4" />
                  Verwaltungsgrenzen importieren
                </span>
              )}
            </Button>

            <Button
              variant="outline"
              disabled={anyImporting}
              onClick={handleImportRepresentatives}
              className="w-full justify-start"
            >
              {importing ? (
                <span className="flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Importiere...
                </span>
              ) : (
                <span className="flex items-center gap-2">
                  <Users className="h-4 w-4" />
                  Abgeordnete importieren
                </span>
              )}
            </Button>

            <Button
              variant="outline"
              disabled={anyImporting}
              onClick={handleImportPartyAssociations}
              className="w-full justify-start"
            >
              {importingPartyAssociations ? (
                <span className="flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Importiere Kreisverbände...
                </span>
              ) : (
                <span className="flex items-center gap-2">
                  🌱 Grüne Kreisverbände importieren
                </span>
              )}
            </Button>

            <Button
              variant="outline"
              disabled={anyImporting}
              onClick={handleImportKarlsruheDistricts}
              className="w-full justify-start"
            >
              {importingKarlsruhe ? (
                <span className="flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Importiere Stadtteile...
                </span>
              ) : (
                <span className="flex items-center gap-2">
                  <Map className="h-4 w-4" />
                  Karlsruhe Stadtteile importieren
                </span>
              )}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
