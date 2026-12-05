import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { TopicDisplay, TopicSelector } from "@/components/topics/TopicSelector";
import { useTenant } from "@/hooks/useTenant";
import { supabase } from "@/integrations/supabase/client";
import { suggestCurrentMinistries } from "@/features/parlis/ministryAdminModel";
import { ministryMappingsKey, readMinistryMappings } from "@/features/parlis/ministryMappings";
import { hasQueryId } from "../../queryRoots";
import { useLegalActVersions } from "../hooks";

export function LawTopicsPanel({ lawId, canWrite }: { lawId: string; canWrite: boolean }) {
  const { currentTenant } = useTenant();
  const versions = useLegalActVersions(lawId);
  if (
    !currentTenant ||
    currentTenant.is_active === false ||
    !hasQueryId(lawId) ||
    (versions.isSuccess && !versions.data.length)
  ) {
    return null;
  }
  return <TenantLawTopics key={`${currentTenant.id}:${lawId}`}
    tenantId={currentTenant.id} lawId={lawId} canWrite={canWrite && versions.isSuccess} />;
}

function TenantLawTopics({ tenantId, lawId, canWrite }: {
  tenantId: string;
  lawId: string;
  canWrite: boolean;
}) {
  const client = useQueryClient();
  const queryKey = ["law-topics", tenantId, lawId];
  const topics = useQuery({
    enabled: hasQueryId(tenantId) && hasQueryId(lawId),
    queryKey,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase.from("legal_act_topics").select("topic_id")
        .eq("tenant_id", tenantId).eq("legal_act_id", lawId).abortSignal(signal);
      if (error) throw error;
      return (data ?? []).map(row => row.topic_id);
    },
  });
  const topicIds = topics.data ?? [];
  const mappings = useQuery({
    queryKey: ministryMappingsKey(tenantId),
    queryFn: ({ signal }) => readMinistryMappings(tenantId, signal),
    enabled: topicIds.length > 0,
  });
  const change = useMutation({
    mutationFn: async ({ topicId, add }: { topicId: string; add: boolean }) => {
      const table = supabase.from("legal_act_topics");
      const { error } = add
        ? await table.upsert({ tenant_id: tenantId, legal_act_id: lawId, topic_id: topicId }, { ignoreDuplicates: true })
        : await table.delete().eq("tenant_id", tenantId).eq("legal_act_id", lawId).eq("topic_id", topicId);
      if (error) throw error;
    },
    onSettled: () => client.invalidateQueries({ queryKey }),
  });

  function changeTopics(next: string[]) {
    if (change.isPending) return;
    const added = next.find(id => !topicIds.includes(id));
    const removed = topicIds.find(id => !next.includes(id));
    if (added) change.mutate({ topicId: added, add: true });
    else if (removed) change.mutate({ topicId: removed, add: false });
  }

  const proposal = mappings.data && suggestCurrentMinistries(topicIds, mappings.data);

  return (
    <section className="space-y-3 rounded-lg border p-4" aria-label="Themen und Ministerien">
      <h2 className="font-medium">Themen</h2>
      {topics.isPending ? (
        <p role="status" className="text-sm">Themen werden geladen …</p>
      ) : topics.isError ? (
        <p role="alert" className="text-sm">Themen konnten nicht geladen werden.</p>
      ) : canWrite ? (
        <TopicSelector selectedTopicIds={topicIds} onTopicsChange={changeTopics}
          disabled={change.isPending} allowCreate={false} placeholder="Thema zuweisen …" />
      ) : topicIds.length > 0 ? (
        <TopicDisplay topicIds={topicIds} maxDisplay={topicIds.length} />
      ) : (
        <p className="text-sm text-muted-foreground">Keine Themen zugewiesen.</p>
      )}
      {change.isError && <p role="alert" className="text-sm text-destructive">
        Die Themenzuordnung konnte nicht gespeichert werden.
      </p>}

      <div className="space-y-1">
        <h3 className="text-sm font-medium">Vorschlag zur Zuständigkeit</h3>
        {!topics.isSuccess ? null : topicIds.length === 0 ? (
          <p className="text-sm text-muted-foreground">Der Vorschlag basiert auf den zugewiesenen Themen.</p>
        ) : mappings.isPending ? (
          <p role="status" className="text-sm">Ministerien werden geladen …</p>
        ) : mappings.isError ? (
          <p role="alert" className="text-sm">Der Ministeriumsvorschlag konnte nicht geladen werden.</p>
        ) : proposal?.matches.length ? (
          <>
            <p className="text-xs text-muted-foreground">
              Baden-Württemberg · {proposal.legislature}. Wahlperiode · Zuordnungen aus „Ministerien &amp; Themen“
            </p>
            <ul className="space-y-2">
              {proposal.matches.map(match => (
                <li key={match.ressort} className="space-y-1 text-sm">
                  <p>{match.ressort}</p>
                  <TopicDisplay topicIds={match.topicIds} maxDisplay={match.topicIds.length} />
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">
            Für diese Themen gibt es in der laufenden Wahlperiode keinen Vorschlag.
          </p>
        )}
      </div>
    </section>
  );
}
