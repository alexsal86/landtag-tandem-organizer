// Live-Vorschau der Karte „Als Nächstes“ im gemeinsamen Editor.
//
// Gerendert wird dieselbe Komponente wie im Dashboard; Modus, Beitrag,
// Dresscode, Fahrtzeit, Abfahrt und Stichpunkte kommen aus derselben reinen
// Ableitung. Die Vorschau liest nur die aktuellen Eingaben und schreibt nichts:
// gespeichert wird erst über den Speichervorgang der jeweiligen Ansicht.
import { useTenant } from "@/hooks/useTenant";
import { DeputyAppointmentDetails } from "@/components/my-work/DeputyAppointmentDetails";
import { DeputyFocusCardView } from "@/components/my-work/DeputyFocusCardView";
import { readDashboardKeyPoints, type FocusPreparationData } from "@/features/appointments/dashboardFocus";
import { buildFocusCardModel } from "@/features/appointments/focusCardModel";
import { useDepartureBuffer } from "@/features/appointments/departureBuffer";
import type { BriefingStatement } from "@/features/appointments/briefingKeyPoints";

/** Rohwerte des Editors; Anzeigewerte dürfen unbekannt ankommen. */
export interface FocusPreviewValues {
  dashboard_focus?: string | null;
  dashboard_contribution?: string | null;
  dashboard_contribution_minutes?: number | null;
  dashboard_dress_code?: unknown;
  dashboard_key_points?: unknown;
  travel_minutes?: number | null;
  dashboard_contact_id?: string | null;
  departure_buffer_minutes?: number | null;
}

export interface FocusPreviewAppointment {
  title: string;
  start_time: string;
  end_time?: string | null;
  location?: string | null;
  category?: string | null;
  is_all_day?: boolean;
}

export function DeputyFocusPreview({ value, appointment, briefingReady = false, preparation, statements = [] }: {
  value?: FocusPreviewValues;
  appointment: FocusPreviewAppointment;
  briefingReady?: boolean;
  preparation?: FocusPreparationData | null;
  statements?: BriefingStatement[];
}) {
  const { currentTenant } = useTenant();
  const tenant = currentTenant?.id;
  const bufferMinutes = useDepartureBuffer();
  const now = new Date();
  const start = Date.parse(appointment.start_time);
  const blocked = !!appointment.is_all_day || appointment.category === "blocked" || appointment.category === "birthday";
  const upcoming = Number.isFinite(start) && start > now.getTime() && !blocked;
  const model = buildFocusCardModel({
    appointment: {
      id: "preview",
      title: appointment.title || "Neuer Termin",
      start_time: appointment.start_time,
      end_time: appointment.end_time ?? undefined,
      is_all_day: !!appointment.is_all_day,
      category: appointment.category,
    },
    now,
    running: false,
    ready: briefingReady,
    bufferMinutes,
    settings: {
      dashboard_focus: value?.dashboard_focus ?? null,
      dashboard_contribution: value?.dashboard_contribution ?? null,
      dashboard_contribution_minutes: value?.dashboard_contribution_minutes ?? null,
      dashboard_dress_code: typeof value?.dashboard_dress_code === "string" ? value.dashboard_dress_code : null,
      travel_minutes: value?.travel_minutes ?? null,
      departure_buffer_minutes: value?.departure_buffer_minutes ?? null,
      dashboard_key_points: readDashboardKeyPoints(value?.dashboard_key_points),
    },
    preparation: briefingReady ? preparation : null,
    resolveRef: briefingReady
      ? ref => statements.find(statement => statement.ref === ref)?.text ?? null
      : undefined,
  });

  return (
    <section className="space-y-2 rounded-lg border bg-muted/20 p-3" aria-label="Vorschau: Als Nächstes">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm font-medium">Vorschau: „Als Nächstes“</p>
        <p className="text-xs text-muted-foreground">Nicht gespeichert</p>
      </div>
      {upcoming ? <div className="@container">
        <DeputyFocusCardView
          appointment={{ id: "preview", title: appointment.title || "Neuer Termin", start_time: appointment.start_time, category: appointment.category }}
          now={now}
          running={false}
          status={model.status}
          mode={model.mode}
          ready={model.ready}
          location={appointment.location}
          contribution={model.contribution}
          departure={model.departure}
          due={model.due}
          imminent={model.imminent}
          overdueMinutes={model.overdueMinutes}
          bufferMinutes={model.bufferMinutes}
          countdown={model.countdown}
          conflict={model.conflict}
          route={null}
          points={model.points}
          memory={[]}
          readingMinutes={0}
          briefingLabel={null}
          calendarPath={undefined}
          briefingPath={null}
          details={<DeputyAppointmentDetails tenant={tenant ?? ""}
            contactId={value?.dashboard_contact_id} contribution={model.contribution}
            dressCode={model.dressCode ?? undefined} travel={model.travel.value ?? undefined}
            route={null} weatherLocation={null} addressPending={false} showWeather={false} />}
        />
      </div> : <p className="text-sm text-muted-foreground">
        Dieser Termin erscheint nicht in „Als Nächstes“ – er liegt in der Vergangenheit, ist ganztägig oder blockiert.
      </p>}
      <p className="text-xs text-muted-foreground">
        Gleiche Karte und Ableitung wie im Dashboard. Übernommen wird erst beim Speichern der Ansicht.
      </p>
    </section>
  );
}
