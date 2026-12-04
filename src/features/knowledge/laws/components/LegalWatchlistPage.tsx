import { Link } from "react-router-dom";
import { BellOff, Bell, ArrowLeft } from "lucide-react";
import { TopicSelector, TopicDisplay } from "@/components/topics/TopicSelector";
import { Button } from "@/components/ui/button";
import {
  useLegalWatch,
  useLegalWatchlist,
} from "../hooks";
import { lawDetailPath, lawJurisdictionLabel } from "../logic";
import { legalDateLabel } from "../reader";

/**
 * Persönliche Beobachtungsliste für zentrale Akten und kuratierte Themen.
 *
 * Es gibt keine Suche und kein Schlagwortabo: Beobachtet werden nur konkrete
 * Akten und die Themen, die das Büro selbst pflegt. Die Seite zeigt
 * ausschließlich die eigenen Zeilen; wer sonst etwas beobachtet, ist weder
 * sichtbar noch ableitbar.
 */
export function LegalWatchlistPage() {
  const list = useLegalWatchlist();
  const watch = useLegalWatch();

  const acts = list.data?.acts ?? [];
  const topics = list.data?.topics ?? [];

  const changeTopics = (next: string[]) => {
    if (watch.isPending) return;
    const selected = topics.map((topic) => topic.topic_id);
    const added = next.find((id) => !selected.includes(id));
    const removed = selected.find((id) => !next.includes(id));
    if (added) watch.mutate({ topicId: added, watching: true });
    else if (removed) watch.mutate({ topicId: removed, watching: false });
  };

  return (
    <section className="mx-auto w-full max-w-4xl space-y-6 p-6" aria-labelledby="legal-watchlist-heading">
      <div>
        <Link
          className="mb-2 inline-flex items-center gap-2 text-sm text-muted-foreground hover:underline"
          to="/wissen?ansicht=gesetze"
        >
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          Zurück zu den zentralen Gesetzen
        </Link>
        <h1 id="legal-watchlist-heading" className="text-2xl font-semibold">
          Beobachtungen
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          Meldungen zu neuen und zurückgezogenen Fassungen beobachteter Akten
          sowie zu neuen Fassungen der Akten beobachteter Themen. Die Liste ist
          persönlich: Sie sehen nur Ihre eigenen Beobachtungen, und es gibt
          keine Auswertung über Personen oder Suchbegriffe.
        </p>
      </div>

      {list.isPending ? (
        <p role="status" className="text-sm">
          Beobachtungen werden geladen …
        </p>
      ) : list.isError ? (
        <div role="alert" className="rounded-lg border border-destructive/30 p-4 text-sm">
          <p>Die Beobachtungen konnten nicht geladen werden.</p>
          <Button className="mt-3" variant="outline" onClick={() => void list.refetch()}>
            Erneut versuchen
          </Button>
        </div>
      ) : (
        <>
          <section className="space-y-3" aria-labelledby="legal-watch-acts-heading">
            <h2 id="legal-watch-acts-heading" className="font-medium">
              Beobachtete Gesetzesakten
            </h2>
            {acts.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Noch keine Akte beobachtet. Öffnen Sie eine zentrale Akte und
                wählen Sie „Beobachten“.
              </p>
            ) : (
              <ul className="space-y-2">
                {acts.map((act) => (
                  <li
                    key={act.legal_act_id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3"
                  >
                    <div className="min-w-0">
                      <Link
                        className="font-medium hover:underline"
                        to={lawDetailPath(act.legal_act_id)}
                      >
                        {act.title}
                      </Link>
                      <p className="text-xs text-muted-foreground">
                        {act.official_abbreviation || act.short_title || "Zentrale Akte"}
                        {" · "}
                        {lawJurisdictionLabel(act.jurisdiction)}
                        {act.published_version_label
                          ? ` · Fassung ${act.published_version_label} ab ${legalDateLabel(act.published_valid_from)}`
                          : " · derzeit keine veröffentlichte Fassung"}
                        {act.archived_at ? " · archiviert" : ""}
                      </p>
                    </div>
                    <Button
                      variant="ghost"
                      aria-label={`Beobachtung von ${act.title} beenden`}
                      title="Beobachtung beenden"
                      disabled={watch.isPending}
                      onClick={() =>
                        watch.mutate({ legalActId: act.legal_act_id, watching: false })
                      }
                    >
                      <BellOff aria-hidden="true" className="mr-2 h-4 w-4" />
                      Beenden
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="space-y-3" aria-labelledby="legal-watch-topics-heading">
            <h2 id="legal-watch-topics-heading" className="font-medium">
              Beobachtete Themen
            </h2>
            <p className="text-sm text-muted-foreground">
              Themen melden neue Fassungen der Akten, die ihnen bereits
              zugeordnet sind. Eine spätere Zuordnung löst keine Meldung aus.
            </p>
            {topics.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Noch kein Thema beobachtet.
              </p>
            ) : (
              <ul className="space-y-2">
                {topics.map((topic) => (
                  <li
                    key={topic.topic_id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3"
                  >
                    <div className="min-w-0">
                      <TopicDisplay topicIds={[topic.topic_id]} maxDisplay={1} />
                      <p className="mt-1 text-xs text-muted-foreground">
                        {topic.act_count === 1
                          ? "1 veröffentlichte Akte zugeordnet"
                          : `${topic.act_count} veröffentlichte Akten zugeordnet`}
                      </p>
                    </div>
                    <Button
                      variant="ghost"
                      aria-label={`Beobachtung des Themas ${topic.label} beenden`}
                      title="Beobachtung beenden"
                      disabled={watch.isPending}
                      onClick={() =>
                        watch.mutate({ topicId: topic.topic_id, watching: false })
                      }
                    >
                      <BellOff aria-hidden="true" className="mr-2 h-4 w-4" />
                      Beenden
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            <div className="space-y-1">
              <h3 className="text-sm font-medium">Thema beobachten</h3>
              <TopicSelector
                selectedTopicIds={topics.map((topic) => topic.topic_id)}
                onTopicsChange={changeTopics}
                disabled={watch.isPending}
                allowCreate={false}
                placeholder="Thema auswählen …"
              />
            </div>
          </section>

          {watch.isError && (
            <p role="alert" className="text-sm text-destructive">
              Die Beobachtung konnte nicht gespeichert werden.
            </p>
          )}
        </>
      )}

      <p className="flex items-center gap-2 text-xs text-muted-foreground">
        <Bell aria-hidden="true" className="h-3 w-3" />
        Meldungen erscheinen in der Benachrichtigungszentrale; Empfänger ist
        ausschließlich die beobachtende Person.
      </p>
    </section>
  );
}
