import { daySlipLinePriority } from "@/components/lexical/DaySlipLineNode";
import { cn } from "@/lib/utils";
import { parseRuleLine } from "./dayslipTypes";

export function DaySlipTemplatePreview({ lines, limit }: { lines: string[]; limit?: number }) {
  const entries = lines.map(line => line.trim()).filter(Boolean);
  return (
    <div className="space-y-1 rounded-md bg-muted/30 p-2 text-xs" aria-label="Vorlagenvorschau">
      {entries.slice(0, limit).map((line, index) => {
        const rule = parseRuleLine(line);
        if (rule.isRule) return <div key={index} className="flex items-center gap-2 py-1 text-muted-foreground"><span className="h-px flex-1 bg-border" />{rule.label && <><span>{rule.label}</span><span className="h-px flex-1 bg-border" /></>}</div>;
        const priority = daySlipLinePriority(line);
        return <p key={index} className={cn("rounded px-2 py-1 whitespace-pre-wrap [overflow-wrap:anywhere]", priority === "high" && "bg-priority-high/10", priority === "normal" && "bg-palette-amber/10")}>{line}</p>;
      })}
      {limit !== undefined && entries.length > limit && <p className="px-2 text-muted-foreground">… {entries.length - limit} weitere</p>}
      {!entries.length && <p className="text-muted-foreground">Die Vorschau erscheint beim Eingeben.</p>}
    </div>
  );
}
