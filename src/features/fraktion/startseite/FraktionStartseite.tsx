import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { berlinDayKey } from "@/utils/berlinDate";
import type { BeraterStatus } from "../beraterApi";
import {
  istUeberfaellig,
  STARTSEITEN_ROLLEN_LABEL,
  type StartseitenBereich,
  type StartseitenZiel,
} from "./startseiteModel";
import { useFraktionStartseite } from "./useFraktionStartseite";

const STATUS_LABEL: Record<BeraterStatus, string> = {
  analyse: "Analyse",
  entwurf: "Entwurf",
  festgestellt: "Festgestellt",
  freigabe: "Freigabe",
  mitzeichnung: "Mitzeichnung",
  beschluss: "Beschluss",
  beschlossen: "Beschlossen",
  ueberarbeitung: "Überarbeitung",
  veroeffentlicht: "Veröffentlicht",
};

const ROLLEN_FOKUS = {
  geschaeftsfuehrung:
    "Fristen und Beschlüsse zuerst, danach eigene Mitzeichnungen, Vorhaben und Folgeaufgaben.",
  beratung:
    "Vorhaben und Mitzeichnungen zuerst, danach Fristen, Beschlüsse und Folgeaufgaben.",
  verwaltung:
    "Fristen und Beschlüsse zuerst, danach Folgeaufgaben und die eigenen Arbeitskreisbezüge.",
  mitglied:
    "Eigene Mitzeichnungen und Wiedervorlagen zuerst, danach Beschlüsse und Fristen.",
} as const;

function formatDeadline(value: string | null): string {
  if (!value) return "ohne Frist";
  return new Date(value).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });
}

