/**
 * Dieselben Regeln gelten in der Edge Function und in der Oberfläche. Die
 * Oberfläche prüft vor dem Abruf, damit eine unzulässige URL sofort und
 * verständlich abgewiesen wird; die verbindliche Prüfung bleibt serverseitig.
 */
export {
  LEGAL_FETCH_LIMITS,
  LegalSourcePolicyError,
  assertPublicAddresses,
  assertResponseSize,
  isAllowedLegalMediaType,
  isPublicIpAddress,
  legalDocumentUrl,
  parseIpAddress,
  parseRobots,
  robotsAllowsPath,
} from "../../../../../../supabase/functions/_shared/legalSourcePolicy";
