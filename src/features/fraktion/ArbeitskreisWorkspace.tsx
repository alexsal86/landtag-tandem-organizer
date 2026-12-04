import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BriefcaseBusiness, MessagesSquare, Plus, Save, Trash2, UserRound, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { roleLabel } from "@/features/permissions/catalog";
import { useActionPermission } from "@/hooks/useActionPermission";
import { useTenant } from "@/hooks/useTenant";
import { cn } from "@/lib/utils";
import {
  deleteArbeitskreis,
  deleteArbeitskreisThema,
  fetchArbeitskreisUebersicht,
  saveArbeitskreis,
  saveArbeitskreisThema,
  setArbeitskreisMitglied,
  setArbeitskreisSprecher,
  type Arbeitskreis,
  type ArbeitskreisKandidat,
  type ArbeitskreisRolle,
} from "./api";

const NONE = "__none__";
const MITGLIEDER_ROLLEN: Array<{ rolle: ArbeitskreisRolle; label: string; icon: typeof UserRound }> = [
  { rolle: "vorsitz", label: "Vorsitz", icon: UserRound },
  { rolle: "mitglied", label: "Mitglieder", icon: Users },
  { rolle: "parlamentarischer_berater", label: "Parlamentarische Berater", icon: BriefcaseBusiness },
];

function shortId(userId: string) {
  return userId.slice(0, 8);
}

