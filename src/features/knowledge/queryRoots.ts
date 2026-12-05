import type { QueryClient } from "@tanstack/react-query";

/**
 * Gemeinsame Wurzel aller Wissensabfragen: Fragenlisten, Suche, Zähler,
 * Detail, Verlauf und der komplette Gesetzeszweig.
 */
export const knowledgeKey = (userId?: string, tenantId?: string) =>
  ["knowledge-qa", userId, tenantId] as const;

/** Gesetzeszweig unterhalb derselben Wurzel. */
export const lawsKey = (userId?: string, tenantId?: string) =>
  [...knowledgeKey(userId, tenantId), "laws"] as const;

/**
 * Eine Ressourcen-ID ist nur gültig, wenn sie tatsächlich gesetzt ist.
 * Bewusst keine UUID-Prüfung: bestehende fachliche IDs (z. B. `act-1`)
 * bleiben zulässig, leere oder reine Leerzeichen-IDs lösen keine Abfrage aus.
 */
export function hasQueryId(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

/**
 * Einheitlicher Invalidierungspfad für alle Schreibaktionen.
 *
 * Die Wurzel `knowledgeKey` umfasst bereits den Gesetzeszweig. Beide Wurzeln
 * werden trotzdem ausdrücklich invalidiert, damit kein Schreibpfad nur einen
 * Teil aktualisiert: Listen und Tab-Zähler (`knowledge_qa_counts`,
 * `knowledge_qa_list`), Normwissen unter dem Normtext
 * (`law_provision_knowledge_*`), gebündelte Wissenszähler je Norm und die
 * Wissenseinträge am Gesetz hängen an denselben Schlüsseln.
 */
export function invalidateKnowledgeRoots(
  client: QueryClient,
  userId?: string,
  tenantId?: string,
) {
  void client.invalidateQueries({ queryKey: knowledgeKey(userId, tenantId) });
  void client.invalidateQueries({ queryKey: lawsKey(userId, tenantId) });
}
