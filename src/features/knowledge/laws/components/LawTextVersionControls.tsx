import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLegalActVersions } from "../hooks";
import {
  defaultLawTextVersion,
  lawTextVersionAtDate,
  legalVersionOptionLabel,
  normalizeLawTextDate,
  readLawTextCutoffDate,
  readLawTextUrl,
  withLawTextComparison,
  withLawTextCutoffDate,
  withLawTextUrlParams,
} from "../reader";
import workspaceStyles from "../../components/KnowledgeWorkspace.module.css";
import styles from "./LawDetail.module.css";

/**
 * Fassungsauswahl und Stichtag liegen in der Titelbox der Gesetzesakte. Die
 * Komponente liest und schreibt denselben URL-Zustand wie der Reader, damit
 * beide Ansichten ohne zusätzliche Kopie synchron bleiben.
 */
export function LawTextVersionControls({
  legalActId,
  params,
  onParamsChange,
  className,
}: {
  legalActId: string | null;
  params: URLSearchParams;
  onParamsChange: (params: URLSearchParams) => void;
  className?: string;
}) {
  const versions = useLegalActVersions(legalActId);
  const urlState = readLawTextUrl(params);
  const currentNormKey = urlState.normKey;
  const cutoffDate = readLawTextCutoffDate(params);
  const fallbackVersion = defaultLawTextVersion(versions.data ?? []);
  const cutoffVersion = cutoffDate
    ? lawTextVersionAtDate(versions.data ?? [], cutoffDate)
    : null;
  const activeVersionId =
    urlState.versionId ??
    cutoffVersion?.id ??
    (cutoffDate ? null : fallbackVersion?.id ?? null);
  const [cutoffInput, setCutoffInput] = useState(cutoffDate ?? "");
  const versionOptions = versions.data ?? [];

  useEffect(() => {
    setCutoffInput(cutoffDate ?? "");
  }, [cutoffDate]);

  const navigate = (
    selection: {
      versionId: string | null;
      normKey: string | null;
    },
    options: {
      cutoffDate?: string | null;
      clearCutoff?: boolean;
    } = {},
  ) => {
    let next = withLawTextUrlParams(params, selection);
    if (options.cutoffDate !== undefined) {
      next = withLawTextCutoffDate(next, options.cutoffDate);
    } else if (options.clearCutoff) {
      next = withLawTextCutoffDate(next, null);
    }
    // Eine andere Fassung oder ein anderer Stichtag beendet den offenen
    // Fassungsvergleich, weil dessen linke Fassung sonst nicht mehr passt.
    next = withLawTextComparison(next, null);
    onParamsChange(next);
  };

  const applyCutoff = (value: string) => {
    setCutoffInput(value);
    const normalized = normalizeLawTextDate(value);
    if (!normalized) {
      if (!value) {
        navigate(
          { versionId: null, normKey: currentNormKey },
          { cutoffDate: null },
        );
      }
      return;
    }
    if (!versions.data) return;
    const selected = lawTextVersionAtDate(versions.data, normalized);
    navigate(
      { versionId: selected?.id ?? null, normKey: currentNormKey },
      { cutoffDate: normalized },
    );
  };

  return (
    <div className={`${styles.versionControls} ${className ?? ""}`}>
      <label className={styles.versionSelect} htmlFor="law-text-version">
        <span>Ausgewählte Fassung</span>
        <select
          id="law-text-version"
          className={workspaceStyles.select}
          value={activeVersionId ?? ""}
          disabled={versions.isPending || versions.isError}
          onChange={(event) =>
            navigate(
              {
                versionId: event.target.value || null,
                normKey: currentNormKey,
              },
              { clearCutoff: true },
            )
          }
        >
          {versionOptions.map((option) => (
            <option key={option.id} value={option.id}>
              {legalVersionOptionLabel(option)}
            </option>
          ))}
        </select>
      </label>
      <label className={styles.cutoffField} htmlFor="law-text-cutoff">
        <span>Rechtsstand am Stichtag</span>
        <span className={styles.cutoffRow}>
          <Input
            id="law-text-cutoff"
            type="date"
            value={cutoffInput}
            disabled={versions.isPending || versions.isError}
            onChange={(event) => applyCutoff(event.target.value)}
          />
          {cutoffDate && (
            <Button
              className={workspaceStyles.button}
              type="button"
              variant="outline"
              onClick={() =>
                navigate(
                  { versionId: null, normKey: currentNormKey },
                  { cutoffDate: null },
                )
              }
            >
              Aktuell
            </Button>
          )}
        </span>
      </label>
    </div>
  );
}
