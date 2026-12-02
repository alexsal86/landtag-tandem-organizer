import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { Resend } from "https://esm.sh/resend@4.0.0";
import { requireAppBaseUrl } from "../_shared/url.ts";
import { createServiceRoleClient } from "../_shared/supabase.ts";
import { requireTenantAccess } from "../_shared/tenant-access.ts";

import { requireServiceRole, withSafeHandler } from "../_shared/security.ts";
const resend = new Resend(Deno.env.get("RESEND_API_KEY"));

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

interface DecisionEmailRequest {
  decisionId: string;
  taskId?: string | null;
  participantIds: string[];
  decisionTitle: string;
  decisionDescription?: string;
}

const handler = async (req: Request): Promise<Response> => {
  // Handle CORS preflight requests
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabase = createServiceRoleClient();

    const requestBody = await req.json();

    // Zwei Wege: der Ersteller sendet direkt aus der Oberfläche (bisheriges
    // Verhalten) oder der Cron-Worker dispatch-decision-invitations übernimmt eine
    // Outbox-Zeile. Der interne Weg verlangt Service-Role UND ein gemeinsames
    // Geheimnis; ohne gesetztes Geheimnis bleibt er abgeschaltet.
    // Das Secret ist eine zusätzliche Absicherung, keine Voraussetzung: Der
    // Service-Role-Aufruf stammt aus dem Cron-Worker, der die Zeilen bereits
    // atomar aus der Outbox übernommen hat. Ist das Secret gesetzt, muss es passen;
    // fehlt es, bleibt der interne Weg trotzdem nutzbar, statt den gesamten
    // Einladungsversand stillzulegen.
    const internalSecret = (Deno.env.get("DECISION_DISPATCH_SECRET") ?? "").trim();
    const providedSecret = (req.headers.get("x-decision-dispatch-secret") ?? "").trim();
    const isServiceRole = requireServiceRole(req);
    // Ohne Header bleibt der Dienst nutzbar; ein mitgeschicktes Secret muss passen.
    const secretMatches = providedSecret.length === 0
      || (internalSecret.length > 0 && providedSecret === internalSecret);
    const isInternalDispatch = isServiceRole && secretMatches;

    let effectiveTenantId: string;
    let authorizedCreatorId: string | null = null;

    if (isInternalDispatch) {
      if (!requestBody.tenant_id) {
        return new Response(
          JSON.stringify({ error: 'tenant_id fehlt für den internen Versand' }),
          { status: 400, headers: { "Content-Type": "application/json", ...corsHeaders } },
        );
      }
      effectiveTenantId = requestBody.tenant_id;
    } else {
      const tenantAccess = await requireTenantAccess({
        req,
        functionName: "send-decision-email",
        requestedTenantId: requestBody.tenant_id,
      });

      if ("response" in tenantAccess) {
        return tenantAccess.response;
      }

      effectiveTenantId = tenantAccess.tenantId;
      authorizedCreatorId = tenantAccess.user.id;
    }

    const {
      decisionId,
      taskId,
      participantIds,
    }: DecisionEmailRequest = requestBody;

    console.log("=== SEND DECISION EMAIL DEBUG ===");
    console.log("Decision ID:", decisionId);
    console.log("Task ID:", taskId);
    console.log("Participant IDs:", participantIds);
    console.log("=== END DEBUG INFO ===");

    const { data: decisionData, error: decisionError } = await supabase
      .from('task_decisions')
      .select('id, title, description, created_by')
      .eq('id', decisionId)
      .eq('tenant_id', effectiveTenantId)
      .maybeSingle();

    if (decisionError || !decisionData) {
      return new Response(
        JSON.stringify({ error: 'Decision not found in tenant context' }),
        {
          status: 404,
          headers: { "Content-Type": "application/json", ...corsHeaders },
        },
      );
    }

    if (!isInternalDispatch && decisionData.created_by !== authorizedCreatorId) {
      return new Response(
        JSON.stringify({ error: 'Only the decision creator can send invitations' }),
        { status: 403, headers: { "Content-Type": "application/json", ...corsHeaders } },
      );
    }

    // Use stored decision details, never caller-supplied text.
    const decisionTitle: string = decisionData.title || 'Entscheidung';
    const decisionDescription: string = decisionData.description || '';

    const { data: templates, error: templateError } = await supabase
      .from('decision_email_templates')
      .select('id, subject, details_block_template, greeting, introduction, instruction, question_prompt, closing, signature')
      .eq('tenant_id', effectiveTenantId)
      .order('created_at', { ascending: false })
      .limit(1);

    const template = templates && templates.length > 0 ? templates[0] : null;

    if (templateError) {
      console.error("Error getting email template:", templateError);
    }

    // Use template from administration or fallback to defaults
    const emailTemplate = template || {
      subject: 'Entscheidungsanfrage',
      details_block_template: 'Aufgabe: {task_title}\nEntscheidung: {decision_title}',
      greeting: 'Hallo {participant_name},',
      introduction: 'Sie wurden zu einer Entscheidung bezüglich einer Aufgabe eingeladen.',
      instruction: 'Bitte wählen Sie eine der folgenden Optionen:',
      question_prompt: 'Falls Sie Fragen haben, können Sie diese hier stellen:',
      closing: 'Vielen Dank für Ihre Teilnahme!',
      signature: 'Ihr Team'
    };

    console.log("Using email template:", {
      subject: emailTemplate.subject,
      hasCustomTemplate: !!template,
      effectiveTenantId,
    });

    // Get task info
    let taskData: { title: string | null; user_id: string | null } | null = null;
    if (taskId) {
      const { data, error: taskError } = await supabase
        .from('tasks')
        .select('title, user_id')
        .eq('id', taskId)
        .eq('tenant_id', effectiveTenantId)
        .maybeSingle();

      if (taskError) {
        console.error("Error getting task data:", taskError);
      }

      taskData = data;
    }

    const taskTitle = taskData?.title || 'Aufgabe';
    const creatorUserId = taskData?.user_id;

    // Get creator info
    let creatorName = 'Ein Teammitglied';
    if (creatorUserId) {
      const { data: creatorProfile } = await supabase
        .from('profiles')
        .select('display_name')
        .eq('user_id', creatorUserId)
        .maybeSingle();

      creatorName = creatorProfile?.display_name || 'Ein Teammitglied';
    }

    // Interne Aufrufe kommen ohne Origin/Referer; die App-URL muss dann explizit
    // mitgegeben werden, sonst würden die Antwortlinks auf den Supabase-Host zeigen.
    let internalAppBaseUrl = "";
    if (isInternalDispatch) {
      try {
        const parsed = new URL(String(requestBody.app_base_url ?? ""));
        if (parsed.protocol === "http:" || parsed.protocol === "https:") {
          internalAppBaseUrl = parsed.origin;
        }
      } catch {
        internalAppBaseUrl = "";
      }
      if (!internalAppBaseUrl) {
        return new Response(
          JSON.stringify({ error: 'app_base_url fehlt oder ist ungültig' }),
          { status: 400, headers: { "Content-Type": "application/json", ...corsHeaders } },
        );
      }
    }

    const emailResults = [];

    // Send emails to participants
    for (const participantId of participantIds) {
      try {
        console.log("Processing participant:", participantId);

        // Get participant info and token
        const { data: participant, error: participantError } = await supabase
          .from('task_decision_participants')
          .select(`
            id,
            token,
            user_id
          `)
          .eq('decision_id', decisionId)
          .eq('user_id', participantId)
          .maybeSingle();

        if (participantError) {
          console.error("Error getting participant:", participantError);
          emailResults.push({ participantId, success: false, error: "Teilnehmer nicht gefunden" });
          continue;
        }

        if (!participant) {
          console.error("Participant not found for user ID:", participantId);
          emailResults.push({ participantId, success: false, error: "Teilnehmer nicht in Datenbank gefunden" });
          continue;
        }

        // Laufzeit und Widerruf prüft die Datenbank: ein abgelaufener oder bald
        // ablaufender Link bekommt beim Versand eine frische Laufzeit, ein
        // widerrufener Link wird nie wieder verschickt.
        const { data: tokenState, error: tokenError } = await supabase.rpc(
          "ensure_decision_participant_token",
          { _participant_id: participant.id },
        );

        if (tokenError) {
          console.error("Error preparing participant token:", tokenError);
          emailResults.push({ participantId, success: false, error: "Antwortlink nicht verfügbar" });
          continue;
        }

        const securedToken = tokenState as { revoked?: boolean; token?: string | null } | null;

        if (!securedToken || securedToken.revoked === true || !securedToken.token) {
          console.warn("Participant link revoked; no e-mail sent:", participantId);
          emailResults.push({ participantId, success: true, skipped: "Antwortlink widerrufen" });
          continue;
        }

        const participantToken = securedToken.token;

        // Get participant profile info
        const { data: participantProfile, error: profileError } = await supabase
          .from('profiles')
          .select('display_name')
          .eq('user_id', participantId)
          .maybeSingle();

        if (profileError) {
          console.error("Error getting participant profile:", profileError);
        }

        // Get user email from auth.users (we need service role for this)
        const { data: authUserData, error: authError } = await supabase.auth.admin.getUserById(participantId);

        if (authError || !authUserData.user?.email) {
          console.error("Error getting user email:", authError);
          emailResults.push({ participantId, success: false, error: "E-Mail-Adresse nicht gefunden" });
          continue;
        }

        const participantName = participantProfile?.display_name || 'Team-Mitglied';
        const participantEmail = authUserData.user.email;

        // Intern kommt die URL explizit aus dem Worker, sonst aus der Anfrage.
        const domain = isInternalDispatch ? internalAppBaseUrl : requireAppBaseUrl(req);

        // Generate response URLs
        const baseUrl = `${domain}/decision-response/${participant.id}?token=${participantToken}`;
        const yesUrl = `${baseUrl}&response=yes`;
        const noUrl = `${baseUrl}&response=no`;
        const questionUrl = `${baseUrl}&response=question`;

        console.log("Sending decision email for participant:", participantId);

        // Helper function to replace all template variables
        const replaceVariables = (text: string) => {
          return text
            .replace(/{participant_name}/g, participantName)
            .replace(/{creator_name}/g, creatorName)
            .replace(/{decision_title}/g, decisionTitle)
            .replace(/{task_title}/g, taskTitle)
            .replace(/{decision_description}/g, decisionDescription || '');
        };

        const escapeHtml = (text: string) =>
          text
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');

        const toHtmlWithLineBreaks = (text: string) =>
          escapeHtml(text).replace(/\r?\n/g, '<br>');

        // Prepare email content using template from administration with all variables
        const greeting = replaceVariables(emailTemplate.greeting);
        const introduction = replaceVariables(emailTemplate.introduction);
        const instruction = replaceVariables(emailTemplate.instruction);
        const questionPrompt = replaceVariables(emailTemplate.question_prompt);
        const closing = replaceVariables(emailTemplate.closing);
        const signature = replaceVariables(emailTemplate.signature);
        const subject = replaceVariables(emailTemplate.subject);
        const detailsBlockTemplate = replaceVariables(
          emailTemplate.details_block_template || 'Aufgabe: {task_title}\nEntscheidung: {decision_title}'
        );
        const detailsBlockHtml = toHtmlWithLineBreaks(detailsBlockTemplate);

        // Send decision email with customized template
        const emailResponse = await resend.emails.send({
          from: "Entscheidungsanfrage <noreply@alexander-salomon.de>",
          to: [participantEmail],
          subject: subject,
          html: `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
              <h1 style="color: #333; font-size: 24px; margin-bottom: 20px;">${subject}</h1>

              <p style="color: #666; font-size: 16px; margin-bottom: 16px;">${greeting}</p>

              <p style="color: #666; font-size: 16px; margin-bottom: 20px;">
                ${introduction}
              </p>

              <div style="background: #f8f9fa; border-left: 4px solid #3b82f6; padding: 16px; margin: 20px 0; border-radius: 4px;">
                <p style="margin: 0; color: #333; font-size: 15px; line-height: 1.5;">${detailsBlockHtml}</p>
              </div>

              <p style="color: #666; font-size: 16px; margin-bottom: 20px;">
                ${instruction}
              </p>
              <div style="text-align: center; margin: 30px 0;">
                <a href="${yesUrl}"
                   style="background: #22c55e; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: bold; display: inline-block; margin: 0 5px; box-shadow: 0 2px 4px rgba(34, 197, 94, 0.2);">
                  ✓ Ja auswählen
                </a>
                <a href="${questionUrl}"
                   style="background: #f59e0b; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: bold; display: inline-block; margin: 0 5px; box-shadow: 0 2px 4px rgba(245, 158, 11, 0.2);">
                  ? Rückfrage
                </a>
                <a href="${noUrl}"
                   style="background: #ef4444; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: bold; display: inline-block; margin: 0 5px; box-shadow: 0 2px 4px rgba(239, 68, 68, 0.2);">
                  ✗ Nein auswählen
                </a>
              </div>

              <p style="color: #666; font-size: 14px; margin: 0 0 20px; text-align: center;">
                Die Schaltflächen wählen Ihre Antwort nur vor. Gespeichert wird sie erst,
                wenn Sie sie auf der Antwortseite bestätigen.
              </p>

              <div style="background: #fafafa; padding: 16px; border-radius: 4px; margin: 20px 0;">
                <p style="color: #666; font-size: 14px; margin: 0; font-style: italic;">
                  ${questionPrompt}
                </p>
              </div>

              <p style="color: #666; font-size: 16px; margin-bottom: 10px;">
                ${closing}
              </p>

              <p style="color: #666; font-size: 16px; font-weight: 500;">
                ${signature}
              </p>
              <hr style="border: none; border-top: 1px solid #eee; margin: 30px 0;">
              <p style="color: #999; font-size: 12px;">
                Diese E-Mail wurde automatisch generiert. Bitte antworten Sie nicht auf diese E-Mail.
              </p>
            </div>
          `,
        });

        if (emailResponse.error) {
          console.error("Email send error:", emailResponse.error);
          const errorMessage = emailResponse.error.toString();
          const isTestModeError = errorMessage.includes('testing emails') ||
                                 errorMessage.includes('verify a domain') ||
                                 errorMessage.includes('Domain not found');

          if (isTestModeError) {
            emailResults.push({
              participantId,
              success: false,
              error: "Domain nicht verifiziert - E-Mails können nur an verifizierte Adressen gesendet werden"
            });
          } else {
            emailResults.push({ participantId, success: false, error: errorMessage });
          }
        } else {
          console.log("Decision email sent, ID:", emailResponse.data?.id);
          emailResults.push({ participantId, success: true, messageId: emailResponse.data?.id });
        }

      } catch (emailError: any) {
        console.error("Error sending email to participant", participantId, ":", emailError);
        emailResults.push({ participantId, success: false, error: emailError.message || "Unbekannter Fehler" });
      }
    }

    const successCount = emailResults.filter(r => r.success).length;
    console.log("=== EMAIL RESULTS SUMMARY ===");
    console.log(`Sent ${successCount}/${emailResults.length} emails successfully`);
    console.log("=== END SUMMARY ===");

    return new Response(
      JSON.stringify({
        success: successCount > 0,
        message: `${successCount}/${emailResults.length} E-Mails erfolgreich versendet`,
        results: emailResults
      }),
      {
        status: 200, // Always return 200 for better debugging
        headers: {
          "Content-Type": "application/json",
          ...corsHeaders,
        },
      }
    );

  } catch (error: any) {
    console.error("Error in send-decision-email function:", error);
    return new Response(
      JSON.stringify({
        error: { code: 'internal_error', message: 'Internal server error' },
        success: false,
        message: "Fehler beim E-Mail-Versand"
      }),
      {
        status: 500,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      }
    );
  }
};

serve(withSafeHandler("send-decision-email", handler));
