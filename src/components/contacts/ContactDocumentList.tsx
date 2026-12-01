import { FileText, Download, ExternalLink, X, File, FileSpreadsheet, Image as ImageIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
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
import { debugConsole } from "@/utils/debugConsole";
import { useState } from "react";
import type { Document, DirectDocument } from "@/hooks/useContactDocuments";
import { TopicDisplay } from "@/components/topics/TopicSelector";
import { downloadDocument } from "./utils/downloadDocument";
import { EmptyState } from "@/components/ui-patterns";
import { notify } from "@/lib/notify";
import { InlineActionFeedback, useInlineActionFeedback } from "@/components/ui/inline-action-feedback";

interface ContactDocumentListProps {
  documents: (Document | DirectDocument)[];
  type: 'direct' | 'tagged';
  contactTopicIds?: string[];
  onRemove?: (documentContactId: string) => Promise<void>;
}

const getFileIcon = (fileName: string) => {
  const ext = fileName.split('.').pop()?.toLowerCase();
  switch (ext) {
    case 'pdf':
      return <FileText className="h-5 w-5 text-palette-red" />;
    case 'doc':
    case 'docx':
      return <FileText className="h-5 w-5 text-palette-blue" />;
    case 'xls':
    case 'xlsx':
      return <FileSpreadsheet className="h-5 w-5 text-palette-green" />;
    case 'jpg':
    case 'jpeg':
    case 'png':
    case 'gif':
      return <ImageIcon className="h-5 w-5 text-palette-purple" />;
    default:
      return <File className="h-5 w-5 text-muted-foreground" />;
  }
};

const isDirectDocument = (doc: Document | DirectDocument): doc is DirectDocument => {
  return 'relationship_type' in doc && 'document_contact_id' in doc;
};

export function ContactDocumentList({ documents, type, contactTopicIds = [], onRemove }: ContactDocumentListProps) {
  const [removingDocId, setRemovingDocId] = useState<string | null>(null);
  const [downloadedId, setDownloadedId] = useState<string | null>(null);
  const { message: downloadFeedback, show: showDownloadFeedback } = useInlineActionFeedback();

  const handleDownload = async (document: Document | DirectDocument) => {
    await downloadDocument({
      filePath: document.file_path,
      fileName: document.file_name,
      onSuccess: () => {
        setDownloadedId(document.file_path);
        showDownloadFeedback("Download gestartet");
      },
      onError: (error) => {
        debugConsole.error('Error downloading document:', error);
        notify.error("Fehler", {
          description: "Dokument konnte nicht heruntergeladen werden."
});
      },
    });
  };

  const handleRemove = async (documentContactId: string) => {
    if (!onRemove) return;

    try {
      await onRemove(documentContactId);
      notify.success("Verknüpfung entfernt", {
        description: "Das Dokument wurde vom Kontakt getrennt."
});
      setRemovingDocId(null);
    } catch (error) {
      debugConsole.error('Error removing document link:', error);
      notify.error("Fehler", {
        description: "Verknüpfung konnte nicht entfernt werden."
});
    }
  };

  const getCommonTopicIds = (docTopicIds: string[] = []) => {
    return docTopicIds.filter((topicId) => contactTopicIds.includes(topicId));
  };

  if (documents.length === 0) {
    return (
      <EmptyState
        icon={FileText}
        size="sm"
        title={type === 'direct' ? "Noch keine Dokumente verknüpft" : "Keine Dokumente mit gemeinsamen Themen"}
        description={type === 'direct'
          ? "Verknüpfe ein Dokument direkt mit diesem Kontakt."
          : "Vergib Themen am Kontakt und an Dokumenten, um sie hier zusammenzuführen."}
      />
    );
  }

  return (
    <TooltipProvider>
      <div className="space-y-3">
        {documents.map((doc) => {
          const commonTopicIds = type === 'tagged' ? getCommonTopicIds(doc.topic_ids) : [];
          const isDirectDoc = isDirectDocument(doc);

          return (
            <Card key={doc.id}>
              <CardContent className="p-4">
                <div className="flex items-start gap-3">
                  <div className="mt-1">
                    {getFileIcon(doc.file_name)}
                  </div>
                  
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex-1 min-w-0">
                        <h4 className="font-medium truncate">{doc.title}</h4>
                        <p className="text-sm text-muted-foreground truncate">{doc.file_name}</p>
                      </div>
                      
                      <div className="flex gap-1 shrink-0">
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              size="icon"
                              variant="ghost"
                              onClick={() => handleDownload(doc)}
                              aria-label="Dokument herunterladen"
                              title="Dokument herunterladen"
                            >
                              <Download className="h-4 w-4" />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>Herunterladen</TooltipContent>
                        </Tooltip>
                        <InlineActionFeedback message={downloadedId === doc.file_path ? downloadFeedback : null} />

                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              size="icon"
                              variant="ghost"
                              onClick={() => window.open(`/documents?id=${doc.id}`, '_blank')}
                              aria-label="Dokumentdetails öffnen"
                              title="Dokumentdetails öffnen"
                            >
                              <ExternalLink className="h-4 w-4" />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>Details anzeigen</TooltipContent>
                        </Tooltip>

                        {type === 'direct' && isDirectDoc && onRemove && (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                size="icon"
                                variant="ghost"
                                onClick={() => setRemovingDocId(doc.document_contact_id)}
                                aria-label="Dokumentverknüpfung entfernen"
                                title="Dokumentverknüpfung entfernen"
                              >
                                <X className="h-4 w-4" />
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>Verknüpfung entfernen</TooltipContent>
                          </Tooltip>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2 mt-2">
                      {doc.category && (
                        <Badge variant="outline" className="text-xs">
                          {doc.category}
                        </Badge>
                      )}
                      
                      {isDirectDoc && (
                        <Badge variant="secondary" className="text-xs">
                          {doc.relationship_type}
                        </Badge>
                      )}

                      {type === 'tagged' && commonTopicIds.length > 0 && (
                        <TopicDisplay topicIds={commonTopicIds} maxDisplay={3} />
                      )}
                    </div>

                    {isDirectDoc && doc.relationship_notes && (
                      <p className="text-sm text-muted-foreground mt-2 italic">
                        {doc.relationship_notes}
                      </p>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          );
        })}

        <AlertDialog open={!!removingDocId} onOpenChange={() => setRemovingDocId(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Verknüpfung entfernen?</AlertDialogTitle>
              <AlertDialogDescription>
                Möchten Sie die Verknüpfung zwischen diesem Dokument und dem Kontakt wirklich entfernen? 
                Das Dokument selbst bleibt erhalten und wird nur vom Kontakt getrennt.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Abbrechen</AlertDialogCancel>
              <AlertDialogAction onClick={() => removingDocId && handleRemove(removingDocId)}>
                Verknüpfung entfernen
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </TooltipProvider>
  );
}
