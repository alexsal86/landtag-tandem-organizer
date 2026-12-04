import '@/styles/lexical-editor.css';
import { memo, useCallback, useEffect, useRef, useState, type DragEvent, type MouseEvent } from "react";
import { ArrowUpRight, Check, Plus, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { debugConsole } from "@/utils/debugConsole";
import { LexicalComposer } from "@lexical/react/LexicalComposer";
import { RichTextPlugin } from "@lexical/react/LexicalRichTextPlugin";
import { ContentEditable } from "@lexical/react/LexicalContentEditable";
import { HistoryPlugin } from "@lexical/react/LexicalHistoryPlugin";
import { OnChangePlugin } from "@lexical/react/LexicalOnChangePlugin";
import { LexicalErrorBoundary } from "@lexical/react/LexicalErrorBoundary";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { HorizontalRulePlugin } from "@lexical/react/LexicalHorizontalRulePlugin";
import {
  $createRangeSelection,
  $getNodeByKey,
  $getRoot,
  $getSelection,
  $isRangeSelection,
  $setSelection,
  COMMAND_PRIORITY_CRITICAL,
  COMMAND_PRIORITY_LOW,
  COMMAND_PRIORITY_NORMAL,
  type EditorState,
  type LexicalEditor,
  KEY_ARROW_DOWN_COMMAND,
  KEY_ARROW_UP_COMMAND,
  KEY_ENTER_COMMAND,
  KEY_TAB_COMMAND,
  SELECTION_CHANGE_COMMAND,
} from "lexical";
import { $createHorizontalRuleNode } from "@lexical/react/LexicalHorizontalRuleNode";
import { BLUR_COMMAND, FOCUS_COMMAND } from "lexical";
import { $generateNodesFromDOM } from "@lexical/html";
import FloatingTextFormatToolbar from "@/components/lexical/FloatingTextFormatToolbar";
import { $createDaySlipLineNode, $isDaySlipLineNode, DaySlipLineNode, daySlipLinePriority, readSourceFromDataset, type DaySlipLineSource } from "@/components/lexical/DaySlipLineNode";
import { DEFAULT_WORKFLOW_COLORS, WORKFLOW_TYPE_LABELS, type WorkflowColor, type WorkflowType } from "@/features/workflow-colors/workflowColors";
import { DAY_SLIP_CHIP_STATUS_LABELS, type DaySlipChipStatus } from "./daySlipChipStatus";
import { DaySlipStatusIcon } from "./DaySlipStatusIcon";
import type { DaySlipPreviewTarget } from "./DaySlipSourcePreview";
import { $createLabeledHorizontalRuleNode } from "@/components/lexical/LabeledHorizontalRuleNode";
import { parseRuleLine } from "./dayslipTypes";
import { applyOutlineAction, type DaySlipOutlineAction, type DaySlipOutlineLine } from "./daySlipOutline";
import { DaySlipPages } from "./DaySlipPages";

// ─── Lexical Plugins ─────────────────────────────────────────────────────────

/**
 * Lädt den initialen Editor-Inhalt genau einmal pro Rehydrate-Key.
 *
 * Wichtig: Solange `dayKey` (und optional `forceReloadToken`) gleich bleiben,
 * wird absichtlich kein erneutes Reload ausgeführt. So überschreiben laufende
 * lokale Edits nicht versehentlich den aktuellen Editor-State.
 *
 * Falls externe Syncs denselben `dayKey` mit neuem Inhalt liefern, kann über
 * `forceReloadToken` eine explizite Rehydrate-Strategie implementiert werden
 * (z. B. Versionsnummer oder Content-Hash).
 */
function InitialContentPlugin({ initialHtml, initialNodes, dayKey, forceReloadToken }: { initialHtml: string; initialNodes?: string; dayKey: string; forceReloadToken?: string | number }) {
  const [editor] = useLexicalComposerContext();
  const loadedForDayRef = useRef<string | null>(null);
  const reloadKey = `${dayKey}::${forceReloadToken ?? ""}`;

  useEffect(() => {
    if (loadedForDayRef.current === reloadKey) return;
    loadedForDayRef.current = reloadKey;
    // Ein Neuaufbau in einem Update: `setEditorState` innerhalb eines Updates würde
    // erst den geleerten Root festschreiben, und dieser leere Zwischenstand landet
    // über OnChange im Speicher und löscht die Zeilen.
    if (initialNodes?.trim()) {
      try {
        editor.setEditorState(editor.parseEditorState(initialNodes));
        return;
      } catch (e) { debugConsole.warn("Failed to parse saved nodes, falling back to HTML", e); }
    }
    editor.update(() => {
      const root = $getRoot();
      root.clear();
      if (initialHtml.trim()) {
        const parser = new DOMParser();
        const dom = parser.parseFromString(initialHtml, "text/html");
        root.append(...$generateNodesFromDOM(editor, dom));
        return;
      }
      root.append($createDaySlipLineNode());
    });
  }, [reloadKey, editor, initialHtml, initialNodes]);

  return null;
}

/**
 * Sheets written before the done state lived in the content only carry it in the
 * day's struck-line list. Seed the nodes once so display and export agree, then
 * the node is the single source.
 */
function DoneSeedPlugin({ dayKey, doneLineIds }: { dayKey: string; doneLineIds?: string[] }) {
  const [editor] = useLexicalComposerContext();
  const seededRef = useRef<string | null>(null);

  useEffect(() => {
    if (!doneLineIds || seededRef.current === dayKey) return;
    seededRef.current = dayKey;
    editor.update(() => {
      const done = new Set(doneLineIds);
      $getRoot().getChildren().forEach(node => {
        if ($isDaySlipLineNode(node) && node.getDone() === undefined) node.setDone(done.has(node.getLineId()));
      });
    });
  }, [editor, dayKey, doneLineIds]);

  return null;
}

/** Keeps the "!"/"!!" highlight on the node instead of a querySelectorAll pass per keystroke. */
function LinePriorityPlugin() {
  const [editor] = useLexicalComposerContext();
  useEffect(() => editor.registerNodeTransform(DaySlipLineNode, node => {
    const priority = daySlipLinePriority(node.getTextContent());
    if (node.getPriority() !== priority) node.setPriority(priority);
  }), [editor]);
  return null;
}

/** Hält die aktive Editorzeile markiert, damit ihr Button auch per Tastatur sichtbar wird. */
function ActiveLinePlugin({ onChange }: { onChange: (lineId: string | null) => void }) {
  const [editor] = useLexicalComposerContext();

  useEffect(() => {
    const root = editor.getRootElement();
    if (!root) return;
    const apply = () => {
      const selection = $getSelection();
      let activeLineId: string | null = null;
      if ($isRangeSelection(selection)) {
        const topLevel = selection.anchor.getNode().getTopLevelElement();
        if (topLevel instanceof DaySlipLineNode) activeLineId = topLevel.getLineId();
      }
      root.querySelectorAll<HTMLElement>("[data-line-id]").forEach(item => {
        if (item.dataset.lineId === activeLineId) item.dataset.active = "true";
        else delete item.dataset.active;
      });
      onChange(activeLineId);
    };
    editor.getEditorState().read(apply);
    return editor.registerCommand(SELECTION_CHANGE_COMMAND, () => {
      editor.getEditorState().read(apply);
      return false;
    }, COMMAND_PRIORITY_LOW);
  }, [editor, onChange]);

  return null;
}

function DaySlipEnterBehaviorPlugin({ onToggleLine, onCommit }: { onToggleLine?: (lineId: string) => void; onCommit?: () => void }) {
  const [editor] = useLexicalComposerContext();
  useEffect(() => {
    return editor.registerCommand(KEY_ENTER_COMMAND, (event) => {
      if (event?.shiftKey) return false;
      let currentText = "";
      let lineId = "";
      let hasRangeSelection = false;
      editor.getEditorState().read(() => {
        const sel = $getSelection();
        if (!$isRangeSelection(sel)) return;
        hasRangeSelection = true;
        const topLevel = sel.anchor.getNode().getTopLevelElementOrThrow();
        currentText = topLevel.getTextContent().trim();
        if (topLevel instanceof DaySlipLineNode) lineId = topLevel.getLineId();
      });
      if (!hasRangeSelection) return false;
      // Strg/⌘+Enter legt direkt darunter eine neue Zeile an, ohne die Zeile zu teilen.
      if (event?.ctrlKey || event?.metaKey) {
        event.preventDefault();
        editor.update(() => {
          const selection = $getSelection();
          if (!$isRangeSelection(selection)) return;
          const topLevel = selection.anchor.getNode().getTopLevelElementOrThrow();
          const line = $createDaySlipLineNode();
          topLevel.insertAfter(line);
          line.selectStart();
        }, { discrete: true });
        return true;
      }
      // Alt+Enter checks the active line off from the keyboard, mirroring the left margin click.
      if (event?.altKey) {
        event.preventDefault();
        if (lineId) onToggleLine?.(lineId);
        return true;
      }
      const ruleParsed = parseRuleLine(currentText);
      event?.preventDefault();
      editor.update(() => {
        const selection = $getSelection();
        if (!$isRangeSelection(selection)) return;
        const topLevel = selection.anchor.getNode().getTopLevelElementOrThrow();
        if (ruleParsed.isRule) {
          const hrNode = ruleParsed.label ? $createLabeledHorizontalRuleNode(ruleParsed.label) : $createHorizontalRuleNode();
          const newParagraph = $createDaySlipLineNode();
          topLevel.replace(hrNode);
          hrNode.insertAfter(newParagraph);
          newParagraph.select();
          return;
        }
        // Keep Lexical's normal split/selection behavior when Enter is pressed in the middle of text.
        selection.insertParagraph();
      });
      // Enter bestätigt die Zeile; das Anlegen aus der Liste kehrt danach zurück.
      onCommit?.();
      return true;
    }, COMMAND_PRIORITY_CRITICAL);
  }, [editor, onToggleLine, onCommit]);
  return null;
}

/**
 * Alt+↑/↓ verschiebt die aktive Zeile samt ihren Unterpunkten, Tab rückt sie
 * zum Unterpunkt ein, Shift+Tab wieder aus. Die Regeln liegen in
 * daySlipOutline.ts, der Editor wendet sie an, und OnChange lädt den Stand.
 */
function DaySlipOutlinePlugin() {
  const [editor] = useLexicalComposerContext();

  const apply = useCallback((action: DaySlipOutlineAction): boolean => {
    let changed = false;
    editor.update(() => {
      const selection = $getSelection();
      if (!$isRangeSelection(selection)) return;
      const current = selection.anchor.getNode().getTopLevelElement();
      if (!$isDaySlipLineNode(current)) return;
      const nodes = $getRoot().getChildren().filter($isDaySlipLineNode);
      const index = nodes.findIndex(node => node.getLineId() === current.getLineId());
      if (index < 0) return;
      const outline: DaySlipOutlineLine[] = nodes.map(node => ({ id: node.getLineId(), indent: node.getLevel() }));
      const next = applyOutlineAction(outline, index, action);
      if (next === outline) return;
      // Cursor nicht ans Zeilenende werfen: Anker und Fokus der Auswahl über die
      // Aktion hinweg merken und danach exakt wiederherstellen.
      const anchor = { key: selection.anchor.key, offset: selection.anchor.offset, type: selection.anchor.type };
      const focus = { key: selection.focus.key, offset: selection.focus.offset, type: selection.focus.type };
      const byId = new Map(nodes.map(node => [node.getLineId(), node]));
      const ordered = next.map(line => byId.get(line.id));
      const reordered = ordered.some((node, position) => node !== nodes[position]);
      // Unterpunkte wandern mit ihrer Zeile; die Auswahl bleibt an der aktiven Zeile.
      if (reordered && ordered.every((node): node is DaySlipLineNode => Boolean(node))) {
        // Nur die Zeilenplätze werden neu belegt. Trennlinien (und jeder andere
        // Block) bleiben an ihrer bisherigen Position stehen, statt beim Neuaufbau
        // aus Zeilenknoten verloren zu gehen.
        let lineIndex = 0;
        const children = $getRoot().getChildren().map(child =>
          $isDaySlipLineNode(child) ? ordered[lineIndex++] as DaySlipLineNode : child);
        $getRoot().clear();
        $getRoot().append(...children);
      }
      next.forEach(line => byId.get(line.id)?.setLevel(line.indent));
      // Beim Verschieben bleiben die Knoten samt Text erhalten; nur die Reihenfolge
      // ändert sich, deshalb zeigen die gemerkten Punkte weiter auf dieselbe Stelle.
      if ($getNodeByKey(anchor.key) && $getNodeByKey(focus.key)) {
        const restored = $createRangeSelection();
        restored.anchor.set(anchor.key, anchor.offset, anchor.type);
        restored.focus.set(focus.key, focus.offset, focus.type);
        $setSelection(restored);
      } else {
        byId.get(current.getLineId())?.selectEnd();
      }
      changed = true;
    }, { discrete: true });
    return changed;
  }, [editor]);

  useEffect(() => editor.registerCommand(KEY_TAB_COMMAND, (event) => {
    const handled = apply(event.shiftKey ? "outdent" : "indent");
    if (handled) event.preventDefault();
    return handled;
  }, COMMAND_PRIORITY_CRITICAL), [apply, editor]);

  useEffect(() => editor.registerCommand(KEY_ARROW_UP_COMMAND, (event) => {
    if (!event?.altKey) return false;
    const handled = apply("up");
    if (handled) event.preventDefault();
    return handled;
  }, COMMAND_PRIORITY_CRITICAL), [apply, editor]);

  useEffect(() => editor.registerCommand(KEY_ARROW_DOWN_COMMAND, (event) => {
    if (!event?.altKey) return false;
    const handled = apply("down");
    if (handled) event.preventDefault();
    return handled;
  }, COMMAND_PRIORITY_CRITICAL), [apply, editor]);

  return null;
}

function FocusPlugin({ onFocusChange }: { onFocusChange: (focused: boolean) => void }) {
  const [editor] = useLexicalComposerContext();
  useEffect(() => {
    const unregFocus = editor.registerCommand(FOCUS_COMMAND, () => { onFocusChange(true); return false; }, COMMAND_PRIORITY_NORMAL);
    const unregBlur = editor.registerCommand(BLUR_COMMAND, () => { onFocusChange(false); return false; }, COMMAND_PRIORITY_NORMAL);
    return () => { unregFocus(); unregBlur(); };
  }, [editor, onFocusChange]);
  return null;
}

function EditorEditablePlugin({ editable }: { editable: boolean }) {
  const [editor] = useLexicalComposerContext();
  useEffect(() => { editor.setEditable(editable); }, [editor, editable]);
  return null;
}

function EditorReadyPlugin({ onEditorReady }: { onEditorReady: (editor: LexicalEditor) => void }) {
  const [editor] = useLexicalComposerContext();
  const readyCalledRef = useRef(false);

  useEffect(() => {
    if (readyCalledRef.current) return;
    readyCalledRef.current = true;
    onEditorReady(editor);
  }, [editor, onEditorReady]);

  return null;
}

// ─── DaySlipEditor Component ─────────────────────────────────────────────────

export interface DaySlipEditorProps {
  initialHtml: string;
  initialNodes?: string;
  dayKey: string;
  /** Optionales Rehydrate-Token für explizite Reloads bei unverändertem `dayKey`. */
  forceReloadToken?: string | number;
  resolveMode: boolean;
  editorConfig: Parameters<typeof LexicalComposer>[0]["initialConfig"];
  onEditorChange: (editorState: EditorState, editor: LexicalEditor) => void;
  onEditorReady: (editor: LexicalEditor) => void;
  onFocus?: () => void;
  onEditorClick: (e: MouseEvent<HTMLDivElement>) => void;
  onEditorContextMenu: (e: MouseEvent<HTMLDivElement>) => void;
  onDrop: (e: DragEvent<HTMLElement>) => void;
  /** Alt+Enter on the focused line (keyboard equivalent of the margin click). */
  onToggleLine?: (lineId: string) => void;
  /** Öffnet die Quellvorschau über den echten Chip-Button der Zeile. */
  onOpenSource?: (target: DaySlipPreviewTarget) => void;
  /** Frist-/Erledigt-Status je Zeile für den Chip. */
  chipStatuses?: Record<string, DaySlipChipStatus>;
  /** Farben der Typ-Chips; ohne Angabe gelten die Standardfarben. */
  workflowColors?: Record<WorkflowType, WorkflowColor>;
  /** Eine Zeile wurde mit Enter bestätigt (Rückkehr aus dem Anlegen in der Liste). */
  onLineCommit?: () => void;
  /** Legacy done state from day data, seeded into the nodes when the content has none. */
  doneLineIds?: string[];
  hidden?: boolean;
  readOnly?: boolean;
}

type EditorToggleButton = {
  lineId: string;
  text: string;
  empty: boolean;
  done: boolean;
  top: number;
  left: number;
};

/** Ein echter Chip-Button je verknüpfter Zeile; Position wird am Zeilenkasten gemessen. */
type EditorSourceChip = {
  lineId: string;
  text: string;
  top: number;
  /** Abstand zur rechten Innenkante, damit der Chip am Textrand endet. */
  right: number;
  source: DaySlipLineSource;
  color: WorkflowColor;
  status: DaySlipChipStatus;
};

function sameEditorSourceChips(current: EditorSourceChip[], next: EditorSourceChip[]) {
  return current.length === next.length && current.every((chip, index) => {
    const other = next[index];
    return !!other && chip.lineId === other.lineId && chip.text === other.text
      && chip.color === other.color && chip.status === other.status
      && Math.abs(chip.top - other.top) < 1 && Math.abs(chip.right - other.right) < 1;
  });
}

const APPEND_ROW_HEIGHT = 28;

export const DaySlipLexicalEditor = memo(function DaySlipLexicalEditor(props: DaySlipEditorProps) {
  const { initialHtml, initialNodes, dayKey, forceReloadToken, resolveMode, editorConfig, onEditorChange, onEditorReady, onEditorClick, onEditorContextMenu, onDrop, onFocus, onToggleLine, onOpenSource, chipStatuses, workflowColors = DEFAULT_WORKFLOW_COLORS, onLineCommit, doneLineIds, hidden, readOnly } = props;
  const [isFocused, setIsFocused] = useState(false);
  const [activeLineId, setActiveLineId] = useState<string | null>(null);
  const [hoverLineId, setHoverLineId] = useState<string | null>(null);
  const [toggleButton, setToggleButton] = useState<EditorToggleButton | null>(null);
  // Die letzte leere Zeile ist der Platz für einen neuen Punkt und zeigt ihr
  // Plus samt Hinweis auch ohne Hover, damit die Aktion sichtbar bleibt.
  const [emptyLine, setEmptyLine] = useState<{ lineId: string; onlyLine: boolean; top: number; left: number } | null>(null);
  // Steht unten bereits Text, erscheint die Anlegezeile direkt darunter – aber
  // erst, wenn die letzte Zeile nicht mehr bearbeitet wird.
  const [newLineRow, setNewLineRow] = useState<{ top: number; left: number; lineId: string } | null>(null);
  const [sourceChips, setSourceChips] = useState<EditorSourceChip[]>([]);
  const editorAreaRef = useRef<HTMLDivElement>(null);
  const localEditorRef = useRef<LexicalEditor | null>(null);
  const handleEditorReady = useCallback((editor: LexicalEditor) => {
    localEditorRef.current = editor;
    onEditorReady(editor);
  }, [onEditorReady]);
  const handleFocusChange = useCallback((focused: boolean) => setIsFocused(focused), []);
  const handleActiveLineChange = useCallback((lineId: string | null) => setActiveLineId(lineId), []);
  const editable = !resolveMode && !readOnly;
  const toggleTarget = hoverLineId ?? activeLineId ?? (emptyLine && !emptyLine.onlyLine ? emptyLine.lineId : null);

  useEffect(() => {
    const container = editorAreaRef.current;
    if (!container || !editable) {
      setToggleButton(null);
      setNewLineRow(null);
      return;
    }
    const measure = () => {
      const area = container.getBoundingClientRect();
      const items = Array.from(container.querySelectorAll<HTMLElement>("[data-line-id]"));
      const last = items[items.length - 1];
      const lastText = last?.textContent?.trim() ?? "";

      // Unter vorhandenem Text bleibt die Anlegezeile sichtbar; eine leere
      // letzte Zeile trägt Plus und Hinweis selbst.
      if (last && lastText) {
        const rect = last.getBoundingClientRect();
        const computed = window.getComputedStyle(last);
        const parsedLineHeight = Number.parseFloat(computed.lineHeight);
        // Ohne brauchbare Zeilenhöhe bleibt die gemessene Zeilenbox der Anker.
        const lineBox = Number.isFinite(parsedLineHeight) && parsedLineHeight > 0
          ? parsedLineHeight
          : Math.min(rect.height || APPEND_ROW_HEIGHT, APPEND_ROW_HEIGHT);
        // Der sichtbare Abstand über der Anlegezeile folgt dem Absatzabstand der
        // Zeilen und wächst mit der Zeilenhöhe, statt bei 20 px stehen zu bleiben.
        const spacing = Math.max(
          Number.parseFloat(computed.marginBottom) || 0,
          Number.parseFloat(computed.marginTop) || 0,
          lineBox * 0.4,
        );
        const top = rect.bottom - area.top + spacing + APPEND_ROW_HEIGHT / 2;
        const hint = container.querySelector<HTMLElement>("[data-day-slip-more-lines]");
        // Hinweis „weitere Zeilen“ und Seitenende bilden die Unterkante: lieber
        // ausblenden als hineinragen oder halb abgeschnitten stehen bleiben.
        const limit = hint ? hint.getBoundingClientRect().top - area.top - 4 : area.height - 4;
        const fits = area.height <= 0 || top + APPEND_ROW_HEIGHT / 2 <= limit;
        if (!fits) {
          setNewLineRow(null);
          // Die letzte sichtbare Zeile wurde gerade verlassen und die Anlegezeile
          // liegt knapp unter dem Rand: so weit nachziehen, dass sie wieder sichtbar
          // ist – statt sie unbemerkt verschwinden zu lassen.
          const viewport = container.querySelector<HTMLElement>("[data-day-slip-viewport]");
          const deficit = top + APPEND_ROW_HEIGHT / 2 - limit;
          const nearBottom = rect.bottom > area.top && rect.bottom <= area.bottom + 4;
          const canScroll = !!viewport && viewport.scrollTop + viewport.clientHeight < viewport.scrollHeight - 1;
          if (viewport && canScroll && nearBottom && deficit > 0 && deficit <= 48
            && activeLineId !== (last.dataset.lineId ?? null)) {
            viewport.scrollBy({ top: deficit + 8, behavior: "auto" });
          }
        } else {
          const left = rect.left - area.left;
          const lineId = last.dataset.lineId ?? "";
          setNewLineRow(current => current && current.lineId === lineId
            && Math.abs(current.top - top) < 1 && Math.abs(current.left - left) < 1 ? current : { top, left, lineId });
        }
      } else {
        setNewLineRow(null);
      }

      const emptyRect = last && !lastText ? last.getBoundingClientRect() : null;
      const nextEmpty = last && !lastText && emptyRect ? {
        lineId: last.dataset.lineId ?? "",
        onlyLine: items.length === 1,
        top: emptyRect.top - area.top + emptyRect.height / 2,
        left: emptyRect.left - area.left,
      } : null;
      setEmptyLine(current => current && nextEmpty && current.lineId === nextEmpty.lineId
        && current.onlyLine === nextEmpty.onlyLine
        && Math.abs(current.top - nextEmpty.top) < 1 && Math.abs(current.left - nextEmpty.left) < 1
        ? current : nextEmpty);

      if (!toggleTarget) {
        setToggleButton(null);
        return;
      }
      const item = items.find(candidate => candidate.dataset.lineId === toggleTarget);
      if (!item) {
        setToggleButton(null);
        return;
      }
      const line = item.getBoundingClientRect();
      const text = item.textContent?.trim() ?? toggleTarget;
      const next = {
        lineId: toggleTarget,
        text,
        empty: !text,
        done: item.dataset.done === "true",
        top: line.top - area.top + line.height / 2,
        left: line.left - area.left,
      };
      setToggleButton(current => current && current.lineId === next.lineId && current.text === next.text
        && current.empty === next.empty && current.done === next.done
        && Math.abs(current.top - next.top) < 1 && Math.abs(current.left - next.left) < 1 ? current : next);
    };
    measure();
    const resize = new ResizeObserver(measure);
    resize.observe(container);
    // Zeilenwechsel, Länge und Tippen verändern die letzte Zeile und die aktive Marke.
    const mutation = new MutationObserver(measure);
    mutation.observe(container, { childList: true, subtree: true, characterData: true });
    container.addEventListener("scroll", measure, true);
    window.addEventListener("resize", measure);
    return () => {
      resize.disconnect();
      mutation.disconnect();
      container.removeEventListener("scroll", measure, true);
      window.removeEventListener("resize", measure);
    };
  }, [activeLineId, doneLineIds, editable, forceReloadToken, toggleTarget]);

  // Verknüpfte Zeilen tragen den Typ-Chip als echten Button: fokussierbar, mit
  // exakter Trefferfläche und ohne feste 124-px-Klickzone im Editor.
  useEffect(() => {
    const container = editorAreaRef.current;
    if (!container || !onOpenSource || hidden) {
      setSourceChips([]);
      return;
    }
    let frame = 0;
    const measure = () => {
      frame = 0;
      const area = container.getBoundingClientRect();
      const next: EditorSourceChip[] = [];
      container.querySelectorAll<HTMLElement>("[data-line-id]").forEach(item => {
        const source = readSourceFromDataset(item.dataset);
        if (!source) return;
        const rect = item.getBoundingClientRect();
        const top = rect.top - area.top + rect.height / 2;
        // Der Chip endet am rechten Rand des Textes, nicht am Rand des Containers
        // (Innenabstand und Scrollbalken rücken den Text nach innen).
        const right = Math.max(0, area.right - rect.right);
        // Nur sichtbare Zeilen als Button einhängen; der Inhalt bleibt unverändert.
        if (area.height > 0 && (top < -APPEND_ROW_HEIGHT || top > area.height + APPEND_ROW_HEIGHT)) return;
        const lineId = item.dataset.lineId ?? "";
        next.push({
          lineId,
          text: (item.textContent ?? "").trim(),
          top,
          right,
          source,
          color: workflowColors[source.type],
          status: chipStatuses?.[lineId] ?? null,
        });
      });
      setSourceChips(current => sameEditorSourceChips(current, next) ? current : next);
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(measure); };
    measure();
    const resize = new ResizeObserver(schedule);
    resize.observe(container);
    const mutation = new MutationObserver(schedule);
    mutation.observe(container, { childList: true, subtree: true, characterData: true });
    container.addEventListener("scroll", schedule, true);
    window.addEventListener("resize", schedule);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      resize.disconnect();
      mutation.disconnect();
      container.removeEventListener("scroll", schedule, true);
      window.removeEventListener("resize", schedule);
    };
  }, [chipStatuses, hidden, onOpenSource, workflowColors]);

  // Solange der Zeiger in der Zeile oder auf ihrem X steht, bleibt der Titel
  // eingerückt. Erst wenn die Zeile verlassen wird, rückt er wieder nach links.
  useEffect(() => {
    const container = editorAreaRef.current;
    if (!container) return;
    container.querySelectorAll<HTMLElement>("[data-line-id]").forEach(item => {
      if (hoverLineId && item.dataset.lineId === hoverLineId) item.dataset.hover = "true";
      else delete item.dataset.hover;
    });
  }, [hoverLineId]);

  /** Legt eine neue Zeile unter der letzten an und setzt den Cursor dorthin. */
  const appendLine = useCallback(() => {
    const editor = localEditorRef.current;
    if (!editor) return;
    editor.focus(() => editor.update(() => {
      const last = $getRoot().getLastChild();
      if (last && $isDaySlipLineNode(last) && !last.getTextContent().trim()) {
        last.selectEnd();
        return;
      }
      const line = $createDaySlipLineNode();
      if (last) last.insertAfter(line);
      else $getRoot().append(line);
      line.selectStart();
    }, { discrete: true }));
  }, []);

  return (
    <div
      ref={editorAreaRef}
      className={cn("relative flex min-h-0 flex-1 flex-col overflow-hidden border-b border-border/60", hidden && "hidden")}
      onMouseMove={(event) => {
        const target = event.target as HTMLElement | null;
        if (target?.closest("[data-day-slip-toggle-button]")) return;
        const item = target?.closest<HTMLElement>("[data-line-id]");
        const lineId = item?.dataset.lineId ?? null;
        setHoverLineId(current => current === lineId ? current : lineId);
      }}
      onMouseLeave={() => setHoverLineId(null)}
      hidden={hidden}
      onFocus={onFocus}
      onClick={onEditorClick}
      onContextMenu={onEditorContextMenu}
      onDragOver={(event) => event.preventDefault()}
      onDrop={onDrop}
    >
      <LexicalComposer initialConfig={{ ...editorConfig, editable }}>
        <EditorEditablePlugin editable={editable} />
        <DaySlipPages>
          <RichTextPlugin
            contentEditable={          <ContentEditable aria-keyshortcuts="Alt+Enter Alt+ArrowUp Alt+ArrowDown Tab Shift+Tab Control+Enter Meta+Enter" className="editor-input day-slip-editor-content min-h-full flex-1 text-sm focus:outline-none" />}
            placeholder={
              <div className={`pointer-events-none absolute left-1.5 top-4 whitespace-pre-line text-base italic text-muted-foreground transition-opacity duration-200 ${isFocused ? "opacity-0" : "opacity-100"}`}>
                {"Was steht heute an? Einfach drauflos schreiben …\n\n— Rückruf Joschka\n— Pressemitteilung Schulgesetz abstimmen\n— Unterlagen Ausschusssitzung"}
              </div>
            }
            ErrorBoundary={LexicalErrorBoundary}
          />
          {!resolveMode && !readOnly && <FloatingTextFormatToolbar />}
        </DaySlipPages>
        <OnChangePlugin onChange={onEditorChange} ignoreSelectionChange />
        <EditorReadyPlugin onEditorReady={handleEditorReady} />
        <HistoryPlugin />
        <HorizontalRulePlugin />
        <DaySlipEnterBehaviorPlugin onToggleLine={onToggleLine} onCommit={onLineCommit} />
        <FocusPlugin onFocusChange={handleFocusChange} />
        <InitialContentPlugin initialHtml={initialHtml} initialNodes={initialNodes} dayKey={dayKey} forceReloadToken={forceReloadToken} />
        <DoneSeedPlugin dayKey={dayKey} doneLineIds={doneLineIds} />
        <LinePriorityPlugin />
        <ActiveLinePlugin onChange={handleActiveLineChange} />
        <DaySlipOutlinePlugin />
      </LexicalComposer>
      {editable && toggleButton && (
        <button
          key={toggleButton.lineId}
          type="button"
          data-day-slip-toggle-button="true"
          data-empty={toggleButton.empty ? "true" : undefined}
          aria-label={toggleButton.empty ? "Neue Zeile schreiben" : `${toggleButton.done ? "Erneut öffnen" : "Abhaken"}: ${toggleButton.text}`}
          className="absolute z-20 grid size-7 -translate-y-1/2 place-items-center rounded text-muted-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          style={{ top: toggleButton.top, left: toggleButton.left }}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            if (toggleButton.empty) {
              const editor = localEditorRef.current;
              if (!editor) return;
              editor.focus(() => editor.update(() => {
                const line = $getRoot().getChildren().find(
                  (child): child is DaySlipLineNode => $isDaySlipLineNode(child) && child.getLineId() === toggleButton.lineId,
                );
                if (line) line.selectEnd();
                else $getRoot().selectEnd();
              }, { discrete: true }));
              return;
            }
            onToggleLine?.(toggleButton.lineId);
          }}
        >
          {toggleButton.done
            ? <Check className="size-[18px]" aria-hidden="true" />
            : toggleButton.empty
              ? <Plus className="size-[18px]" aria-hidden="true" />
              : <X className="size-[18px]" aria-hidden="true" />}
        </button>
      )}
      {editable && emptyLine && !emptyLine.onlyLine && (
        <button
          type="button"
          className="absolute z-10 -translate-y-1/2 whitespace-nowrap rounded px-1 text-left text-sm italic text-muted-foreground/70 hover:bg-muted/60 hover:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          style={{ top: emptyLine.top, left: emptyLine.left + 26 }}
          onClick={(event) => { event.preventDefault(); event.stopPropagation(); appendLine(); }}
        >
          Neuen Punkt eintragen
        </button>
      )}
      {onOpenSource && sourceChips.map(chip => {
        const label = WORKFLOW_TYPE_LABELS[chip.source.type];
        const statusLabel = chip.status ? DAY_SLIP_CHIP_STATUS_LABELS[chip.status] : null;
        return (
          <button
            key={chip.lineId}
            type="button"
            data-day-slip-source-chip={chip.lineId}
            data-chip-status={chip.status ?? undefined}
            data-workflow-color={chip.color}
            aria-label={`Vorschau: ${chip.text}${statusLabel ? ` – ${statusLabel}` : ""}`}
            aria-haspopup="dialog"
            title={`${label} öffnen${statusLabel ? ` · ${statusLabel}` : ""}`}
            className="workflow-chip absolute z-20 inline-flex h-6 -translate-y-1/2 items-center gap-1 rounded-md px-1.5 text-[11px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            style={{ top: chip.top, right: chip.right }}
            onMouseDown={event => event.preventDefault()}
            onClick={event => {
              event.preventDefault();
              event.stopPropagation();
              onOpenSource({ source: chip.source, text: chip.text, anchor: event.currentTarget });
            }}
          >
            {label}
            <DaySlipStatusIcon status={chip.status} />
            <ArrowUpRight className="size-3" aria-hidden="true" />
          </button>
        );
      })}
      {editable && newLineRow && newLineRow.lineId !== activeLineId && (
        <>
          <button
            type="button"
            data-day-slip-append-line="true"
            aria-label="Neue Zeile schreiben"
            title="Neuen Punkt eintragen"
            className="absolute z-20 grid size-7 -translate-y-1/2 place-items-center rounded text-muted-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            style={{ top: newLineRow.top, left: newLineRow.left }}
            onClick={(event) => { event.preventDefault(); event.stopPropagation(); appendLine(); }}
          >
            <Plus className="size-[18px]" aria-hidden="true" />
          </button>
          <button
            type="button"
            className="absolute z-10 -translate-y-1/2 whitespace-nowrap rounded px-1 text-left text-sm italic text-muted-foreground/70 hover:bg-muted/60 hover:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            style={{ top: newLineRow.top, left: newLineRow.left + 26 }}
            onClick={(event) => { event.preventDefault(); event.stopPropagation(); appendLine(); }}
          >
            Neuen Punkt eintragen
          </button>
        </>
      )}
    </div>
  );
});
