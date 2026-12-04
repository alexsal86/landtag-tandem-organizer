# `dangerouslySetInnerHTML` Inventory

Stand 3. Dezember 2026

`npm run check:dangerouslysetinnerhtml-inventory` gleicht die Fundstellen in Frontend-JavaScript und -TypeScript mit diesem Inventar ab.

| Datei | Zeile | Status |
|---|---:|---|
| `src/components/admin/TwoFactorSettings.tsx` | 313 | `sanitizeRichHtml(...)` |
| `src/components/administration/MermaidRenderer.tsx` | 74 | `sanitizeRichHtml(...)` |
| `src/components/drucksachen/ProtocolRawData.tsx` | 82 | `sanitizeRichHtml(...)` |
| `src/components/drucksachen/ProtocolViewer.tsx` | 200 | `sanitizeRichHtml(...)` |
| `src/components/emails/EmailComposer.tsx` | 202 | `sanitizeRichHtml(...)` |
| `src/components/emails/EmailHistory.tsx` | 576 | `sanitizeRichHtml(...)` |
| `src/components/letter-templates/TemplateGrid.tsx` | 65 | `sanitizeRichHtml(...)` |
| `src/components/letters/ArchivedLetterDetails.tsx` | 233 | `sanitizeRichHtml(...)` |
| `src/components/letters/DIN5008LetterLayout.tsx` | 531 | `sanitizeRichHtml(...)` |
| `src/components/letters/DIN5008LetterLayout.tsx` | 613 | `sanitizeRichHtml(...)` |
| `src/components/letters/DIN5008LetterLayout.tsx` | 671 | `sanitizeRichHtml(...)` |
| `src/components/letters/DIN5008LetterLayout.tsx` | 744 | `sanitizeCss(...)` |
| `src/components/letters/LetterEditorCanvas.tsx` | 416 | `sanitizeRichHtml(...)` |
| `src/components/my-work/CaseItemDetailPanel.tsx` | 457 | `entry.safeNoteHtml` aus der sanitisierten Anzeigeprojektion |
| `src/components/my-work/MyWorkDashboardAppointments.tsx` | 604 | `sanitizeRichHtml(...)` |
| `src/components/shared/NoteCard.tsx` | 361 | `sanitizeRichHtml(...)` vor dem Rendern der Checkliste |
| `src/components/task-decisions/DecisionAttachmentPreviewDialog.tsx` | 137 | `sanitizeRichHtml(...)` |
| `src/components/task-decisions/DecisionAttachmentPreviewDialog.tsx` | 176 | `sanitizeRichHtml(...)` |
| `src/components/ui/RichTextDisplay.tsx` | 37 | `sanitizeRichHtml(...)` |
| `src/components/ui/chart.tsx` | 79 | Inline-Styles aus interner Konfiguration |
| `src/utils/__tests__/htmlSanitizer.test.ts` | 73 | Name einer Testsuite |

## Regression-Absicherung

Ergänzte Tests:

- `src/utils/__tests__/htmlSanitizer.test.ts`
  - Script-Tags + Event-Handler werden entfernt.
  - `javascript:`-URLs werden entfernt.
  - Verbotene eingebettete Tags (z. B. `iframe`) werden entfernt.
  - CSS-Payloads (`expression()`, `javascript:`, `@import`) werden entschärft.

## Follow-up

- Für alle Stellen ohne direkten `sanitizeRichHtml(...)`-Aufruf (`entry.safeNoteHtml`, `chart.tsx`) sollte der Datenfluss dokumentiert bleiben.
- Bei neuen Vorkommen von `dangerouslySetInnerHTML` ist eine Einordnung in diese Liste Pflicht.
