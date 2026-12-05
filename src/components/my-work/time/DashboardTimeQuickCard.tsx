import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { Clock } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";

/** Compact daily time status for employees; full capture lives in /time. */
export function DashboardTimeQuickCard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const today = format(new Date(), "yyyy-MM-dd");
  const { data, isError } = useQuery({
    queryKey: ["dashboard-time-today", user?.id, today],
    enabled: !!user?.id,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("time_entries")
        .select("minutes")
        .eq("user_id", user?.id ?? "")
        .eq("work_date", today);
      if (error) throw error;
      return (data ?? []).reduce((sum, row) => sum + (row.minutes ?? 0), 0);
    },
  });

  const label = isError
    ? "Heutige Zeit konnte nicht geladen werden"
    : data === undefined
      ? "Lade heutige Zeit …"
      : data === 0
        ? "Heute noch keine Zeit gebucht"
        : `Heute gebucht: ${Math.floor(data / 60)} Std. ${data % 60} Min.`;

  return (
    <Card className="rounded-dashboard-card border-border/60">
      <CardContent className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
        <span className="inline-flex items-center gap-2 text-sm">
          <Clock className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          {label}
        </span>
        <Button size="sm" variant="outline" onClick={() => navigate("/time")}>Zeit erfassen</Button>
      </CardContent>
    </Card>
  );
}
