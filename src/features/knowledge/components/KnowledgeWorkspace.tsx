import styles from "./KnowledgeWorkspace.module.css";
import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Plus, Search, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useActionPermission } from "@/hooks/useActionPermission";
import {
  useKnowledgeCounts,
  useKnowledgePeople,
  useKnowledgeQuestions,
  useKnowledgeScope,
} from "../hooks/useKnowledgeQuestions";
import { knowledgeUrlState } from "../logic";
import { useTopicModuleSettings } from "@/features/topics/useTopicModuleSettings";
import type { KnowledgeView } from "../types";
import { AskQuestionDialog } from "./AskQuestionDialog";
import { KnowledgeQuestionRow } from "./KnowledgeQuestionRow";
import { KnowledgeDetailPanel } from "./KnowledgeDetailPanel";
import { LawCatalog } from "../laws/components/LawCatalog";
import { LawDetail } from "../laws/components/LawDetail";
import { useLawFullTextSearch } from "../laws/hooks";
import { lawFullTextQuestionTitle } from "../laws/fullTextSearch";
import { LAW_TEXT_SEARCH_PARAM } from "../laws/reader";
import { LawSearchBar } from "../laws/components/LawSearchBar";
import { KnowledgeLawFilter } from "./KnowledgeLawFilter";

