import { cookies } from 'next/headers';
import { getWebsiteUserById, getWebsiteUserPasswordFingerprint } from './auth-users-store';
import { resolveRegionDisplayName } from './format';
import { DUMMY_AUTH_COOKIE_NAME, findDummyPersonaById } from './dummy-personas-utils';
import { isAdminBootstrapEmail } from './security/admin-bootstrap';
import { sanitizeDisplayName, sanitizeUsernameInput } from './security/payload-validation';
import { logSafeError } from './security/safe-errors';
import { AUTH_SESSION_COOKIE_NAME, verifySessionToken } from './security/auth-crypto';
import { getSupabaseWriteContext } from './supabase/bridge';
import { isSupabaseConfigured } from './supabase/config';
import { createSupabaseServerClient } from './supabase/server';
import type { UserRole } from './supabase/types';

export interface ActiveSession {
  userId: string;
  username: string;
  displayName: string;
  role: UserRole;
  mode: 'supabase' | 'website' | 'google' | 'dummy';
  avatarUrl?: string | null;
  bannerUrl?: string | null;
  regionHint?: string;
}

export function isDemoAuthDisabled(): boolean {
  if (
    process.env.DISABLE_DEMO_AUTH === 'true' ||
    process.env.NEXT_PUBLIC_DISABLE_DEMO_PERSONAS === 'true'
  ) {
    return true;
  }
  // Demo personas include a moderator and an admin, and anyone can set the
  // cookie by hand. Production is opt-in only; local development keeps the
  // switcher for testing.
  if (process.env.NODE_ENV === 'production') {
    return process.env.ENABLE_DEMO_AUTH !== 'true';
  }
  return false;
}

/**
 * Resolves and verifies the current session on the server for EVERY page & API call.
 * 1. Supabase Auth JWT + live `profiles` (when Supabase is configured)
 * 2. HMAC-SHA256 `kfj-auth-session` cookie + live role/profile lookup from user store
 * 3. Optional demo switcher cookie (`kfj-dummy-user-id`) unless disabled via env
 */
export async function getServerSession(): Promise<ActiveSession | null> {
  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServerClient();
    if (supabase) {
      const {
        data: { user },
        error,
      } = await supabase.auth.getUser();
      if (!error && user) {
        const { data: profile } = await supabase
          .from('profiles')
          .select('username, display_name, role, avatar_url, banner_url, region_hint, region_slug')
          .eq('id', user.id)
          .maybeSingle();

        let role = (profile?.role as UserRole | undefined) ?? 'user';
        if (role !== 'admin' && isAdminBootstrapEmail(user.email)) {
          const ctx = getSupabaseWriteContext();
          if (ctx) {
            const { error: roleError } = await ctx.client.rpc('kfj_admin_set_profile_role', {
              p_secret: ctx.secret,
              p_actor_id: user.id,
              p_user_id: user.id,
              p_role: 'admin',
            });
            if (roleError) logSafeError('auth-session:set-role', roleError, 500);
          }
          role = 'admin';
        }

        return {
          userId: user.id,
          // Never surface the raw email as the public username.
          username:
            sanitizeUsernameInput(profile?.username ?? '') ||
            sanitizeUsernameInput((user.email ?? '').split('@')[0] ?? '').replace(
              /[^a-z0-9._-]/g,
              '',
            ) ||
            'warga',
          displayName: sanitizeDisplayName(profile?.display_name ?? '') || 'Warga Jabar',
          role,
          mode: 'supabase',
          avatarUrl: (profile?.avatar_url as string | null | undefined) ?? null,
          bannerUrl: (profile?.banner_url as string | null | undefined) ?? null,
          regionHint: resolveRegionDisplayName(
            profile?.region_hint as string | null | undefined,
            profile?.region_slug as string | null | undefined,
          ),
        };
      }
    }
  }

  const cookieStore = await cookies();
  const signedToken = cookieStore.get(AUTH_SESSION_COOKIE_NAME)?.value;
  const verified = await verifySessionToken(signedToken);
  if (verified) {
    // Re-check live user store so role promotions, profile updates & locks take effect immediately
    const liveUser = await getWebsiteUserById(verified.userId);
    if (!liveUser) {
      return null;
    }
    // Password-reset invalidation: tokens carry the password fingerprint
    // from issuance; after a reset it no longer matches the live account.
    const liveFingerprint = await getWebsiteUserPasswordFingerprint(verified.userId);
    if (!verified.pwv || liveFingerprint === null || verified.pwv !== liveFingerprint) {
      return null;
    }
    return {
      userId: liveUser.id,
      username: sanitizeUsernameInput(liveUser.username) || liveUser.username,
      displayName: sanitizeDisplayName(liveUser.displayName) || 'Warga Jabar',
      role: liveUser.role,
      mode: verified.provider,
      avatarUrl: liveUser.avatarUrl ?? null,
      bannerUrl: liveUser.bannerUrl ?? null,
      regionHint: liveUser.regionHint,
    };
  }

  if (isDemoAuthDisabled()) {
    return null;
  }

  const dummyId = cookieStore.get(DUMMY_AUTH_COOKIE_NAME)?.value;
  const persona = findDummyPersonaById(dummyId);
  if (!persona) return null;

  return {
    userId: persona.id,
    username: persona.username,
    displayName: sanitizeDisplayName(persona.displayName) || persona.displayName,
    role: persona.role,
    mode: 'dummy',
    avatarUrl: null,
    bannerUrl: null,
    regionHint: persona.regionHint,
  };
}
