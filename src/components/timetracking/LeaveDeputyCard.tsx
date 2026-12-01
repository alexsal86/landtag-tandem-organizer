import { useEffect, useState } from "react";
import { format, parseISO } from "date-fns";
import { Users } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LeaveHandoverDialog } from "./LeaveHandoverDialog";

interface CoveredAbsence {
  leave_id: string;
  user_id: string;
  user_name: string | null;
  start_date: string;
  end_date: string;
  status: "approved" | "cancel_requested";
}

/** Absenzen, für die die angemeldete Person Vertretung ist – inklusive Übergabe-Checkliste. */
export function LeaveDeputyCard() {
  const [absences, setAbsences] = useState<CoveredAbsence[]>([]);
  const [active, setActive] = useState<CoveredAbsence | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const { data, error } = await supabase.rpc("leave_covered_absences");
      if (error) return;
      if (!cancelled) setAbsences((data ?? []) as CoveredAbsence[]);
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  if (absences.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Users className="h-5 w-5 text-palette-blue" />
          Du vertrittst
        </CardTitle>
        <CardDescription>
          Übergaben, die während der Abwesenheit an dich gehen – mit Verantwortlichkeit und Frist.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {absences.map((absence) => (
          <div key={absence.leave_id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
            <div className="min-w-0">
              <div className="font-medium">{absence.user_name || "Kolleg:in"}</div>
              <div className="text-sm text-muted-foreground">
                {format(parseISO(absence.start_date), "dd.MM.yyyy")} – {format(parseISO(absence.end_date), "dd.MM.yyyy")}
              </div>
            </div>
            <div className="flex items-center gap-2">
              {absence.status === "cancel_requested" && <Badge variant="outline">Stornierung angefragt</Badge>}
              <Button variant="outline" size="sm" onClick={() => setActive(absence)}>
                Übergabe ansehen
              </Button>
            </div>
          </div>
        ))}
      </CardContent>

      <LeaveHandoverDialog
        open={active !== null}
        onOpenChange={(open) => !open && setActive(null)}
        leaveId={active?.leave_id ?? null}
        title={active ? `${active.user_name || "Kolleg:in"} · ${format(parseISO(active.start_date), "dd.MM.yyyy")}` : ""}
        canSchedule={false}
      />
    </Card>
  );
}
