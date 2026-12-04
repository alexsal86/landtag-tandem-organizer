import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BriefcaseBusiness,
  CalendarClock,
  CheckCircle2,
  Link2,
  MessagesSquare,
  Plus,
  Save,
  Trash2,
  UserCheck,
  UserRound,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useFraktionTaskOptions } from "./useFraktionTaskOptions";
import { loadDecisionPage } from "@/features/decisions/api";
import { LawSearchBar } from "@/features/knowledge/laws/components/LawSearchBar";
import { roleLabel } from "@/features/permissions/catalog";
import { useActionPermission } from "@/hooks/useActionPermission";
import { useTenant } from "@/hooks/useTenant";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import {
  completeArbeitskreisFrist,
  completeArbeitskreisWiedervorlage,
  deleteArbeitskreis,
  deleteArbeitskreisThema,
  deleteArbeitskreisZiel,
  fetchArbeitskreisUebersicht,
  saveArbeitskreis,
  saveArbeitskreisFrist,
  saveArbeitskreisThema,
  saveArbeitskreisWiedervorlage,
  saveArbeitskreisZiel,
  setArbeitskreisMitglied,
  setArbeitskreisSprecher,
  setArbeitskreisZustaendigkeit,
  type Arbeitskreis,
  type ArbeitskreisFristArt,
  type ArbeitskreisKandidat,
  type ArbeitskreisRolle,
  type ArbeitskreisZielArt,
  type ArbeitskreisZustaendigkeitRolle,
} from "./api";
import { fetchBeraterOverview } from "./beraterApi";

const NONE = "__none__";
const MITGLIEDER_ROLLEN: Array<{ rolle: ArbeitskreisRolle; label: string; icon: typeof UserRound }> = [
  { rolle: "vorsitz", label: "Vorsitz", icon: UserRound },
  { rolle: "mitglied", label: "Mitglieder", icon: Users },
  { rolle: "parlamentarischer_berater", label: "Parlamentarische Berater", icon: BriefcaseBusiness },
];

const ZIEL_ARTEN: Array<{ art: ArbeitskreisZielArt; label: string }> = [
  { art: "gesetzesvorhaben", label: "Gesetzesvorhaben" },
  { art: "parlis_vorgang", label: "PARLIS-Vorgang" },
  { art: "dossier", label: "Dossier" },
  { art: "beratungsvorgang", label: "Beratungsvorgang" },
  { art: "fachvermerk", label: "Fachvermerk" },
  { art: "entscheidung", label: "Entscheidung" },
  { art: "aufgabe", label: "Aufgabe" },
];

const ZIEL_ART_LABELS: Record<ArbeitskreisZielArt, string> = Object.fromEntries(
  ZIEL_ARTEN.map((entry) => [entry.art, entry.label]),
) as Record<ArbeitskreisZielArt, string>;

const FRIST_ARTEN: Array<{ art: ArbeitskreisFristArt; label: string }> = [
  { art: "stellungnahme", label: "Stellungnahme" },
  { art: "ausschuss", label: "Ausschuss" },
  { art: "kabinett", label: "Kabinett" },
  { art: "parlament", label: "Parlament" },
  { art: "sonstiges", label: "Sonstiges" },
];

const ZUSTAENDIGKEITS_ROLLEN: Array<{ rolle: ArbeitskreisZustaendigkeitRolle; label: string }> = [
  { rolle: "federfuehrung", label: "Federführung" },
  { rolle: "mitwirkung", label: "Mitwirkung" },
  { rolle: "bericht", label: "Bericht" },
];

type ZielOption = { id: string; label: string };

type ZielListen = {
  dossiers: ZielOption[];
  beratungsvorgaenge: ZielOption[];
  entscheidungen: ZielOption[];
  aufgaben: ZielOption[];
};

function shortId(userId: string) {
  return userId.slice(0, 8);
}

