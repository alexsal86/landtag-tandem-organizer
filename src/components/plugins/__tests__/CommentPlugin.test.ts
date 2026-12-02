import { describe, expect, it } from 'vitest';
import { createEditor } from 'lexical';

import { CommentMarkNode } from '@/components/plugins/CommentPlugin';

describe('CommentMarkNode serialization', () => {
  it('exports and imports commentId with typed JSON payload', () => {
    // Lexical 0.40 requires an active editor while constructing nodes.
    const editor = createEditor({ namespace: 'comment-mark-test' });

    editor.update(
      () => {
        const node = new CommentMarkNode('comment-42');

        const serialized = node.exportJSON();

        expect(serialized.type).toBe('comment-mark');
        expect(serialized.version).toBe(1);
        expect(serialized.commentId).toBe('comment-42');

        const imported = CommentMarkNode.importJSON(serialized);
        expect(imported.getCommentId()).toBe('comment-42');
      },
      { discrete: true },
    );
  });
});
