import { useState } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useLawProceedingMutations } from "../proceedingsHooks";
import {
  lawProceedingAssignmentError,
  lawProceedingLegislatureLabel,
  lawProceedingRelationLabel,
} from "../proceedings";
import type { LawProceedingActionLink } from "../proceedings";
import workspaceStyles from "../../components/KnowledgeWorkspace.module.css";
import styles from "./LawDetail.module.css";

export function LawProceedingRemoveDialog({
  law,
  link,
  onClose,
  onRemoved,
  onConflict,
  onReturnFocus,
}: {
  law: {
    short_title: string;
  };
  link: LawProceedingActionLink;
  onClose: () => void;
  onRemoved: () => void;
  onConflict: () => void;
  onReturnFocus?: () => void;
}) {
  const [error, setError] = useState("");
  const assignment = useLawProceedingMutations();

  const remove = async () => {
    setError("");
    try {
      await assignment.mutateAsync({
        name: "law_proceeding_link_remove",
        args: {
          p_link: link.id,
          p_expected_revision: link.revision,
        },
      });
      onRemoved();
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "";
      if (/inzwischen geändert/i.test(message)) {
        onConflict();
        return;
      }
      setError(
        lawProceedingAssignmentError(
          message,
          "Die Vorgangszuordnung konnte nicht entfernt werden.",
        ),
      );
    }
  };

  return (
    <AlertDialog
      open
      onOpenChange={(open) => {
        if (!open && !assignment.isPending) onClose();
      }}
    >
      <AlertDialogContent
        className={workspaceStyles.theme}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          onReturnFocus?.();
        }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>Vorgangszuordnung entfernen?</AlertDialogTitle>
          <AlertDialogDescription>
            Die Zuordnung von „
            {link.proceeding.titel || link.vorgangs_id}“ (
            {link.proceeding.drucksache || link.vorgangs_id},{" "}
            {lawProceedingLegislatureLabel(link.legislature)},{" "}
            {lawProceedingRelationLabel(link.relation_type)}) zu{" "}
            {law.short_title} wird entfernt. Die PARLIS-Originaldaten bleiben
            unverändert; der Verlauf der Zuordnung bleibt erhalten.
          </AlertDialogDescription>
        </AlertDialogHeader>

        {error && (
          <p role="alert" className={styles.assignError}>
            {error}
          </p>
        )}

        <AlertDialogFooter>
          <AlertDialogCancel disabled={assignment.isPending}>
            Abbrechen
          </AlertDialogCancel>
          <AlertDialogAction
            onClick={(event) => {
              event.preventDefault();
              void remove();
            }}
            disabled={assignment.isPending}
          >
            {assignment.isPending ? "Wird entfernt …" : "Entfernen"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
