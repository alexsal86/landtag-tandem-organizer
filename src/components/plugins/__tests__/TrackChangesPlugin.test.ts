import { describe, expect, it } from 'vitest';
import { createEditor, ElementNode, TextNode, type EditorConfig, type LexicalNode, type NodeKey } from 'lexical';

import { isElementNode } from '@/components/plugins/TrackChangesPlugin';

class DummyElementNode extends ElementNode {
  static getType(): string {
    return 'dummy-element';
  }

  static clone(node: DummyElementNode): DummyElementNode {
    return new DummyElementNode(node.__key);
  }

  constructor(key?: NodeKey) {
    super(key);
  }

  createDOM(_config: EditorConfig): HTMLElement {
    return document.createElement('div');
  }

  updateDOM(): false {
    return false;
  }
}

describe('isElementNode', () => {
  it('detects lexical element nodes and excludes text nodes', () => {
    // Lexical 0.40 requires an active editor both for node construction and for
    // `$isElementNode`, so the whole check runs inside one update.
    const editor = createEditor({ namespace: 'track-changes-test' });

    editor.update(
      () => {
        const element = new DummyElementNode();
        const text = new TextNode('abc');

        expect(isElementNode(element as LexicalNode)).toBe(true);
        expect(isElementNode(text as LexicalNode)).toBe(false);
      },
      { discrete: true },
    );
  });
});
