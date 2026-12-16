import { cookies } from 'next/headers';
import { DUMMY_AUTH_COOKIE_NAME, findDummyPersonaById } from './dummy-personas-utils';
import { isSupabaseConfigured } from './supabase/config';
import { createSupabaseServerClient } from './supabase/server';
import type { UserRole } from './supabase/types';

export interface ActiveSession {
  userId: string;
  username: string;
  displayName: string;
  role: UserRole;
  mode: 'supabase' | 'dummy';
}

/**
 * Resolves the current session on the server.
 * When Supabase is configured, verifies the real Supabase Auth JWT and reads `profiles.role`.
 * When Supabase is not configured yet, reads the temporary dummy-auth cookie set by the UI switcher.
 */
export async function getServerSession(): Promise<ActiveSession | null> {
  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return null;

    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();
    if (error || !user) return null;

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

  const cookieStore = await cookies();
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
