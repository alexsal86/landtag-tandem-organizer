import { useState, useEffect, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { CheckCircle, XCircle, Loader2, Check, X, MessageCircle, Circle, Star } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import SimpleRichTextEditor from "@/components/ui/SimpleRichTextEditor";
import { ResponseOption, getColorClasses, getDefaultOptions } from "@/lib/decisionTemplates";
import { resolveEmailVoteIntent } from "@/features/decisions/emailVoteIntent";
import { debugConsole } from "@/utils/debugConsole";

const getIcon = (iconName?: string, className = "h-4 w-4") => {
  switch (iconName) {
    case "check":
      return <Check className={className} />;
    case "x":
      return <X className={className} />;
    case "message-circle":
      return <MessageCircle className={className} />;
    case "star":
      return <Star className={className} />;
    default:
      return <Circle className={className} />;
  }
};

// Die Edge Function nimmt nur bestätigte Antworten an. Der Header belegt, dass
// die Antwort in der Ansicht bewusst bestätigt wurde; ein bloßer Linkaufruf
// (auch durch einen Link-Scanner) sendet ihn nie.
const CONFIRMATION_HEADER = { "x-decision-vote-confirmed": "true" };

type DecisionInvitation = {
  ok: boolean;
  decision_id?: string;
  decision_title?: string;
  response_options?: unknown;
  response_deadline?: string | null;
  token_expires_at?: string;
  participant_name?: string;
  answered?: boolean;
  response_type?: string;
  message?: string;
};

export default function DecisionResponse() {
  // Die Teilnehmer-ID bleibt Teil des Links, die Berechtigung ist aber allein
  // der Token; die Datenbank prüft ihn samt Laufzeit und Mitgliedschaft.
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');
  const initialResponse = searchParams.get('response');

  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingOptions, setIsLoadingOptions] = useState(true);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [comment, setComment] = useState("");
  const [selectedOption, setSelectedOption] = useState<ResponseOption | null>(null);
  const [preselectedFromEmail, setPreselectedFromEmail] = useState(false);
  const preselectionApplied = useRef(false);
  type DecisionResponseResult = {
    selectedOption: ResponseOption;
    participantName?: string;
    decisionTitle?: string;
    responseType?: string;
    commentAdded?: boolean;
  };
  const [result, setResult] = useState<DecisionResponseResult | null>(null);
  const [responseOptions, setResponseOptions] = useState<ResponseOption[]>(getDefaultOptions());
  const [invitation, setInvitation] = useState<DecisionInvitation | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    if (token) {
      loadInvitation();
    }
  }, [token]);

  // Der Link aus der E-Mail wählt eine Option nur vor. Abgestimmt wird
  // ausschließlich über den Knopf "Antwort verbindlich senden": Öffnen,
  // Vorschau oder ein Link-Scanner lösen kein Votum aus.
  useEffect(() => {
    if (isLoadingOptions || preselectionApplied.current) return;
    preselectionApplied.current = true;
    const intent = resolveEmailVoteIntent(initialResponse, responseOptions);
    if (intent.preselectedOption) {
      setSelectedOption(intent.preselectedOption);
      setPreselectedFromEmail(true);
    }
  }, [isLoadingOptions, initialResponse, responseOptions]);

  // Titel und Optionen liefert die Datenbank nur nach Prüfung von Laufzeit,
  // Widerruf, Sperre und aktueller Büromitgliedschaft. Die Seite liest die
  // Entscheidungstabellen nicht mehr direkt.
  const loadInvitation = async () => {
    try {
      const { data, error } = await supabase.rpc('get_decision_response_invitation', {
        _token: token!,
      });
      const payload = (data ?? null) as DecisionInvitation | null;

      if (error || !payload || payload.ok !== true) {
        if (error) debugConsole.error('Error loading invitation:', error);
        setLoadFailed(true);
        return;
      }

      setInvitation(payload);
      if (Array.isArray(payload.response_options) && payload.response_options.length > 0) {
        setResponseOptions(payload.response_options as unknown as ResponseOption[]);
      }
    } catch (error) {
      debugConsole.error('Error loading invitation:', error);
      setLoadFailed(true);
    } finally {
      setIsLoadingOptions(false);
    }
  };

  const handleSubmit = async (option: ResponseOption) => {
    if (!token) {
      setError("Ungültiger Link");
      return;
    }

    if (invitation?.response_deadline && Date.parse(invitation.response_deadline) < Date.now()) {
      setError("Die Antwortfrist dieser Entscheidung ist abgelaufen.");
      return;
    }

    if (option.requires_comment && !comment.trim()) {
      setError("Bitte geben Sie eine Frage oder einen Kommentar ein.");
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const { data, error: functionError } = await supabase.functions.invoke('process-decision-response', {
        body: {
          token,
          responseType: option.key,
          comment: comment.trim() || undefined,
        },
        headers: CONFIRMATION_HEADER,
      });

      if (functionError) {
        throw new Error(functionError.message);
      }
      if (data?.error) {
        throw new Error(String(data.error));
      }

      setResult({ ...data, selectedOption: option });
      setIsSubmitted(true);
    } catch (err: unknown) {
      debugConsole.error('Error submitting response:', err);
      setError(err instanceof Error ? err.message : "Fehler beim Speichern der Antwort");
    } finally {
      setIsLoading(false);
    }
  };

  const handleAddComment = async () => {
    if (!token || !comment.trim() || !result?.selectedOption) return;

    setIsLoading(true);
    try {
      const { data, error: functionError } = await supabase.functions.invoke('process-decision-response', {
        body: {
          token,
          responseType: result.selectedOption.key,
          comment: comment.trim(),
        },
        headers: CONFIRMATION_HEADER,
      });

      if (functionError) throw new Error(functionError.message);
      if (data?.error) throw new Error(String(data.error));

      setResult({ ...result, commentAdded: true });
      setComment("");
    } catch (err: unknown) {
      debugConsole.error('Error adding comment:', err);
      setError(err instanceof Error ? err.message : "Fehler beim Speichern des Kommentars");
    } finally {
      setIsLoading(false);
    }
  };

  if (isSubmitted && result) {
    const option = result.selectedOption;
    const colorClasses = option ? getColorClasses(option.color) : getColorClasses("gray");

    return (
      <div className="min-h-screen bg-gradient-to-br from-palette-blue/10 to-palette-indigo/20 flex items-center justify-center p-4">
        <Card className="w-full max-w-md">
          <CardHeader className="text-center">
            <div className="mx-auto mb-4">
              <CheckCircle className="h-16 w-16 text-palette-green" />
            </div>
            <CardTitle className="text-xl">Antwort gespeichert</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="text-center">
              <p className="text-muted-foreground">
                Vielen Dank, {result.participantName}!
              </p>
              <p className="text-sm">
                Ihre Antwort zu "{result.decisionTitle}" wurde erfolgreich gespeichert.
              </p>
            </div>
            <div className="p-3 bg-muted rounded-lg text-center">
              <p className="text-sm font-medium flex items-center justify-center gap-2">
                Ihre Antwort: 
                <Badge variant="outline" className={`${colorClasses.textClass} ${colorClasses.borderClass}`}>
                  {option?.icon && getIcon(option.icon, "h-3 w-3")}
                  <span className="ml-1">{option?.label || result.responseType}</span>
                </Badge>
              </p>
            </div>

            {/* Comment section after submission */}
            {!result.commentAdded && !option?.requires_comment && (
              <div className="border-t pt-4 space-y-3">
                <label className="text-sm font-medium">Möchten Sie einen Kommentar hinzufügen?</label>
                <SimpleRichTextEditor
                  initialContent={comment}
                  onChange={setComment}
                  placeholder="Optionaler Kommentar zu Ihrer Antwort..."
                  minHeight="80px"
                />
                {error && (
                  <p className="text-sm text-palette-red">{error}</p>
                )}
                <Button
                  onClick={handleAddComment}
                  disabled={isLoading || !comment.trim()}
                  className="w-full"
                >
                  {isLoading ? (
                    <Loader2 className="h-4 w-4 animate-spin mr-2" />
                  ) : null}
                  Kommentar hinzufügen
                </Button>
              </div>
            )}

            {result.commentAdded && (
              <div className="border-t pt-4 text-center">
                <p className="text-sm text-palette-green">✓ Kommentar wurde hinzugefügt</p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!token || loadFailed) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-palette-blue/10 to-palette-indigo/20 flex items-center justify-center p-4">
        <Card className="w-full max-w-md">
          <CardHeader className="text-center">
            <XCircle className="h-16 w-16 text-palette-red mx-auto mb-4" />
            <CardTitle className="text-xl">Ungültiger Link</CardTitle>
          </CardHeader>
          <CardContent className="text-center">
            <p className="text-muted-foreground">
              Dieser Link ist ungültig oder abgelaufen.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (isLoadingOptions) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-palette-blue/10 to-palette-indigo/20 flex items-center justify-center p-4">
        <Card className="w-full max-w-md">
          <CardContent className="py-8 text-center">
            <Loader2 className="h-8 w-8 animate-spin mx-auto text-primary" />
            <p className="text-sm text-muted-foreground mt-2">Lade Entscheidungsoptionen...</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const commentRequired = selectedOption?.requires_comment === true;
  const deadlinePassed = Boolean(
    invitation?.response_deadline && Date.parse(invitation.response_deadline) < Date.now()
  );

  return (
    <div className="min-h-screen bg-gradient-to-br from-palette-blue/10 to-palette-indigo/20 flex items-center justify-center p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <CardTitle className="text-xl">{invitation?.decision_title ?? "Entscheidungsanfrage"}</CardTitle>
          <p className="text-sm text-muted-foreground">
            Bitte wählen Sie Ihre Antwort und bestätigen Sie sie anschließend.
          </p>
          {invitation?.token_expires_at && (
            <p className="text-xs text-muted-foreground">
              Dieser Link ist bis {new Date(invitation.token_expires_at).toLocaleString("de-DE")} gültig.
            </p>
          )}
          {invitation?.answered && (
            <p className="text-xs text-muted-foreground">
              Ihre bisherige Antwort ist gespeichert; eine neue Bestätigung ersetzt sie.
            </p>
          )}
        </CardHeader>
        <CardContent className="space-y-6">
          {error && (
            <div className="p-3 bg-palette-red/10 border border-palette-red/30 rounded-md">
              <p className="text-sm text-palette-red">{error}</p>
            </div>
          )}

          {preselectedFromEmail && selectedOption && (
            <div className="p-3 bg-palette-blue/10 border border-palette-blue/30 rounded-md">
              <p className="text-sm text-palette-blue">
                Aus der E-Mail übernommen: <strong>{selectedOption.label}</strong>. Gespeichert wird sie
                erst, wenn Sie unten bestätigen.
              </p>
            </div>
          )}

          {deadlinePassed && (
            <div className="p-3 bg-palette-red/10 border border-palette-red/30 rounded-md">
              <p className="text-sm text-palette-red">
                Die Antwortfrist dieser Entscheidung ist abgelaufen. Antworten werden nicht mehr angenommen.
              </p>
            </div>
          )}

          <div className="grid gap-3">
            {responseOptions.map((option) => {
              const colorClasses = getColorClasses(option.color);
              const isSelected = selectedOption?.key === option.key;

              return (
                <Button
                  key={option.key}
                  onClick={() => {
                    setSelectedOption(option);
                    setPreselectedFromEmail(false);
                    setError(null);
                  }}
                  disabled={isLoading || deadlinePassed}
                  variant="outline"
                  aria-pressed={isSelected}
                  className={`py-3 ${isSelected
                    ? `${colorClasses.bgClass} ${colorClasses.textClass} hover:opacity-90`
                    : `${colorClasses.textClass} ${colorClasses.borderClass}`}`}
                >
                  {getIcon(option.icon)}
                  <span className="ml-2">{option.label}</span>
                  {option.requires_comment && (
                    <span className="ml-2 text-xs opacity-70">(mit Kommentar)</span>
                  )}
                </Button>
              );
            })}
          </div>

          <div className="border-t pt-4 space-y-3">
            <label className="text-sm font-medium">
              {commentRequired ? "Ihre Frage oder Ihr Kommentar:" : "Kommentar (optional):"}
            </label>
            <SimpleRichTextEditor
              initialContent={comment}
              onChange={setComment}
              placeholder={commentRequired
                ? "Bitte beschreiben Sie Ihre Frage oder Anmerkung..."
                : "Optionaler Kommentar zu Ihrer Antwort..."}
              minHeight="80px"
            />
            {commentRequired && !comment.trim() && (
              <p className="text-xs text-muted-foreground">
                Diese Antwortoption benötigt einen Kommentar.
              </p>
            )}
            <Button
              onClick={() => selectedOption && handleSubmit(selectedOption)}
              disabled={isLoading || !selectedOption || (commentRequired && !comment.trim()) || deadlinePassed}
              className="w-full"
            >
              {isLoading ? (
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
              ) : null}
              Antwort verbindlich senden
            </Button>
            <p className="text-xs text-muted-foreground text-center">
              Das Öffnen des Links allein stimmt nicht ab; erst dieser Klick speichert Ihre Antwort.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
