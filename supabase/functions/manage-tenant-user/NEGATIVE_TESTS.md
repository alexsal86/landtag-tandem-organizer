# Negative Tests (Permission Enforcement)

## Szenario: Admin in Tenant A, kein Admin in Tenant B

- **Given:** Benutzer `U1` hat eine aktive Membership mit `role = abgeordneter` in `tenant_id = A`.
- **And:** Benutzer `U1` hat **keine** aktive `abgeordneter`-Membership in `tenant_id = B`.
- **When:** `U1` ruft eine tenant-gebundene Action auf (`removeTenantMembership`, `updateRole`, `deleteUser` mit `tenantId = B`).
- **Then:** Die Function muss mit HTTP-Status `403` und Fehler `Insufficient permissions` (bzw. bei `deleteUser` tenant-spezifisch) antworten.

## Zusätzliche Negativfälle

- Action ohne `tenantId` (`listAllUsers`, `deleteUser` ohne `tenantId`) durch Nicht-Superadmin → **403**.
- Tenant-gebundene Action mit inaktivem Membership-Record (`is_active = false`) trotz passender Rolle → **403**.
- Tenant-gebundene Action mit aktivem Membership, aber falscher Rolle (nicht `abgeordneter`) → **403**.

## Fraktions-Benutzeranlage (`20261204006100`)

- `createUser` in der aktiven Fraktion ist nur für die kanonische Plattformverwaltung zulässig; Rollen-Claims allein genügen nicht.
- Büro-Rollen, `none`, fehlende Rollen, falscher Mandantentyp und inaktive Ziele werden vor Auth-Anlage abgewiesen.
- `assignTenant` und `updateRole` bleiben Büro-Pfade; Fraktionsänderungen verwenden weiter `set_fraktion_membership`.
- Der neue dienstseitige RPC ist für `anon` und `authenticated` gesperrt und prüft die angegebene Plattformidentität erneut.
- Wiederholungen dürfen keine Rollen erweitern, entzogene Mitgliedschaften reaktivieren oder Büroprofile umhängen.
- Ein Status-Schreibfehler rollt auch Mitgliedschaft und Profil zurück. Die Edge Function entfernt daraufhin das neue Auth-Konto und liefert keinen erfolgreichen Passwortabruf.
- Automatisiert in `scripts/test-tenant-provisioning.mjs`, `scripts/test-fraktion-user-provisioning.mjs` und `SuperadminTenantManagement.test.tsx`.
