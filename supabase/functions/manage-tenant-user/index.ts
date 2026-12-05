import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.52.0';

import { withSafeHandler } from "../_shared/security.ts";
import { requireTenantAccess } from "../_shared/tenant-access.ts";
import { isOfficeRole, tenantUserRole } from "../_shared/tenant-roles.ts";
import { revokeLegacyExposedMatrixAccess, revokeMatrixAccessForUser, type LegacyRevocationReport, type MatrixCredentialRow, type MatrixRevocationReport } from "../_shared/matrixRevocation.ts";
import {
  seedStandardData,
  cloneTenantData,
  getTenantHealth,
  buildStandardAppSettings,
  buildStandardAppSettingValues,
  buildDefaultSender,
  countSeededDefaults,
  collectOfficeSeed,
  emptyReport,
  type SeedReport,
} from "../_shared/tenant-seed.ts";
type SupabaseAdmin = ReturnType<typeof createClient>;

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function generatePassword(): string {
  const chars = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%';
  let password = '';
  for (let i = 0; i < 14; i++) {
    password += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return password;
}

async function assertOfficeCloneTenants(supabaseAdmin: SupabaseAdmin, tenantIds: string[]): Promise<void> {
  const { data, error } = await supabaseAdmin.from('tenants')
    .select('id, tenant_type')
    .in('id', tenantIds);
  if (error) throw error;
  if (data?.length !== tenantIds.length || data.some((tenant: { tenant_type: string }) => tenant.tenant_type !== 'buero')) {
    throw new HttpError(400, 'Vorlagen können nur zwischen Abgeordnetenbüros kopiert werden');
  }
}

/**
 * Sperrt die gespeicherten Matrix-Zugänge eines Kontos am Homeserver und
 * entfernt erst danach die Zeilen. Wirft nicht: Ein nicht erreichbarer
 * Homeserver darf das Ausscheiden nicht verhindern; der Bericht landet im
 * Audit-Protokoll und in der Antwort.
 */
async function revokeMatrixCredentials(
  supabaseAdmin: SupabaseAdmin,
  input: { userId: string; tenantId: string | null },
): Promise<MatrixRevocationReport | { error: string }> {
  try {
    return await revokeMatrixAccessForUser({
      userId: input.userId,
      tenantId: input.tenantId,
      store: {
        list: async ({ userId, tenantId }) => {
          let query = supabaseAdmin
            .from('matrix_credentials')
            .select('user_id, tenant_id, matrix_user_id, access_token, homeserver_url')
            .eq('user_id', userId);
          if (tenantId) query = query.eq('tenant_id', tenantId);
          const { data, error } = await query;
          if (error) throw error;
          return (data ?? []) as MatrixCredentialRow[];
        },
        remove: async ({ userId, tenantId }) => {
          const { error } = await supabaseAdmin
            .from('matrix_credentials')
            .delete()
            .eq('user_id', userId)
            .eq('tenant_id', tenantId);
          if (error) throw error;
        },
      },
    });
  } catch (error) {
    console.error('Matrix revocation failed:', error);
    return { error: 'Matrix-Abmeldung fehlgeschlagen' };
  }
}

/**
 * Altbestand der Matrix-Zugänge: Tokens aus der Zeit der büroweit lesbaren
 * Profilspalte. Ohne `dryRun: false` wird nur gezählt; sonst werden sie am
 * Homeserver abgemeldet und erst danach entfernt.
 */
async function revokeLegacyMatrixCredentials(
  supabaseAdmin: SupabaseAdmin,
  input: { dryRun: boolean },
): Promise<LegacyRevocationReport | { error: string }> {
  try {
    return await revokeLegacyExposedMatrixAccess({
      dryRun: input.dryRun,
      store: {
        listExposed: async () => {
          const { data, error } = await supabaseAdmin
            .from('matrix_credentials')
            .select('user_id, tenant_id, matrix_user_id, access_token, homeserver_url, legacy_exposed')
            .eq('legacy_exposed', true);
          if (error) throw error;
          return (data ?? []) as MatrixCredentialRow[];
        },
        remove: async ({ userId, tenantId }) => {
          const { error } = await supabaseAdmin
            .from('matrix_credentials')
            .delete()
            .eq('user_id', userId)
            .eq('tenant_id', tenantId);
          if (error) throw error;
        },
      },
    });
  } catch (error) {
    console.error('Legacy matrix revocation failed:', error);
    return { error: 'Matrix-Abmeldung fehlgeschlagen' };
  }
}

async function logAdminAction(
  supabaseAdmin: SupabaseAdmin,
  actorUserId: string,
  actorEmail: string | undefined,
  action: string,
  details: Record<string, unknown> = {},
  tenantId: string | null = null,
) {
  const payload = {
    action,
    source: 'manage-tenant-user',
    actor_email: actorEmail ?? null,
    details,
    timestamp: new Date().toISOString(),
  };

  const { error } = await supabaseAdmin
    .from('audit_log_entries')
    .insert({
      action,
      user_id: actorUserId,
      tenant_id: tenantId,
      payload,
    });

  if (error) {
    console.error('Failed to write admin audit log:', error);
  }
}

serve(withSafeHandler("manage-tenant-user", async (req) => {
  try {
    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
      { auth: { autoRefreshToken: false, persistSession: false } }
    );

    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      throw new Error('No authorization header');
    }

    const token = authHeader.replace('Bearer ', '');
    const { data: { user }, error: authError } = await supabaseAdmin.auth.getUser(token);

    if (authError || !user) {
      console.error('Auth error:', authError);
      throw new Error('Authentication failed');
    }

    const body = await req.json();
    const platform = await supabaseAdmin.rpc('is_superadmin', { _user_id: user.id });
    const isPlatformAdmin = !platform.error && platform.data === true;
    console.log(`User ${user.id} is platform admin: ${isPlatformAdmin}`);

    const access = isPlatformAdmin ? null : await requireTenantAccess({ req, functionName: "manage-tenant-user", requestedTenantId: body.tenantId });
    if (access && "response" in access) return access.response;
    if (access && body.tenantId && access.tenantId !== body.tenantId) {
      throw new HttpError(403, 'Keine Berechtigung im Zielbüro');
    }
    const callerMembership = access && "membership" in access ? access.membership : null;
    const isAbgeordneter = callerMembership?.role === 'abgeordneter';

    const assertTenantPermission = async (tenantId: string, requiredRole: 'abgeordneter') => {
      if (isPlatformAdmin) return;

      const { data: permission } = await supabaseAdmin
        .from('user_tenant_memberships')
        .select('user_id, tenant_id, is_active, role')
        .eq('user_id', user.id)
        .eq('tenant_id', tenantId)
        .eq('is_active', true)
        .eq('role', requiredRole)
        .maybeSingle();

      if (!permission) {
        throw new HttpError(403, 'Insufficient permissions');
      }
    };

    const { action } = body;
    let createUserTenantType: string | null = null;
    if (['createUser', 'assignTenant', 'removeTenantMembership', 'deleteUser', 'updateRole'].includes(action) && body.tenantId && isPlatformAdmin) {
      const { data: target, error } = await supabaseAdmin.from('tenants')
        .select('tenant_type, is_active').eq('id', body.tenantId).maybeSingle();
      const validTargetType = target?.tenant_type === 'buero' || (action === 'createUser' && target?.tenant_type === 'fraktion');
      if (error || !validTargetType || !target?.is_active) {
        throw new HttpError(403, action === 'createUser' ? 'Benutzeranlage erfordert einen aktiven Mandanten' : 'Diese Aktion erfordert ein aktives Abgeordnetenbüro');
      }
      if (action === 'createUser') createUserTenantType = target.tenant_type;
    }
    console.log(`Action requested: ${action}`);

    switch (action) {
      case 'listAllUsers': {
        // Superadmin only
        if (!isPlatformAdmin) {
          throw new Error('Only superadmin can list all users');
        }

        await logAdminAction(supabaseAdmin, user.id, user.email, 'platform_admin.list_all_users');

        // Get all users from auth
        const allAuthUsers = [];
        for (let page = 1; ; page++) {
          const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage: 500 });
          if (error) throw error;
          allAuthUsers.push(...data.users);
          if (data.users.length < 500) break;
        }
        // Dynamische Tabellen-/Spaltennamen lassen keine Ableitung aus den
        // Supabase-Generics zu; die deklarierte Zeilenform ist hier die einzige
        // belastbare Typquelle.
        const asRows = <Row>(value: unknown): Row[] => (value ?? []) as Row[];
        const readAll = async <Row>(table: string, columns: string, activeOnly = false): Promise<Row[]> => {
          const rows: Row[] = [];
          for (let offset = 0; ; offset += 500) {
            let query = supabaseAdmin.from(table).select(columns).order('id').range(offset, offset + 499);
            if (activeOnly) query = query.eq('is_active', true);
            const { data, error } = await query;
            if (error) throw error;
            const pageRows = asRows<Row>(data);
            rows.push(...pageRows);
            if (pageRows.length < 500) break;
          }
          return rows;
        };
        type ProfileRow = {
          user_id: string;
          display_name: string | null;
          avatar_url: string | null;
        };
        type MembershipRow = {
          user_id: string;
          tenant_id: string;
          role: string;
          is_active: boolean;
          tenants: { id: string; name: string | null } | null;
        };
        const [profiles, memberships] = await Promise.all([
          readAll<ProfileRow>('profiles', 'user_id, display_name, avatar_url'),
          readAll<MembershipRow>('user_tenant_memberships', 'user_id, tenant_id, role, is_active, tenants:tenant_id (id, name)', true),
        ]);
        const profileMap = new Map(profiles.map(profile => [profile.user_id, profile]));
        const membershipMap = new Map<string, MembershipRow[]>();
        for (const membership of memberships) {
          const list = membershipMap.get(membership.user_id) ?? [];
          list.push(membership); membershipMap.set(membership.user_id, list);
        }

        // Build user list with tenant info
        const users = allAuthUsers.map(authUser => {
          const profile = profileMap.get(authUser.id);
          const userMemberships = membershipMap.get(authUser.id) ?? [];

          return {
            id: authUser.id,
            email: authUser.email,
            display_name: profile?.display_name || authUser.user_metadata?.display_name || 'Unbekannt',
            avatar_url: profile?.avatar_url,
            created_at: authUser.created_at,
            tenants: userMemberships.map(m => ({
              id: m.tenant_id,
              name: m.tenants?.name || 'Unbekannt',
              role: m.role
            }))
          };
        });

        console.log(`Found ${users.length} users`);
        return new Response(JSON.stringify({ success: true, users }), {
          headers: { 'Content-Type': 'application/json' }
        });
      }

      case 'createUser': {
        // Superadmin only
        if (!isPlatformAdmin) {
          throw new HttpError(403, 'Only superadmin can create users');
        }

        const { email, displayName, role, tenantId } = body;
        if (typeof email !== 'string' || !email.trim() || typeof displayName !== 'string' || !displayName.trim() || !tenantId) {
          throw new Error('Email, displayName, and tenantId are required');
        }

        const membershipRole = tenantUserRole(createUserTenantType, role);
        if (!membershipRole) throw new HttpError(400, 'Ungültige Rolle für den gewählten Mandantentyp');
        const password = generatePassword();

        // Create user in auth
        const { data: newUser, error: createError } = await supabaseAdmin.auth.admin.createUser({
          email,
          password,
          user_metadata: { display_name: displayName },
          email_confirm: true
        });

        if (createError) {
          console.error('Create user error:', createError);
          throw new Error(`Failed to create user: ${createError.message}`);
        }

        if (createUserTenantType === 'fraktion') {
          try {
            const { error: provisioningError } = await supabaseAdmin.rpc('provision_fraktion_user', {
              p_actor_id: user.id, p_user_id: newUser.user.id, p_tenant_id: tenantId,
              p_role: membershipRole, p_display_name: displayName.trim(),
            });
            if (provisioningError) throw provisioningError;
          } catch {
            const cleanup = await supabaseAdmin.auth.admin.deleteUser(newUser.user.id);
            if (cleanup.error) console.error('Fraktionskonto konnte nach Provisionierungsfehler nicht entfernt werden:', newUser.user.id);
            throw new HttpError(500, 'Fraktionskonto konnte nicht vollständig angelegt werden. Bitte erneut versuchen.');
          }
        } else {
          // Create profile with tenant_id (required by NOT NULL constraint)
          const { error: profileError } = await supabaseAdmin.from('profiles').insert({
            user_id: newUser.user.id,
            display_name: displayName,
            tenant_id: tenantId
          });
          if (profileError) console.error('Profile creation error:', profileError);

          // Create tenant membership
          const { error: membershipError } = await supabaseAdmin.from('user_tenant_memberships').insert({
            user_id: newUser.user.id,
            tenant_id: tenantId,
            role: membershipRole,
            is_active: true
          });
          if (membershipError) console.error('Membership creation error:', membershipError);

          // Assign role in user_roles table
          if (role && role !== 'none') {
            const { error: roleError } = await supabaseAdmin.from('user_roles').insert({
              user_id: newUser.user.id,
              role: role
            });
            if (roleError) console.error('Role assignment error:', roleError);
          }

          // Create user status
          const { error: statusError } = await supabaseAdmin.from('user_status').insert({
            user_id: newUser.user.id,
            status_type: 'online',
            notifications_enabled: true,
            tenant_id: tenantId
          });
          if (statusError) console.error('Status creation error:', statusError);

        }

        console.log('Tenant user created successfully');
        await logAdminAction(
          supabaseAdmin,
          user.id,
          user.email,
          'platform_admin.create_user',
          { target_user_id: newUser.user.id, target_email: email, role: membershipRole },
          tenantId,
        );

        return new Response(JSON.stringify({
          success: true,
          user: {
            id: newUser.user.id,
            email,
            display_name: displayName,
            password
          }
        }), {
          headers: { 'Content-Type': 'application/json' }
        });
      }

      case 'assignTenant': {
        // Superadmin only
        if (!isPlatformAdmin) {
          throw new Error('Only superadmin can assign tenants');
        }

        const { userId, tenantId, role } = body;
        if (!userId || !tenantId) {
          throw new Error('userId and tenantId are required');
        }

        if (role != null && !isOfficeRole(role)) {
          throw new HttpError(400, 'Ungültige Bürorolle');
        }
        console.log(`Assigning user ${userId} to tenant ${tenantId} with role ${role}`);

        // Check if membership exists
        const { data: existing } = await supabaseAdmin
          .from('user_tenant_memberships')
          .select('id')
          .eq('user_id', userId)
          .eq('tenant_id', tenantId)
          .single();

        if (existing) {
          // Update existing membership
          const { error } = await supabaseAdmin
            .from('user_tenant_memberships')
            .update({ role: role || 'mitarbeiter', is_active: true })
            .eq('id', existing.id);
          if (error) throw error;
        } else {
          // Create new membership
          const { error } = await supabaseAdmin.from('user_tenant_memberships').insert({
            user_id: userId,
            tenant_id: tenantId,
            role: role || 'mitarbeiter',
            is_active: true
          });
          if (error) throw error;
        }

        await logAdminAction(
          supabaseAdmin,
          user.id,
          user.email,
          'platform_admin.assign_tenant',
          { target_user_id: userId, role: role || 'mitarbeiter' },
          tenantId,
        );

        return new Response(JSON.stringify({ success: true }), {
          headers: { 'Content-Type': 'application/json' }
        });
      }

      case 'removeTenantMembership': {
        // Superadmin or Abgeordneter for own tenant
        const { userId, tenantId } = body;
        if (!userId || !tenantId) {
          throw new Error('userId and tenantId are required');
        }

        const canRemove = isPlatformAdmin ||
          (isAbgeordneter && callerMembership?.tenant_id === tenantId);

        if (!canRemove) {
          throw new Error('Insufficient permissions');
        }

        console.log(`Removing user ${userId} from tenant ${tenantId}`);

        const { error } = await supabaseAdmin
          .from('user_tenant_memberships')
          .update({ is_active: false })
          .eq('user_id', userId)
          .eq('tenant_id', tenantId);

        if (error) throw error;

        // Ausscheiden: Der Matrix-Zugang dieses Arbeitsbereichs wird am
        // Homeserver abgemeldet, damit ein kopierter Token nicht weiter gilt.
        const matrixRevocation = await revokeMatrixCredentials(supabaseAdmin, { userId, tenantId });

        await logAdminAction(
          supabaseAdmin,
          user.id,
          user.email,
          'platform_admin.remove_tenant_membership',
          { target_user_id: userId, matrix_revocation: matrixRevocation },
          tenantId,
        );

        return new Response(JSON.stringify({ success: true, matrixRevocation }), {
          headers: { 'Content-Type': 'application/json' }
        });
      }

      case 'deleteUser': {
        // Superadmin or Abgeordneter for users in their tenant
        const { userId, tenantId } = body;
        if (!userId) {
          throw new Error('userId is required');
        }

        // For Abgeordneter: caller must administer the tenant, and the target
        // must belong exclusively to it (an account spanning other tenants or a
        // platform admin can only be deleted by a platform admin).
        if (!isPlatformAdmin && isAbgeordneter) {
          if (!tenantId) throw new HttpError(400, 'tenantId is required');
          await assertTenantPermission(tenantId, 'abgeordneter');

          const { data: targetMemberships } = await supabaseAdmin
            .from('user_tenant_memberships')
            .select('tenant_id, is_active')
            .eq('user_id', userId);
          const memberships = (targetMemberships ?? []) as { tenant_id: string; is_active: boolean }[];
          const inTenant = memberships.some((m) => m.tenant_id === tenantId && m.is_active);
          const elsewhere = memberships.some((m) => m.tenant_id !== tenantId);
          const { data: targetIsSuperadmin } = await supabaseAdmin.rpc('is_superadmin', { _user_id: userId });

          if (!inTenant || elsewhere || targetIsSuperadmin === true) {
            throw new HttpError(403, 'Insufficient permissions - user not exclusively in target tenant');
          }
        } else if (!isPlatformAdmin) {
          throw new Error('Insufficient permissions');
        }

        // Prevent self-deletion
        if (userId === user.id) {
          throw new Error('Cannot delete yourself');
        }

        console.log(`Deleting user ${userId}`);

        // Vor dem Löschen: Die Matrix-Zeilen verschwänden per Cascade, der
        // Zugangstoken bliebe am Homeserver aber gültig. Deshalb alle Zugänge
        // des Kontos abmelden, erst danach den Benutzer löschen.
        const matrixRevocation = await revokeMatrixCredentials(supabaseAdmin, { userId, tenantId: null });

        // Delete user from auth (cascades to profiles, roles, etc.)
        const { error } = await supabaseAdmin.auth.admin.deleteUser(userId);
        if (error) {
          console.error('Delete user error:', error);
          throw new Error(`Failed to delete user: ${error.message}`);
        }

        await logAdminAction(
          supabaseAdmin,
          user.id,
          user.email,
          'platform_admin.delete_user',
          { target_user_id: userId, matrix_revocation: matrixRevocation },
          tenantId ?? callerMembership?.tenant_id ?? null,
        );

        return new Response(JSON.stringify({ success: true, matrixRevocation }), {
          headers: { 'Content-Type': 'application/json' }
        });
      }

      case 'setUserPassword': {
        if (!isPlatformAdmin) throw new HttpError(403, 'Insufficient permissions');
        const { userId, password } = body;
        if (!userId || typeof password !== 'string' || password.length < 8) {
          throw new HttpError(400, 'Passwort muss mindestens 8 Zeichen haben');
        }
        const { error } = await supabaseAdmin.auth.admin.updateUserById(userId, { password });
        if (error) throw new Error(`Passwort konnte nicht gesetzt werden: ${error.message}`);
        await logAdminAction(supabaseAdmin, user.id, user.email, 'platform_admin.set_user_password', { target_user_id: userId }, null);
        return new Response(JSON.stringify({ success: true }), { headers: { 'Content-Type': 'application/json' } });
      }

      case 'sendPasswordReset': {
        if (!isPlatformAdmin) throw new HttpError(403, 'Insufficient permissions');
        const { userId, redirectTo } = body;
        if (!userId) throw new HttpError(400, 'userId is required');
        const { data: target, error: targetError } = await supabaseAdmin.auth.admin.getUserById(userId);
        if (targetError || !target?.user?.email) throw new HttpError(404, 'Benutzer ohne E-Mail-Adresse');
        const { error } = await supabaseAdmin.auth.resetPasswordForEmail(target.user.email, {
          redirectTo: typeof redirectTo === 'string' ? redirectTo : undefined,
        });
        if (error) throw new Error(`E-Mail konnte nicht gesendet werden: ${error.message}`);
        await logAdminAction(supabaseAdmin, user.id, user.email, 'platform_admin.send_password_reset', { target_user_id: userId }, null);
        return new Response(JSON.stringify({ success: true }), { headers: { 'Content-Type': 'application/json' } });
      }

      case 'revokeLegacyMatrixCredentials': {
        // Nur Plattform-Admins: Der Altbestand stand für jedes Mitglied eines
        // Büros lesbar in profiles; die Offenlegung ist nicht ausschließbar.
        if (!isPlatformAdmin) {
          throw new HttpError(403, 'Insufficient permissions');
        }
        const dryRun = body.dryRun !== false;
        const report = await revokeLegacyMatrixCredentials(supabaseAdmin, { dryRun });
        await logAdminAction(
          supabaseAdmin,
          user.id,
          user.email,
          'platform_admin.revoke_legacy_matrix_credentials',
          { dry_run: dryRun, report },
          null,
        );
        return new Response(JSON.stringify({ success: true, dryRun, report }), {
          headers: { 'Content-Type': 'application/json' }
        });
      }

      case 'updateRole': {
        // Superadmin or Abgeordneter for own tenant
        const { userId, tenantId, role } = body;
        if (!userId || !tenantId || !role) {
          throw new Error('userId, tenantId, and role are required');
        }

        const canUpdate = isPlatformAdmin ||
          (isAbgeordneter && callerMembership?.tenant_id === tenantId);

        if (!canUpdate) {
          throw new Error('Insufficient permissions');
        }
        if (!isPlatformAdmin) await assertTenantPermission(tenantId, 'abgeordneter');

        if (!isOfficeRole(role)) {
          throw new HttpError(400, 'Invalid role');
        }

        // Target must be an active member of the tenant being administered.
        const { data: roleTargetMemberships } = await supabaseAdmin
          .from('user_tenant_memberships')
          .select('tenant_id, is_active')
          .eq('user_id', userId);
        const roleMemberships = (roleTargetMemberships ?? []) as { tenant_id: string; is_active: boolean }[];
        if (!roleMemberships.some((m) => m.tenant_id === tenantId && m.is_active)) {
          throw new HttpError(403, 'Insufficient permissions - user not in target tenant');
        }
        console.log(`Updating role for user ${userId} to ${role}`);

        // Update membership role
        const { error: membershipError } = await supabaseAdmin
          .from('user_tenant_memberships')
          .update({ role })
          .eq('user_id', userId)
          .eq('tenant_id', tenantId);

        if (membershipError) throw membershipError;

        await logAdminAction(
          supabaseAdmin,
          user.id,
          user.email,
          'platform_admin.update_role',
          { target_user_id: userId, role },
          tenantId,
        );

        return new Response(JSON.stringify({ success: true }), {
          headers: { 'Content-Type': 'application/json' }
        });
      }

      case 'provisionTenant': {
        if (!isPlatformAdmin) {
          throw new HttpError(403, 'Only superadmin can provision tenants');
        }

        const {
          name,
          tenantType = 'buero',
          description,
          settings,
          appName,
          appSubtitle,
          seedMode = tenantType === 'fraktion' ? 'empty' : 'standard',
          cloneFromTenantId,
          adminUser,
          requestId,
        } = body as {
          name?: string;
          tenantType?: string;
          description?: string | null;
          settings?: Record<string, unknown>;
          appName?: string;
          appSubtitle?: string;
          seedMode?: 'standard' | 'clone' | 'empty';
          cloneFromTenantId?: string;
          adminUser?: { email: string; displayName: string };
          requestId?: string;
        };

        if (!name || !name.trim()) {
          throw new HttpError(400, 'Tenant name is required');
        }
        if (tenantType !== 'buero' && tenantType !== 'fraktion') {
          throw new HttpError(400, 'Ungültiger Mandantentyp');
        }
        if (seedMode !== 'standard' && seedMode !== 'clone' && seedMode !== 'empty') {
          throw new HttpError(400, 'Ungültiger Modus für die Grundeinstellungen');
        }
        if (tenantType === 'fraktion') {
          if (seedMode !== 'empty' || adminUser || cloneFromTenantId) {
            throw new HttpError(400, 'Die Fraktion wird mit Grundeinstellungen und ohne Bürokonto angelegt');
          }
        }
        if (seedMode === 'clone') {
          if (!cloneFromTenantId) {
            throw new HttpError(400, 'cloneFromTenantId is required when seedMode = clone');
          }
          if (!requestId) await assertOfficeCloneTenants(supabaseAdmin, [cloneFromTenantId]);
        }

        const tenantValues = {
          name: name.trim(),
          description: description?.toString().trim() || null,
          settings: settings ?? {},
        };
        const factionSettings = tenantType === 'fraktion'
          ? buildStandardAppSettingValues({ appName, appSubtitle })
          : null;
        let receipt: { tenant_id: string; seed_counts: Partial<SeedReport>; replayed: boolean } | null = null;
        if (requestId) {
          if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(requestId)) {
            throw new HttpError(400, 'Ungültige Auftrags-ID');
          }
          const args = {
            p_request_id: requestId,
            p_actor_id: user.id,
            p_input: {
              ...tenantValues, tenant_type: tenantType, seedMode, cloneFromTenantId,
              appName, appSubtitle, adminUser, app_settings: factionSettings,
            },
          };
          const read = await supabaseAdmin.rpc('provision_tenant_request', args);
          if (read.error) throw new HttpError(read.error.code === '22023' ? 409 : 500, 'Der Provisionierungsauftrag konnte nicht wiederaufgenommen werden');
          receipt = read.data;
          if (!receipt) {
            if (seedMode === 'clone' && cloneFromTenantId) await assertOfficeCloneTenants(supabaseAdmin, [cloneFromTenantId]);
            const text = (value: unknown) => typeof value === 'string' ? value : undefined;
            const staged = factionSettings ? { batches: [], report: emptyReport() }
              : await collectOfficeSeed(supabaseAdmin, requestId, seedMode, cloneFromTenantId, {
                appName, appSubtitle, createdBy: user.id,
                senderInfo: {
                  name: text(settings?.constituency) || name.trim(),
                  party: text(settings?.party),
                  city: text(settings?.city),
                },
              });
            if (staged.report.errors.length) {
              throw new HttpError(500, 'Die Bürovorlage konnte nicht vollständig gelesen werden');
            }
            const write = await supabaseAdmin.rpc('provision_tenant_request', { ...args, p_batches: staged.batches });
            if (write.error?.code === '23505' && tenantType === 'fraktion') {
              throw new HttpError(409, 'In dieser Installation existiert bereits eine Fraktion');
            }
            if (write.error || !write.data) {
              console.error('Tenant provisioning transaction failed:', write.error?.code);
              throw new HttpError(write.error?.code === '22023' ? 409 : 500, 'Der Provisionierungsauftrag konnte nicht abgeschlossen werden');
            }
            receipt = write.data;
          }
        }

        const { data: tenantId, error: tenantError } = receipt ? { data: receipt.tenant_id, error: null } : factionSettings
          ? await supabaseAdmin.rpc('provision_fraktion_tenant', {
            p_name: tenantValues.name,
            p_description: tenantValues.description,
            p_settings: tenantValues.settings,
            p_app_settings: factionSettings,
          })
          : await supabaseAdmin.from('tenants')
            .insert({ ...tenantValues, tenant_type: tenantType, is_active: true })
            .select('id')
            .single()
            .then(({ data, error }) => ({ data: data?.id, error }));

        if (tenantError || !tenantId) {
          if (tenantType === 'fraktion' && tenantError?.code === '23505') {
            throw new HttpError(409, 'In dieser Installation existiert bereits eine Fraktion');
          }
          console.error('Provision tenant error:', tenantError);
          if (tenantType === 'fraktion') {
            throw new HttpError(500, 'Fraktion und Grundeinstellungen konnten nicht angelegt werden');
          }
          throw new Error(tenantError?.message ?? 'Failed to create tenant');
        }

        // 2) Seed default data
        let report: SeedReport;
        if (receipt) {
          report = { ...emptyReport(), ...receipt.seed_counts };
        } else if (seedMode === 'clone' && cloneFromTenantId) {
          // Insert the standard app_settings first so the cloned ones can override.
          await supabaseAdmin
            .from('app_settings')
            .insert(buildStandardAppSettings(tenantId, { appName, appSubtitle }));
          report = await cloneTenantData(supabaseAdmin, cloneFromTenantId, tenantId, { createdBy: user.id });

          // Der Wizard hat App-Name und Untertitel bereits gesetzt; die Vorlage
          // darf sie nicht wieder mit den Werten des Quellbüros überschreiben.
          if (appName || appSubtitle) {
            const { error: nameError } = await supabaseAdmin
              .from('app_settings')
              .update({ setting_value: appName || 'LandtagsOS' })
              .eq('tenant_id', tenantId)
              .eq('setting_key', 'app_name');
            if (!nameError && appSubtitle) {
              await supabaseAdmin
                .from('app_settings')
                .update({ setting_value: appSubtitle })
                .eq('tenant_id', tenantId)
                .eq('setting_key', 'app_subtitle');
            }
          }

          // Ebenso wenig darf die Absenderidentität des Quellbüros mitwandern.
          const cloneSettings = (settings ?? {}) as Record<string, unknown>;
          const cloneText = (value: unknown) => (typeof value === 'string' ? value : undefined);
          const { error: senderError } = await supabaseAdmin.from('sender_information').insert([
            buildDefaultSender(tenantId, {
              name: cloneText(cloneSettings.constituency) || name.trim(),
              party: cloneText(cloneSettings.party),
              city: cloneText(cloneSettings.city),
              createdBy: user.id,
            }),
          ]);
          if (senderError) {
            report.errors.push(`sender_information: ${senderError.message}`);
          } else {
            report.sender_information += 1;
          }
        } else if (seedMode === 'empty') {
          const settingsRows = factionSettings ?? buildStandardAppSettings(tenantId, { appName, appSubtitle });
          const { error: settingsError } = factionSettings
            ? { error: null }
            : await supabaseAdmin.from('app_settings').insert(settingsRows);
          report = {
            app_settings: settingsError ? 0 : settingsRows.length,
            case_file_types: 0,
            notification_types: 0,
            letter_occasions: 0,
            meeting_templates: 0,
            planning_templates: 0,
            letter_templates: 0,
            sender_information: 0,
            appointment_preparation_templates: 0,
            event_email_templates: 0,
            news_email_templates: 0,
            vacation_checklist_templates: 0,
            errors: settingsError ? ['App-Einstellungen konnten nicht angelegt werden'] : [],
          };
        } else {
          const officeSettings = (settings ?? {}) as Record<string, unknown>;
          const asText = (value: unknown) => (typeof value === "string" ? value : undefined);
          report = await seedStandardData(supabaseAdmin as unknown as Parameters<typeof seedStandardData>[0], tenantId, {
            appName,
            appSubtitle,
            createdBy: user.id,
            senderInfo: {
              name: asText(officeSettings.constituency) || name.trim(),
              party: asText(officeSettings.party),
              city: asText(officeSettings.city),
            },
          });
        }

        // 3) Zusätzlich angelegte Standarddaten aus der Datenbank zählen, damit der
        //    Erfolgsdialog den echten Ist-Stand zeigt (Trigger: Themen-Wolke,
        //    Modul-Steuerung, weitere Notification-Typen).
        (report as { generated?: unknown }).generated = await countSeededDefaults(
          supabaseAdmin,
          tenantId,
        );

        // 4) Optional admin user
        let adminPassword: string | undefined;
        let adminEmail: string | undefined;
        if (receipt?.replayed && adminUser?.email) {
          report.errors.push('Das Büro wurde bereits angelegt. Prüfen Sie die Administrator-Zuweisung und nutzen Sie bei Bedarf die Benutzerverwaltung.');
        } else if (adminUser?.email && adminUser?.displayName) {
          adminPassword = generatePassword();
          adminEmail = adminUser.email;

          const { data: createdUser, error: createError } = await supabaseAdmin.auth.admin.createUser({
            email: adminUser.email,
            password: adminPassword,
            user_metadata: { display_name: adminUser.displayName },
            email_confirm: true,
          });

          if (createError || !createdUser?.user) {
            console.error('Admin user creation failed:', createError);
            // The office itself exists; keep the handover usable and report the gap.
            adminPassword = undefined;
            report.errors.push(
              `admin user: ${createError?.message || 'Benutzer konnte nicht angelegt werden'}`,
            );
          } else {
            const newUserId = createdUser.user.id;
            await supabaseAdmin.from('profiles').insert({
              user_id: newUserId,
              display_name: adminUser.displayName,
              tenant_id: tenantId,
            });
            await supabaseAdmin.from('user_tenant_memberships').insert({
              user_id: newUserId,
              tenant_id: tenantId,
              role: 'abgeordneter',
              is_active: true,
            });
            await supabaseAdmin.from('user_roles').insert({
              user_id: newUserId,
              role: 'abgeordneter',
            });
            await supabaseAdmin.from('user_status').insert({
              user_id: newUserId,
              status_type: 'online',
              notifications_enabled: true,
              tenant_id: tenantId,
            });
          }
        }

        if (!receipt?.replayed) await logAdminAction(
          supabaseAdmin,
          user.id,
          user.email,
          'platform_admin.provision_tenant',
          { tenant_id: tenantId, tenant_type: tenantType, seed_mode: seedMode, has_admin: Boolean(adminUser) },
          tenantId,
        );

        return new Response(JSON.stringify({
          success: true,
          tenantId,
          tenantType,
          report,
          adminPassword,
          adminEmail,
        }), {
          headers: { 'Content-Type': 'application/json' },
        });
      }

      case 'cloneTenantData': {
        if (!isPlatformAdmin) {
          throw new HttpError(403, 'Only superadmin can clone tenant data');
        }
        const { sourceTenantId, targetTenantId } = body;
        if (!sourceTenantId || !targetTenantId) {
          throw new HttpError(400, 'sourceTenantId and targetTenantId are required');
        }
        if (sourceTenantId === targetTenantId) {
          throw new HttpError(400, 'source and target must differ');
        }
        await assertOfficeCloneTenants(supabaseAdmin, [sourceTenantId, targetTenantId]);

        const report = await cloneTenantData(supabaseAdmin, sourceTenantId, targetTenantId, {
          createdBy: user.id,
        });

        await logAdminAction(
          supabaseAdmin,
          user.id,
          user.email,
          'platform_admin.clone_tenant_data',
          { source: sourceTenantId, target: targetTenantId },
          targetTenantId,
        );

        return new Response(JSON.stringify({ success: true, report }), {
          headers: { 'Content-Type': 'application/json' },
        });
      }

      case 'getTenantHealth': {
        if (!isPlatformAdmin) {
          throw new HttpError(403, 'Only superadmin can read tenant health');
        }
        const { tenantId } = body;
        if (!tenantId) {
          throw new HttpError(400, 'tenantId is required');
        }
        const health = await getTenantHealth(supabaseAdmin, tenantId);
        return new Response(JSON.stringify({ success: true, health }), {
          headers: { 'Content-Type': 'application/json' },
        });
      }

      default:
        throw new Error(`Unknown action: ${action}`);
    }

  } catch (error) {
    console.error('Error in manage-tenant-user:', error);
    const status = error instanceof HttpError ? error.status : 400;
    // Only expose message for known HttpError (controlled), otherwise generic
    const safeMessage = error instanceof HttpError
      ? error.message
      : 'Internal server error';
    return new Response(JSON.stringify({
      success: false,
      error: safeMessage,
    }), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}));
