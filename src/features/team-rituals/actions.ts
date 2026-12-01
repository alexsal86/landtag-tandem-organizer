/** @owner team-platform @secondary-owner team-office @feature team-rituals */
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { notify } from '@/lib/notify';
export function useRitualAction(tenantId?: string) {
  const [busy, setBusy] = useState(false);
  const cache = useQueryClient();
  async function run(action: () => PromiseLike<{ error: { message: string } | null }>): Promise<boolean> {
    if (busy || !tenantId) return false;
    setBusy(true);
    try {
      const result = await action();
      if (result.error) {
        notify.actionError('Ritual speichern', {
          error: result.error,
          impact: 'Die Antwort wurde nicht gespeichert.',
          nextStep: 'Laden Sie die Seite neu und versuchen Sie es erneut.',
        });
        return false;
      }
      await Promise.all(['team-rituals', 'team-quiz', 'team-bingo'].map(key => cache.invalidateQueries({ queryKey: [key, tenantId] })));
      notify.success('Gespeichert');
      return true;
    } catch (error) {
      notify.actionError('Ritual speichern', {
        error,
        impact: 'Die Antwort wurde nicht gespeichert.',
        nextStep: 'Laden Sie die Seite neu und versuchen Sie es erneut.',
      });
      return false;
    }
    finally { setBusy(false); }
  }
  return { busy, run };
}