function PersonSelect({
  kandidaten,
  value,
  onChange,
  disabled,
  label,
  allowEmpty = false,
}: {
  kandidaten: ArbeitskreisKandidat[];
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  label: string;
  allowEmpty?: boolean;
}) {
  return (
    <Select
      value={value || NONE}
      onValueChange={(next) => onChange(next === NONE ? "" : next)}
      disabled={disabled}
    >
      <SelectTrigger aria-label={label} className="w-full min-w-56">
        <SelectValue placeholder="Person auswählen" />
      </SelectTrigger>
      <SelectContent>
        {allowEmpty && <SelectItem value={NONE}>Nicht besetzt</SelectItem>}
        {kandidaten.map((kandidat) => (
          <SelectItem key={kandidat.user_id} value={kandidat.user_id}>
            {shortId(kandidat.user_id)} · {roleLabel(kandidat.rolle)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function ThemaZeile({
  circle,
  thema,
  kandidaten,
  canEdit,
  busy,
  onSpeaker,
  onDelete,
}: {
  circle: Arbeitskreis;
  thema: Arbeitskreis["themen"][number];
  kandidaten: ArbeitskreisKandidat[];
  canEdit: boolean;
  busy: boolean;
  onSpeaker: (themaId: string, userId: string | null) => void;
  onDelete: (themaId: string) => void;
}) {
  const sprecher = circle.sprecher.find((entry) => entry.thema_id === thema.id);
  return (
    <li className="space-y-2 rounded-md border p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-medium">{thema.bezeichnung}</p>
          {thema.beschreibung && <p className="text-sm text-muted-foreground">{thema.beschreibung}</p>}
        </div>
        {canEdit && (
          <Button variant="ghost" size="icon" aria-label={`Thema ${thema.bezeichnung} entfernen`}
            disabled={busy} onClick={() => onDelete(thema.id)}>
            <Trash2 className="h-4 w-4" />
          </Button>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="secondary">
          <MessagesSquare className="mr-1 h-3 w-3" /> Fachpolitischer Sprecher
        </Badge>
        {canEdit ? (
          <PersonSelect
            kandidaten={kandidaten}
            value={sprecher?.user_id ?? ""}
            label={`Sprecher für ${thema.bezeichnung}`}
            disabled={busy}
            allowEmpty
            onChange={(userId) => onSpeaker(thema.id, userId || null)}
          />
        ) : (
          <span className="text-sm">{sprecher ? shortId(sprecher.user_id) : "Nicht besetzt"}</span>
        )}
      </div>
    </li>
  );
}

function CircleDetail({
  circle,
  kandidaten,
  canManage,
  canManageMembers,
  canManageTopics,
  busy,
  onSave,
  onDelete,
  onAddThema,
  onDeleteThema,
  onSpeaker,
  onMember,
}: {
  circle: Arbeitskreis;
  kandidaten: ArbeitskreisKandidat[];
  canManage: boolean;
  canManageMembers: boolean;
  canManageTopics: boolean;
  busy: boolean;
  onSave: (input: { name: string; beschreibung: string | null; isActive: boolean }) => void;
  onDelete: () => void;
  onAddThema: (bezeichnung: string) => void;
  onDeleteThema: (themaId: string) => void;
  onSpeaker: (themaId: string, userId: string | null) => void;
  onMember: (userId: string, rolle: ArbeitskreisRolle, active: boolean) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(circle.name);
  const [beschreibung, setBeschreibung] = useState(circle.beschreibung ?? "");
  const [thema, setThema] = useState("");
  const [addPerson, setAddPerson] = useState<Record<string, string>>({});

  const members = (rolle: ArbeitskreisRolle) =>
    circle.mitglieder.filter((member) => member.rolle === rolle);

  return (
    <div className="space-y-5">
      <section className="space-y-3 rounded-lg border p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-lg font-semibold">{circle.name}</h3>
              <Badge variant={circle.is_active ? "default" : "secondary"}>
                {circle.is_active ? "Aktiv" : "Inaktiv"}
              </Badge>
            </div>
            {circle.beschreibung && <p className="mt-1 text-sm text-muted-foreground">{circle.beschreibung}</p>}
          </div>
          {canManage && (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" disabled={busy} onClick={() => setEditing((value) => !value)}>
                {editing ? "Bearbeitung schließen" : "Bearbeiten"}
              </Button>
              <Button variant="ghost" size="sm" disabled={busy}
                onClick={() => {
                  if (window.confirm(`Arbeitskreis „${circle.name}“ mit allen Themen und Zuordnungen löschen?`)) {
                    onDelete();
                  }
                }}>
                <Trash2 className="mr-1 h-4 w-4" /> Löschen
              </Button>
            </div>
          )}
        </div>
        {editing && canManage && (
          <form
            className="grid gap-3 border-t pt-3"
            onSubmit={(event) => {
              event.preventDefault();
              onSave({
                name,
                beschreibung: beschreibung.trim() || null,
                isActive: circle.is_active,
              });
              setEditing(false);
            }}
          >
            <div className="space-y-1">
              <Label htmlFor={`kreis-name-${circle.id}`}>Name</Label>
              <Input id={`kreis-name-${circle.id}`} value={name} maxLength={120}
                onChange={(event) => setName(event.target.value)} required />
            </div>
            <div className="space-y-1">
              <Label htmlFor={`kreis-beschreibung-${circle.id}`}>Beschreibung</Label>
              <Textarea id={`kreis-beschreibung-${circle.id}`} value={beschreibung} rows={3}
                onChange={(event) => setBeschreibung(event.target.value)} />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" size="sm" disabled={busy || !name.trim()}>
                <Save className="mr-1 h-4 w-4" /> Speichern
              </Button>
              <Button type="button" variant="outline" size="sm" disabled={busy}
                onClick={() => {
                  setName(circle.name);
                  setBeschreibung(circle.beschreibung ?? "");
                  setEditing(false);
                }}>
                Abbrechen
              </Button>
            </div>
          </form>
        )}
      </section>

      <section className="space-y-3 rounded-lg border p-4">
        <div>
          <h4 className="font-semibold">Themenzuordnungen</h4>
          <p className="text-sm text-muted-foreground">
            Themen und fachpolitische Sprecher des Arbeitskreises.
          </p>
        </div>
        {circle.themen.length === 0 ? (
          <p className="text-sm text-muted-foreground">Noch keine Themen zugeordnet.</p>
        ) : (
          <ul className="space-y-2">
            {circle.themen.map((entry) => (
              <ThemaZeile key={entry.id} circle={circle} thema={entry} kandidaten={kandidaten}
                canEdit={canManageTopics} busy={busy} onSpeaker={onSpeaker} onDelete={onDeleteThema} />
            ))}
          </ul>
        )}
        {canManageTopics && (
          <form className="flex flex-wrap gap-2 border-t pt-3"
            onSubmit={(event) => {
              event.preventDefault();
              if (!thema.trim()) return;
              onAddThema(thema.trim());
              setThema("");
            }}>
            <Input aria-label="Neues Thema" value={thema} maxLength={160}
              placeholder="Neues Thema, z. B. Haushalt" className="max-w-sm"
              onChange={(event) => setThema(event.target.value)} />
            <Button type="submit" size="sm" disabled={busy || !thema.trim()}>
              <Plus className="mr-1 h-4 w-4" /> Thema
            </Button>
          </form>
        )}
      </section>

      <section className="grid gap-4 rounded-lg border p-4 md:grid-cols-3">
        {MITGLIEDER_ROLLEN.map(({ rolle, label, icon: Icon }) => {
          const entries = members(rolle);
          return (
            <div key={rolle} className="space-y-3">
              <div className="flex items-center gap-2">
                <Icon className="h-4 w-4" />
                <h4 className="font-semibold">{label}</h4>
              </div>
              {entries.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nicht besetzt.</p>
              ) : (
                <ul className="space-y-2">
                  {entries.map((entry) => (
                    <li key={entry.id} className="flex items-center justify-between gap-2 rounded border px-2 py-1.5">
                      <span className="font-mono text-xs">{shortId(entry.user_id)}</span>
                      {canManageMembers && (
                        <Button variant="ghost" size="icon" className="h-6 w-6"
                          aria-label={`${label} entfernen`} disabled={busy}
                          onClick={() => onMember(entry.user_id, rolle, false)}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {canManageMembers && (
                <PersonSelect
                  kandidaten={kandidaten}
                  value={addPerson[rolle] ?? ""}
                  label={`${label} hinzufügen`}
                  disabled={busy}
                  onChange={(userId) => {
                    if (!userId) return;
                    onMember(userId, rolle, true);
                    setAddPerson((previous) => ({ ...previous, [rolle]: "" }));
                  }}
                />
              )}
            </div>
          );
        })}
      </section>
    </div>
  );
}

export function ArbeitskreisWorkspace() {
  const { currentTenant } = useTenant();
  const queryClient = useQueryClient();
  const read = useActionPermission("fraktion.arbeitskreise.read");
  const manage = useActionPermission("fraktion.arbeitskreise.manage");
  const members = useActionPermission("fraktion.arbeitskreise.members");
  const topics = useActionPermission("fraktion.arbeitskreise.topics");
  const tenantId = currentTenant?.id;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const overview = useQuery({
    queryKey: ["fraktion-arbeitskreise", tenantId],
    enabled: Boolean(tenantId && read.allowed),
    queryFn: () => fetchArbeitskreisUebersicht(tenantId!),
  });
  const circles = overview.data?.arbeitskreise ?? [];
  const kandidaten = overview.data?.kandidaten ?? [];
  const selected = circles.find((circle) => circle.id === selectedId) ?? circles[0] ?? null;

  async function run(action: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await action();
      await queryClient.invalidateQueries({ queryKey: ["fraktion-arbeitskreise", tenantId] });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Die Änderung konnte nicht gespeichert werden.");
    } finally {
      setBusy(false);
    }
  }

  if (!read.allowed) {
    return <p role="status">Für Arbeitskreise fehlt die Freigabe.</p>;
  }

  return (
    <section className="space-y-4" aria-labelledby="arbeitskreise-heading">
      <div>
        <h2 id="arbeitskreise-heading" className="text-lg font-semibold">Arbeitskreise</h2>
        <p className="text-sm text-muted-foreground">
          Mitgliedschaften, Vorsitz, fachpolitische Sprecher, parlamentarische Berater und Themen.
        </p>
      </div>
      {error && <p role="alert" className="rounded border border-destructive/40 p-3 text-sm text-destructive">{error}</p>}
      {overview.isError && <p role="alert">Arbeitskreise konnten nicht geladen werden.</p>}
      {overview.isLoading && <p role="status">Arbeitskreise werden geladen …</p>}

      <div className="grid gap-4 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <aside className="space-y-3 rounded-lg border p-3">
          <h3 className="font-semibold">Übersicht</h3>
          {circles.length === 0 ? (
            <p className="text-sm text-muted-foreground">Noch kein Arbeitskreis angelegt.</p>
          ) : (
            <ul className="space-y-1">
              {circles.map((circle) => (
                <li key={circle.id}>
                  <button type="button" onClick={() => setSelectedId(circle.id)}
                    className={cn(
                      "w-full rounded-md px-3 py-2 text-left text-sm transition-colors",
                      selected?.id === circle.id ? "bg-primary text-primary-foreground" : "hover:bg-muted",
                      !circle.is_active && selected?.id !== circle.id && "text-muted-foreground",
                    )}>
                    <span className="block font-medium">{circle.name}</span>
                    <span className="block text-xs opacity-80">
                      {circle.themen.length} Themen · {circle.mitglieder.length} Personen
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {manage.allowed && (
            <form className="space-y-2 border-t pt-3"
              onSubmit={(event) => {
                event.preventDefault();
                if (!newName.trim()) return;
                void run(async () => {
                  const id = await saveArbeitskreis(tenantId!, {
                    name: newName.trim(),
                    beschreibung: newDescription.trim() || null,
                  });
                  setSelectedId(id);
                  setNewName("");
                  setNewDescription("");
                });
              }}>
              <Label htmlFor="neuer-arbeitskreis">Neuer Arbeitskreis</Label>
              <Input id="neuer-arbeitskreis" value={newName} maxLength={120}
                placeholder="Name" onChange={(event) => setNewName(event.target.value)} />
              <Textarea value={newDescription} rows={2} placeholder="Kurzbeschreibung"
                onChange={(event) => setNewDescription(event.target.value)} />
              <Button type="submit" size="sm" className="w-full" disabled={busy || !newName.trim()}>
                <Plus className="mr-1 h-4 w-4" /> Anlegen
              </Button>
            </form>
          )}
        </aside>

        <div className="min-w-0">
          {selected ? (
            <CircleDetail
              key={selected.id}
              circle={selected}
              kandidaten={kandidaten}
              canManage={manage.allowed}
              canManageMembers={members.allowed}
              canManageTopics={topics.allowed}
              busy={busy}
              onSave={(input) => void run(() => saveArbeitskreis(tenantId!, { ...input, id: selected.id }))}
              onDelete={() => void run(async () => {
                await deleteArbeitskreis(tenantId!, selected.id);
                setSelectedId(null);
              })}
              onAddThema={(bezeichnung) => void run(() =>
                saveArbeitskreisThema(tenantId!, selected.id, { bezeichnung }))}
              onDeleteThema={(themaId) => void run(() =>
                deleteArbeitskreisThema(tenantId!, selected.id, themaId))}
              onSpeaker={(themaId, userId) => void run(() =>
                setArbeitskreisSprecher(tenantId!, selected.id, themaId, userId))}
              onMember={(userId, rolle, active) => void run(() =>
                setArbeitskreisMitglied(tenantId!, selected.id, userId, rolle, active))}
            />
          ) : (
            <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
              {manage.allowed
                ? "Legen Sie links den ersten Arbeitskreis an."
                : "Für diesen Arbeitsbereich ist noch kein Arbeitskreis eingerichtet."}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
