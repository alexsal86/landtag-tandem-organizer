import { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { debugConsole } from '@/utils/debugConsole';
import { supabase } from "@/integrations/supabase/client";
import { Save, RefreshCw, Copy, Info } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { useTenant } from "@/hooks/useTenant";
import { notify } from "@/lib/notify";
import { InlineActionFeedback, useInlineActionFeedback } from "@/components/ui/inline-action-feedback";

interface EmailTemplate {
  id: string;
  tenant_id: string;
  subject: string;
  details_block_template?: string | null;
  greeting: string;
  introduction: string;
  instruction: string;
  question_prompt: string;
  closing: string;
  signature: string;
}

export const DecisionEmailTemplates = () => {
  const { currentTenant } = useTenant();
  const [template, setTemplate] = useState<EmailTemplate | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setSaving] = useState(false);
  const { message: copyFeedback, show: showCopyFeedback } = useInlineActionFeedback();

  useEffect(() => {
    loadTemplate();
  }, [currentTenant?.id]);

  const loadTemplate = async () => {
    try {
      if (!currentTenant?.id) return;
      setIsLoading(true);
      const { data, error } = await supabase
        .from('decision_email_templates')
        .select('id, tenant_id, subject, introduction, greeting, instruction, question_prompt, details_block_template, closing, signature')
        .eq('tenant_id', currentTenant.id)
        .maybeSingle();

      if (error) throw error;

      if (data) {
        setTemplate(data);
      } else {
        // Create default template if none exists
        await createDefaultTemplate();
      }
    } catch (error) {
      debugConsole.error('Error loading email template:', error);
      notify.error("Fehler", {
        description: "E-Mail-Template konnte nicht geladen werden."
});
    } finally {
      setIsLoading(false);
    }
  };

  const createDefaultTemplate = async () => {
    try {
      if (!currentTenant?.id) return;
      const { data, error } = await supabase
        .from('decision_email_templates')
        .insert([{
          tenant_id: currentTenant.id,
        }])
        .select()
        .single();

      if (error) throw error;
      setTemplate(data);
    } catch (error) {
      debugConsole.error('Error creating default template:', error);
    }
  };

  const saveTemplate = async () => {
    if (!template || !currentTenant?.id || template.tenant_id !== currentTenant.id) return;

    try {
      setSaving(true);
      const basePayload = {
        subject: template.subject,
        greeting: template.greeting,
        introduction: template.introduction,
        instruction: template.instruction,
        question_prompt: template.question_prompt,
        closing: template.closing,
        signature: template.signature,
      };

      const payloadWithDetailsBlock = {
        ...basePayload,
        details_block_template: template.details_block_template,
      };

      const { error: saveWithDetailsError } = await supabase
        .from('decision_email_templates')
        .update(payloadWithDetailsBlock)
        .eq('id', template.id).eq('tenant_id', currentTenant.id);

      if (saveWithDetailsError) {
        const isMissingDetailsColumn =
          saveWithDetailsError.code === '42703' ||
          saveWithDetailsError.code === 'PGRST204' ||
          saveWithDetailsError.message?.includes('details_block_template');

        if (!isMissingDetailsColumn) throw saveWithDetailsError;

        debugConsole.warn(
          'decision_email_templates.details_block_template not available in current DB schema, saving without it.',
          saveWithDetailsError,
        );

        const { error: fallbackError } = await supabase
          .from('decision_email_templates')
          .update(basePayload)
          .eq('id', template.id).eq('tenant_id', currentTenant.id);

        if (fallbackError) throw fallbackError;
      }

      notify.success("Gespeichert", {
        description: "E-Mail-Template wurde erfolgreich aktualisiert."
});
    } catch (error) {
      debugConsole.error('Error saving template:', error);
      notify.error("Fehler", {
        description: "E-Mail-Template konnte nicht gespeichert werden."
});
    } finally {
      setSaving(false);
    }
  };

  const updateField = (field: keyof EmailTemplate, value: string) => {
    if (template) {
      setTemplate({ ...template, [field]: value });
    }
  };

  if (isLoading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>E-Mail-Template wird geladen...</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            <div className="h-4 bg-muted rounded animate-pulse" />
            <div className="h-20 bg-muted rounded animate-pulse" />
            <div className="h-20 bg-muted rounded animate-pulse" />
          </div>
        </CardContent>
      </Card>
    );
  }

  if (!template) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>E-Mail-Template</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-muted-foreground">
            Kein E-Mail-Template gefunden. 
            <Button variant="link" onClick={loadTemplate} className="p-0 h-auto ml-1">
              <RefreshCw className="h-4 w-4 mr-1" />
              Erneut versuchen
            </Button>
          </p>
        </CardContent>
      </Card>
    );
  }

  const availableVariables = [
    { name: '{participant_name}', description: 'Name des Empfängers' },
    { name: '{creator_name}', description: 'Name des Erstellers' },
    { name: '{decision_title}', description: 'Titel der Entscheidung' },
    { name: '{task_title}', description: 'Titel der Aufgabe' },
    { name: '{decision_description}', description: 'Beschreibung (optional)' },
  ];

  const copyVariable = async (variable: string) => {
    try {
      await navigator.clipboard.writeText(variable);
      showCopyFeedback(`${variable} kopiert`);
    } catch {
      notify.error("Kopieren fehlgeschlagen", { description: `${variable} konnte nicht kopiert werden.` });
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>E-Mail-Template für Entscheidungsanfragen</CardTitle>
        <p className="text-sm text-muted-foreground">
          Passen Sie die Texte für E-Mail-Benachrichtigungen an.
        </p>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* Variables Box */}
        <div className="bg-muted/50 rounded-lg p-4 border">
          <div className="flex items-center gap-2 mb-3">
            <Info className="h-4 w-4 text-muted-foreground" />
            <span className="font-medium text-sm">Verfügbare Variablen</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {availableVariables.map((v) => (
              <Badge
                key={v.name}
                variant="secondary"
                className="cursor-pointer hover:bg-secondary/80 transition-colors"
                onClick={() => copyVariable(v.name)}
                title={v.description}
              >
                <Copy className="h-3 w-3 mr-1" />
                {v.name}
              </Badge>
            ))}
          </div>
          <p className="text-xs text-muted-foreground mt-2">
            Klicken Sie auf eine Variable, um sie zu kopieren.
          </p>
          <InlineActionFeedback message={copyFeedback} className="mt-1" />
        </div>
        <div>
          <label className="text-sm font-medium">Betreff</label>
          <Input
            value={template.subject}
            onChange={(e) => updateField('subject', e.target.value)}
            placeholder="z.B. Entscheidungsanfrage: {decision_title}"
          />
          <p className="text-xs text-muted-foreground mt-1">
            Tipp: Verwenden Sie {"{decision_title}"} für den Titel der Entscheidung
          </p>
        </div>

        <div>
          <label className="text-sm font-medium">Begrüßung</label>
          <Input
            value={template.greeting}
            onChange={(e) => updateField('greeting', e.target.value)}
            placeholder="z.B. Hallo {participant_name},"
          />
        </div>

        <div>
          <label className="text-sm font-medium">Kasteninhalt</label>
          <Textarea
            value={template.details_block_template || 'Aufgabe: {task_title}\nEntscheidung: {decision_title}'}
            onChange={(e) => updateField('details_block_template', e.target.value)}
            placeholder="z.B. Aufgabe: {task_title}\nEntscheidung: {decision_title}"
            rows={3}
          />
          <p className="text-xs text-muted-foreground mt-1">
            Zeilenumbrüche werden in der E-Mail als neue Zeilen dargestellt.
          </p>
        </div>

        <div>
          <label className="text-sm font-medium">Einleitungstext</label>
          <Textarea
            value={template.introduction}
            onChange={(e) => updateField('introduction', e.target.value)}
            placeholder="Erklärung der Entscheidungsanfrage"
            rows={3}
          />
          <p className="text-xs text-muted-foreground mt-1">
            Tipp: Verwenden Sie {"{creator_name}"} für natürliche Sätze in der Einleitung.
          </p>
        </div>

        <div>
          <label className="text-sm font-medium">Anweisungstext</label>
          <Textarea
            value={template.instruction}
            onChange={(e) => updateField('instruction', e.target.value)}
            placeholder="Anleitung für die Benutzer"
            rows={2}
          />
        </div>

        <div>
          <label className="text-sm font-medium">Fragen-Prompt</label>
          <Input
            value={template.question_prompt}
            onChange={(e) => updateField('question_prompt', e.target.value)}
            placeholder="Text für den Fragen-Bereich"
          />
        </div>

        <div>
          <label className="text-sm font-medium">Schlusstext</label>
          <Textarea
            value={template.closing}
            onChange={(e) => updateField('closing', e.target.value)}
            placeholder="Abschließende Worte"
            rows={2}
          />
        </div>

        <div>
          <label className="text-sm font-medium">Signatur</label>
          <Input
            value={template.signature}
            onChange={(e) => updateField('signature', e.target.value)}
            placeholder="Unterschrift"
          />
        </div>

        <div className="flex justify-end">
          <Button onClick={saveTemplate} disabled={isSaving}>
            <Save className="h-4 w-4 mr-2" />
            {isSaving ? "Speichere..." : "Speichern"}
          </Button>
        </div>

        <div className="mt-8 p-4 bg-muted rounded-lg">
          <h4 className="font-medium mb-2">Vorschau:</h4>
          <div className="text-sm space-y-2 text-muted-foreground">
            <p><strong>Betreff:</strong> {template.subject}</p>
            <p>{template.greeting.replace('{participant_name}', 'Max Mustermann')}</p>
            <p>{template.introduction}</p>
            <p>{template.instruction}</p>
            <div className="bg-background p-2 rounded border">
              <p className="whitespace-pre-line">
                {(template.details_block_template || 'Aufgabe: {task_title}\nEntscheidung: {decision_title}')
                  .replace('{task_title}', 'Haushaltsantrag 2026')
                  .replace('{decision_title}', 'Freigabe der finalen Version')}
              </p>
              <p className="text-center mt-3">
                <span className="bg-palette-green/20 text-palette-green px-3 py-1 rounded mr-2">Ja</span>
                <span className="bg-palette-red/20 text-palette-red px-3 py-1 rounded mr-2">Nein</span>
                <span className="bg-palette-yellow/20 text-palette-yellow px-3 py-1 rounded">Frage</span>
              </p>
            </div>
            <p>{template.question_prompt}</p>
            <p>{template.closing}</p>
            <p>{template.signature}</p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};
