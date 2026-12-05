import { lawListLimitHint } from "../limits";
import type { LawListLimitKey } from "../limits";

/**
 * Zeigt die tatsächlich wirksame Obergrenze einer Gesetzesliste an, statt
 * still abzuschneiden. `cap` ist die vom Server gemeldete Seitengrenze
 * (`limit_cap`); fehlt sie, gilt der dokumentierte Wert aus `limits.ts`.
 */
export function LawListLimitHint({
  limitKey,
  cap,
  className,
}: {
  limitKey: LawListLimitKey;
  cap?: number | null;
  className?: string;
}) {
  return (
    <p className={className ?? "mt-2 text-xs text-muted-foreground"}>
      {lawListLimitHint(limitKey, cap)}
    </p>
  );
}
