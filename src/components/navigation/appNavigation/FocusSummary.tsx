import { useState } from "react";
import { ArrowRight, Calendar, FileCheck } from "lucide-react";
import { Link } from "react-router-dom";
import { SignatureFolder } from "@/components/my-work/SignatureFolder";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import type { UpcomingAppointmentItem } from "./types";

import { appointmentHref, appointmentLabel } from "./sidebarAppointments";

export function FocusSummary({ approvalCount, nextAppointment, onNavigate }: {
  approvalCount: number;
  nextAppointment?: UpcomingAppointmentItem;
  onNavigate: () => void;
}) {
  const [approvalsOpen, setApprovalsOpen] = useState(false);
  if (!approvalCount && !nextAppointment && !approvalsOpen) return null;
  return (
    <div className="mission-summary">
      {(approvalCount > 0 || approvalsOpen) && (
        <Dialog open={approvalsOpen} onOpenChange={setApprovalsOpen}>
          <DialogTrigger asChild>
            <button type="button" className="mission-summary-link w-full text-left">
              <FileCheck aria-hidden="true" />
              <span>{approvalCount === 1 ? "1 Freigabe wartet" : `${approvalCount} Freigaben warten`}</span>
              <ArrowRight className="ml-auto" aria-hidden="true" />
            </button>
          </DialogTrigger>
          <DialogContent className="max-h-[85dvh] w-[calc(100%_-_2rem)] overflow-y-auto rounded-lg p-4 sm:max-w-2xl sm:p-5">
            <DialogTitle className="pr-8">Offene Freigaben</DialogTitle>
            <SignatureFolder onNavigate={() => {
              setApprovalsOpen(false);
              onNavigate();
            }} />
          </DialogContent>
        </Dialog>
      )}
      {nextAppointment && (
        <Link to={appointmentHref(nextAppointment)} onClick={onNavigate} className="mission-summary-link"
          title={nextAppointment.title}>
          <Calendar aria-hidden="true" />
          <span className="truncate"><span className="tabular-nums">{appointmentLabel(nextAppointment)}</span> · {nextAppointment.title}</span>
        </Link>
      )}
    </div>
  );
}
