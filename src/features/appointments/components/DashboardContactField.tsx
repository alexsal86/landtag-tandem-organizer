import { Button } from "@/components/ui/button";
import { ContactSelector } from "@/features/contacts/components/ContactSelector";

export function DashboardContactField({ value, onChange }: {
  value?: string | null;
  onChange: (contactId: string | null) => void;
}) {
  return (
    <div className="space-y-1">
      <p className="text-sm font-medium">Ansprechperson</p>
      <div className="flex flex-wrap items-center gap-2">
        <ContactSelector key={value ?? "office"} selectedContactId={value ?? undefined}
          placeholder="Kontakt auswählen" onSelect={contact => onChange(contact.id)} />
        {value && <Button type="button" variant="ghost" size="sm" onClick={() => onChange(null)}>Eigenes Büro verwenden</Button>}
      </div>
      <p className="text-xs text-muted-foreground">Ohne Auswahl ist das eigene Büro die Anlaufstelle.</p>
    </div>
  );
}
