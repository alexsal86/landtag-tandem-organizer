import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { normalizeDecisionRule, type DecisionRule } from "@/features/decisions/model";

interface DecisionRuleEditorProps {
  value: DecisionRule;
  onChange: (rule: DecisionRule) => void;
}

/**
 * Konfiguriert, wie aus den Antworten ein Beschluss wird. Der Beschlusswert
 * einer einzelnen Option (Zustimmung/Ablehnung/Neutral) steht im Optioneneditor.
 */
export const DecisionRuleEditor = ({ value, onChange }: DecisionRuleEditorProps) => {
  const thresholdPercent = Math.round((value.threshold ?? 0.5) * 100);
  const quorumPercent = value.quorum == null ? "" : Math.round(value.quorum * 100);

  return (
    <div className="space-y-2 border-t pt-4">
      <div className="flex items-center justify-between">
        <label className="text-sm font-medium">Beschlussregel</label>
        <span className="text-xs text-muted-foreground">
          Der Beschlusswert je Option wird im Optioneneditor gesetzt.
        </span>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div>
          <label className="text-xs text-muted-foreground">Regel</label>
          <Select
            value={value.type}
            onValueChange={(next) => onChange(normalizeDecisionRule({
              ...value,
              type: next as DecisionRule["type"],
            }))}
          >
            <SelectTrigger className="mt-1">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="majority">Mehrheit (Zustimmung/Ablehnung)</SelectItem>
              <SelectItem value="threshold">Qualifizierte Mehrheit</SelectItem>
              <SelectItem value="unanimous">Einstimmig</SelectItem>
              <SelectItem value="most_votes">Häufigste Option</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div>
          <label className="text-xs text-muted-foreground">
            {value.type === "threshold" ? "Schwelle (%)" : "Bei Stimmengleichheit"}
          </label>
          {value.type === "threshold" ? (
            <Input
              type="number"
              min={1}
              max={100}
              value={thresholdPercent}
              onChange={(event) => onChange(normalizeDecisionRule({
                ...value,
                type: "threshold",
                threshold: Number(event.target.value) / 100,
              }))}
              className="mt-1"
            />
          ) : (
            <Select
              value={value.tie ?? "tie"}
              onValueChange={(next) => onChange(normalizeDecisionRule({
                ...value,
                tie: next as DecisionRule["tie"],
              }))}
              disabled={value.type !== "majority"}
            >
              <SelectTrigger className="mt-1">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="tie">Offen lassen</SelectItem>
                <SelectItem value="accepted">Als angenommen</SelectItem>
                <SelectItem value="rejected">Als abgelehnt</SelectItem>
              </SelectContent>
            </Select>
          )}
        </div>
        <div>
          <label className="text-xs text-muted-foreground">Quorum (% der Teilnehmenden, optional)</label>
          <Input
            type="number"
            min={1}
            max={100}
            value={quorumPercent}
            placeholder="Kein Quorum"
            onChange={(event) => onChange(normalizeDecisionRule({
              ...value,
              quorum: event.target.value === "" ? null : Number(event.target.value) / 100,
            }))}
            className="mt-1"
          />
        </div>
      </div>
    </div>
  );
};
