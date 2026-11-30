import { isDemoAreaId, type DemoAreaId } from "./catalog";

export interface DemoRecord {
  table: string;
  id: string;
}

export interface DemoStorageObject {
  bucket: string;
  path: string;
}

export interface DemoRun {
  schemaVersion: 1;
  runId: string;
  tenantId: string;
  userId: string;
  areaId: DemoAreaId;
  createdAt: number;
  records: DemoRecord[];
  storageObjects: DemoStorageObject[];
  /**
   * Einschränkungen des Laufs, etwa Kacheln, die mangels zweitem Rollenträger
   * leer bleiben. Sie werden auf der Bereichskachel angezeigt.
   */
  notes?: string[];
  /**
   * `false` für Läufe, die nur aus der Datenbank-Erkennung stammen. Sie werden
   * nie im Browser-Speicher abgelegt; die Erkennung findet sie jederzeit neu.
   */
  persisted?: boolean;
}

const KEY_PREFIX = "office-demo-data:v1";

export function demoStorageKey(tenantId: string, userId: string): string {
  return `${KEY_PREFIX}:${tenantId}:${userId}`;
}

function isRecord(value: unknown): value is DemoRecord {
  return Boolean(value) && typeof (value as DemoRecord).table === "string" && typeof (value as DemoRecord).id === "string";
}

function isStorageObject(value: unknown): value is DemoStorageObject {
  return Boolean(value) && typeof (value as DemoStorageObject).bucket === "string" && typeof (value as DemoStorageObject).path === "string";
}

/** Liest nur Läufe, die zu Büro und Benutzer passen und vollständig geformt sind. */
export function readDemoRuns(tenantId: string, userId: string): DemoRun[] {
  if (!tenantId || !userId) return [];
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(demoStorageKey(tenantId, userId)) ?? "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((run): run is DemoRun => {
      if (!run || typeof run !== "object") return false;
      const candidate = run as DemoRun;
      return candidate.schemaVersion === 1
        && typeof candidate.runId === "string"
        && candidate.tenantId === tenantId
        && candidate.userId === userId
        && typeof candidate.areaId === "string"
        && isDemoAreaId(candidate.areaId)
        && typeof candidate.createdAt === "number"
        && Array.isArray(candidate.records)
        && candidate.records.every(isRecord)
        && Array.isArray(candidate.storageObjects)
        && candidate.storageObjects.every(isStorageObject)
        && (candidate.notes === undefined || (Array.isArray(candidate.notes)
          && candidate.notes.every((note): note is string => typeof note === "string")));
    });
  } catch {
    return [];
  }
}

export function writeDemoRuns(tenantId: string, userId: string, runs: DemoRun[]): boolean {
  if (!tenantId || !userId) return false;
  try {
    localStorage.setItem(demoStorageKey(tenantId, userId), JSON.stringify(runs));
    return true;
  } catch {
    return false;
  }
}

export function saveDemoRun(run: DemoRun): boolean {
  const runs = readDemoRuns(run.tenantId, run.userId).filter((entry) => entry.runId !== run.runId);
  return writeDemoRuns(run.tenantId, run.userId, [run, ...runs]);
}

export function removeDemoRun(run: Pick<DemoRun, "tenantId" | "userId" | "runId">): boolean {
  const runs = readDemoRuns(run.tenantId, run.userId).filter((entry) => entry.runId !== run.runId);
  return writeDemoRuns(run.tenantId, run.userId, runs);
}

export function newDemoRun(input: {
  tenantId: string;
  userId: string;
  areaId: DemoAreaId;
  runId?: string;
  createdAt?: number;
}): DemoRun {
  return {
    schemaVersion: 1,
    runId: input.runId ?? crypto.randomUUID(),
    tenantId: input.tenantId,
    userId: input.userId,
    areaId: input.areaId,
    createdAt: input.createdAt ?? Date.now(),
    records: [],
    storageObjects: [],
  };
}
