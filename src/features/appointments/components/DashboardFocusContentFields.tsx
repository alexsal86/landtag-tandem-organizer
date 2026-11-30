import { useState } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  contributionOptions, dressCodeOptions, maxDashboardKeyPoints, maxDashboardKeyPointLength,
  type DashboardFocusContent, type DashboardKeyPoint,
} from "@/features/appointments/dashboardFocus";

const selectClass = "h-9 w-full rounded-md border bg-background px-2";
const blankPoint: DashboardKeyPoint = { text: "", visible: true };

export function DashboardFocusContentFields({ value, onChange }: {
  value?: DashboardFocusContent;
  onChange: (patch: DashboardFocusContent) => void;
}) {
  const [custom, setCustom] = useState(false);
  const contribution = value?.dashboard_contribution ?? "";
  const isPreset = contributionOptions.some(option => option === contribution);
  const isCustom = !isPreset && (custom || Boolean(contribution));
  const points = value?.dashboard_key_points?.length ? value.dashboard_key_points : [blankPoint];

  function changePoint(index: number, patch: Partial<DashboardKeyPoint>) {
    onChange({ dashboard_key_points: points.map((point, i) => i === index ? { ...point, ...patch } : point) });
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="space-y-1 text-sm">
          <span>Dein Beitrag</span>
          <select className={selectClass} value={isCustom ? "custom" : contribution} onChange={event => {
            const selected = event.target.value;
            setCustom(selected === "custom");
            onChange(selected
              ? { dashboard_contribution: selected === "custom" ? "" : selected }
              : { dashboard_contribution: null, dashboard_contribution_minutes: null });
          }}>
            <option value="">Kein Beitrag</option>
            {contributionOptions.map(option => <option key={option}>{option}</option>)}
            <option value="custom">Anderer Beitrag</option>
          </select>
        </label>
        <label className="space-y-1 text-sm">
          <span>Dauer des Beitrags in Minuten</span>
          <Input type="number" min={1} max={1440} step={1} disabled={!contribution.trim()}
            value={value?.dashboard_contribution_minutes ?? ""} onChange={event => {
              const minutes = event.target.valueAsNumber;
              if (event.target.value === "" || Number.isInteger(minutes) && minutes >= 1 && minutes <= 1440) {
                onChange({ dashboard_contribution_minutes: event.target.value === "" ? null : minutes });
              }
            }} />
        </label>
        <label className="space-y-1 text-sm">
          <span>Dresscode</span>
          <select className={selectClass} value={value?.dashboard_dress_code ?? ""} onChange={event => {
            onChange({ dashboard_dress_code: dressCodeOptions.find(option => option === event.target.value) ?? null });
          }}>
            <option value="">Keine Angabe</option>
            {dressCodeOptions.map(option => <option key={option}>{option}</option>)}
          </select>
        </label>
        {isCustom && <label className="space-y-1 text-sm sm:col-span-3">
          <span>Eigener Beitrag</span>
          <Input value={contribution} maxLength={200} onChange={event => onChange({ dashboard_contribution: event.target.value })} />
        </label>}
      </div>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Das Wichtigste</legend>
        <p className="text-xs text-muted-foreground">Markierte Stichpunkte erscheinen im Abgeordneten-Dashboard.</p>
        {points.map((point, index) => (
          <div key={index} className="flex items-center gap-2">
            <input type="checkbox" className="size-4 shrink-0 accent-primary"
              aria-label={`Stichpunkt ${index + 1} im Dashboard anzeigen`}
              checked={point.visible} onChange={event => changePoint(index, { visible: event.target.checked })} />
            <Input aria-label={`Stichpunkt ${index + 1}`} placeholder="Stichpunkt in aller Kürze"
              maxLength={maxDashboardKeyPointLength} value={point.text} onChange={event => changePoint(index, { text: event.target.value })} />
            <Button type="button" variant="ghost" size="icon" className="shrink-0" aria-label={`Stichpunkt ${index + 1} entfernen`}
              disabled={points.length === 1 && !point.text} onClick={() => onChange({ dashboard_key_points: points.filter((_, i) => i !== index) })}>
              <X className="size-4" aria-hidden="true" />
            </Button>
          </div>
        ))}
        {points.length < maxDashboardKeyPoints && <Button type="button" variant="outline" size="sm"
          onClick={() => onChange({ dashboard_key_points: [...points, blankPoint] })}>
          Stichpunkt hinzufügen
        </Button>}
      </fieldset>
    </div>
  );
}
