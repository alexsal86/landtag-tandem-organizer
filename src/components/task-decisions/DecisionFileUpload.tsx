import { useState, useEffect, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Upload, X, File, Download } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { isEmailFile, isEmlFile, isMsgFile, parseEmlFile, parseMsgFile, buildEmlFromOutlookHtml, type EmailMetadata } from '@/utils/emlParser';
import { useDecisionAttachmentUpload } from '@/hooks/useDecisionAttachmentUpload';
import { EmailPreviewCard } from './EmailPreviewCard';
import { EmailPreviewDialog } from './EmailPreviewDialog';
import { debugConsole } from '@/utils/debugConsole';
import type { ParticipantProfile } from '@/types/taskDecisions';
import { notify } from "@/lib/notify";
import { InlineActionFeedback, useInlineActionFeedback } from "@/components/ui/inline-action-feedback";
import { useTenant } from "@/hooks/useTenant";

interface UploadedFile {
  id?: string;
  file_name: string;
  file_path: string;
  file_size: number;
  file_type?: string | null;
  uploaded_by?: string;
  uploader_name?: string;
  created_at?: string;
  email_metadata?: EmailMetadata | null;
}

interface DecisionFileUploadProps {
  decisionId?: string;
  onFilesChange?: () => void;
  canUpload?: boolean;
  mode?: 'view' | 'creation';
  onFilesSelected?: (files: File[]) => void;
  onFilesPrepared?: (payload: { files: File[]; metadataByIdentity: Record<string, EmailMetadata | null> }) => void;
}

interface SelectedFileEntry {
  file: File;
  emailMetadata?: EmailMetadata | null;
}

type UploaderProfile = Pick<ParticipantProfile, 'user_id' | 'display_name'>;

const getFileIdentity = (file: File) => `${file.name}::${file.size}::${file.lastModified}`;

