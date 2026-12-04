import { useEffect, useMemo } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useLegalActVersion, useLegalActVersions } from "../hooks";
import {
  buildLawTextTree,
  legalVersionOptionLabel,
} from "../reader";
import {
  lawProvisionPickerIndent,
  lawProvisionPickerOptionExists,
  lawProvisionPickerOptions,
  lawProvisionPickerVersion,
  lawProvisionPickerSelectionStillValid,
  lawProvisionPickerSuggestion,
} from "../provisionPicker";
import workspaceStyles from "../../components/KnowledgeWorkspace.module.css";

export interface LegalProvisionSelection {
  legalProvisionId: string;
  legalProvisionVersionId: string;
}

/**
 * Hierarchische Auswahl über die dauerhafte Normidentität und optional eine
 * konkrete veröffentlichte Fassung. Ein eindeutiger Freitexttreffer wird nur
 * als Bestätigungsvorschlag gezeigt; gespeichert wird ausschließlich die
 * explizit gewählte Norm und Fassung.
 */
export function LegalProvisionPicker({
  legalActId,
  provisionId,
  versionId,
  reference = "",
  onChange,
  idPrefix,
  disabled = false,
}: {
  legalActId: string | null | undefined;
  provisionId: string;
  versionId: string;
  reference?: string;
  onChange: (selection: LegalProvisionSelection) => void;
  idPrefix: string;
  disabled?: boolean;
}) {
  const versions = useLegalActVersions(legalActId);
  const defaultVersion = lawProvisionPickerVersion(versions.data ?? [], "");
  const treeVersionId = versionId || defaultVersion?.id || null;
  const document = useLegalActVersion(treeVersionId);
  const tree = useMemo(
    () => buildLawTextTree(document.data?.provisions ?? []),
    [document.data?.provisions],
  );
  const options = useMemo(() => lawProvisionPickerOptions(tree), [tree]);

  useEffect(() => {
    if (
      !versionId ||
      !document.data ||
      !provisionId ||
      document.data.version.id !== versionId ||
      lawProvisionPickerSelectionStillValid(tree, provisionId)
    ) {
      return;
    }
    onChange({ legalProvisionId: "", legalProvisionVersionId: versionId });
  }, [document.data, onChange, provisionId, tree, versionId]);

  if (!legalActId) {
    return (
      <p className="mt-1 text-xs text-muted-foreground">
        Für dieses Gesetz ist keine öffentliche Rechtsvorschrift verknüpft.
        Der bisherige Freitextbezug bleibt möglich.
      </p>
    );
  }

  const versionOptions = [...(versions.data ?? [])];
  const loadedVersion = document.data?.version;
  if (
    loadedVersion &&
    !versionOptions.some((version) => version.id === loadedVersion.id)
  ) {
    versionOptions.unshift(loadedVersion);
  }
  const suggestion = lawProvisionPickerSuggestion(options, reference);
  const optionsMissingProvision =
    Boolean(provisionId) &&
    !lawProvisionPickerOptionExists(options, provisionId);
  const optionsMissingVersion =
    Boolean(versionId) &&
    !versionOptions.some((version) => version.id === versionId);

  return (
    <div className={workspaceStyles.formField}>
      <Label htmlFor={`${idPrefix}-provision`}>Norm (optional)</Label>
      {versions.isError || document.isError ? (
        <p className="mt-1 text-xs text-muted-foreground" role="alert">
          Normen konnten nicht geladen werden. Der Freitextbezug bleibt
          verfügbar; eine strukturierte Auswahl ist derzeit nicht möglich.
        </p>
      ) : versions.isPending || document.isPending ? (
        <p className="mt-1 text-xs text-muted-foreground" role="status">
          <Loader2
            aria-hidden="true"
            className="mr-1 inline h-3.5 w-3.5 animate-spin"
          />
          Normen werden geladen …
        </p>
      ) : options.length === 0 ? (
        <p className="mt-1 text-xs text-muted-foreground">
          Für dieses Gesetz ist noch keine veröffentlichte Norm verfügbar.
        </p>
      ) : (
        <>
          <select
            id={`${idPrefix}-provision`}
            className={workspaceStyles.formInput}
            value={provisionId}
            disabled={disabled}
            onChange={(event) =>
              onChange({
                legalProvisionId: event.target.value,
                legalProvisionVersionId:
                  event.target.value === "" ? "" : versionId,
              })
            }
          >
            <option value="">Gesetz insgesamt (ohne Norm)</option>
            {optionsMissingProvision && (
              <option value={provisionId}>
                Aktuell hinterlegte Norm (wird geprüft)
              </option>
            )}
            {options.map((option) => (
              <option key={option.provisionId} value={option.provisionId}>
                {lawProvisionPickerIndent(option.depth)}
                {option.label}
              </option>
            ))}
          </select>
          {suggestion && !provisionId && (
            <div className="mt-1 flex flex-wrap items-center gap-2 rounded-md border border-border px-2 py-1.5">
              <p className="text-xs text-muted-foreground">
                Mögliche Übereinstimmung aus dem Freitext:{" "}
                <strong>{suggestion.label}</strong>. Erst nach Bestätigung wird
                die dauerhafte Norm gespeichert.
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={disabled}
                onClick={() =>
                  onChange({
                    legalProvisionId: suggestion.provisionId,
                    legalProvisionVersionId: versionId,
                  })
                }
              >
                Norm bestätigen
              </Button>
            </div>
          )}
          <p className="mt-1 text-xs text-muted-foreground">
            Die Auswahl verwendet die bestätigte dauerhafte Normidentität,
            nicht nur eine Nummer oder Überschrift.
          </p>
        </>
      )}

      <Label htmlFor={`${idPrefix}-version`} className="mt-3">
        Konkrete Normfassung (bei Rechtsstand erforderlich)
      </Label>
      <select
        id={`${idPrefix}-version`}
        className={workspaceStyles.formInput}
        value={versionId}
        disabled={disabled || !provisionId}
        onChange={(event) =>
          onChange({
            legalProvisionId: provisionId,
            legalProvisionVersionId: event.target.value,
          })
        }
      >
        <option value="">
          Dauerhafte Norm, keine konkrete Fassung (nur ohne Rechtsstand)
        </option>
        {optionsMissingVersion && (
          <option value={versionId}>
            Aktuell hinterlegte Fassung (wird geprüft)
          </option>
        )}
        {versionOptions.map((version) => (
          <option key={version.id} value={version.id}>
            {legalVersionOptionLabel(version)}
          </option>
        ))}
      </select>
      <p className="mt-1 text-xs text-muted-foreground">
        Eine konkrete Fassung wird nie automatisch auf einen späteren
        Rechtsstand umgeschrieben. Gesetz, Norm, Fassung und Mandant prüft der
        Server beim Speichern.
      </p>
    </div>
  );
}
