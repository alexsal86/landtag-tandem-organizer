import type { TestScenario } from "../types";
import {
  arbeitskreisZustaendigkeiten,
  folgeaufgaben,
  istUeberfaellig,
  offeneBeschluesse,
  offeneMitzeichnungen,
  parlamentarischeFristen,
  persoenlicheWiedervorlagen,
  startseitenBereiche,
  startseitenKennzahlen,
  startseitenRolle,
  type RegisterEintrag,
} from "@/features/fraktion/startseite/startseiteModel";
import {
  registerBereichOf,
  registerErgebnisLabel,
  registerFilterAnzahl,
  registerSeiteAnhaengen,
  umsetzungsFortschritt,
  type RegisterEintrag as RegisterEintragProjektion,
} from "@/features/fraktion/registerModel";
import type { Arbeitskreis, ArbeitskreisUebersicht } from "@/features/fraktion/api";

const HEUTE = "2026-12-04";

const register: RegisterEintrag[] = [
  {
    id: "m-offen", title: "Mitzeichnung offen", status: "open", procedure_kind: "mitzeichnung",
    response_deadline: "2026-12-10T12:00:00Z", isParticipant: true, hasResponded: false,
    task: null,
  },
  {
    id: "m-antwort", title: "Mitzeichnung beantwortet", status: "open", procedure_kind: "mitzeichnung",
    response_deadline: "2026-12-10T12:00:00Z", isParticipant: true, hasResponded: true,
    task: null,
  },
  {
    id: "m-abgelaufen", title: "Mitzeichnung abgelaufen", status: "open", procedure_kind: "mitzeichnung",
    response_deadline: "2026-12-01T12:00:00Z", isParticipant: true, hasResponded: false,
    task: null,
  },
  {
    id: "m-fremd", title: "Nicht beteiligt", status: "active", procedure_kind: "mitzeichnung",
    response_deadline: "2026-12-20T12:00:00Z", isParticipant: false, hasResponded: false,
    task: null,
  },
  {
    id: "b-offen", title: "Beschluss offen", status: "active", procedure_kind: "beschluss",
    response_deadline: null, isParticipant: true, hasResponded: false, priority: 2, task: null,
  },
  {
    id: "b-entschieden", title: "Beschluss entschieden", status: "decided", procedure_kind: "beschluss",
    response_deadline: null, isParticipant: true, hasResponded: true, priority: 1,
    task: { title: "Umsetzungsaufgabe" }, decided_at: "2026-12-02T10:00:00Z", followUpPending: 1,
  },
];

const kreis: Arbeitskreis = {
  id: "kreis-1",
  name: "Recht",
  beschreibung: null,
  is_active: true,
  themen: [{ id: "thema-1", bezeichnung: "Strafrecht", beschreibung: null, sort_order: 0 }],
  mitglieder: [],
  sprecher: [],
  verknuepfungen: [{ id: "ziel-1", ziel_art: "gesetzesvorhaben", ziel_id: "v-1", ziel_key: null, bezeichnung: "Vorhaben X", notiz: null }],
  zustaendigkeiten: [
    { id: "z-1", user_id: "user-1", rolle: "federfuehrung", verknuepfung_id: "ziel-1", thema_id: "thema-1" },
    { id: "z-2", user_id: "user-2", rolle: "mitwirkung", verknuepfung_id: null, thema_id: null },
  ],
  fristen: [
    { id: "f-spaet", bezeichnung: "Stellungnahme", frist_art: "stellungnahme", faellig_am: "2026-12-20", verantwortlich_user_id: "user-1", notiz: null, erledigt_am: null, verknuepfung_id: null, thema_id: null, ueberfaellig: false },
    { id: "f-frueh", bezeichnung: "Ausschuss", frist_art: "ausschuss", faellig_am: "2026-12-01", verantwortlich_user_id: "user-2", notiz: null, erledigt_am: null, verknuepfung_id: null, thema_id: null, ueberfaellig: true },
    { id: "f-fertig", bezeichnung: "Erledigt", frist_art: "sonstiges", faellig_am: "2026-12-02", verantwortlich_user_id: "user-1", notiz: null, erledigt_am: "2026-12-02T09:00:00Z", verknuepfung_id: null, thema_id: null, ueberfaellig: false },
  ],
  wiedervorlagen: [],
};

