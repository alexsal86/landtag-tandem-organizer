import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { escapeHtml, safeUrl, sanitizeEmailHtml } from "../_shared/html.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import { Resend } from "npm:resend@2.0.0";
import { requireTenantAccess } from "../_shared/tenant-access.ts";

import { withSafeHandler } from "../_shared/security.ts";
const resend = new Resend(Deno.env.get("RESEND_API_KEY"));
const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

interface SendEmailRequest {
  subject: string;
  body_html: string;
  recipients?: string[];
  recipient_emails?: string[];
  cc?: string[];
  bcc?: string[];
  distribution_list_ids?: string[];
  contact_ids?: string[];
  document_ids?: string[];
  sender_id?: string;
  reply_to?: string;
  scheduled_at?: string;
}

interface FailedRecipient {
  email: string;
  error: string;
}

serve(withSafeHandler("send-document-email", async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const requestBody = await req.json();
    const tenantAccess = await requireTenantAccess({
      req,
      functionName: "send-document-email",
      requestedTenantId: requestBody.tenant_id,
    });

    if ("response" in tenantAccess) {
      return tenantAccess.response;
    }

    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    const {
      subject,
      body_html,
      recipients = [],
      recipient_emails = [],
      cc = [],
      bcc = [],
      distribution_list_ids = [],
      contact_ids = [],
      document_ids = [],
      sender_id,
      reply_to,
      scheduled_at,
    }: SendEmailRequest = requestBody;

    console.log("Email request:", {
      subject,
      recipients_count: recipients.length + recipient_emails.length,
      contact_ids_count: contact_ids.length,
      distribution_list_ids_count: distribution_list_ids.length,
    });

    const user_id = tenantAccess.user.id;
    const tenant_id = tenantAccess.tenantId;

    const userReader = createClient(supabaseUrl, Deno.env.get('SUPABASE_ANON_KEY') ?? '', { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });

    // Collect recipients with contact data for personalization
    const allRecipients: Array<{ email: string; contact_data?: any }> = [];

    // Add manual recipients
    recipients.forEach(email => allRecipients.push({ email }));
    recipient_emails.forEach(email => allRecipients.push({ email }));

    // Get emails from distribution lists with contact data
    if (distribution_list_ids.length > 0) {
      const { data: listMembers, error: listError } = await userReader
        .from("distribution_list_members")
        .select("contact_id, distribution_lists!inner(tenant_id), contacts:contacts_secured(id, name, email, organization, phone, tenant_id)")
        .eq("distribution_lists.tenant_id", tenant_id)
        .in("distribution_list_id", distribution_list_ids);

      if (listError) {
        console.error("Distribution list error:", listError);
      } else if (listMembers) {
        // Archivierte Kontakte bleiben in ihren Verteilern (damit die
        // Wiederherstellung sie zurückbringt), werden aber nicht mehr
        // angeschrieben. Dieselbe Regel gilt in der Empfängerauswahl der
        // Oberfläche; ohne diese Prüfung würde ein Archiv nichts bewirken.
        const memberContactIds = [
          ...new Set(listMembers.map((member: any) => member.contact_id).filter(Boolean)),
        ] as string[];
        const archivedContactIds = new Set<string>();
        if (memberContactIds.length > 0) {
          const { data: archivedRows, error: archivedError } = await userReader
            .from("contacts")
            .select("id")
            .eq("tenant_id", tenant_id)
            .in("id", memberContactIds)
            .not("archived_at", "is", null);
          if (archivedError) {
            // Nicht raten: ohne geprüften Archivstatus würde der Versand
            // womöglich genau die Kontakte anschreiben, die archiviert sind.
            console.error("Archived contacts error:", archivedError);
            return new Response(
              JSON.stringify({ error: "Archivstatus der Verteilerempfänger nicht prüfbar" }),
              { status: 500, headers: { "Content-Type": "application/json", ...corsHeaders } },
            );
          }
          (archivedRows ?? []).forEach((row: any) => archivedContactIds.add(row.id));
        }

        let skippedArchived = 0;
        listMembers.forEach((member: any) => {
          if (member.contact_id && archivedContactIds.has(member.contact_id)) {
            skippedArchived += 1;
            return;
          }
          if (member.contacts?.email && member.contacts.tenant_id === tenant_id) {
            allRecipients.push({
              email: member.contacts.email,
              contact_data: member.contacts,
            });
          }
        });
        if (skippedArchived > 0) {
          console.log(`Skipped ${skippedArchived} archived distribution list member(s)`);
        }
      }
    }

    // Get contact data
    if (contact_ids.length > 0) {
      const { data: contacts, error: contactError } = await userReader
        .rpc("read_secured_contacts", { _tenant_id: tenant_id, _ids: contact_ids })
        .select("id, name, email, organization, phone");

      if (contactError) {
        console.error("Contacts error:", contactError);
      } else if (contacts) {
        contacts.forEach((contact: any) => {
          if (contact.email) {
            allRecipients.push({
              email: contact.email,
              contact_data: contact,
            });
          }
        });
      }
    }

    // Get sender info
    let fromEmail = "onboarding@resend.dev";
    let fromName = "Team";

    if (sender_id) {
      const { data: senderInfo, error: senderError } = await supabase
        .from("sender_information")
        .select("name, landtag_email")
        .eq("id", sender_id)
        .eq("tenant_id", tenant_id)
        .maybeSingle();

      if (senderError || !senderInfo) {
        return new Response(JSON.stringify({ error: "Sender not found" }), {
          status: 403,
          headers: { "Content-Type": "application/json", ...corsHeaders },
        });
      }
      {
        fromEmail = senderInfo.landtag_email || fromEmail;
        fromName = senderInfo.name || fromName;
      }
    }

    // Remove duplicates
    const uniqueRecipients = Array.from(
      new Map(allRecipients.map(r => [r.email, r])).values()
    );

    console.log(`Sending to ${uniqueRecipients.length} unique recipients`);

    if (uniqueRecipients.length === 0) {
      return new Response(
        JSON.stringify({ error: "No recipients found" }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    // Replace variables function
    const replaceVariables = (text: string, contactData?: any, escape: (v: string) => string = escapeHtml) => {
      if (!contactData) return text;

      return text
        .replace(/\{\{name\}\}/g, () => escape(contactData.name || ""))
        .replace(/\{\{email\}\}/g, () => escape(contactData.email || ""))
        .replace(/\{\{organization\}\}/g, () => escape(contactData.organization || ""))
        .replace(/\{\{phone\}\}/g, () => escape(contactData.phone || ""));
    };

    // Send personalized emails
    let sent = 0;
    let failed = 0;
    const failedRecipients: FailedRecipient[] = [];
    const personalizationData: Record<string, any> = {};

    for (const recipient of uniqueRecipients) {
      try {
        const personalizedSubject = replaceVariables(subject, recipient.contact_data, (v) => v).replace(/[\r\n<>]/g, " ");
        const personalizedBody = sanitizeEmailHtml(replaceVariables(body_html, recipient.contact_data));

        const emailPayload: Record<string, unknown> = {
          from: `${fromName} <${fromEmail}>`,
          to: [recipient.email],
          reply_to: reply_to || undefined,
          cc: cc.length > 0 ? cc : undefined,
          bcc: bcc.length > 0 ? bcc : undefined,
          subject: personalizedSubject,
          html: personalizedBody,
        };
        if (scheduled_at) {
          emailPayload.scheduledAt = scheduled_at;
        }

        const emailResponse = await resend.emails.send(emailPayload as any);

        if (emailResponse.error) {
          throw emailResponse.error;
        }

        sent++;

        if (recipient.contact_data) {
          personalizationData[recipient.email] = {
            name: recipient.contact_data.name,
            organization: recipient.contact_data.organization,
          };
        }

        console.log("✓ Document email sent");
      } catch (error: any) {
        failed++;
        failedRecipients.push({
          email: recipient.email,
          error: "Delivery failed",
        });
        console.error("✗ Document email failed:", error.message);
      }
    }

    // Log to database
    const emailLogData = {
      tenant_id,
      user_id,
      subject,
      body_html,
      recipients: uniqueRecipients.map(r => r.email),
      cc,
      bcc,
      reply_to: reply_to || null,
      scheduled_at: scheduled_at || null,
      status: failed > 0 ? (sent > 0 ? "partially_sent" : "failed") : "sent",
      error_message: failed > 0 ? `${failed} emails failed` : null,
      sent_at: new Date().toISOString(),
      personalization_data: personalizationData,
      failed_recipients: failedRecipients.length > 0 ? failedRecipients : null,
    };

    const { error: logError } = await supabase
      .from("email_logs")
      .insert(emailLogData);

    if (logError) {
      console.error("Log error:", logError);
    }

    console.log(`Results: ${sent} sent, ${failed} failed`);

    return new Response(
      JSON.stringify({
        success: sent > 0,
        sent,
        failed,
        total: uniqueRecipients.length,
        failed_recipients: failedRecipients,
      }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 200,
      }
    );
  } catch (error: any) {
    console.error("Function error:", error);
    return new Response(
      JSON.stringify({ error: "Internal server error" }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 500,
      }
    );
  }
}));