export function KnowledgeWorkspace() {
  const { tenantId, userId } = useKnowledgeScope();
  if (!tenantId || !userId)
    return (
      <p className="p-6 text-muted-foreground">
        Bitte anmelden und ein Büro auswählen.
      </p>
    );
  return <KnowledgeWorkspaceContent key={`${userId}-${tenantId}`} />;
}
function KnowledgeWorkspaceContent() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { lawId } = useParams<{ lawId?: string }>();
  const { view, area, filters } = knowledgeUrlState(params);
  const lawsActive = area === "laws" || Boolean(lawId);
  const searchInput = useRef<HTMLInputElement>(null);
  const lawSearchInput = useRef<HTMLInputElement>(null);
  const askButton = useRef<HTMLButtonElement>(null);
  const lawAskFromHeader = useRef(false);
  const returnFocus = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    const focusSearch = (event: KeyboardEvent) => {
      const target = event.target;
      if (
        event.key !== "/" ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.defaultPrevented ||
        params.get("frage") ||
        lawId
      )
        return;
      if (
        target instanceof Element &&
        target.closest(
          'input,textarea,select,[contenteditable="true"],[role="textbox"],[role="combobox"],[role="dialog"]',
        )
      )
        return;
      event.preventDefault();
      if (lawsActive) lawSearchInput.current?.focus();
      else searchInput.current?.focus();
    };
    document.addEventListener("keydown", focusSearch);
    return () => document.removeEventListener("keydown", focusSearch);
  }, [area, lawId, lawsActive, params]);
  const [search, setSearch] = useState("");
  // Der Suchbegriff steht in der URL, damit Reload und Zurück die Treffer
  // behalten; die Eingabe schreibt ihn ohne neuen Verlaufseintrag zurück.
  const lawSearch = params.get(LAW_TEXT_SEARCH_PARAM) ?? "";
  const [asking, setAsking] = useState<string | null>(null);
  const [lawAsking, setLawAsking] = useState<string | null>(null);
  const questionId = params.get("frage");
  const topicRule = useTopicModuleSettings("knowledge_questions");
  const showTopicFilter = topicRule.isEnabled && topicRule.showFilter;
  const listFilters = showTopicFilter
    ? filters
    : { ...filters, topic: undefined };
  const list = useKnowledgeQuestions(
    search,
    view,
    null,
    listFilters,
    !lawsActive,
  );
  // The question list is disabled while the law catalog is open; its tab
  // counters belong to the question views, never to the law catalog.
  const counts = useKnowledgeCounts(!lawsActive);

  const updateParam = (key: string, value: string) => {
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      next.delete("frage");
      if (key === "thema") next.delete("tag");
      if (value) next.set(key, value);
      else next.delete(key);
      return next;
    });
  };
  const updateLawSearch = (value: string) => {
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        if (value) next.set(LAW_TEXT_SEARCH_PARAM, value);
        else next.delete(LAW_TEXT_SEARCH_PARAM);
        return next;
      },
      { replace: true },
    );
  };
  const {
    data: profiles,
    assignable,
    error: profileError,
  } = useKnowledgePeople();
  const { allowed: canWrite } = useActionPermission("knowledge.write");
  const { allowed: canManage } = useActionPermission("knowledge.manage");
  const { allowed: canVerify } = useActionPermission("knowledge.verify");
  const lawFullText = useLawFullTextSearch(lawSearch, {
    enabled: lawsActive && !lawId,
  });
  const navigateView = (next: KnowledgeView | "laws") => {
    const value = new URLSearchParams(params);
    value.delete("frage");
    if (next === "laws") {
      value.set("ansicht", "gesetze");
      value.delete("schnell");
    } else {
      value.set("ansicht", next);
      value.delete(LAW_TEXT_SEARCH_PARAM);
      if (["open", "assigned", "review"].includes(next))
        value.set("schnell", next);
      else value.delete("schnell");
    }
    // Die Gesetzesdetailansicht ist eine eigene Route. Ein Tabwechsel muss
    // deshalb auf /wissen zurückkehren, statt nur den Query-State zu ändern.
    if (lawId) navigate(`/wissen?${value.toString()}`);
    else setParams(value);
  };
  return (
    <div className={`${styles.theme} ${styles.workspace}`}>
      <section className={styles.content} aria-label="Wissen">
        <header className={styles.header}>
          <div>
            <h1 className={styles.heading}>Wissen</h1>
            <p className={styles.subtitle}>
              Fragen stellen. Wissen miteinander teilen.
            </p>
          </div>
          {canWrite && (!lawsActive || !lawId) && (
            <Button
              ref={askButton}
              className={`${styles.button} ${styles.primaryButton}`}
              onClick={() => {
                if (lawsActive) {
                  lawAskFromHeader.current = true;
                  setLawAsking(lawFullTextQuestionTitle(lawSearch));
                } else {
                  setAsking("");
                }
              }}
            >
              <Plus className="mr-2 h-4 w-4" />
              Frage stellen
            </Button>
          )}
        </header>
        {!lawsActive && (
          <div className={styles.search}>
            <Search className={styles.searchIcon} />
            <Input
              ref={searchInput}
              className={styles.searchInput}
              aria-label="Wissen durchsuchen"
              placeholder="Was möchtest du wissen?"
              maxLength={300}
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                if (questionId) setParams({ ansicht: view });
              }}
            />
            {(list.isFetching || list.debouncing) && (
              <Loader2
                aria-label="Suche läuft"
                className={`${styles.searchPending} animate-spin`}
              />
            )}
          </div>
        )}
        {lawsActive && !lawId && (
          <LawSearchBar
            query={lawSearch}
            onQueryChange={updateLawSearch}
            inputRef={lawSearchInput}
            fullTextPending={lawFullText.isFetching}
            fullTextDebouncing={lawFullText.debouncing}
          />
        )}
        {!lawsActive && showTopicFilter && filters.topic && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => updateParam("thema", "")}
          >
            Themenfilter entfernen
          </Button>
        )}
        {!lawsActive && showTopicFilter && list.topics.length > 0 && (
          <nav
            aria-label="Häufige Themen"
            className={styles.frequentTopics}
          >
            <span>Häufige Themen</span>
            {list.topics.map((topic) => (
              <Button
                key={topic.id}
                size="sm"
                variant="outline"
                className={styles.frequentTopicChip}
                aria-pressed={filters.topic === topic.id}
                onClick={() =>
                  updateParam(
                    "thema",
                    filters.topic === topic.id ? "" : topic.id,
                  )
                }
              >
                {topic.name} <span>{topic.count}</span>
              </Button>
            ))}
          </nav>
        )}
        <nav className={styles.tabs} aria-label="Wissensansichten">
          {(
            [
              ["answers", "Antworten"],
              ["open", "Offene Fragen"],
              ["mine", "Meine Beiträge"],
              ["assigned", "Mir zugewiesen"],
              ...(canVerify ? [["review", "Prüfung fällig"] as const] : []),
              ["laws", "Gesetze"],
            ] as const
          ).map(([key, label]) => {
            const active =
              key === "laws"
                ? lawsActive
                : !lawsActive && view === key && !questionId;
            return (
              <Button
                key={key}
                variant="ghost"
                className={`${styles.button} ${styles.tab} ${active ? styles.activeTab : ""}`}
                aria-current={active ? "page" : undefined}
                onClick={() => navigateView(key)}
              >
                {label}{" "}
                {key !== "laws" && (
                  <span className={styles.tabCount}>
                    {list.counts?.[key] ?? counts.data?.[key] ?? "–"}
                  </span>
                )}
              </Button>
            );
          })}
        </nav>
        {lawsActive ? (
          lawId ? (
            <LawDetail key={lawId} lawId={lawId} />
          ) : (
            <LawCatalog
              searchQuery={lawFullText.query}
              fullTextSearch={lawFullText}
              canAskQuestion={canWrite}
              onAskQuestion={(query) => {
                lawAskFromHeader.current = false;
                setLawAsking(lawFullTextQuestionTitle(query));
              }}
            />
          )
        ) : (
          <>
            <div className={styles.filters} aria-label="Wissen filtern">
              <label className={styles.filterLabel}>
                <span className="sr-only">Status</span>
                <select
                  className={styles.select}
                  value={filters.status}
                  onChange={(event) => updateParam("status", event.target.value)}
                >
                  <option value="">Alle Status</option>
                  <option value="open">Offen</option>
                  <option value="unverified">Ungeprüft</option>
                  <option value="verified">Aktuell geprüft</option>
                  <option value="needs_review">Prüfung fällig</option>
                </select>
              </label>
              <KnowledgeLawFilter
                value={filters.law ?? ""}
                onChange={(lawId) => updateParam("gesetz", lawId)}
              />
              <label className={styles.filterLabel}>
                <span className="sr-only">Zuständig</span>
                <select
                  className={styles.select}
                  value={filters.assignee}
                  onChange={(event) =>
                    updateParam("zustaendig", event.target.value)
                  }
                >
                  <option value="">Alle Zuständigen</option>
                  <option value="unassigned">Noch nicht zugeordnet</option>
                  {profiles.map((profile) => (
                    <option key={profile.user_id} value={profile.user_id}>
                      {profile.display_name || "Unbekannt"}
                    </option>
                  ))}
                </select>
              </label>
              <label className={styles.filterLabel}>
                <span className="sr-only">Sortierung</span>
                <select
                  className={styles.select}
                  disabled={Boolean(search.trim())}
                  value={filters.sort}
                  onChange={(event) =>
                    updateParam("sortierung", event.target.value)
                  }
                >
                  <option value="updated">Zuletzt aktualisiert</option>
                  <option value="oldest">Älteste zuerst</option>
                </select>
                {search.trim() && (
                  <span className="ml-2 text-muted-foreground">
                    Suche nach Relevanz
                  </span>
                )}
              </label>
            </div>
        {profileError && (
          <p role="alert" className="text-sm text-muted-foreground">
            Mitarbeiternamen konnten nicht geladen werden.
          </p>
        )}
        {!list.isPending && !list.isError && !list.debouncing && (
          <p className={styles.count} role="status">
            {list.totalCount} {list.totalCount === 1 ? "Eintrag" : "Einträge"}
          </p>
        )}
        {list.isError ? (
          <div
            role="alert"
            className="rounded-lg border border-destructive/30 p-5"
          >
            <p>Wissen konnte nicht geladen werden.</p>
            <Button
              className={`${styles.button} mt-3`}
              variant="outline"
              onClick={() => void list.refetch()}
            >
              Erneut versuchen
            </Button>
          </div>
        ) : list.isPending || list.debouncing ? (
          <p className="py-8 text-center text-muted-foreground" role="status">
            {search ? "Antworten werden gesucht …" : "Wissen wird geladen …"}
          </p>
        ) : list.data?.length ? (
          <div>
            {list.data.map((question) => (
              <KnowledgeQuestionRow
                key={question.id}
                question={question}
                showAvatar={!search.trim()}
                onOpen={(element) => {
                  returnFocus.current = element;
                  setParams((previous) => {
                    const next = new URLSearchParams(previous);
                    next.set("frage", question.id);
                    return next;
                  });
                }}
              />
            ))}
          </div>
        ) : (
          <div className={styles.emptyState}>
            <h2 className="font-medium">
              {questionId
                ? "Frage nicht verfügbar"
                : search
                  ? "Keine passenden Antworten gefunden"
                  : view === "open"
                    ? "Keine offenen Fragen"
                    : view === "mine"
                      ? "Noch keine eigenen Beiträge"
                      : "Hier entsteht euer gemeinsames Wissen"}
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">
              {questionId
                ? "Die Frage existiert nicht oder du hast keinen Zugriff."
                : search
                  ? "Stelle deine Frage im Büro. Die Antwort bleibt hier auffindbar."
                  : view === "open"
                    ? "Alle bisherigen Fragen wurden beantwortet."
                    : "Eine Frage ist der Anfang. Kategorien oder Schlagwörter brauchst du nicht."}
            </p>
            {canWrite && (
              <Button
                className={`${styles.button} ${styles.primaryButton} mt-4`}
                onClick={() => setAsking(search)}
              >
                {search ? `„${search}“ als Frage stellen` : "Frage stellen"}
              </Button>
            )}
          </div>
        )}
        {list.hasNextPage && (
          <div className={styles.pagination}>
            <Button
              className={styles.button}
              variant="outline"
              disabled={list.isFetching}
              onClick={() => void list.fetchNextPage()}
            >
              Mehr laden (
              {Math.max(0, list.totalCount - (list.data?.length ?? 0))} weitere)
            </Button>
          </div>
        )}
        <footer className={styles.footer}>
          <a
            className="text-sm text-muted-foreground hover:underline"
            href="/dossiers"
          >
            Bisheriger Wissensbereich
          </a>
        </footer>
          </>
        )}
        {!lawsActive && (
          <KnowledgeDetailPanel
            questionId={questionId}
            profiles={profiles}
            assignable={assignable}
            canWrite={canWrite}
            canVerify={canVerify}
            canManage={canManage}
            onClose={() =>
              setParams((previous) => {
                const next = new URLSearchParams(previous);
                next.delete("frage");
                return next;
              })
            }
            onReturnFocus={() => {
              if (returnFocus.current?.isConnected) {
                returnFocus.current.focus();
              } else {
                searchInput.current?.focus();
              }
            }}
          />
        )}
        {!lawsActive && asking !== null && (
          <AskQuestionDialog
            initialQuestion={asking}
            onClose={() => setAsking(null)}
            onCreated={(id) => {
              setAsking(null);
              setSearch("");
              setParams({ ansicht: "open", frage: id });
            }}
          />
        )}
        {lawsActive && !lawId && lawAsking !== null && (
          <AskQuestionDialog
            initialQuestion={lawAsking}
            onClose={() => setLawAsking(null)}
            onCreated={(id) => {
              setLawAsking(null);
              // Die neue Ansicht ersetzt die URL; der Suchbegriff entfällt mit ihr.
              setParams({ ansicht: "open", frage: id });
            }}
            onReturnFocus={() => {
              if (lawAskFromHeader.current) askButton.current?.focus();
              else lawSearchInput.current?.focus();
            }}
          />
        )}
      </section>
    </div>
  );
}