function formatDay(value: string | null | undefined) {
  if (!value) return "";
  const [year, month, day] = value.slice(0, 10).split("-");
  return `${day}.${month}.${year}`;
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

function OptionSelect({
  options,
  value,
  onChange,
  disabled,
  label,
  placeholder,
}: {
  options: ZielOption[];
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  label: string;
  placeholder: string;
}) {
  return (
    <Select value={value} onValueChange={onChange} disabled={disabled || options.length === 0}>
      <SelectTrigger aria-label={label} className="w-full min-w-56">
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.id} value={option.id}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Rechtsakt-Auswahl für Gesetzesvorhaben und Fachvermerke des Arbeitskreises. */
function ActPicker({
  label,
  value,
  onChange,
  disabled,
  hint,
}: {
  label: string;
  value: string;
  onChange: (actId: string) => void;
  disabled?: boolean;
  hint?: string;
}) {
  const [query, setQuery] = useState("");
  return (
    <div className="space-y-1">
      <Label>{label}</Label>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      <LawSearchBar
        query={query}
        onQueryChange={setQuery}
        onOpenAct={(actId) => {
          onChange(actId);
          setQuery("");
        }}
      />
      <p className="text-xs text-muted-foreground">
        {value ? (
          <>Gewählt: <span className="font-mono">{shortId(value)}</span></>
        ) : (
          "Noch kein Rechtsakt gewählt."
        )}
      </p>
      {disabled && <p className="text-xs text-muted-foreground">Auswahl ist derzeit gesperrt.</p>}
    </div>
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
  zielListen,
  canManage,
  canManageMembers,
  canManageTopics,
  canManageLinks,
  canManageResponsibilities,
  canManageDeadlines,
  busy,
  onSave,
  onDelete,
  onAddThema,
  onDeleteThema,
  onSpeaker,
  onMember,
  onLink,
  onUnlink,
  onResponsibility,
  onDeadline,
  onDeadlineDone,
  onResubmission,
  onResubmissionDone,
}: {
  circle: Arbeitskreis;
  kandidaten: ArbeitskreisKandidat[];
  zielListen: ZielListen;
  canManage: boolean;
  canManageMembers: boolean;
  canManageTopics: boolean;
  canManageLinks: boolean;
  canManageResponsibilities: boolean;
  canManageDeadlines: boolean;
  busy: boolean;
  onSave: (input: { name: string; beschreibung: string | null; isActive: boolean }) => void;
  onDelete: () => void;
  onAddThema: (bezeichnung: string) => void;
  onDeleteThema: (themaId: string) => void;
  onSpeaker: (themaId: string, userId: string | null) => void;
  onMember: (userId: string, rolle: ArbeitskreisRolle, active: boolean) => void;
  onLink: (input: {
    zielArt: ArbeitskreisZielArt;
    zielId: string | null;
    zielKey: string | null;
    bezeichnung: string;
    notiz: string | null;
  }) => void;
  onUnlink: (id: string) => void;
  onResponsibility: (input: {
    userId: string;
    rolle: ArbeitskreisZustaendigkeitRolle;
    verknuepfungId: string | null;
    themaId: string | null;
    active: boolean;
  }) => void;
  onDeadline: (input: {
    bezeichnung: string;
    fristArt: ArbeitskreisFristArt;
    faelligAm: string;
    verantwortlichUserId: string | null;
    notiz: string | null;
    verknuepfungId: string | null;
    themaId: string | null;
  }) => void;
  onDeadlineDone: (id: string) => void;
  onResubmission: (input: {
    faelligAm: string;
    notiz: string | null;
    verknuepfungId: string;
  }) => void;
  onResubmissionDone: (id: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(circle.name);
  const [beschreibung, setBeschreibung] = useState(circle.beschreibung ?? "");
  const [thema, setThema] = useState("");
  const [addPerson, setAddPerson] = useState<Record<string, string>>({});

  const [zielArt, setZielArt] = useState<ArbeitskreisZielArt>("gesetzesvorhaben");
  const [zielBezeichnung, setZielBezeichnung] = useState("");
  const [zielNotiz, setZielNotiz] = useState("");
  const [zielId, setZielId] = useState("");
  const [zielActId, setZielActId] = useState("");
  const [parlisLegislatur, setParlisLegislatur] = useState("");
  const [parlisVorgang, setParlisVorgang] = useState("");

  const [zustaendigPerson, setZustaendigPerson] = useState("");
  const [zustaendigRolle, setZustaendigRolle] =
    useState<ArbeitskreisZustaendigkeitRolle>("mitwirkung");
  const [zustaendigScope, setZustaendigScope] = useState("");

  const [fristBezeichnung, setFristBezeichnung] = useState("");
  const [fristArt, setFristArt] = useState<ArbeitskreisFristArt>("stellungnahme");
  const [fristAm, setFristAm] = useState("");
  const [fristPerson, setFristPerson] = useState("");
  const [fristScope, setFristScope] = useState("");

  const [wiedervorlageAm, setWiedervorlageAm] = useState("");
  const [wiedervorlageScope, setWiedervorlageScope] = useState("");

  const members = (rolle: ArbeitskreisRolle) =>
    circle.mitglieder.filter((member) => member.rolle === rolle);

  const scopeOptionen: ZielOption[] = [
    ...circle.verknuepfungen.map((ziel) => ({
      id: `verknuepfung:${ziel.id}`,
      label: `${ZIEL_ART_LABELS[ziel.ziel_art]} · ${ziel.bezeichnung}`,
    })),
    ...circle.themen.map((entry) => ({
      id: `thema:${entry.id}`,
      label: `Thema · ${entry.bezeichnung}`,
    })),
  ];

  const scopeTeile = (scope: string) => {
    const [kind, id] = scope.split(":");
    return {
      verknuepfungId: kind === "verknuepfung" ? id : null,
      themaId: kind === "thema" ? id : null,
    };
  };

  const aktuelleZielOptionen = (): ZielOption[] => {
    switch (zielArt) {
      case "dossier":
        return zielListen.dossiers;
      case "beratungsvorgang":
        return zielListen.beratungsvorgaenge;
      case "entscheidung":
        return zielListen.entscheidungen;
      case "aufgabe":
        return zielListen.aufgaben;
      default:
        return [];
    }
  };

  function zielAbsenden() {
    if (!zielBezeichnung.trim()) return;
    if (zielArt === "parlis_vorgang") {
      const legislature = Number.parseInt(parlisLegislatur, 10);
      if (!Number.isInteger(legislature) || !parlisVorgang.trim()) return;
      onLink({
        zielArt,
        zielId: null,
        zielKey: `${legislature}:${parlisVorgang.trim()}`,
        bezeichnung: zielBezeichnung.trim(),
        notiz: zielNotiz.trim() || null,
      });
    } else if (zielArt === "gesetzesvorhaben" || zielArt === "fachvermerk") {
      if (!zielActId) return;
      onLink({
        zielArt,
        zielId: zielActId,
        zielKey: null,
        bezeichnung: zielBezeichnung.trim(),
        notiz: zielNotiz.trim() || null,
      });
    } else {
      if (!zielId) return;
      onLink({
        zielArt,
        zielId,
        zielKey: null,
        bezeichnung: zielBezeichnung.trim(),
        notiz: zielNotiz.trim() || null,
      });
    }
    setZielBezeichnung("");
    setZielNotiz("");
    setZielId("");
    setZielActId("");
    setParlisLegislatur("");
    setParlisVorgang("");
  }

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
          <h4 className="font-semibold">Fachliche Verknüpfungen</h4>
          <p className="text-sm text-muted-foreground">
            Verweise auf Gesetzesvorhaben, PARLIS-Vorgänge, Dossiers, Beratungsvorgänge,
            Fachvermerke, Entscheidungen und Aufgaben. Eine Zuordnung verleiht keine Zugriffsrechte;
            sichtbar bleiben nur Ziele, die Sie bereits lesen dürfen.
          </p>
        </div>
        {circle.verknuepfungen.length === 0 ? (
          <p className="text-sm text-muted-foreground">Noch keine fachlichen Verknüpfungen.</p>
        ) : (
          <ul className="space-y-2">
            {circle.verknuepfungen.map((ziel) => (
              <li key={ziel.id} className="flex flex-wrap items-start justify-between gap-2 rounded-md border p-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline">{ZIEL_ART_LABELS[ziel.ziel_art]}</Badge>
                    <span className="font-medium">{ziel.bezeichnung}</span>
                  </div>
                  {ziel.ziel_key && <p className="font-mono text-xs text-muted-foreground">{ziel.ziel_key}</p>}
                  {ziel.notiz && <p className="text-sm text-muted-foreground">{ziel.notiz}</p>}
                </div>
                {canManageLinks && (
                  <Button variant="ghost" size="icon" aria-label={`Verknüpfung ${ziel.bezeichnung} entfernen`}
                    disabled={busy} onClick={() => onUnlink(ziel.id)}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        {canManageLinks && (
          <form
            className="grid gap-3 border-t pt-3"
            onSubmit={(event) => {
              event.preventDefault();
              zielAbsenden();
            }}
          >
            <div className="grid gap-3 md:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor={`ziel-art-${circle.id}`}>Art des Ziels</Label>
                <Select value={zielArt} onValueChange={(value) => {
                  setZielArt(value as ArbeitskreisZielArt);
                  setZielId("");
                  setZielActId("");
                }}>
                  <SelectTrigger id={`ziel-art-${circle.id}`}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ZIEL_ARTEN.map((entry) => (
                      <SelectItem key={entry.art} value={entry.art}>{entry.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor={`ziel-bezeichnung-${circle.id}`}>Bezeichnung</Label>
                <Input id={`ziel-bezeichnung-${circle.id}`} value={zielBezeichnung} maxLength={200}
                  placeholder="z. B. Eckpunkte zum Haushalt"
                  onChange={(event) => setZielBezeichnung(event.target.value)} required />
              </div>
            </div>
            {(zielArt === "gesetzesvorhaben" || zielArt === "fachvermerk") && (
              <ActPicker
                label={zielArt === "fachvermerk"
                  ? "Rechtsvorschrift des Fachvermerks"
                  : "Rechtsakt des Gesetzesvorhabens"}
                value={zielActId}
                onChange={setZielActId}
                disabled={busy}
                hint={zielArt === "fachvermerk"
                  ? "Verknüpft werden kann nur ein Vermerk der eigenen Fraktion; fehlt einer, verweigert der Server die Zuordnung."
                  : undefined}
              />
            )}
            {zielArt === "parlis_vorgang" ? (
              <div className="grid gap-3 md:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor={`parlis-legislatur-${circle.id}`}>Legislaturperiode</Label>
                  <Input id={`parlis-legislatur-${circle.id}`} value={parlisLegislatur}
                    inputMode="numeric" placeholder="z. B. 21"
                    onChange={(event) => setParlisLegislatur(event.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor={`parlis-vorgang-${circle.id}`}>Vorgangs-ID</Label>
                  <Input id={`parlis-vorgang-${circle.id}`} value={parlisVorgang}
                    placeholder="z. B. 123456"
                    onChange={(event) => setParlisVorgang(event.target.value)} />
                </div>
              </div>
            ) : zielArt !== "gesetzesvorhaben" && zielArt !== "fachvermerk" && (
              <div className="space-y-1">
                <Label>Ziel</Label>
                <OptionSelect
                  options={aktuelleZielOptionen()}
                  value={zielId}
                  onChange={setZielId}
                  label="Ziel auswählen"
                  placeholder={busy ? "Wird geladen …" : "Kein Ziel verfügbar"}
                  disabled={busy}
                />
              </div>
            )}
            <div className="space-y-1">
              <Label htmlFor={`ziel-notiz-${circle.id}`}>Notiz</Label>
              <Textarea id={`ziel-notiz-${circle.id}`} value={zielNotiz} rows={2} maxLength={4000}
                onChange={(event) => setZielNotiz(event.target.value)} />
            </div>
            <div>
              <Button type="submit" size="sm" disabled={busy || !zielBezeichnung.trim()}>
                <Link2 className="mr-1 h-4 w-4" /> Verknüpfen
              </Button>
            </div>
          </form>
        )}
      </section>

      <section className="space-y-3 rounded-lg border p-4">
        <div>
          <h4 className="font-semibold">Zuständigkeiten</h4>
          <p className="text-sm text-muted-foreground">
            Federführung, Mitwirkung und Bericht je Verknüpfung oder Thema des Arbeitskreises.
          </p>
        </div>
        {circle.zustaendigkeiten.length === 0 ? (
          <p className="text-sm text-muted-foreground">Noch keine Zuständigkeit zugeordnet.</p>
        ) : (
          <ul className="space-y-2">
            {circle.zustaendigkeiten.map((entry) => (
              <li key={entry.id} className="flex items-center justify-between gap-2 rounded border px-3 py-1.5">
                <span className="text-sm">
                  <span className="font-mono text-xs">{shortId(entry.user_id)}</span> ·{" "}
                  {ZUSTAENDIGKEITS_ROLLEN.find((rolle) => rolle.rolle === entry.rolle)?.label ?? entry.rolle}
                </span>
                {canManageResponsibilities && (
                  <Button variant="ghost" size="icon" className="h-6 w-6"
                    aria-label="Zuständigkeit entfernen" disabled={busy}
                    onClick={() => onResponsibility({
                      userId: entry.user_id,
                      rolle: entry.rolle,
                      verknuepfungId: entry.verknuepfung_id,
                      themaId: entry.thema_id,
                      active: false,
                    })}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        {canManageResponsibilities && (
          <form
            className="grid gap-3 border-t pt-3 md:grid-cols-3"
            onSubmit={(event) => {
              event.preventDefault();
              if (!zustaendigPerson || !zustaendigScope) return;
              const scope = scopeTeile(zustaendigScope);
              onResponsibility({
                userId: zustaendigPerson,
                rolle: zustaendigRolle,
                verknuepfungId: scope.verknuepfungId,
                themaId: scope.themaId,
                active: true,
              });
              setZustaendigPerson("");
              setZustaendigScope("");
            }}
          >
            <div className="space-y-1">
              <Label>Person</Label>
              <PersonSelect kandidaten={kandidaten} value={zustaendigPerson}
                onChange={setZustaendigPerson} label="Zuständige Person" disabled={busy} />
            </div>
            <div className="space-y-1">
              <Label>Rolle</Label>
              <Select value={zustaendigRolle}
                onValueChange={(value) => setZustaendigRolle(value as ArbeitskreisZustaendigkeitRolle)}>
                <SelectTrigger aria-label="Zuständigkeitsrolle">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ZUSTAENDIGKEITS_ROLLEN.map((entry) => (
                    <SelectItem key={entry.rolle} value={entry.rolle}>{entry.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Verknüpfung oder Thema</Label>
              <OptionSelect options={scopeOptionen} value={zustaendigScope}
                onChange={setZustaendigScope} label="Verknüpfung oder Thema"
                placeholder="Keine Verknüpfung vorhanden" disabled={busy} />
            </div>
            <div className="md:col-span-3">
              <Button type="submit" size="sm"
                disabled={busy || !zustaendigPerson || !zustaendigScope}>
                <UserCheck className="mr-1 h-4 w-4" /> Zuständigkeit zuordnen
              </Button>
            </div>
          </form>
        )}
      </section>

      <section className="space-y-3 rounded-lg border p-4">
        <div>
          <h4 className="font-semibold">Parlamentarische Fristen</h4>
          <p className="text-sm text-muted-foreground">
            Fristen des Arbeitskreises, etwa Stellungnahmen, Ausschuss- oder Kabinettstermine.
          </p>
        </div>
        {circle.fristen.length === 0 ? (
          <p className="text-sm text-muted-foreground">Noch keine Frist gesetzt.</p>
        ) : (
          <ul className="space-y-2">
            {circle.fristen.map((frist) => (
              <li key={frist.id} className={cn(
                "flex flex-wrap items-start justify-between gap-2 rounded-md border p-3",
                frist.ueberfaellig && "border-destructive/50",
              )}>
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{frist.bezeichnung}</span>
                    <Badge variant={frist.erledigt_am ? "secondary" : frist.ueberfaellig ? "destructive" : "outline"}>
                      {frist.erledigt_am
                        ? "Erledigt"
                        : frist.ueberfaellig
                          ? "Überfällig"
                          : formatDay(frist.faellig_am)}
                    </Badge>
                    <span className="text-xs text-muted-foreground">
                      {FRIST_ARTEN.find((art) => art.art === frist.frist_art)?.label ?? frist.frist_art}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Fällig {formatDay(frist.faellig_am)}
                    {frist.verantwortlich_user_id
                      ? ` · verantwortlich ${shortId(frist.verantwortlich_user_id)}`
                      : ""}
                  </p>
                  {frist.notiz && <p className="text-sm text-muted-foreground">{frist.notiz}</p>}
                </div>
                {canManageDeadlines && !frist.erledigt_am && (
                  <Button variant="outline" size="sm" disabled={busy}
                    onClick={() => onDeadlineDone(frist.id)}>
                    <CheckCircle2 className="mr-1 h-4 w-4" /> Erledigt
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        {canManageDeadlines && (
          <form
            className="grid gap-3 border-t pt-3 md:grid-cols-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (!fristBezeichnung.trim() || !fristAm || !fristScope) return;
              const scope = scopeTeile(fristScope);
              onDeadline({
                bezeichnung: fristBezeichnung.trim(),
                fristArt,
                faelligAm: fristAm,
                verantwortlichUserId: fristPerson || null,
                notiz: null,
                verknuepfungId: scope.verknuepfungId,
                themaId: scope.themaId,
              });
              setFristBezeichnung("");
              setFristAm("");
              setFristPerson("");
              setFristScope("");
            }}
          >
            <div className="space-y-1">
              <Label htmlFor={`frist-bezeichnung-${circle.id}`}>Bezeichnung</Label>
              <Input id={`frist-bezeichnung-${circle.id}`} value={fristBezeichnung} maxLength={200}
                onChange={(event) => setFristBezeichnung(event.target.value)} required />
            </div>
            <div className="space-y-1">
              <Label htmlFor={`frist-art-${circle.id}`}>Fristart</Label>
              <Select value={fristArt} onValueChange={(value) => setFristArt(value as ArbeitskreisFristArt)}>
                <SelectTrigger id={`frist-art-${circle.id}`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {FRIST_ARTEN.map((entry) => (
                    <SelectItem key={entry.art} value={entry.art}>{entry.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor={`frist-am-${circle.id}`}>Fällig am</Label>
              <Input id={`frist-am-${circle.id}`} type="date" value={fristAm}
                onChange={(event) => setFristAm(event.target.value)} required />
            </div>
            <div className="space-y-1">
              <Label>Verantwortlich</Label>
              <PersonSelect kandidaten={kandidaten} value={fristPerson}
                onChange={setFristPerson} label="Verantwortliche Person" disabled={busy} allowEmpty />
            </div>
            <div className="space-y-1 md:col-span-2">
              <Label>Verknüpfung oder Thema</Label>
              <OptionSelect options={scopeOptionen} value={fristScope}
                onChange={setFristScope} label="Verknüpfung oder Thema der Frist"
                placeholder="Keine Verknüpfung vorhanden" disabled={busy} />
            </div>
            <div className="md:col-span-2">
              <Button type="submit" size="sm"
                disabled={busy || !fristBezeichnung.trim() || !fristAm || !fristScope}>
                <CalendarClock className="mr-1 h-4 w-4" /> Frist setzen
              </Button>
            </div>
          </form>
        )}
      </section>

      <section className="space-y-3 rounded-lg border p-4">
        <div>
          <h4 className="font-semibold">Meine Wiedervorlagen</h4>
          <p className="text-sm text-muted-foreground">
            Persönlich: nur Sie sehen Ihre Wiedervorlagen zu diesem Arbeitskreis.
          </p>
        </div>
        {circle.wiedervorlagen.length === 0 ? (
          <p className="text-sm text-muted-foreground">Keine eigene Wiedervorlage.</p>
        ) : (
          <ul className="space-y-2">
            {circle.wiedervorlagen.map((entry) => (
              <li key={entry.id} className="flex flex-wrap items-center justify-between gap-2 rounded border px-3 py-1.5">
                <span className="text-sm">
                  {formatDay(entry.faellig_am)}
                  {entry.ueberfaellig && !entry.erledigt_am && " · überfällig"}
                  {entry.erledigt_am && " · erledigt"}
                  {entry.notiz ? ` · ${entry.notiz}` : ""}
                </span>
                {!entry.erledigt_am && (
                  <Button variant="outline" size="sm" disabled={busy}
                    onClick={() => onResubmissionDone(entry.id)}>
                    <CheckCircle2 className="mr-1 h-4 w-4" /> Erledigt
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        <form
          className="grid gap-3 border-t pt-3 md:grid-cols-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (!wiedervorlageAm || !wiedervorlageScope) return;
            onResubmission({
              faelligAm: wiedervorlageAm,
              notiz: null,
              verknuepfungId: wiedervorlageScope,
            });
            setWiedervorlageAm("");
            setWiedervorlageScope("");
          }}
        >
          <div className="space-y-1">
            <Label htmlFor={`wiedervorlage-am-${circle.id}`}>Wiedervorlage am</Label>
            <Input id={`wiedervorlage-am-${circle.id}`} type="date" value={wiedervorlageAm}
              onChange={(event) => setWiedervorlageAm(event.target.value)} required />
          </div>
          <div className="space-y-1">
            <Label>Verknüpfung</Label>
            <OptionSelect
              options={circle.verknuepfungen.map((ziel) => ({
                id: ziel.id,
                label: `${ZIEL_ART_LABELS[ziel.ziel_art]} · ${ziel.bezeichnung}`,
              }))}
              value={wiedervorlageScope}
              onChange={setWiedervorlageScope}
              label="Verknüpfung der Wiedervorlage"
              placeholder="Erst eine Verknüpfung anlegen"
              disabled={busy}
            />
          </div>
          <div className="flex items-end">
            <Button type="submit" size="sm" disabled={busy || !wiedervorlageAm || !wiedervorlageScope}>
              <CalendarClock className="mr-1 h-4 w-4" /> Wiedervorlegen
            </Button>
          </div>
        </form>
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
  const links = useActionPermission("fraktion.arbeitskreise.links");
  const responsibilities = useActionPermission("fraktion.arbeitskreise.responsibilities");
  const deadlines = useActionPermission("fraktion.arbeitskreise.deadlines");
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
  // Nur lesende Auswahl: der Arbeitskreis legt keine Dossier-Prüfaufgaben an.
  const dossiers = useQuery({
    queryKey: ["fraktion-arbeitskreis-dossiers", tenantId],
    enabled: Boolean(tenantId && read.allowed && links.allowed),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("dossiers")
        .select("id, title")
        .eq("tenant_id", tenantId!)
        .order("title");
      if (error) throw error;
      return data as Array<{ id: string; title: string }>;
    },
  });
  const beratungsvorgaenge = useQuery({
    queryKey: ["fraktion-berater-ziele", tenantId],
    enabled: Boolean(tenantId && read.allowed && links.allowed),
    queryFn: () => fetchBeraterOverview(tenantId!),
  });
  const entscheidungen = useQuery({
    queryKey: ["fraktion-arbeitskreis-entscheidungen", tenantId],
    enabled: Boolean(tenantId && read.allowed && links.allowed),
    queryFn: () => loadDecisionPage({ tenantId, bucket: "open", limit: 50 }),
  });
  const aufgabenOptionen = useFraktionTaskOptions(tenantId, Boolean(tenantId && read.allowed && links.allowed));

  const zielListen: ZielListen = {
    dossiers: (dossiers.data ?? []).map((dossier) => ({ id: dossier.id, label: dossier.title })),
    beratungsvorgaenge: (beratungsvorgaenge.data ?? []).map((vorgang) => ({
      id: vorgang.id,
      label: vorgang.titel,
    })),
    entscheidungen: (entscheidungen.data?.decisions ?? []).map((decision) => ({
      id: decision.id,
      label: decision.title,
    })),
    aufgaben: (aufgabenOptionen.data ?? []).map((task) => ({ id: task.id, label: task.title })),
  };

  const circles = overview.data?.arbeitskreise ?? [];
  const kandidaten = overview.data?.kandidaten ?? [];
  const meineWiedervorlagen = overview.data?.meine_wiedervorlagen ?? [];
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
          Mitgliedschaften, Vorsitz, fachpolitische Sprecher, Zuständigkeiten, Fristen, persönliche
          Wiedervorlagen und fachliche Verknüpfungen zu Gesetzesvorhaben, PARLIS-Vorgängen,
          Dossiers, Beratungsvorgängen, Fachvermerken, Entscheidungen und Aufgaben.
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
              {circles.map((circle) => {
                const offeneFristen = circle.fristen.filter((frist) => !frist.erledigt_am);
                const ueberfaellig = offeneFristen.filter((frist) => frist.ueberfaellig).length;
                return (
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
                      <span className="mt-1 flex flex-wrap gap-1 text-xs">
                        <Badge variant="outline" className="font-normal">
                          {circle.verknuepfungen.length} Verknüpfungen
                        </Badge>
                        <Badge variant={ueberfaellig > 0 ? "destructive" : "outline"} className="font-normal">
                          {offeneFristen.length} Fristen
                          {ueberfaellig > 0 ? ` · ${ueberfaellig} überfällig` : ""}
                        </Badge>
                        <Badge variant="outline" className="font-normal">
                          {circle.wiedervorlagen.filter((entry) => !entry.erledigt_am).length} eigene
                        </Badge>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          {meineWiedervorlagen.length > 0 && (
            <div className="space-y-2 border-t pt-3">
              <h4 className="text-sm font-semibold">Meine Wiedervorlagen</h4>
              <ul className="space-y-1 text-sm">
                {meineWiedervorlagen.map((entry) => (
                  <li key={entry.id} className={cn(
                    "rounded border px-2 py-1",
                    entry.ueberfaellig && "border-destructive/40 text-destructive",
                  )}>
                    <button type="button" className="w-full text-left"
                      onClick={() => entry.arbeitskreis_id && setSelectedId(entry.arbeitskreis_id)}>
                      <span className="block font-medium">
                        {formatDay(entry.faellig_am)} · {entry.arbeitskreis_name}
                      </span>
                      {entry.notiz && <span className="block text-xs text-muted-foreground">{entry.notiz}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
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
              zielListen={zielListen}
              canManage={manage.allowed}
              canManageMembers={members.allowed}
              canManageTopics={topics.allowed}
              canManageLinks={links.allowed}
              canManageResponsibilities={responsibilities.allowed}
              canManageDeadlines={deadlines.allowed}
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
              onLink={(input) => void run(() =>
                saveArbeitskreisZiel(tenantId!, selected.id, input))}
              onUnlink={(id) => void run(() =>
                deleteArbeitskreisZiel(tenantId!, selected.id, id))}
              onResponsibility={(input) => void run(() =>
                setArbeitskreisZustaendigkeit(tenantId!, selected.id, input))}
              onDeadline={(input) => void run(() =>
                saveArbeitskreisFrist(tenantId!, selected.id, input))}
              onDeadlineDone={(id) => void run(() =>
                completeArbeitskreisFrist(tenantId!, selected.id, id))}
              onResubmission={(input) => void run(() =>
                saveArbeitskreisWiedervorlage(tenantId!, selected.id, input))}
              onResubmissionDone={(id) => void run(() =>
                completeArbeitskreisWiedervorlage(tenantId!, selected.id, id))}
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
