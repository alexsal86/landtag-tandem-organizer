import { CalendarClock } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { departureBufferChoices, useDepartureBufferPreference } from "@/features/appointments/departureBuffer";
import { normalizeDepartureBuffer } from "@/features/appointments/dashboardFocus";

/** Persönlicher Abfahrtspuffer für die Karte „Als Nächstes“ (eine Nutzereinstellung). */
export function AppointmentFocusPreferencesCard() {
  const [buffer, setBuffer] = useDepartureBufferPreference();
  return (
    <Card className="bg-card shadow-card border-border">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <CalendarClock className="h-5 w-5 text-primary" />
          Termin-Fokus
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Label htmlFor="departure-buffer">Abfahrtspuffer</Label>
            <p className="mt-1 text-sm text-muted-foreground">
              Zusätzliche Minuten vor der berechneten Abfahrt in „Als Nächstes“.
            </p>
          </div>
          <Select value={String(buffer)} onValueChange={value => setBuffer(normalizeDepartureBuffer(value))}>
            <SelectTrigger id="departure-buffer" className="w-32"><SelectValue /></SelectTrigger>
            <SelectContent>
              {departureBufferChoices(buffer).map(minutes => (
                <SelectItem key={minutes} value={String(minutes)}>
                  {minutes === 0 ? "Kein Puffer" : `${minutes} Min.`}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </CardContent>
    </Card>
  );
}
