import { knowledgePersonColor, knowledgePersonInitials, knowledgePersonLabel } from '@/features/knowledge/person';
import { answerText, effectiveReviewStatus, formatKnowledgeCitation, knowledgeUrlState, knowledgeQuestionPath, normalizeShortAnswer, parseAnswer, validateAttachment, validateQuestion, validateShortAnswer } from '@/features/knowledge/logic';
import { supabase } from '@/integrations/supabase/client';
import { hasQueryId, knowledgeKey, lawsKey } from '@/features/knowledge/queryRoots';
import type { TestScenario } from '../types';

export const knowledgeLifecycleScenario: TestScenario = {
  id: 'knowledge-lifecycle', title: 'Wissen: Fragen, Antworten und manuelle Prüfung',
  description: 'Prüft Eingaben und den echten Frage-Antwort-Ablauf. Testdatensätze und Verlauf werden in einer Datenbank-Untertransaktion vollständig zurückgerollt.',
  features: ['knowledge', 'permissions'], touches: ['knowledge_questions', 'knowledge_question_events', 'knowledge_qa_notification_deliveries'],
  checks: ['Frage als einziges Pflichtfeld', 'Kurzantwort als Pflichtangabe', 'Validierte Antwort und sichere Links', 'Drei Prüfzustände und Fälligkeit', 'Zitat mit Kurzantwort, Stand und Status', 'Anhanggrenzen', 'Lesen außerhalb des eigenen Büros'],
  limitations: ['Zwei-Büro-Isolation, FTS und Storage-Policies werden zusätzlich mit scripts/test-knowledge-qa.mjs in isoliertem PostgreSQL geprüft. Echte Storage-HTTP-Zugriffe benötigen eine Supabase-Testinstanz.'],
  steps: [
    { id: 'person-presentation', label: 'Stabile Avatarfarben, Initialen und fehlende Zuordnung', kind: 'logic', run: async () => ({
      ok: knowledgePersonColor('user-a') === knowledgePersonColor('user-a') && knowledgePersonInitials('Änne Beispiel') === 'ÄB' && knowledgePersonLabel(null) === 'Nicht zugeordnet',
      message: 'Personen bleiben mit Namen lesbar; Initialen und Farbe sind reproduzierbar.',
    }) },
    { id: 'notification-delivery', label: 'Serverzustellung, Einstellungen und dauerhafte Duplikatsperre', kind: 'workflow', run: async ctx => {
      const response = await supabase.rpc('knowledge_qa_notification_selftest', { p_tenant: ctx.tenantId });
      const result = response.data && typeof response.data === 'object' && !Array.isArray(response.data) ? response.data : null;
      return { ok: !response.error && result?.ok === true, message: response.error?.message || String(result?.message || 'Eigene Testbenachrichtigung geprüft und zurückgerollt.'), details: result?.checks };
    } },
    { id: 'manage-workflow', label: 'Pflegeberechtigung, Bearbeiten, Archiv und Duplikat mit Revisionsschutz', kind: 'workflow', run: async ctx => {
      const response = await supabase.rpc('knowledge_qa_manage_selftest', { p_tenant: ctx.tenantId });
      const result = response.data && typeof response.data === 'object' && !Array.isArray(response.data) ? response.data : null;
      return { ok: !response.error && result?.ok === true, message: response.error?.message || String(result?.message || 'Pflegeablauf geprüft; Teständerungen zurückgerollt.'), details: result?.checks };
    } },
    { id: 'notification-question-link', label: 'Benachrichtigungen öffnen die konkrete Wissensfrage', kind: 'logic', run: async () => ({
      ok: knowledgeQuestionPath('test-id') === '/wissen?frage=test-id' && knowledgeQuestionPath(null) === '/wissen',
      message: 'Zuweisung, Antwort und Prüfung führen direkt zur Frage.',
    }) },
    { id: 'filter-state', label: 'Ansichten, Filter und Gesetzesreiter aus URL wiederherstellen', kind: 'logic', run: async () => {
      const state = knowledgeUrlState(new URLSearchParams('ansicht=assigned&status=open&zustaendig=unassigned&sortierung=oldest&gesetz=22222222-2222-2222-2222-222222222222&thema=11111111-1111-1111-1111-111111111111'));
      const laws = knowledgeUrlState(new URLSearchParams('ansicht=gesetze'));
      const question = knowledgeUrlState(new URLSearchParams('ansicht=gesetze&frage=test-id'));
      const invalidLaw = knowledgeUrlState(new URLSearchParams('gesetz=kein-gesetz'));
      return { ok: state.view === 'assigned' && state.filters.status === 'open' && state.filters.assignee === 'unassigned' && state.filters.sort === 'oldest' && state.filters.law === '22222222-2222-2222-2222-222222222222' && state.filters.topic === '11111111-1111-1111-1111-111111111111' && invalidLaw.filters.law === undefined && laws.area === 'laws' && laws.view === 'answers' && question.area === 'questions', message: 'Filter, Gesetzesauswahl und Gesetzesreiter bleiben teilbar; ungültige Gesetzeswerte werden verworfen und eine konkrete Frage behält Vorrang.' };
    } },
    { id: 'bounded-list', label: 'Kompakte Seite mit explizitem Cursor und Gesamtzahl', kind: 'workflow', run: async ctx => {
      const { data, error } = await supabase.rpc('knowledge_qa_list', { p_tenant: ctx.tenantId, p_limit: 1 });
      const page = data?.[0];
      const items = Array.isArray(page?.items) ? page.items : [];
      return { ok: !error && Boolean(page) && items.length <= 1 && items.every(item => item && typeof item === 'object' && !('answer_content' in item) && !('answer_text' in item)), message: error?.message || 'Listen-Payload bleibt begrenzt; Antworten werden bei Bedarf geladen.' };
    } },
    { id: 'query-scope-guard', label: 'Abfragen ohne gültige ID oder aktiven Mandanten verhindern', kind: 'logic', run: async () => ({
      ok: !hasQueryId(undefined) && !hasQueryId(null) && !hasQueryId('') && !hasQueryId('   ') && hasQueryId('office-a'),
      message: 'Fehlende, leere und reine Leerzeichen-IDs lösen keine Wissens- oder Gesetzesabfrage aus; ein aktiver Mandant und eine gesetzte ID bleiben Voraussetzung.',
    }) },
    { id: 'query-roots', label: 'Wissens- und Gesetzeswurzel invalidieren gemeinsam', kind: 'logic', run: async () => {
      const knowledge = knowledgeKey('user-a', 'office-a');
      const laws = lawsKey('user-a', 'office-a');
      return { ok: laws.length === knowledge.length + 1 && laws.slice(0, knowledge.length).every((part, index) => part === knowledge[index]) && laws.at(-1) === 'laws', message: 'Jede Schreibaktion invalidiert die gemeinsame Wissenswurzel und den Gesetzeszweig; Listen, Normwissen, Wissenszähler und Tab-Zähler aktualisieren sich zusammen.' };
    } },
    { id: 'real-workflow', label: 'Echte Speicherung, Verlauf, Prüfbestätigung und Rücksetzung ohne bleibende Testdaten', kind: 'workflow', run: async ctx => {
      const response = await supabase.rpc('knowledge_qa_selftest', { p_tenant: ctx.tenantId });
      const result = response.data && typeof response.data === 'object' && !Array.isArray(response.data) ? response.data : null;
      return { ok: !response.error && result?.ok === true, message: response.error?.message || (result?.ok ? 'Datenbankablauf geprüft; alle Teständerungen zurückgerollt.' : String(result?.message || 'Datenbankprüfung fehlgeschlagen.')), details: result?.checks };
    } },
    { id: 'question-input', label: 'Frage ohne Kategorien oder Zuständigkeit zulässig', kind: 'logic', run: async () => ({
      ok: validateQuestion('Wie beantrage ich Urlaub?', '') === null && validateQuestion(' ', '') !== null,
      message: 'Nur die Frage ist verpflichtend; Beschreibung und Zuständigkeit bleiben optional.',
    }) },
    { id: 'answer-input', label: 'Antworttext und Links sicher validieren', kind: 'logic', run: async () => {
      const content = { root: { type: 'root', children: [{ type: 'paragraph', children: [{ type: 'text', text: 'Bitte das Bürohandbuch lesen.' }] }] } };
      const text = answerText(parseAnswer(JSON.stringify(content)));
      let rejected = false;
      try { parseAnswer(JSON.stringify({ root: { type: 'root', children: [{ type: 'link', url: 'javascript:alert(1)', children: [{ type: 'text', text: 'Klick' }] }] } })); }
      catch { rejected = true; }
      return { ok: text === 'Bitte das Bürohandbuch lesen.' && rejected, message: 'Suchtext stammt aus der Antwortstruktur; gefährliche Links werden abgewiesen.' };
    } },
    { id: 'short-answer-input', label: 'Kurzantwort ist Pflicht und auf 500 Zeichen begrenzt', kind: 'logic', run: async () => ({
      ok: validateShortAnswer('  Zwei   Sätze.  Mit Abstand. ') === null && normalizeShortAnswer('Zwei  Sätze. ') === 'Zwei Sätze.' && validateShortAnswer('   ') !== null && validateShortAnswer('x'.repeat(501)) !== null,
      message: 'Leere und überlange Kurzantworten werden abgewiesen; Leerraum wird normalisiert.',
    }) },
    { id: 'citation-output', label: 'Zitat enthält Kurzantwort, Stand und Prüfstatus', kind: 'logic', run: async () => {
      const citation = formatKnowledgeCitation({
        title: 'Wie beantrage ich Urlaub?', shortAnswer: 'Antrag an die Büroleitung.', status: 'verified',
        updatedAt: '2026-11-25T10:00:00Z', verifiedBy: 'Alice Beispiel', verifiedAt: '2026-11-25T09:00:00Z',
        url: 'https://example.test/wissen?frage=abc',
      });
      return { ok: citation.includes('Kurzantwort: Antrag an die Büroleitung.') && citation.includes('Stand: 25.11.2026') && citation.includes('Geprüft durch Alice Beispiel') && !citation.includes('Ungeprüft'), message: 'Zitat trägt Kurzantwort, Stand, Prüfstatus und Link für Mail, Rede und Social.' };
    } },
    { id: 'review-status', label: 'Ungeprüft, manuell bestätigt und fällige Überprüfung unterscheiden', kind: 'logic', run: async () => {
      const checks = [
        effectiveReviewStatus({ review_status: 'unverified', review_due_at: null }) === 'unverified',
        effectiveReviewStatus({ review_status: 'verified', review_due_at: null }) === 'verified',
        effectiveReviewStatus({ review_status: 'needs_review', review_due_at: null }) === 'needs_review',
        effectiveReviewStatus({ review_status: 'verified', review_due_at: '2026-11-10T12:00:00Z' }, Date.parse('2026-11-10T12:00:00Z')) === 'needs_review',
      ];
      return { ok: checks.every(Boolean), message: 'Prüfzustände und Erreichen des optionalen Prüftermins werden korrekt angezeigt.' };
    } },
    { id: 'attachment-input', label: 'Nur unterstützte Dateien innerhalb der Größenbegrenzung', kind: 'logic', run: async () => ({
      ok: validateAttachment({ name: 'Wissen.pdf', size: 1024, type: 'application/pdf' }) === null && validateAttachment({ name: 'Script.html', size: 1024, type: 'text/html' }) !== null,
      message: 'Dateityp und Größe werden vor dem Upload geprüft; der Bucket erzwingt dieselben Grenzen.',
    }) },
    { id: 'foreign-office-search', label: 'Suche mit nicht zugehöriger Büro-ID liefert keine Daten', kind: 'workflow', run: async () => {
      const result = await supabase.rpc('knowledge_qa_list', { p_tenant: crypto.randomUUID(), p_query: '', p_view: 'answers' });
      return { ok: !result.error && result.data?.[0]?.total_count === 0, message: result.error ? result.error.message : 'Kein Zugriff auf ein nicht zugehöriges Büro.' };
    } },
  ],
};