function formatDay(value: string): string {
  return new Date(`${value.slice(0, 10)}T12:00:00Z`).toLocaleDateString("de-DE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

type Zeile = { key: string; titel: string; meta: string; warnung?: boolean };

function zeilenFuer(
  bereich: StartseitenBereich,
  daten: ReturnType<typeof useFraktionStartseite>["bereichsDaten"],
  heute: string,
): Zeile[] {
  switch (bereich.id) {
    case "gesetzesvorhaben":
      return daten.gesetzesvorhaben.map((vorgang) => ({
        key: vorgang.id,
        titel: vorgang.titel,
        meta: [vorgang.rechtsakt_titel ?? vorgang.rechtsakt_abkuerzung, STATUS_LABEL[vorgang.status]]
          .filter(Boolean).join(" · "),
      }));
    case "mitzeichnungen":
      return daten.mitzeichnungen.map((decision) => ({
        key: decision.id,
        titel: decision.title,
        meta: `Mitzeichnung · Frist ${formatDeadline(decision.response_deadline)}`,
        warnung: Boolean(decision.response_deadline)
          && decision.response_deadline!.slice(0, 10) <= berlinDayKey(new Date()),
      }));
    case "fristen":
      return daten.fristen.map((frist) => ({
        key: frist.id,
        titel: `${frist.arbeitskreis}: ${frist.bezeichnung}`,
        meta: `${frist.frist_art} · fällig ${formatDay(frist.faellig_am)}`,
        warnung: istUeberfaellig(frist.faellig_am, heute),
      }));
    case "arbeitskreise":
      return daten.arbeitskreise.map((eintrag, index) => ({
        key: `${eintrag.arbeitskreis}-${index}`,
        titel: `${eintrag.arbeitskreis} · ${eintrag.rolle}`,
        meta: [eintrag.thema, eintrag.bezug].filter(Boolean).join(" · ") || "ohne Themenbezug",
      }));
    case "beschluesse":
      return daten.beschluesse.map((decision) => ({
        key: decision.id,
        titel: decision.title,
        meta: `${decision.isParticipant && !decision.hasResponded ? "Antwort offen" : "Beschlussverfahren"} · Frist ${formatDeadline(decision.response_deadline)}`,
      }));
    case "folgeaufgaben":
      return daten.folgeaufgaben.map((aufgabe) => ({
        key: aufgabe.decisionId,
        titel: aufgabe.titel,
        meta: [aufgabe.herkunft, aufgabe.offeneFolgeschritte > 0
          ? `${aufgabe.offeneFolgeschritte} offene Folgeschritte`
          : null, aufgabe.fehlgeschlagen ? "Folgeschritt fehlgeschlagen" : null]
          .filter(Boolean).join(" · "),
        warnung: aufgabe.fehlgeschlagen,
      }));
    case "wiedervorlagen":
      return daten.wiedervorlagen.map((eintrag) => ({
        key: eintrag.id,
        titel: eintrag.notiz?.trim() || eintrag.arbeitskreis_name || "Wiedervorlage",
        meta: `${eintrag.arbeitskreis_name ?? "Arbeitskreis"} · fällig ${formatDay(eintrag.faellig_am)}`,
        warnung: istUeberfaellig(eintrag.faellig_am, heute),
      }));
  }
}

function Kennzahl({ label, wert }: { label: string; wert: number }) {
  return (
    <div className="rounded-lg border p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-2xl font-semibold">{wert}</p>
    </div>
  );
}

/**
 * Rollenabhängige operative Startseite innerhalb des FraktionWorkspace.
 * Sie liest Beschlussregister, Berater-Werkbank und Arbeitskreise und verlinkt
 * in die vorhandenen Arbeitsbereiche; eine eigene Dashboard-Engine entsteht nicht.
 */
export function FraktionStartseite({ onOpenTab }: { onOpenTab: (ziel: StartseitenZiel) => void }) {
  const { rolle, heute, bereiche, bereichsDaten, kennzahlen, isLoading, error } = useFraktionStartseite();
  const kennzahlReihenfolge = [
    ["gesetzesvorhaben", "Laufende Vorhaben", kennzahlen.gesetzesvorhaben],
    ["mitzeichnungen", "Offene Mitzeichnungen", kennzahlen.mitzeichnungen],
    ["fristen", "Offene Fristen", kennzahlen.fristen],
    ["beschluesse", "Offene Beschlüsse", kennzahlen.beschluesse],
    ["folgeaufgaben", "Folgeaufgaben", kennzahlen.folgeaufgaben],
    ["arbeitskreise", "Zuständigkeiten", kennzahlen.zustaendigkeiten],
    ["wiedervorlagen", "Wiedervorlagen", kennzahlen.wiedervorlagen],
  ] as const;

  return (
    <section className="space-y-5" aria-label="Operative Startseite der Fraktion">
      <div className="space-y-1">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          Startseite · {STARTSEITEN_ROLLEN_LABEL[rolle]}
        </p>
        <h2 className="text-xl font-semibold">Ihre operative Übersicht</h2>
        <p className="text-sm text-muted-foreground">{ROLLEN_FOKUS[rolle]}</p>
      </div>

      {error && <p role="alert" className="rounded border border-destructive/40 p-3 text-sm text-destructive">Die Startseite konnte nicht vollständig geladen werden.</p>}
      {isLoading && <p role="status">Startseite wird geladen …</p>}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7" aria-label="Kennzahlen der Startseite">
        {kennzahlReihenfolge
          .filter(([id]) => bereiche.some((bereich) => bereich.id === id))
          .map(([id, label, wert]) => <Kennzahl key={id} label={label} wert={wert} />)}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {bereiche.map((bereich) => {
          const zeilen = zeilenFuer(bereich, bereichsDaten, heute);
          return (
            <article key={bereich.id} className="flex flex-col gap-3 rounded-lg border p-4"
              aria-label={bereich.titel}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-semibold">{bereich.titel}</h3>
                  <p className="mt-1 text-sm text-muted-foreground">{bereich.beschreibung}</p>
                </div>
                <Badge variant="secondary">{zeilen.length}</Badge>
              </div>
              {zeilen.length === 0
                ? <p className="text-sm text-muted-foreground">Keine offenen Einträge.</p>
                : (
                  <ul className="divide-y text-sm">
                    {zeilen.slice(0, 5).map((zeile) => (
                      <li key={zeile.key} className="space-y-0.5 py-2">
                        <p className="font-medium">{zeile.titel}</p>
                        <p className={zeile.warnung ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
                          {zeile.meta}
                        </p>
                      </li>
                    ))}
                    {zeilen.length > 5 && (
                      <li className="pt-2 text-xs text-muted-foreground">
                        Weitere {zeilen.length - 5} Einträge im Arbeitsbereich.
                      </li>
                    )}
                  </ul>
                )}
              <div className="mt-auto">
                <Button size="sm" variant="outline" onClick={() => onOpenTab(bereich.ziel)}>
                  {bereich.titel} öffnen
                </Button>
              </div>
            </article>
          );
        })}
      </div>

      <p className="text-xs text-muted-foreground">
        Diese Startseite zeigt ausschließlich Vorgänge der Fraktion. Interne Aktivitäten einzelner
        Büros werden nicht ausgewertet.
      </p>
    </section>
  );
}
