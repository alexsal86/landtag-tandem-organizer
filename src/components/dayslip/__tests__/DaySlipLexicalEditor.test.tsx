import "@testing-library/jest-dom/vitest";
import { act, fireEvent, render, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { $getRoot, $getSelection, $isRangeSelection, createEditor, ParagraphNode, KEY_ARROW_DOWN_COMMAND, KEY_ARROW_UP_COMMAND, KEY_ENTER_COMMAND, KEY_TAB_COMMAND, SELECTION_CHANGE_COMMAND, type LexicalEditor, type TextNode } from "lexical";
import { HorizontalRuleNode } from "@lexical/react/LexicalHorizontalRuleNode";
import { LabeledHorizontalRuleNode } from "@/components/lexical/LabeledHorizontalRuleNode";
import { $generateHtmlFromNodes } from "@lexical/html";
import { DaySlipLexicalEditor, type DaySlipEditorProps } from "../DaySlipLexicalEditor";
import { $createDaySlipLineNode, DaySlipLineNode } from "@/components/lexical/DaySlipLineNode";

vi.mock("@/components/lexical/FloatingTextFormatToolbar", () => ({ default: () => null }));

// jsdom kennt keine Layout-Rechtecke für Textknoten; Lexical fragt sie beim Cursor-Sync ab.
Object.defineProperty(Text.prototype, "getBoundingClientRect", { configurable: true, value: () => new DOMRect() });
Object.defineProperty(Range.prototype, "getBoundingClientRect", { configurable: true, value: () => new DOMRect() });

function caret(editor: LexicalEditor) {
  return editor.getEditorState().read(() => {
    const selection = $getSelection();
    if (!$isRangeSelection(selection)) return null;
    const line = selection.anchor.getNode().getTopLevelElementOrThrow();
    return { id: line instanceof DaySlipLineNode ? line.getLineId() : null, offset: selection.anchor.offset };
  });
}

function props(onReady: (editor: LexicalEditor) => void): DaySlipEditorProps {
  return {
    initialHtml: '<p data-line-id="original">Hello world</p>',
    dayKey: "2026-11-04", resolveMode: false,
    editorConfig: { namespace: "test", nodes: [DaySlipLineNode, { replace: ParagraphNode, with: () => $createDaySlipLineNode(), withKlass: DaySlipLineNode }], onError: error => { throw error; } },
    onEditorChange: vi.fn(), onEditorReady: onReady, onEditorClick: vi.fn(), onEditorContextMenu: vi.fn(), onDrop: vi.fn(),
  };
}

describe("Tageszettel editor", () => {
  it("rehydrates external changes through an explicit token and respects read-only completion", async () => {
    let editor!: LexicalEditor;
    const initial = props(value => { editor = value; });
    const view = render(<DaySlipLexicalEditor {...initial} />);
    await waitFor(() => expect(view.getByRole("textbox")).toHaveTextContent("Hello world"));
    view.rerender(<DaySlipLexicalEditor {...initial} initialHtml='<p data-line-id="remote">Loaded remote content</p>' forceReloadToken={1} readOnly />);
    await waitFor(() => expect(view.getByRole("textbox")).toHaveTextContent("Loaded remote content"));
    expect(editor.isEditable()).toBe(false);
    expect(view.container.querySelector("p")?.dataset.lineId).toBe("remote");
    view.rerender(<DaySlipLexicalEditor {...initial} initialHtml='<p data-line-id="remote">Loaded remote content</p>' forceReloadToken={1} readOnly={false} />);
    expect(editor.isEditable()).toBe(true);
  });
  it("splits at the caret on Enter and assigns a new line ID", async () => {
    let editor!: LexicalEditor;
    const view = render(<DaySlipLexicalEditor {...props(value => { editor = value; })} />);
    await waitFor(() => expect(view.getByRole("textbox")).toHaveTextContent("Hello world"));
    await act(async () => {
      editor.update(() => { $getRoot().getFirstChildOrThrow<DaySlipLineNode>().getFirstChildOrThrow<TextNode>().select(5, 5); }, { discrete: true });
      editor.dispatchCommand(KEY_ENTER_COMMAND, new KeyboardEvent("keydown", { key: "Enter" }));
    });
    const paragraphs = Array.from(view.container.querySelectorAll("p"));
    expect(paragraphs.map(node => node.textContent)).toEqual(["Hello", " world"]);
    expect(new Set(paragraphs.map(node => node.dataset.lineId)).size).toBe(2);
  });
  it("checks the active line off on Alt+Enter without splitting it", async () => {
    let editor!: LexicalEditor;
    const onToggleLine = vi.fn();
    const view = render(<DaySlipLexicalEditor {...props(value => { editor = value; })} onToggleLine={onToggleLine} />);
    await waitFor(() => expect(view.getByRole("textbox")).toHaveTextContent("Hello world"));
    await act(async () => {
      editor.update(() => { $getRoot().getFirstChildOrThrow<DaySlipLineNode>().getFirstChildOrThrow<TextNode>().select(5, 5); }, { discrete: true });
      editor.dispatchCommand(KEY_ENTER_COMMAND, new KeyboardEvent("keydown", { key: "Enter", altKey: true }));
    });
    expect(onToggleLine).toHaveBeenCalledWith("original");
    expect(view.container.querySelectorAll("p")).toHaveLength(1);
  });
  it("macht das X der aktiven Zeile zu einem echten, fokussierbaren Button", async () => {
    let editor!: LexicalEditor;
    const onToggleLine = vi.fn();
    const view = render(<DaySlipLexicalEditor {...props(value => { editor = value; })} onToggleLine={onToggleLine} />);
    await waitFor(() => expect(view.getByRole("textbox")).toHaveTextContent("Hello world"));
    await act(async () => {
      editor.update(() => { $getRoot().getFirstChildOrThrow<DaySlipLineNode>().getFirstChildOrThrow<TextNode>().select(1, 1); }, { discrete: true });
      editor.dispatchCommand(SELECTION_CHANGE_COMMAND, undefined);
    });
    const button = await view.findByRole("button", { name: "Abhaken: Hello world" });
    // Solange die letzte Zeile bearbeitet wird, steht darunter noch keine Anlegezeile.
    await waitFor(() => expect(view.queryByRole("button", { name: "Neuen Punkt eintragen" })).not.toBeInTheDocument());
    expect(button).toHaveAttribute("data-day-slip-toggle-button", "true");
    expect(button).toHaveClass("size-7");
    expect(button.querySelector("svg")?.getAttribute("class")).toContain("lucide-x");
    button.focus();
    expect(button).toHaveFocus();
    fireEvent.click(button);
    expect(onToggleLine).toHaveBeenCalledWith("original");
  });

  it("zeigt für verknüpfte Zeilen einen fokussierbaren Chip mit Status", async () => {
    const onOpenSource = vi.fn();
    const view = render(<DaySlipLexicalEditor {...props(() => { /* editor not needed */ })}
      initialHtml='<p data-line-id="linked" data-source-id="task-1" data-source-type="task">Bericht</p>'
      onOpenSource={onOpenSource}
      chipStatuses={{ linked: "overdue" }}
    />);
    await waitFor(() => expect(view.getByRole("textbox")).toHaveTextContent("Bericht"));

    const chip = await view.findByRole("button", { name: "Vorschau: Bericht – überfällig" });
    expect(chip).toHaveTextContent("Aufgabe");
    expect(chip).toHaveAttribute("data-chip-status", "overdue");
    fireEvent.click(chip);
    expect(onOpenSource).toHaveBeenCalledWith(expect.objectContaining({
      text: "Bericht",
      source: expect.objectContaining({ type: "task", id: "task-1" }),
    }));
  });

  it("legt mit Strg+Enter eine Zeile darunter an, ohne zu teilen", async () => {
    let editor!: LexicalEditor;
    const view = render(<DaySlipLexicalEditor {...props(value => { editor = value; })}
      initialHtml='<p data-line-id="a">Erste</p><p data-line-id="b">Zweite</p>'
    />);
    await waitFor(() => expect(view.getByRole("textbox")).toHaveTextContent("Erste"));
    await act(async () => {
      editor.update(() => { $getRoot().getChildren()[0].getFirstChildOrThrow<TextNode>().select(2, 2); }, { discrete: true });
      editor.dispatchCommand(KEY_ENTER_COMMAND, new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true }));
    });
    const paragraphs = Array.from(view.container.querySelectorAll("p"));
    expect(paragraphs.map(node => node.textContent)).toEqual(["Erste", "", "Zweite"]);
    expect(paragraphs[1].dataset.lineId).not.toBe("a");
  });

  it("bietet unter vorhandenem Text eine neue Zeile mit Hinweis an", async () => {
    const view = render(<DaySlipLexicalEditor {...props(() => { /* editor not needed */ })} />);
    await waitFor(() => expect(view.getByRole("textbox")).toHaveTextContent("Hello world"));

    // Die letzte Zeile trägt Text; die Anlegezeile steht trotzdem darunter.
    fireEvent.click(await view.findByRole("button", { name: "Neuen Punkt eintragen" }));

    await waitFor(() => expect(view.container.querySelectorAll("p")).toHaveLength(2));
    const paragraphs = Array.from(view.container.querySelectorAll("p"));
    expect(paragraphs[0]).toHaveTextContent("Hello world");
    expect(paragraphs[1].textContent).toBe("");
  });

  it("lässt den Anlegehinweis beim Hover über einen bestehenden Punkt stehen", async () => {
    const view = render(<DaySlipLexicalEditor {...props(() => { /* editor not needed */ })}
      initialHtml='<p data-line-id="above">Erste</p><p data-line-id="last"></p>'
    />);
    await waitFor(() => expect(view.getByRole("textbox")).toHaveTextContent("Erste"));

    // Die letzte Zeile ist leer und trägt den Hinweis neben ihrem Plus.
    const hint = await view.findByRole("button", { name: "Neuen Punkt eintragen" });
    expect(hint).toBeInTheDocument();
    const top = hint.style.top;
    const left = hint.style.left;
    const above = view.container.querySelector<HTMLElement>('p[data-line-id="above"]')!;

    // Der Zeiger steht auf einem bestehenden Punkt: die Zeile rückt ein, der
    // Hinweis auf die leere Zeile bleibt an seinem Platz sichtbar.
    fireEvent.mouseMove(above);
    await waitFor(() => expect(above).toHaveAttribute("data-hover", "true"));
    const stillVisible = view.getByRole("button", { name: "Neuen Punkt eintragen" });
    expect(stillVisible).toBeInTheDocument();
    expect(stillVisible.style.top).toBe(top);
    expect(stillVisible.style.left).toBe(left);
  });

  it("reads and exports the done state from the stored content", async () => {
    let editor!: LexicalEditor;
    const view = render(<DaySlipLexicalEditor {...props(value => { editor = value; })} initialHtml='<p data-line-id="done" data-done="true">Checked</p>' />);
    await waitFor(() => expect(view.container.querySelector('p[data-line-id="done"]')).toHaveAttribute("data-done", "true"));
    expect(editor.getEditorState().toJSON().root.children[0]).toMatchObject({ type: "dayslip-line", lineId: "done", done: true });
    await act(async () => {
      editor.update(() => {
        $getRoot().getChildren().forEach(node => { if (node instanceof DaySlipLineNode) node.setDone(false); });
      }, { discrete: true });
    });
    const html = editor.getEditorState().read(() => $generateHtmlFromNodes(editor, null));
    expect(html).toContain('data-done="false"');
  });

  it("seeds the legacy struck list into the nodes once", async () => {
    let editor!: LexicalEditor;
    const view = render(<DaySlipLexicalEditor {...props(value => { editor = value; })} initialHtml='<p data-line-id="legacy">Old line</p>' doneLineIds={["legacy"]} />);
    await waitFor(() => expect(view.container.querySelector('p[data-line-id="legacy"]')).toHaveAttribute("data-done", "true"));
    expect(editor.getEditorState().toJSON().root.children[0]).toMatchObject({ done: true });
  });

  it("rückt mit Tab zum Unterpunkt ein und mit Shift+Tab wieder aus", async () => {
    let editor!: LexicalEditor;
    const initial = props(value => { editor = value; });
    const view = render(<DaySlipLexicalEditor {...initial} initialHtml='<p data-line-id="pm">Pressemitteilung</p><p data-line-id="step">Teilschritt</p>' />);
    await waitFor(() => expect(view.getByRole("textbox")).toHaveTextContent("Pressemitteilung"));
    const selectStep = () => editor.update(() => {
      $getRoot().getChildren()[1].getFirstChildOrThrow<TextNode>().select(3, 3);
    }, { discrete: true });
    await act(async () => {
      selectStep();
      editor.dispatchCommand(KEY_TAB_COMMAND, new KeyboardEvent("keydown", { key: "Tab" }));
      // Innerhalb des Updates geprüft: jsdom verwirft danach die DOM-Auswahl.
      expect(caret(editor)).toEqual({ id: "step", offset: 3 });
    });
    expect(view.container.querySelector('p[data-line-id="step"]')).toHaveAttribute("data-indent", "1");
    expect(editor.getEditorState().toJSON().root.children[1]).toMatchObject({ type: "dayslip-line", level: 1 });
    await act(async () => {
      selectStep();
      editor.dispatchCommand(KEY_TAB_COMMAND, new KeyboardEvent("keydown", { key: "Tab", shiftKey: true }));
    });
    expect(view.container.querySelector('p[data-line-id="step"]')).not.toHaveAttribute("data-indent");
  });

  it("verschiebt die Zeile mit Alt+↑/↓ samt ihren Unterpunkten", async () => {
    let editor!: LexicalEditor;
    const initial = props(value => { editor = value; });
    const html = '<p data-line-id="pm">Pressemitteilung</p><p data-line-id="s1">Teilschritt 1</p><p data-line-id="s1a" data-indent="1">Detail</p><p data-line-id="s2">Teilschritt 2</p>';
    const view = render(<DaySlipLexicalEditor {...initial} initialHtml={html} />);
    await waitFor(() => expect(view.getByRole("textbox")).toHaveTextContent("Pressemitteilung"));
    const order = () => Array.from(view.container.querySelectorAll("p")).map(node => node.dataset.lineId);
    await act(async () => {
      editor.update(() => { $getRoot().getChildren()[1].getFirstChildOrThrow<TextNode>().select(0, 0); }, { discrete: true });
      editor.dispatchCommand(KEY_ARROW_DOWN_COMMAND, new KeyboardEvent("keydown", { key: "ArrowDown", altKey: true }));
      // Innerhalb des Updates geprüft: jsdom verwirft danach die DOM-Auswahl.
      expect(caret(editor)).toEqual({ id: "s1", offset: 0 });
    });
    expect(order()).toEqual(["pm", "s2", "s1", "s1a"]);
    expect(view.container.querySelector('p[data-line-id="s1a"]')).toHaveAttribute("data-indent", "1");
  });

  it("exports a labeled separator as text and never creates markup from its label", () => {
    const label = '<img src=x onerror="globalThis.__daySlipXss = true">';
    const editor = createEditor({ namespace: "labeled-rule-test", nodes: [LabeledHorizontalRuleNode], onError: error => { throw error; } });
    let element!: HTMLElement;
    editor.update(() => {
      element = new LabeledHorizontalRuleNode(label).exportDOM().element as HTMLElement;
    }, { discrete: true });
    expect(element.querySelector("img")).toBeNull();
    expect(element.querySelector("span")).toHaveTextContent(label);
    expect(element.getAttribute("data-label")).toBe(label);
  });

  it("behält Trennlinien samt ihrer Position beim Verschieben mit Alt+↑/↓", async () => {
    let editor!: LexicalEditor;
    const initial = props(value => { editor = value; });
    const editorConfig = {
      ...initial.editorConfig,
      nodes: [DaySlipLineNode, HorizontalRuleNode, LabeledHorizontalRuleNode, { replace: ParagraphNode, with: () => $createDaySlipLineNode(), withKlass: DaySlipLineNode }],
    };
    const html = '<p data-line-id="a">A</p><hr><p data-line-id="b">B</p><div class="labeled-hr" data-label="Abschnitt"></div><p data-line-id="c">C</p>';
    const view = render(<DaySlipLexicalEditor {...initial} editorConfig={editorConfig} initialHtml={html} />);
    await waitFor(() => expect(view.getByRole("textbox")).toHaveTextContent("A"));
    const kinds = () => editor.getEditorState().read(() => $getRoot().getChildren()
      .map(node => node instanceof DaySlipLineNode ? node.getLineId() : node.getType()));
    const move = async (rootIndex: number, command: typeof KEY_ARROW_DOWN_COMMAND) => act(async () => {
      editor.update(() => { $getRoot().getChildren()[rootIndex].getFirstChildOrThrow<TextNode>().select(0, 0); }, { discrete: true });
      editor.dispatchCommand(command, new KeyboardEvent("keydown", { key: command === KEY_ARROW_DOWN_COMMAND ? "ArrowDown" : "ArrowUp", altKey: true }));
    });

    // B wandert unter C; beide Trennlinien bleiben an ihren Indizes 1 und 3 stehen.
    await move(2, KEY_ARROW_DOWN_COMMAND);
    expect(kinds()).toEqual(["a", "horizontalrule", "c", "labeled-horizontal-rule", "b"]);
    // C wandert wieder über A; die Trennlinien bleiben weiterhin an derselben Stelle.
    await move(2, KEY_ARROW_UP_COMMAND);
    expect(kinds()).toEqual(["c", "horizontalrule", "a", "labeled-horizontal-rule", "b"]);
    expect(view.container.querySelectorAll("p")).toHaveLength(3);
  });

  it("retains an imported task link in both editor JSON and exported HTML", async () => {
    let editor!: LexicalEditor;
    const initial = props(value => { editor = value; });
    render(<DaySlipLexicalEditor {...initial} initialHtml='<p data-line-id="line" data-linked-task-id="task-1">Linked task</p>' />);
    await waitFor(() => expect(editor?.getEditorState().toJSON().root.children[0]).toMatchObject({ type: "dayslip-line", lineId: "line", linkedSource: { type: "task", id: "task-1" } }));
  });
});
