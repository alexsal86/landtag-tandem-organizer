import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import {
  forbiddenResponse,
  jsonResponse,
  requireAuth,
  unauthorizedResponse,
  withSafeHandler,
} from "../_shared/security.ts";
import {
  LEGAL_FETCH_LIMITS,
  LegalSourcePolicyError,
  assertPublicAddresses,
  assertResponseSize,
  isAllowedLegalMediaType,
  legalDocumentUrl,
  parseRobots,
  robotsAllowsPath,
} from "../_shared/legalSourcePolicy.ts";

/**
 * Serverseitiger, berechtigungsgeprüfter Abruf einer Rechtsquelle.
 *
 * - nur Plattform-Superadmins, nur POST,
 * - SSRF-Schutz inklusive DNS-Auflösung und erneuter Prüfung jeder Weiterleitung,
 * - robots.txt wird vor dem Abruf ausgewertet,
 * - Zeit-, Größen- und Weiterleitungsgrenzen,
 * - keine Zugangsdaten, keine Cookies, keine Weitergabe interner Schlüssel,
 * - gibt nur Inhalt, Metadaten und SHA-256 zurück; keine Speicherung.
 */

const USER_AGENT = "LandtagsOSLegalImport/1.0 (+legal-import; contact: admin)";

const resolveHost = async (host: string): Promise<string[]> => {
  const results = await Promise.allSettled([Deno.resolveDns(host, "A"), Deno.resolveDns(host, "AAAA")]);
  return results.flatMap((result) => (result.status === "fulfilled" ? result.value : []));
};

const isIpLiteral = (host: string): boolean => /^[\d.]+$/.test(host) || host.includes(":");

const assertResolvable = async (url: URL): Promise<void> => {
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addresses = isIpLiteral(host) ? [host] : await resolveHost(host);
  assertPublicAddresses(addresses);
};

type FetchOutcome = {
  response: Response;
  finalUrl: URL;
};

const guardedFetch = async (input: URL, accept: string, checkRedirectRobots = false): Promise<FetchOutcome> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error("Zeitlimit für den Abruf erreicht")), LEGAL_FETCH_LIMITS.timeoutMs);
  try {
    let url = input;
    for (let redirect = 0; redirect <= LEGAL_FETCH_LIMITS.maxRedirects; redirect += 1) {
      await assertResolvable(url);
      // Jedes Weiterleitungsziel wird erneut geprüft; fremde Ziele müssen auch
      // ihre eigene robots.txt einhalten.
      if (checkRedirectRobots && redirect > 0) await assertRobotsAllows(url);
      const response = await fetch(url, {
        signal: controller.signal,
        redirect: "manual",
        headers: {
          Accept: accept,
          "User-Agent": USER_AGENT,
        },
      });
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = response.headers.get("location");
        await response.body?.cancel();
        if (!location || redirect === LEGAL_FETCH_LIMITS.maxRedirects) {
          throw new LegalSourcePolicyError("too_many_redirects", "Zu viele oder ungültige Weiterleitungen.");
        }
        url = legalDocumentUrl(new URL(location, url).href);
        continue;
      }
      return { response, finalUrl: url };
    }
    throw new LegalSourcePolicyError("too_many_redirects", "Zu viele Weiterleitungen.");
  } finally {
    clearTimeout(timer);
  }
};

const assertRobotsAllows = async (url: URL): Promise<void> => {
  const robotsUrl = new URL("/robots.txt", url.origin);
  let response: Response;
  try {
    const outcome = await guardedFetch(robotsUrl, "text/plain");
    response = outcome.response;
  } catch {
    throw new LegalSourcePolicyError(
      "robots_unreachable",
      "Die robots.txt der Quelle ist nicht erreichbar. Ohne geprüfte Zugriffsregel wird nichts abgerufen.",
    );
  }
  if (response.status === 404 || response.status === 410) {
    await response.body?.cancel();
    return;
  }
  if (!response.ok) {
    await response.body?.cancel();
    throw new LegalSourcePolicyError(
      "robots_unreachable",
      `Die robots.txt antwortet mit HTTP ${response.status}; der Abruf wird sicherheitshalber abgelehnt.`,
    );
  }
  const reader = response.body?.getReader();
  if (!reader) return;
  const decoder = new TextDecoder();
  let text = "";
  let size = 0;
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    size += chunk.value.byteLength;
    if (size > LEGAL_FETCH_LIMITS.robotsBytes) {
      await reader.cancel().catch(() => {});
      break;
    }
    text += decoder.decode(chunk.value, { stream: true });
  }
  const rules = parseRobots(text, "LandtagsOSLegalImport");
  if (!robotsAllowsPath(rules, `${url.pathname}${url.search}`)) {
    throw new LegalSourcePolicyError(
      "robots_disallowed",
      "Die robots.txt der Quelle erlaubt diesen Abruf nicht. Bitte stellen Sie die Datei manuell bereit.",
    );
  }
};

