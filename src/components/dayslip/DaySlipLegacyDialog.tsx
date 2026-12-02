import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatDate, stripHtml } from "./dayslipTypes";
import type { useDaySlipSettingsForm } from "./hooks/useDaySlipSettingsForm";

type DaySlipLegacyDialogProps = {
  form: ReturnType<typeof useDaySlipSettingsForm>;
};

/** Vorschau der kontoungebundenen Altkopie; die Übernahme braucht eine ausdrückliche Bestätigung. */
export function DaySlipLegacyDialog({ form }: DaySlipLegacyDialogProps) {
  return (
    <Dialog open={form.showLegacy} onOpenChange={form.setShowLegacy}>
      <DialogContent className="max-h-[80vh] overflow-y-auto"><DialogHeader><DialogTitle>Kontoungebundene Altkopie</DialogTitle><DialogDescription>Diese Daten liegen ohne Kontozuordnung auf diesem Gerät. Übernimm sie nur, wenn sie zu deinem angemeldeten Konto gehören. Vorhandene Tage deines Zettels bleiben unangetastet; nach bestätigter Speicherung wird die Altkopie von diesem Gerät gelöscht.</DialogDescription></DialogHeader>
        {Object.entries(form.legacy.days).map(([day, data]) => <div key={day} className="rounded border p-2 text-xs"><strong>{formatDate(day)}</strong><p className="whitespace-pre-wrap">{stripHtml(data.html)}</p></div>)}
        <button className="rounded border px-3 py-2" onClick={() => { void form.migrateLegacy(); }}>Daten gehören mir – übernehmen und Altkopie löschen</button>
      </DialogContent>
    </Dialog>
  );
}
