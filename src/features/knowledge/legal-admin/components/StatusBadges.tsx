import { Badge } from "@/components/ui/badge";
import {
  completenessLabel,
  importStatusLabel,
  isSyntheticLegalSource,
  verificationLabel,
  versionStatusLabel,
} from "../logic";

export function PublishedBadge({ published }: { published: boolean }) {
  return (
    <Badge variant={published ? "default" : "secondary"}>
      {published ? "Veröffentlicht" : "Unveröffentlicht"}
    </Badge>
  );
}

export function VerificationBadge({ status }: { status: string | null | undefined }) {
  const variant = status === "verified" ? "default" : status === "rejected" ? "destructive" : "outline";
  return <Badge variant={variant}>{verificationLabel(status)}</Badge>;
}

export function CompletenessBadge({ status }: { status: string | null | undefined }) {
  return (
    <Badge variant={status === "complete" ? "secondary" : "outline"}>
      {completenessLabel(status)}
    </Badge>
  );
}

export function VersionStatusBadge({ status }: { status: string }) {
  return <Badge variant="outline">{versionStatusLabel(status)}</Badge>;
}

export function ImportStatusBadge({ status }: { status: string }) {
  const variant =
    status === "failed"
      ? "destructive"
      : status === "conflict"
        ? "outline"
        : status === "unchanged" || status === "superseded"
          ? "secondary"
          : "default";
  return <Badge variant={variant}>{importStatusLabel(status)}</Badge>;
}

export function SyntheticBadge({ sourceKey, usageBasis }: { sourceKey?: string | null; usageBasis?: string | null }) {
  if (!isSyntheticLegalSource({ sourceKey, usageBasis })) return null;
  return (
    <Badge variant="destructive" className="gap-1">
      Synthetische Testdaten
    </Badge>
  );
}

export function SyntheticTextBadge() {
  return <Badge variant="destructive">Synthetische Testdaten – kein amtlicher Gesetzestext</Badge>;
}