export function DecisionFileUpload({
  decisionId,
  onFilesChange,
  canUpload = true,
  mode = 'view',
  onFilesSelected,
  onFilesPrepared
}: DecisionFileUploadProps) {
  const { currentTenant } = useTenant();
  const tenantId = currentTenant?.id;
  const [files, setFiles] = useState<UploadedFile[]>([]);
  const [uploading, setUploading] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState<SelectedFileEntry[]>([]);
  const [isDragOver, setIsDragOver] = useState(false);
  const [downloadedKey, setDownloadedKey] = useState<string | null>(null);
  const { message: downloadFeedback, show: showDownloadFeedback } = useInlineActionFeedback();
  const [isPasteZoneArmed, setIsPasteZoneArmed] = useState(false);
  const [previewDialog, setPreviewDialog] = useState<{ open: boolean; filePath: string; fileName: string }>({
    open: false, filePath: '', fileName: ''
  });
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { uploadDecisionAttachments } = useDecisionAttachmentUpload();

  useEffect(() => {
    if (decisionId && mode === 'view') {
      loadExistingFiles();
    }
  }, [decisionId, mode]);

  useEffect(() => {
    if (mode === 'creation') {
      const files = selectedFiles.map(entry => entry.file);
      const metadataByIdentity = Object.fromEntries(
        selectedFiles.map(entry => [getFileIdentity(entry.file), entry.emailMetadata ?? null])
      );

      onFilesSelected?.(files);
      onFilesPrepared?.({ files, metadataByIdentity });
    }
  }, [mode, onFilesPrepared, onFilesSelected, selectedFiles]);


  useEffect(() => {
    if (!canUpload || !isPasteZoneArmed) return;

    const onWindowPaste = async (event: ClipboardEvent) => {
      if (!isPasteZoneArmed) return;
      if (isTypingIntoInput(document.activeElement)) return;
      await handlePastedFiles(event.clipboardData, event);
    };

    window.addEventListener('paste', onWindowPaste);
    return () => window.removeEventListener('paste', onWindowPaste);
  }, [canUpload, isPasteZoneArmed, mode, decisionId]);

  const loadExistingFiles = async () => {
    if (!tenantId) return;
    try {
      const { data: decision } = await supabase
        .from('task_decisions')
        .select('id')
        .eq('id', decisionId!)
        .eq('tenant_id', tenantId)
        .maybeSingle();
      if (!decision) return;

      const { data, error } = await supabase
        .from('task_decision_attachments')
        .select('id, file_name, file_path, file_size, file_type, email_metadata, uploaded_by, created_at')
        .eq('decision_id', decisionId!)
        .order('created_at', { ascending: false });

      if (error) throw error;

      const uploaderIds = data?.map((f: Record<string, any>) => f.uploaded_by).filter(Boolean) || [];
      const { data: profiles } = await supabase
        .from('profiles')
        .select('user_id, display_name')
        .in('user_id', uploaderIds);

      const profileMap = new Map<string, UploaderProfile>((profiles ?? []).map(profile => [profile.user_id, profile] as const));

      const formattedFiles = data?.map((file: Record<string, any>) => ({
        id: file.id,
        file_name: file.file_name,
        file_path: file.file_path,
        file_size: file.file_size ?? 0,
        file_type: file.file_type,
        uploaded_by: file.uploaded_by,
        uploader_name: profileMap.get(file.uploaded_by)?.display_name || 'Unbekannt',
        created_at: file.created_at,
        email_metadata: file.email_metadata as unknown as EmailMetadata | null,
      })) || [];

      setFiles(formattedFiles);
    } catch (error) {
      debugConsole.error('Error loading files:', error);
    }
  };

  const processFiles = async (fileList: File[]) => {
    const entries: SelectedFileEntry[] = [];
    for (const file of fileList) {
      if (isEmlFile(file)) {
        try {
          const parsed = await parseEmlFile(file);
          entries.push({ file, emailMetadata: parsed.metadata });
        } catch (e) {
          debugConsole.error('EML parse error:', e);
          entries.push({ file, emailMetadata: null });
        }
      } else if (isMsgFile(file)) {
        try {
          const parsed = await parseMsgFile(file);
          entries.push({ file, emailMetadata: parsed.metadata });
        } catch (e) {
          debugConsole.error('MSG parse error:', e);
          entries.push({ file, emailMetadata: null });
        }
      } else {
        entries.push({ file, emailMetadata: null });
      }
    }
    return entries;
  };

  const addSelectedEntries = async (incomingFiles: File[]) => {
    const incomingEntries = await processFiles(incomingFiles);

    setSelectedFiles(prev => {
      const existing = new Set(prev.map(entry => getFileIdentity(entry.file)));
      const dedupedIncoming = incomingEntries.filter(entry => !existing.has(getFileIdentity(entry.file)));
      return [...prev, ...dedupedIncoming];
    });

    notify.success('Dateien ausgewählt', {
      description: 'Ausgewählte Dateien werden nach Erstellung hochgeladen.'
});
  };

  const handleFileSelect = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    if (!canUpload) return;

    const filesArray = Array.from(fileList);

    if (mode === 'creation') {
      await addSelectedEntries(filesArray);
      return;
    }

    if (!decisionId) return;
    await uploadFiles(filesArray);
  };

  const uploadFiles = async (filesArray: File[]) => {
    if (!decisionId) return;
    setUploading(true);

    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('User not authenticated');

      const preparedEntries = await processFiles(filesArray);
      const metadataByIdentity = Object.fromEntries(
        preparedEntries.map(entry => [getFileIdentity(entry.file), entry.emailMetadata ?? null])
      );

      const uploadResult = await uploadDecisionAttachments({
        decisionId,
        userId: user.id,
        files: preparedEntries.map(entry => entry.file),
        metadataByIdentity,
      });

      if (uploadResult.uploadedCount > 0) {
        notify.success('Dateien hochgeladen', {
          description: `${uploadResult.uploadedCount} Datei(en) wurden erfolgreich hochgeladen.`
});
      }

      if (uploadResult.failed.length > 0) {
        notify.error('Upload teilweise fehlgeschlagen', {
          description: uploadResult.failed.map(f => `${f.fileName}: ${f.reason}`).join(' | ')
});
      }
    } finally {
      setUploading(false);
      loadExistingFiles();
      onFilesChange?.();
    }
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);

    if (!canUpload) return;
    const droppedFiles = Array.from(e.dataTransfer.files);

    if (droppedFiles.length === 0) {
      // Outlook OLE drag doesn't provide files – show guidance
      const hasHtml = e.dataTransfer.types.includes('text/html');
      const hasText = e.dataTransfer.types.includes('text/plain');
      if (hasHtml || hasText) {
        notify.success('Outlook-Mail erkannt', {
          description: 'Direkt-Drag aus Outlook wird vom Browser nicht unterstützt. Bitte speichern Sie die Mail als .msg-Datei (Datei → Speichern unter) und ziehen Sie die gespeicherte Datei hierher, oder kopieren Sie die Mail (Strg+C) und fügen Sie sie hier ein (Strg+V).'
});
      }
      return;
    }

    if (mode === 'creation') {
      await addSelectedEntries(droppedFiles);
    } else {
      await uploadFiles(droppedFiles);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (canUpload) setIsDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
  };

  const extractFilesFromClipboard = (clipboardData: DataTransfer | null) => {
    if (!clipboardData) return [] as File[];

    const clipboardFiles = Array.from(clipboardData.files || []);
    const itemFiles = Array.from(clipboardData.items || [])
      .filter(item => item.kind === 'file')
      .map(item => item.getAsFile())
      .filter((file): file is File => file !== null);

    const filesByIdentity = new Map<string, File>();
    [...clipboardFiles, ...itemFiles].forEach(file => {
      filesByIdentity.set(getFileIdentity(file), file);
    });

    return Array.from(filesByIdentity.values());
  };

  const isTypingIntoInput = (activeElement: Element | null) => {
    if (!(activeElement instanceof HTMLElement)) return false;
    const tagName = activeElement.tagName.toLowerCase();
    return tagName === 'input' || tagName === 'textarea' || activeElement.isContentEditable;
  };

  const handlePastedFiles = async (clipboardData: DataTransfer | null, event?: Pick<Event, 'preventDefault' | 'stopPropagation'>) => {
    if (!canUpload) return;

    const pastedFiles = extractFilesFromClipboard(clipboardData);

    // Fallback: if no files but HTML content exists (e.g. Outlook copy), build synthetic .eml
    if (pastedFiles.length === 0 && clipboardData) {
      const html = clipboardData.getData('text/html');
      if (html) {
        const syntheticEml = buildEmlFromOutlookHtml(html);
        if (syntheticEml) {
          event?.preventDefault();
          event?.stopPropagation();
          notify.success('E-Mail aus Zwischenablage erkannt', {
            description: 'Die kopierte E-Mail wird als .eml-Datei importiert.'
});
          if (mode === 'creation') {
            await addSelectedEntries([syntheticEml]);
          } else {
            await uploadFiles([syntheticEml]);
          }
          return;
        }
        // HTML present but doesn't look like email
        notify.success('Kein E-Mail-Inhalt erkannt', {
          description: 'Bitte speichern Sie die Mail in Outlook als .msg-Datei (Datei → Speichern unter) und ziehen Sie die Datei hierher.'
});
        event?.preventDefault();
        event?.stopPropagation();
        return;
      }
      return;
    }

    if (pastedFiles.length === 0) return;

    event?.preventDefault();
    event?.stopPropagation();

    if (mode === 'creation') {
      await addSelectedEntries(pastedFiles);
    } else {
      await uploadFiles(pastedFiles);
    }
  };

  const handlePaste = async (e: React.ClipboardEvent<HTMLDivElement>) => {
    await handlePastedFiles(e.clipboardData, e);
  };

  const removeSelectedFile = (index: number) => {
    setSelectedFiles(prev => prev.filter((_, i) => i !== index));
  };

  const downloadFile = async (filePath: string, fileName: string) => {
    try {
      const { data, error } = await supabase.storage
        .from('decision-attachments')
        .download(filePath);

      if (error) throw error;

      const url = URL.createObjectURL(data);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      setDownloadedKey(filePath);
      showDownloadFeedback("Download gestartet");
    } catch (error) {
      debugConsole.error('Download error:', error);
      notify.error('Download fehlgeschlagen', {
        description: 'Die Datei konnte nicht heruntergeladen werden.'
});
    }
  };

  const removeFile = async (fileId: string, filePath: string) => {
    try {
      const { error: storageError } = await supabase.storage
        .from('decision-attachments')
        .remove([filePath]);

      if (storageError) throw storageError;

      const { error: dbError } = await supabase
        .from('task_decision_attachments')
        .delete()
        .eq('id', fileId);

      if (dbError) throw dbError;

      notify.success('Datei gelöscht', {
        description: 'Die Datei wurde erfolgreich gelöscht.'
});

      loadExistingFiles();
      onFilesChange?.();
    } catch (error) {
      debugConsole.error('Delete error:', error);
      notify.error('Löschung fehlgeschlagen', {
        description: 'Die Datei konnte nicht gelöscht werden.'
});
    }
  };

  const formatFileSize = (bytes: number) => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  const canDelete = async (fileUploadedBy: string) => {
    if (!tenantId) return false;
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return false;
    if (fileUploadedBy === user.id) return true;
    const { data: decision } = await supabase
      .from('task_decisions')
      .select('created_by')
      .eq('id', decisionId!)
      .eq('tenant_id', tenantId)
      .single();
    return decision?.created_by === user.id;
  };

  const toFallbackEmailMetadata = (fileName: string): EmailMetadata => ({
    subject: fileName,
    from: 'Unbekannt',
    to: [],
    date: new Date().toISOString(),
    hasHtmlBody: false,
    attachmentCount: 0,
  });

  const renderFileItem = (file: UploadedFile) => {
    const fileLooksLikeEmail = file.file_name.toLowerCase().endsWith('.eml') || file.file_name.toLowerCase().endsWith('.msg');
    const emailMetadata = file.email_metadata || (fileLooksLikeEmail ? toFallbackEmailMetadata(file.file_name) : null);

    if (emailMetadata) {
      return (
        <div key={file.id} className="space-y-1">
          <EmailPreviewCard
            metadata={emailMetadata}
            fileName={file.file_name}
            fileSize={file.file_size}
            onPreviewOpen={() => setPreviewDialog({ open: true, filePath: file.file_path, fileName: file.file_name })}
            onDownload={() => downloadFile(file.file_path, file.file_name)}
            onRemove={file.uploaded_by ? async () => {
              if (await canDelete(file.uploaded_by!)) {
                removeFile(file.id!, file.file_path);
              } else {
                notify.error('Keine Berechtigung', {
                  description: 'Sie können nur Ihre eigenen Dateien löschen.'
});
              }
            } : undefined}
          />
          <InlineActionFeedback message={downloadedKey === file.file_path ? downloadFeedback : null} />
        </div>
      );
    }

    return (
      <div key={file.id} className="flex items-center justify-between p-2 bg-muted rounded">
        <div className="flex items-center space-x-2 flex-1">
          <File className="h-4 w-4 text-muted-foreground" />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium truncate">{file.file_name}</p>
            <p className="text-xs text-muted-foreground">
              {formatFileSize(file.file_size)} • {file.uploader_name}
              {file.created_at && ` • ${new Date(file.created_at).toLocaleString('de-DE', {
                day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit'
              })}`}
            </p>
          </div>
        </div>
        <div className="flex items-center space-x-1">
          <Button type="button" variant="ghost" size="sm" onClick={() => downloadFile(file.file_path, file.file_name)}>
            <Download className="h-4 w-4" />
          </Button>
          <InlineActionFeedback message={downloadedKey === file.file_path ? downloadFeedback : null} />
          {file.uploaded_by && (
            <Button type="button" variant="ghost" size="sm" onClick={async () => {
              if (await canDelete(file.uploaded_by!)) {
                removeFile(file.id!, file.file_path);
              } else {
                notify.error('Keine Berechtigung', { description: 'Sie können nur Ihre eigenen Dateien löschen.'
});
              }
            }}>
              <X className="h-4 w-4" />
            </Button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {canUpload && (
        <div
          onDrop={handleDrop}
          onDragOver={handleDragOver}
          onDragEnter={handleDragOver}
          onDragLeave={handleDragLeave}
          className={`border-2 border-dashed rounded-lg p-6 text-center transition-colors cursor-pointer ${
            isDragOver
              ? 'border-primary bg-primary/5'
              : 'border-muted-foreground/25 hover:border-muted-foreground/50'
          }`}
          onClick={() => fileInputRef.current?.click()}
          onMouseEnter={() => setIsPasteZoneArmed(true)}
          onMouseLeave={() => setIsPasteZoneArmed(false)}
          onFocus={() => setIsPasteZoneArmed(true)}
          onBlur={() => setIsPasteZoneArmed(false)}
          onPaste={handlePaste}
          tabIndex={0}
          role="button"
          aria-label="Dateien per Drag-and-Drop, Klick oder Einfügen hochladen"
        >
          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => handleFileSelect(e.target.files)}
          />
          <Upload className="h-8 w-8 mx-auto mb-2 text-muted-foreground" />
          <p className="text-sm font-medium">
            {uploading ? 'Wird hochgeladen...' : 'Dateien hierher ziehen, klicken oder mit Strg+V einfügen'}
          </p>
          <p className="text-xs text-muted-foreground mt-1">
            Dokumente, Bilder oder E-Mails (.eml, .msg) aus Outlook (inkl. Einfügen aus Zwischenablage)
          </p>
          <p className="text-xs text-muted-foreground mt-1">
            Tipp: Maus über diesem Feld lassen, dann Strg+V drücken (ohne vorherigen Klick/Fokus).
          </p>
        </div>
      )}

      {mode === 'creation' && selectedFiles.length > 0 && (
        <Card>
          <CardContent className="p-4">
            <div className="space-y-2">
              <p className="text-sm font-medium">Ausgewählte Dateien ({selectedFiles.length})</p>
              <div className="max-h-[300px] overflow-y-auto space-y-2">
                {selectedFiles.map((entry, index) => (
                  (entry.emailMetadata || isEmailFile(entry.file)) ? (
                    <EmailPreviewCard
                      key={index}
                      metadata={entry.emailMetadata ?? toFallbackEmailMetadata(entry.file.name)}
                      fileName={entry.file.name}
                      fileSize={entry.file.size}
                      onPreviewOpen={() => {}}
                      onDownload={() => {}}
                      onRemove={() => removeSelectedFile(index)}
                    />
                  ) : (
                    <div key={index} className="flex items-center justify-between p-2 bg-muted rounded">
                      <div className="flex items-center space-x-2 flex-1">
                        <File className="h-4 w-4 text-muted-foreground" />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium truncate">{entry.file.name}</p>
                          <p className="text-xs text-muted-foreground">{formatFileSize(entry.file.size)}</p>
                        </div>
                      </div>
                      <Button type="button" variant="ghost" size="sm" onClick={() => removeSelectedFile(index)}>
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                  )
                ))}
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {mode === 'view' && files.length > 0 ? (
        <Card>
          <CardContent className="p-4">
            <div className="max-h-[400px] overflow-y-auto space-y-2">
              {files.map(renderFileItem)}
            </div>
          </CardContent>
        </Card>
      ) : mode === 'view' ? (
        <p className="text-sm text-muted-foreground text-center py-4">
          Noch keine Dateien hochgeladen
        </p>
      ) : null}

      <EmailPreviewDialog
        open={previewDialog.open}
        onOpenChange={(open) => setPreviewDialog(prev => ({ ...prev, open }))}
        filePath={previewDialog.filePath}
        fileName={previewDialog.fileName}
      />
    </div>
  );
}
