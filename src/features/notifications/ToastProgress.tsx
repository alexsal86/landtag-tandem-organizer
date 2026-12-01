/**
 * Fortschritt innerhalb einer laufenden Toast-Meldung.
 *
 * Der Wert wird auf 0–100 begrenzt; ohne gültige Zahl zeigt der Toast keinen
 * Balken, sondern nur den Spinner und den aktuellen Statustext. Der Balken ist
 * eine echte Fortschrittsanzeige für Vorlesehilfen, der Prozentwert steht
 * sichtbar daneben.
 */

export const normalizeToastProgress = (value: number | null | undefined): number | undefined => {
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  return Math.min(100, Math.max(0, Math.round(value)));
};

export function ToastProgress({ value }: { value: number }) {
  const percent = normalizeToastProgress(value) ?? 0;

  return (
    <div className="mt-2 flex items-center gap-2" data-toast-progress>
      <div
        role="progressbar"
        aria-label="Fortschritt"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-valuetext={`${percent} Prozent`}
        className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted"
      >
        <div
          className="h-full rounded-full bg-primary transition-[width] duration-300 motion-reduce:transition-none"
          style={{ width: `${percent}%` }}
        />
      </div>
      <span className="w-8 text-right text-[11px] tabular-nums text-muted-foreground">{percent} %</span>
    </div>
  );
}
