import {
  DecoratorNode,
  type DOMConversionMap,
  type DOMConversionOutput,
  type DOMExportOutput,
  type EditorConfig,
  type LexicalNode,
  type NodeKey,
  type SerializedLexicalNode,
  type Spread,
} from "lexical";
import { JSX } from "react";

export type SerializedLabeledHorizontalRuleNode = Spread<
  {
    label: string;
    type: "labeled-horizontal-rule";
    version: 1;
  },
  SerializedLexicalNode
>;

export class LabeledHorizontalRuleNode extends DecoratorNode<JSX.Element> {
  __label: string;

  constructor(label: string, key?: NodeKey) {
    super(key);
    this.__label = label;
  }

  static getType(): string {
    return "labeled-horizontal-rule";
  }

  static clone(node: LabeledHorizontalRuleNode): LabeledHorizontalRuleNode {
    return new LabeledHorizontalRuleNode(node.__label, node.__key);
  }

  createDOM(_config: EditorConfig): HTMLElement {
    const div = document.createElement("div");
    div.style.display = "flex";
    div.style.alignItems = "center";
    div.style.width = "100%";
    div.style.gap = "12px";
    div.style.margin = "16px 0";
    div.style.userSelect = "none";
    div.contentEditable = "false";
    return div;
  }

  updateDOM(): boolean {
    return false;
  }

  exportJSON(): SerializedLabeledHorizontalRuleNode {
    return {
      label: this.__label,
      type: "labeled-horizontal-rule",
      version: 1,
    };
  }

  static importJSON(
    serializedNode: SerializedLabeledHorizontalRuleNode,
  ): LabeledHorizontalRuleNode {
    return new LabeledHorizontalRuleNode(serializedNode.label);
  }

  exportDOM(): DOMExportOutput {
    const element = document.createElement("div");
    element.className = "labeled-hr";
    element.setAttribute("data-label", this.__label);
    // Das Label kommt aus Nutzereingaben, Vorlagen und gespeichertem JSON. Es wird
    // als Text eingesetzt, nie als HTML: Ein Label wie `<img onerror=…>` bleibt Text.
    const left = document.createElement("hr");
    left.style.cssText = "flex:1;border-top:1px solid currentColor;opacity:0.3";
    const label = document.createElement("span");
    label.style.cssText = "font-size:0.75rem;opacity:0.6;white-space:nowrap";
    label.textContent = this.__label;
    const right = document.createElement("hr");
    right.style.cssText = left.style.cssText;
    element.append(left, label, right);
    return { element };
  }

  static importDOM(): DOMConversionMap | null {
    return {
      div: (domNode: HTMLElement) => {
        if (!domNode.classList.contains("labeled-hr")) return null;
        return {
          conversion: (node: Node): DOMConversionOutput | null => {
            if (!(node instanceof HTMLElement)) return null;
            const label = node.getAttribute("data-label") || "";
            return { node: new LabeledHorizontalRuleNode(label) };
          },
          priority: 1,
        };
      },
    };
  }

  isInline(): false {
    return false;
  }

  decorate(): JSX.Element {
    return (
      <>
        <hr style={{ flex: 1, borderTop: "1px solid", opacity: 0.4 }} />
        <span style={{ fontSize: "0.75rem", opacity: 0.6, whiteSpace: "nowrap", fontWeight: 500 }}>
          {this.__label}
        </span>
        <hr style={{ flex: 1, borderTop: "1px solid", opacity: 0.4 }} />
      </>
    );
  }
}

export function $createLabeledHorizontalRuleNode(
  label: string,
): LabeledHorizontalRuleNode {
  return new LabeledHorizontalRuleNode(label);
}

export function $isLabeledHorizontalRuleNode(
  node: LexicalNode | null | undefined,
): node is LabeledHorizontalRuleNode {
  return node instanceof LabeledHorizontalRuleNode;
}
