import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, Trash2, GripVertical } from "lucide-react";
import { ResponseOption, COLOR_OPTIONS } from "@/lib/decisionTemplates";

interface ResponseOptionsEditorProps {
  options: ResponseOption[];
  onChange: (options: ResponseOption[]) => void;
}

export const ResponseOptionsEditor = ({ options, onChange }: ResponseOptionsEditorProps) => {
  const addOption = () => {
    const newKey = `option_${Date.now()}`;
    onChange([
      ...options,
      { key: newKey, label: "", color: "blue", requires_comment: false }
    ]);
  };

  const updateOption = (index: number, updates: Partial<ResponseOption>) => {
    const newOptions = [...options];
    newOptions[index] = { ...newOptions[index], ...updates };
    // Key wird NICHT mehr bei jeder Label-Änderung geändert, um Fokus-Verlust zu vermeiden
    // Der Key bleibt stabil und wird nur bei der Erstellung gesetzt
    onChange(newOptions);
  };

  const removeOption = (index: number) => {
    if (options.length <= 2) {
      return; // Minimum 2 options required
    }
    onChange(options.filter((_, i) => i !== index));
  };

  return (
    <div className="space-y-3 max-w-full overflow-hidden">
      <div className="text-sm font-medium">Eigene Optionen:</div>
      
      <div className="space-y-2">
        {options.map((option, index) => (
          <div key={`option-${index}`} className="space-y-1.5 p-2 border rounded-md bg-muted/30">
            <div className="flex items-center gap-2 min-w-0">
              <GripVertical className="h-4 w-4 text-muted-foreground cursor-move shrink-0" />
              
              <Input
                value={option.label}
                onChange={(e) => updateOption(index, { label: e.target.value })}
                placeholder="Bezeichnung"
                className="flex-1 min-w-0 h-8"
              />
              
              <Select
                value={option.color}
                onValueChange={(value) => updateOption(index, { color: value })}
              >
                <SelectTrigger className="w-28 h-8">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {COLOR_OPTIONS.map((color) => (
                    <SelectItem key={color.value} value={color.value}>
                      <div className="flex items-center gap-2">
                        <div className={`w-3 h-3 rounded-full ${color.bgClass} ${color.borderClass} border`} />
                        {color.label}
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              
              <div className="flex items-center gap-1">
                <Checkbox
                  id={`comment-${index}`}
                  checked={option.requires_comment || false}
                  onCheckedChange={(checked) => updateOption(index, { requires_comment: checked === true })}
                />
                <label htmlFor={`comment-${index}`} className="text-xs text-muted-foreground whitespace-nowrap">
                  Kommentar
                </label>
              </div>

              <div className="flex items-center gap-1">
                <Checkbox
                  id={`recommended-${index}`}
                  checked={option.recommended || false}
                  onCheckedChange={(checked) => {
                    const shouldRecommend = checked === true;
                    const resetRecommendations = options.map((entry, entryIndex) =>
                      entryIndex === index
                        ? { ...entry, recommended: shouldRecommend }
                        : { ...entry, recommended: false, recommendation_reason: "" },
                    );
                    onChange(resetRecommendations);
                  }}
                />
                <label htmlFor={`recommended-${index}`} className="text-xs text-muted-foreground whitespace-nowrap">
                  Empfohlen
                </label>
              </div>
              
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => removeOption(index)}
                disabled={options.length <= 2}
                className="h-8 w-8 text-destructive hover:text-destructive"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
            
            <Input
              value={option.description || ""}
              onChange={(e) => updateOption(index, { description: e.target.value })}
              placeholder="Beschreibung (Tooltip beim Hovern)"
              className="h-7 text-xs ml-6 w-[calc(100%-1.5rem)]"
            />
            <div className="flex items-center gap-2 ml-6">
              <span className="text-xs text-muted-foreground whitespace-nowrap">Beschlusswert</span>
              <Select
                value={option.outcome ?? "auto"}
                onValueChange={(value) => updateOption(index, {
                  outcome: value === "auto" ? undefined : value as ResponseOption["outcome"],
                })}
              >
                <SelectTrigger className="h-7 w-48 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="auto">Automatisch aus Schlüssel</SelectItem>
                  <SelectItem value="accept">Zustimmung</SelectItem>
                  <SelectItem value="reject">Ablehnung</SelectItem>
                  <SelectItem value="neutral">Neutral (zählt nicht)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {option.recommended && (
              <Input
                value={option.recommendation_reason || ""}
                onChange={(e) => updateOption(index, { recommendation_reason: e.target.value })}
                placeholder="Begründung für Empfehlung (Tooltip)"
                className="h-7 text-xs ml-6 w-[calc(100%-1.5rem)]"
              />
            )}
          </div>
        ))}
      </div>
      
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={addOption}
        className="w-full"
      >
        <Plus className="h-4 w-4 mr-1" />
        Option hinzufügen
      </Button>
      
      <p className="text-xs text-muted-foreground">
        Mindestens 2 Optionen erforderlich. "Kommentar" bedeutet, dass bei Auswahl dieser Option ein Kommentar eingegeben werden muss.
        Der Beschlusswert legt fest, ob eine Option als Zustimmung, Ablehnung oder neutral in die Beschlussregel eingeht.
      </p>
    </div>
  );
};
