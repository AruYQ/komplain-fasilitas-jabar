import { cookies } from 'next/headers';
import { DUMMY_AUTH_COOKIE_NAME, findDummyPersonaById } from './dummy-personas-utils';
import { AUTH_SESSION_COOKIE_NAME, verifySessionToken } from './security/auth-crypto';
import { isSupabaseConfigured } from './supabase/config';
import { createSupabaseServerClient } from './supabase/server';
import type { UserRole } from './supabase/types';

export interface ActiveSession {
  userId: string;
  username: string;
  displayName: string;
  role: UserRole;
  mode: 'supabase' | 'website' | 'google' | 'dummy';
}

/**
 * Resolves the current session on the server.
 * 1. Supabase Auth JWT + `profiles.role` (when Supabase is configured)
 * 2. Signed `HttpOnly` HMAC-SHA256 `kfj-auth-session` cookie (website email/password/OTP or Google sandbox)
 * 3. Optional demo switcher cookie (`kfj-dummy-user-id`) for quick previewing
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
          .select('username, display_name, role')
          .eq('id', user.id)
          .maybeSingle();

        return {
          userId: user.id,
          username: profile?.username ?? user.email ?? 'warga',
          displayName: profile?.display_name ?? 'Warga Jabar',
          role: (profile?.role as UserRole | undefined) ?? 'user',
          mode: 'supabase',
        };
      }
    }
  }

  const cookieStore = await cookies();
  const signedToken = cookieStore.get(AUTH_SESSION_COOKIE_NAME)?.value;
  const verified = await verifySessionToken(signedToken);
  if (verified) {
    return {
      userId: verified.userId,
      username: verified.username,
      displayName: verified.displayName,
      role: verified.role,
      mode: verified.provider,
    };
  }

  const dummyId = cookieStore.get(DUMMY_AUTH_COOKIE_NAME)?.value;
  const persona = findDummyPersonaById(dummyId);
  if (!persona) return null;

  return {
    userId: persona.id,
    username: persona.username,
    displayName: persona.displayName,
    role: persona.role,
    mode: 'dummy',
  };
}
