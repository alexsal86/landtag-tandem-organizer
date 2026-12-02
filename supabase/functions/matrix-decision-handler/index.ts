// deno-lint-ignore-file
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { corsHeaders } from "../_shared/security.ts";

import { withSafeHandler } from "../_shared/security.ts";
console.log("Matrix decision handler initialized");

interface MatrixIncomingMessage {
  room_id: string;
  sender: string;
  content: {
    msgtype: string;
    body: string;
  };
  event_id: string;
  event_type: string;
}

interface DecisionCommand {
  command: 'yes' | 'no' | 'question' | 'status';
  token: string;
  message?: string;
}

Deno.serve(withSafeHandler("matrix-decision-handler", async (req) => {
  console.log('🤖 Matrix decision handler called with method:', req.method);

  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  // Auth: accept either an authenticated Supabase user (in-app/test) or a
  // valid shared secret in the X-Matrix-Webhook-Secret header (Matrix server).
  const { requireAuth, requireSharedSecret, unauthorizedResponse } = await import("../_shared/security.ts");
  const authed = await requireAuth(req);
  const webhookOk = requireSharedSecret(req, "MATRIX_WEBHOOK_SECRET", "x-matrix-webhook-secret");
  if (!authed && !webhookOk) {
    return unauthorizedResponse();
  }

  try {
    // Parse incoming Matrix message or webhook
    const body = await req.json();
    // A logged-in user cannot impersonate Matrix senders or submit forged webhook events.
    if (!webhookOk && (body.type === 'matrix_webhook' || (body.room_id && body.sender && body.content))) {
      return new Response(JSON.stringify({ error: 'Trusted Matrix webhook required' }), {
        status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Initialize Supabase
    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    const matrixToken = Deno.env.get('MATRIX_BOT_TOKEN');
    const matrixHomeserver = Deno.env.get('MATRIX_HOMESERVER_URL') || 'https://matrix.org';

    if (!matrixToken) {
      console.error('❌ Matrix bot token not configured');
      return new Response(JSON.stringify({
        success: false,
        error: 'Matrix bot token not configured'
      }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    // Handle Matrix webhook events from Matrix server
    if (body.type === 'matrix_webhook' && body.events) {
      console.log('🔄 Processing Matrix webhook events');

      for (const event of body.events) {
        if (event.type === 'm.room.message' && event.content?.msgtype === 'm.text') {
          await handleMatrixMessage(event, supabaseAdmin, matrixToken, matrixHomeserver);
        }
      }

      return new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    // Handle direct command processing (for testing or direct API calls)
    if (body.command && body.token) {
      const result = await processDecisionCommand(body, supabaseAdmin, matrixToken, matrixHomeserver);
      return new Response(JSON.stringify(result), {
        status: result.success ? 200 : 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    // Handle manual Matrix message simulation
    if (body.room_id && body.sender && body.content) {
      const result = await handleMatrixMessage(body, supabaseAdmin, matrixToken, matrixHomeserver);
      return new Response(JSON.stringify(result), {
        status: result.success ? 200 : 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    return new Response(JSON.stringify({
      success: false,
      error: 'Invalid request format'
    }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });

  } catch (error) {
    console.error('❌ Matrix decision handler error:', error);
    return new Response(JSON.stringify({
      success: false,
      error: 'Internal server error'
    }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
}));

async function handleMatrixMessage(
  message: MatrixIncomingMessage,
  supabase: any,
  matrixToken: string,
  matrixHomeserver: string
) {
  console.log(`📥 Processing Matrix message from ${message.sender} in room ${message.room_id}`);
  console.log(`💬 Message content: ${message.content.body}`);

  const body = message.content.body;

  // Parse decision commands: /decision-yes <token>, /decision-no <token>, etc.
  const commandRegex = /^\/decision-(yes|no|question|status)\s+([a-zA-Z0-9]+)(?:\s+(.+))?$/;
  const match = body.match(commandRegex);

  if (!match) {
    console.log('💭 Message is not a decision command, ignoring');
    return { success: true, message: 'Not a decision command' };
  }

  const [, command, token, messageText] = match;

  console.log(`⚡ Decision command detected: ${command}`);

  // Lesepfad über den Token: Laufzeit, Widerruf, Sperre, Entscheidungsstatus
  // und die zentrale Berechtigungsprüfung prüft die Datenbank. Der Handler liest
  // die Entscheidung nicht mehr mit Service-Role direkt.
  const { data: invitationResult, error: invitationError } = await supabase.rpc(
    'get_decision_response_invitation',
    { _token: token },
  );

  const invitation = (invitationResult ?? {}) as {
    ok?: boolean;
    participant_id?: string;
    decision_id?: string;
    decision_title?: string;
  };

  if (invitationError || invitation.ok !== true || !invitation.participant_id || !invitation.decision_id) {
    console.error('❌ Decision token rejected', invitationError?.message ?? '');

    await sendMatrixResponse(message.room_id,
      '❌ Ungültiger Token oder Entscheidung nicht gefunden.',
      matrixToken, matrixHomeserver);

    return { success: false, error: 'Invalid token' };
  }

  const participant = {
    id: invitation.participant_id,
    decision_id: invitation.decision_id,
  };
  const decision = { title: invitation.decision_title ?? 'Entscheidung' };

  // Process the response
  let responseType: string;
  let comments: string | null = null;

  switch (command) {
    case 'yes':
      responseType = 'yes';
      break;
    case 'no':
      responseType = 'no';
      break;
    case 'question':
      responseType = 'question';
      comments = messageText || 'Rückfrage gestellt via Matrix';
      break;
    case 'status': {
      // Der Abstimmungsstand ist ein lesender Matrix-Endpunkt: dieselbe
      // Token- und Zugriffsprüfung wie die Antwortseite, und nur Summen.
      const { data: statusResult, error: statusError } = await supabase.rpc(
        'get_decision_token_status',
        { _token: token },
      );

      const status = (statusResult ?? {}) as {
        ok?: boolean;
        decision_title?: string;
        yes?: number;
        no?: number;
        questions?: number;
        answered?: number;
        total?: number;
      };

      if (statusError || status.ok !== true) {
        console.warn('❌ Decision status rejected', statusError?.message ?? '');

        await sendMatrixResponse(message.room_id,
          '❌ Ungültiger Token oder Entscheidung nicht gefunden.',
          matrixToken, matrixHomeserver);

        return { success: false, error: 'Invalid token' };
      }

      await sendMatrixResponse(message.room_id,
        `📊 Status für "${status.decision_title ?? decision.title}":\n` +
        `✅ Ja: ${status.yes ?? 0}\n` +
        `❌ Nein: ${status.no ?? 0}\n` +
        `❓ Fragen: ${status.questions ?? 0}\n` +
        `📈 Geantwortet: ${status.answered ?? 0}/${status.total ?? 0}`,
        matrixToken, matrixHomeserver);

      return { success: true, message: 'Status sent' };
    }
    default:
      return { success: false, error: 'Unknown command' };
  }

  // Abstimmungen laufen über denselben serverseitigen Weg wie Detailansicht,
  // Schnellabstimmung und E-Mail-Link: Option, Status, Kommentarpflicht,
  // Mitgliedschaft und Ersteller-Sperre prüft die Datenbank, und eine bestehende
  // Antwort wird aktualisiert statt dupliziert.
  const { data: responseResult, error: responseError } = await supabase.rpc(
    'respond_to_decision_with_token',
    {
      _token: token,
      _response_type: responseType,
      _comment: comments ?? undefined,
      _source: 'matrix',
    },
  );

  if (responseError) {
    console.error('❌ Error storing participant response:', responseError);

    await sendMatrixResponse(message.room_id,
      `❌ Antwort nicht gespeichert: ${responseError.message}`,
      matrixToken, matrixHomeserver);

    return { success: false, error: responseError.message };
  }

  // Abgelaufene, widerrufene, gesperrte oder nicht mehr berechtigte Tokens
  // meldet die Datenbank als Ergebnis, damit der Fehlversuch gezählt wird.
  const tokenPayload = (responseResult ?? {}) as { ok?: boolean; message?: string };

  if (tokenPayload.ok === false) {
    console.warn('❌ Decision token rejected:', tokenPayload.message);

    await sendMatrixResponse(message.room_id,
      `❌ Antwort nicht gespeichert: ${tokenPayload.message ?? 'Dieser Link ist ungültig oder abgelaufen.'}`,
      matrixToken, matrixHomeserver);

    return { success: false, error: 'invalid_token' };
  }

  // Track Matrix response
  await supabase
    .from('decision_matrix_messages')
    .insert({
      decision_id: participant.decision_id,
      participant_id: participant.id,
      matrix_room_id: message.room_id,
      matrix_event_id: message.event_id || 'unknown',
      responded_via_matrix: true
    });

  // Send confirmation message
  const previousType = (responseResult as { previous_response_type?: string | null } | null)
    ?.previous_response_type ?? null;
  let confirmationMessage: string;
  switch (responseType) {
    case 'yes':
      confirmationMessage = `✅ Entscheidung registriert: JA für "${decision.title}"`;
      break;
    case 'no':
      confirmationMessage = `❌ Entscheidung registriert: NEIN für "${decision.title}"`;
      break;
    case 'question':
      confirmationMessage = `❓ Rückfrage gestellt für "${decision.title}": ${comments}`;
      break;
    default:
      confirmationMessage = `📝 Antwort gespeichert für "${decision.title}"`;
  }
  if (previousType && previousType !== responseType) {
    confirmationMessage += `\nIhre vorherige Antwort (${previousType}) wurde ersetzt.`;
  }

  await sendMatrixResponse(message.room_id, confirmationMessage, matrixToken, matrixHomeserver);

  // Abschlussmeldung und Aufgabenwirkung entstehen per Trigger auf
  // task_decision_responses; der Handler schreibt keine Meldung selbst.

  console.log(`✅ Decision response processed successfully: ${responseType}`);

  return {
    success: true,
    message: 'Response processed',
    response_type: responseType,
    decision_title: decision.title
  };
}

async function processDecisionCommand(
  command: DecisionCommand,
  supabase: any,
  matrixToken: string,
  matrixHomeserver: string
) {
  // This function can be used for direct API testing or future enhancements
  console.log(`🎯 Processing direct decision command: ${command.command}`);

  // Implementation similar to handleMatrixMessage but for direct API calls
  return { success: true, message: 'Direct command processed' };
}

async function sendMatrixResponse(
  roomId: string,
  message: string,
  matrixToken: string,
  matrixHomeserver: string
) {
  try {
    const txnId = `response_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const matrixUrl = `${matrixHomeserver}/_matrix/client/r0/rooms/${roomId}/send/m.room.message/${txnId}`;

    const response = await fetch(matrixUrl, {
      method: 'PUT',
      headers: {
        'Authorization': `Bearer ${matrixToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        msgtype: "m.text",
        body: message,
        format: "org.matrix.custom.html",
        formatted_body: message.replace(/\n/g, '<br/>')
      })
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error(`❌ Failed to send Matrix response: ${response.status} ${errorText}`);
    } else {
      console.log(`✅ Matrix response sent to room ${roomId}: ${message}`);
    }
  } catch (error) {
    console.error('❌ Error sending Matrix response:', error);
  }
}
