import { describe, expect, it } from 'vitest';
import { getDefaultOptions } from '@/lib/decisionTemplates';
import { resolveEmailVoteIntent } from './emailVoteIntent';

const options = getDefaultOptions();

describe('resolveEmailVoteIntent', () => {
  it('wählt die verlinkte Option nur vor und stimmt nie automatisch ab', () => {
    const intent = resolveEmailVoteIntent('yes', options);

    expect(intent.preselectedOption?.key).toBe('yes');
    expect(intent.autoSubmit).toBe(false);
    expect(intent.requiresConfirmation).toBe(true);
  });

  it('verlangt die Bestätigung auch ohne response-Parameter', () => {
    const intent = resolveEmailVoteIntent(null, options);

    expect(intent.preselectedOption).toBeNull();
    expect(intent.autoSubmit).toBe(false);
    expect(intent.requiresConfirmation).toBe(true);
  });

  it('ignoriert unbekannte oder manipulierte Schlüssel', () => {
    expect(resolveEmailVoteIntent('../../admin', options).preselectedOption).toBeNull();
    expect(resolveEmailVoteIntent('', options).preselectedOption).toBeNull();
  });

  it('übernimmt auch Optionen mit Kommentarpflicht nur als Vorauswahl', () => {
    const withComment = options.find((option) => option.requires_comment);
    expect(withComment).toBeDefined();

    const intent = resolveEmailVoteIntent(withComment?.key, options);

    expect(intent.preselectedOption?.key).toBe(withComment?.key);
    expect(intent.autoSubmit).toBe(false);
  });
});
