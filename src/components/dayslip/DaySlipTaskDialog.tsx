import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DaySlipTaskFields } from "./DaySlipTaskFields";
import type { useDaySlipDayClose } from "./hooks/useDaySlipDayClose";

type DaySlipTaskDialogProps = {
  dayClose: ReturnType<typeof useDaySlipDayClose>;
  userId: string;
  users: { id: string; display_name: string }[];
};

/** Dialog „Als Aufgabe erstellen“ inklusive Zuständigkeit und Fälligkeit. */
export function DaySlipTaskDialog({ dayClose, userId, users }: DaySlipTaskDialogProps) {
  return (
    <Dialog open={!!dayClose.taskDraft} onOpenChange={value => { if (!value) dayClose.closeTaskDraft(); }}>
      <DialogContent><DialogHeader><DialogTitle>Als Aufgabe erstellen</DialogTitle><DialogDescription>{dayClose.taskDraft?.text}</DialogDescription></DialogHeader>
        {dayClose.taskDraft && (dayClose.alreadyLinkedTask
          ? <p className="text-sm">Diese Aufgabe ist bereits verknüpft. Es wird keine neue Aufgabe erstellt.</p>
          : <DaySlipTaskFields userId={userId} users={users} options={dayClose.taskDraft.options} disabled={dayClose.isProcessing} onChange={dayClose.updateTaskDraftOptions} />)}
        <button disabled={dayClose.isProcessing} className="rounded border bg-primary px-3 py-2 text-primary-foreground disabled:opacity-50" onClick={() => { void dayClose.confirmTaskDraft(); }}>{dayClose.isProcessing ? "Wird erstellt …" : "Aufgabe erstellen"}</button>
      </DialogContent>
    </Dialog>
  );
}