const uebersicht: ArbeitskreisUebersicht = {
  arbeitskreise: [kreis],
  kandidaten: [],
  meine_wiedervorlagen: [
    { id: "w-1", arbeitskreis_name: "Recht", faellig_am: "2026-12-05", notiz: "Nachfassen", erledigt_am: null, verknuepfung_id: null, thema_id: null, ueberfaellig: false },
    { id: "w-2", arbeitskreis_name: "Recht", faellig_am: "2026-12-01", notiz: "Alt", erledigt_am: "2026-12-02T09:00:00Z", verknuepfung_id: null, thema_id: null, ueberfaellig: true },
  ],
};

export const fraktionStartseiteScenario: TestScenario = {
  id: "fraktion-startseite",
  title: "Rollenabhängige operative Fraktionsstartseite",
  description:
    "Prüft die Rollenlayouts, die Auswahl offener Mitzeichnungen und Beschlüsse aus dem Beschlussregister, die Fristen- und Zuständigkeitsgrenzen der Arbeitskreise, die persönlichen Wiedervorlagen und die Folgeaufgaben. Die Startseite liest ausschließlich vorhandene Quellen und wertet keine internen Büroaktivitäten aus.",
  touches: [
    "task_decisions",
    "fraktion_arbeitskreise",
    "task_decision_participants",
    "fraktion_decision_umsetzung",
    "fraktion_decision_task_adoptions",
  ],
  features: ["fraktion"],
  checks: [
    "Geschäftsführung, Beratung, Verwaltung und Mitglied erhalten unterschiedliche, stabile Reihenfolgen.",
    "Offene Mitzeichnungen sind eigene, unbeantwortete, laufende Verfahren mit nicht abgelaufener Frist.",
    "Fristen, Zuständigkeiten und Wiedervorlagen respektieren den Rollen- und Personenbezug; Erledigtes entfällt.",
    "Folgeaufgaben stammen aus entschiedenen Beschlüssen des Registers, nicht aus einer zweiten Liste.",
    "Die Startseite kennt keinen Bereich für interne Büroaktivitäten.",
  ],
  limitations: [
    "Das Szenario prüft die Auswahlregeln. Das Laden von Beschlussregister, Berater-Werkbank und Arbeitskreisübersicht belegt es nicht.",
  ],
  steps: [
    {
      id: "rollenlayout",
      label: "Rollenlayouts",
      kind: "logic",
      run: async () => {
        const gf = startseitenBereiche("geschaeftsfuehrung");
        const beratung = startseitenBereiche("beratung");
        const verwaltung = startseitenBereiche("verwaltung");
        const mitglied = startseitenBereiche("mitglied");
        const rollen = ["geschaeftsfuehrung", "beratung", "verwaltung", "mitglied"] as const;
        const checks = {
          mapping: startseitenRolle("fraktionsgeschaeftsfuehrer") === "geschaeftsfuehrung"
            && startseitenRolle("parlamentarischer_berater") === "beratung"
            && startseitenRolle("fraktionsverwaltung") === "verwaltung"
            && startseitenRolle("fraktionsmitglied") === "mitglied"
            && startseitenRolle(null) === "mitglied",
          gfStart: gf[0]?.id === "fristen" && gf.at(-1)?.id === "wiedervorlagen",
          beratungStart: beratung[0]?.id === "gesetzesvorhaben" && beratung[1]?.id === "mitzeichnungen",
          verwaltungStart: verwaltung[0]?.id === "fristen" && !verwaltung.some((b) => b.id === "gesetzesvorhaben"),
          mitgliedStart: mitglied[0]?.id === "mitzeichnungen" && mitglied.at(-1)?.id === "folgeaufgaben",
          eindeutig: rollen.every((rolle) => {
            const ids = startseitenBereiche(rolle).map((bereich) => bereich.id);
            return new Set(ids).size === ids.length;
          }),
          keineBueroUeberwachung: rollen.every((rolle) =>
            startseitenBereiche(rolle).every((bereich) =>
              !bereich.id.includes("buero") && !bereich.titel.toLowerCase().includes("büroaktiv"))),
        };
        const ok = Object.values(checks).every(Boolean);
        return { ok, message: ok ? "Rollenlayouts greifen." : "Ein Rollenlayout ist fehlerhaft.", details: checks };
      },
    },
    {
      id: "registerauswahl",
      label: "Mitzeichnungen, Beschlüsse und Folgeaufgaben",
      kind: "logic",
      run: async () => {
        const mitzeichnungen = offeneMitzeichnungen(register, "user-1", HEUTE).map((eintrag) => eintrag.id);
        const beschluesse = offeneBeschluesse(register).map((eintrag) => eintrag.id);
        const aufgaben = folgeaufgaben(register);
        const checks = {
          mitzeichnungen: mitzeichnungen.length === 1 && mitzeichnungen[0] === "m-offen",
          mitzeichnungenOhneNutzer: offeneMitzeichnungen(register, undefined, HEUTE).length === 0,
          beschluesse: beschluesse.length === 1 && beschluesse[0] === "b-offen",
          folgeaufgaben: aufgaben.length === 1
            && aufgaben[0].titel === "Umsetzungsaufgabe"
            && aufgaben[0].decisionId === "b-entschieden"
            && aufgaben[0].offeneFolgeschritte === 1,
        };
        const ok = Object.values(checks).every(Boolean);
        return { ok, message: ok ? "Registerauswahl greift." : "Die Registerauswahl ist fehlerhaft.", details: checks };
      },
    },
    {
      id: "arbeitskreise-und-wiedervorlagen",
      label: "Fristen, Zuständigkeiten und Wiedervorlagen",
      kind: "logic",
      run: async () => {
        const alleFristen = parlamentarischeFristen([kreis], "alle", "user-1").map((frist) => frist.id);
        const eigeneFristen = parlamentarischeFristen([kreis], "eigene", "user-1").map((frist) => frist.id);
        const zustaendigkeiten = arbeitskreisZustaendigkeiten([kreis], "user-1");
        const wiedervorlagen = persoenlicheWiedervorlagen(uebersicht).map((eintrag) => eintrag.id);
        const checks = {
          alleFristen: alleFristen.join(",") === "f-frueh,f-spaet",
          eigeneFristen: eigeneFristen.join(",") === "f-spaet",
          fremdeFristNichtEigen: !eigeneFristen.includes("f-frueh"),
          zustaendigkeit: zustaendigkeiten.length === 1
            && zustaendigkeiten[0].rolle === "federfuehrung"
            && zustaendigkeiten[0].thema === "Strafrecht"
            && zustaendigkeiten[0].bezug === "Vorhaben X",
          wiedervorlagen: wiedervorlagen.join(",") === "w-1",
          ueberfaellig: istUeberfaellig("2026-12-01", HEUTE) && !istUeberfaellig("2026-12-05", HEUTE),
        };
        const ok = Object.values(checks).every(Boolean);
        return { ok, message: ok ? "Arbeitskreisbezüge greifen." : "Fristen oder Wiedervorlagen sind fehlerhaft gefiltert.", details: checks };
      },
    },
    {
      id: "kennzahlen",
      label: "Kennzahlen ohne zweite Engine",
      kind: "logic",
      run: async () => {
        const kennzahlen = startseitenKennzahlen({
          role: "mitglied",
          userId: "user-1",
          heute: HEUTE,
          decisions: register,
          vorgaenge: [
            { id: "v-1", titel: "Laufend", status: "entwurf", updated_at: "2026-12-03T10:00:00Z" },
            { id: "v-2", titel: "Fertig", status: "veroeffentlicht", updated_at: "2026-12-03T11:00:00Z" },
          ] as never,
          uebersicht,
        });
        const checks = {
          schluessel: Object.keys(kennzahlen).sort().join(",") === [
            "beschluesse", "folgeaufgaben", "fristen", "gesetzesvorhaben", "mitzeichnungen", "wiedervorlagen", "zustaendigkeiten",
          ].join(","),
          werte: kennzahlen.mitzeichnungen === 1
            && kennzahlen.beschluesse === 1
            && kennzahlen.gesetzesvorhaben === 1
            && kennzahlen.fristen === 1
            && kennzahlen.folgeaufgaben === 1
            && kennzahlen.zustaendigkeiten === 1
            && kennzahlen.wiedervorlagen === 1,
        };
        const ok = Object.values(checks).every(Boolean);
        return { ok, message: ok ? "Kennzahlen stammen aus den vorhandenen Quellen." : "Die Kennzahlen weichen ab.", details: checks };
      },
    },
    {
      id: "beschlussregister",
      label: "Vollständige Registerprojektion und Umsetzung",
      kind: "logic",
      run: async () => {
        const eintrag: RegisterEintragProjektion = {
          id: "reg-1", title: "Beschluss", beschreibung: "", status: "decided",
          phase: "decided", priority: 0, response_deadline: null,
          created_at: "2026-12-01T10:00:00Z", decided_at: "2026-12-02T10:00:00Z",
          implementation_started_at: null, archived_at: null, visible_to_all: true,
          decision_result: { outcome: "accepted" }, ergebnis: "accepted",
          created_by: "user-1", created_by_name: null, verfahrensart: "beschluss",
          fassung: null, is_participant: true, has_responded: true,
          task: null, follow_up_pending: 0, follow_up_failed: 0, runden: [],
          zustaendigkeiten: [], arbeitskreise: [], veroeffentlichungen: [],
          veroeffentlicht: false,
          folgeaufgaben: { offen: 0, fehlgeschlagen: 0, erledigt: 0, arten: [] },
          umsetzung: {
            begonnen: false, abgeschlossen_am: null,
            schritte: [
              { id: "s-1", bezeichnung: "Start", status: "erledigt", faellig_am: null,
                verantwortlich_user_id: null, verantwortlich_name: null, notiz: null,
                erledigt_am: "2026-12-03T10:00:00Z" },
              { id: "s-2", bezeichnung: "Bericht", status: "offen", faellig_am: null,
                verantwortlich_user_id: null, verantwortlich_name: null, notiz: null,
                erledigt_am: null },
            ],
            offen: 1, erledigt: 1,
          },
        };
        const fortschritt = umsetzungsFortschritt(eintrag.umsetzung.schritte);
        const seite = registerSeiteAnhaengen([], [eintrag, { ...eintrag, id: "reg-2" }]);
        const doppelt = registerSeiteAnhaengen([eintrag], [eintrag, { ...eintrag, id: "reg-2" }]);
        const kennzahlen = startseitenKennzahlen({
          role: "mitglied",
          userId: "user-1",
          heute: HEUTE,
          decisions: [],
          vorgaenge: [] as never,
          uebersicht,
          entscheidungen: { mitzeichnungen: 3, beschluesse: 2, folgeaufgaben: 1 },
        });
        const checks = {
          aktiveFilter: registerFilterAnzahl({ phase: "decided", umsetzung: "offen" }) === 2,
          bereich: registerBereichOf(eintrag) === "laufend"
            && registerBereichOf({ ...eintrag, phase: "archived" }) === "abgeschlossen",
          ergebnis: registerErgebnisLabel(eintrag) === "Angenommen",
          fortschritt: fortschritt.gesamt === 2 && fortschritt.erledigt === 1
            && fortschritt.offen === 1 && fortschritt.prozent === 50,
          ohneDoppelte: seite.length === 2 && doppelt.length === 2,
          vollstaendigeKennzahlen: kennzahlen.mitzeichnungen === 3
            && kennzahlen.beschluesse === 2 && kennzahlen.folgeaufgaben === 1,
        };
        const ok = Object.values(checks).every(Boolean);
        return { ok, message: ok
          ? "Registerprojektion, Filter und Umsetzungsfortschritt greifen."
          : "Registerprojektion oder Umsetzungsfortschritt weicht ab.", details: checks };
      },
    },
  ],
};
