export interface SupabasePublicConfig {
  url: string;
  anonKey: string;
}

export function getSupabasePublicConfig(): SupabasePublicConfig | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

  if (!url || !anonKey) {
    return null;
  }

  try {
    const parsed = new URL(url);
    const isLocal = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
    if (parsed.protocol !== 'https:' && !(isLocal && parsed.protocol === 'http:')) {
      return null;
    }
  } catch {
    return null;
  }

  return { url, anonKey };
}

export function isSupabaseConfigured(): boolean {
  return getSupabasePublicConfig() !== null;
}

export function getSupabaseServiceRoleKey(): string | null {
  if (typeof window !== 'undefined') {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY tidak boleh diakses di browser.');
  }
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  return key || null;
}

export function getSupabaseBridgeSecret(): string | null {
  if (typeof window !== 'undefined') {
    throw new Error('SUPABASE_BRIDGE_SECRET tidak boleh diakses di browser.');
  }
  const key = process.env.SUPABASE_BRIDGE_SECRET?.trim();
  return key || null;
}

export function hasSupabaseServerWriteAccess(): boolean {
  return (
    isSupabaseConfigured() &&
    (getSupabaseServiceRoleKey() !== null || getSupabaseBridgeSecret() !== null)
  );
}
