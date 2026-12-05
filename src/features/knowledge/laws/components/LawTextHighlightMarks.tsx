import { Fragment } from "react";
import styles from "./LawDetail.module.css";
import {
  lawTextHighlightRanges,
  type LawTextHighlightLike,
} from "../lawTextHighlights";

/**
 * Zeichnet persönliche Markierungen direkt im Normtext. Die Bereiche stammen
 * aus exakten Offsets oder einem eindeutigen Kontext; mehrdeutige alte
 * Markierungen werden nicht farbig geraten. Markierungen anderer Fassungen
 * werden vom Resolver ausgeschlossen.
 */
export function LawTextHighlightMarks({
  text,
  highlights,
  versionId,
  paragraphLabel,
}: {
  text: string;
  highlights: readonly LawTextHighlightLike[];
  versionId: string | null | undefined;
  paragraphLabel?: string | null;
}) {
  const ranges = lawTextHighlightRanges({
    text,
    highlights,
    versionId,
    paragraphLabel,
  });
  if (ranges.length === 0) return <>{text}</>;

  const parts: React.ReactNode[] = [];
  let cursor = 0;
  for (const range of ranges) {
    if (range.start > cursor) {
      parts.push(
        <Fragment key={`text-${cursor}-${range.start}`}>
          {text.slice(cursor, range.start)}
        </Fragment>,
      );
    }
    parts.push(
      <mark
        key={`mark-${range.start}-${range.end}`}
        className={styles.textHighlight}
        data-highlight-id={range.highlightIds.join(",")}
        data-highlight-tone={range.tone}
        title="Eigene Markierung"
      >
        {text.slice(range.start, range.end)}
      </mark>,
    );
    cursor = range.end;
  }
  if (cursor < text.length) {
    parts.push(
      <Fragment key={`text-${cursor}-end`}>{text.slice(cursor)}</Fragment>,
    );
  }
  return <>{parts}</>;
}