const mediaTypeFor = (header: string | null, url: URL): string => {
  const fromHeader = header?.split(";")[0].trim().toLowerCase();
  if (fromHeader && fromHeader !== "application/octet-stream") return fromHeader;
  const extension = url.pathname.toLowerCase().match(/\.([a-z0-9]{1,8})$/)?.[1] ?? "";
  if (extension === "pdf") return "application/pdf";
  if (extension === "xml") return "application/xml";
  if (extension === "json") return "application/json";
  if (extension === "zip") return "application/zip";
  if (extension === "docx") return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  if (extension === "html" || extension === "htm") return "text/html";
  return "text/plain";
};

const bytesToBase64 = (bytes: Uint8Array): string => {
  let binary = "";
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return btoa(binary);
};

const sha256 = async (bytes: Uint8Array): Promise<string> => {
  const copy = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const digest = await crypto.subtle.digest("SHA-256", copy);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
};

const isTextual = (mediaType: string): boolean =>
  mediaType.startsWith("text/") || mediaType === "application/json" || mediaType === "application/xml";

const policyErrorResponse = (error: LegalSourcePolicyError): Response =>
  jsonResponse({ error: { code: error.code, message: error.message } }, 400);

serve(withSafeHandler("legal-source-fetch", async (req) => {
  if (req.method !== "POST") {
    return jsonResponse({ error: { code: "method_not_allowed", message: "Nur POST ist erlaubt." } }, 405);
  }
  const auth = await requireAuth(req);
  if (!auth) return unauthorizedResponse();

  // Der öffentliche Rechtsbestand ist global; der Abruf ist ein administrativer Vorgang.
  const { createClient } = await import("https://esm.sh/@supabase/supabase-js@2");
  const admin = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
  );
  const { data: superadmin } = await admin.rpc("is_superadmin", { _user_id: auth.userId });
  if (superadmin !== true) return forbiddenResponse();

  let body: { url?: unknown };
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ error: { code: "bad_body", message: "Der Anfragekörper ist kein gültiges JSON." } }, 400);
  }
  if (typeof body.url !== "string") {
    return jsonResponse({ error: { code: "url_required", message: "Es wurde keine URL übergeben." } }, 400);
  }

  let target: URL;
  try {
    target = legalDocumentUrl(body.url);
  } catch (error) {
    return policyErrorResponse(error as LegalSourcePolicyError);
  }

  try {
    // robots.txt wird immer geprüft; es gibt keinen Schalter zum Umgehen.
    await assertRobotsAllows(target);
    const { response, finalUrl } = await guardedFetch(
      target,
      "text/html, application/xhtml+xml, application/xml, application/json, application/pdf, application/zip, text/plain",
      true,
    );
    if (!response.ok) {
      await response.body?.cancel();
      return jsonResponse(
        {
          error: {
            code: "upstream_status",
            message: `Die Quelle antwortet mit HTTP ${response.status}. Es wurde nichts übernommen.`,
          },
        },
        502,
      );
    }
    const mediaType = mediaTypeFor(response.headers.get("content-type"), finalUrl);
    if (!isAllowedLegalMediaType(mediaType)) {
      await response.body?.cancel();
      return jsonResponse(
        {
          error: {
            code: "unsupported_media_type",
            message: `Der Inhaltstyp „${mediaType}“ ist für den Rechtsimport nicht zulässig.`,
          },
        },
        415,
      );
    }
    assertResponseSize(response.headers.get("content-length"));

    const reader = response.body?.getReader();
    if (!reader) {
      return jsonResponse({ error: { code: "empty_response", message: "Die Quelle lieferte keinen Inhalt." } }, 502);
    }
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      while (true) {
        const part = await reader.read();
        if (part.done) break;
        size += part.value.byteLength;
        if (size > LEGAL_FETCH_LIMITS.maxBytes) {
          throw new LegalSourcePolicyError("too_large", "Die Quelle überschreitet die zulässige Dateigröße.");
        }
        chunks.push(part.value);
      }
    } catch (error) {
      await reader.cancel().catch(() => {});
      throw error;
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    const digest = await sha256(bytes);
    const fileName = decodeURIComponent(finalUrl.pathname.split("/").filter(Boolean).pop() ?? "") || null;
    return jsonResponse({
      content: isTextual(mediaType) ? new TextDecoder("utf-8", { fatal: false }).decode(bytes) : bytesToBase64(bytes),
      encoding: isTextual(mediaType) ? "utf8" : "base64",
      mediaType,
      fileName,
      sourceUrl: body.url,
      finalUrl: finalUrl.href,
      retrievedAt: new Date().toISOString(),
      sha256: digest,
      http: {
        status: response.status,
        etag: response.headers.get("etag"),
        lastModified: response.headers.get("last-modified"),
        contentLength: bytes.byteLength,
      },
    });
  } catch (error) {
    if (error instanceof LegalSourcePolicyError) return policyErrorResponse(error);
    throw error;
  }
}));
