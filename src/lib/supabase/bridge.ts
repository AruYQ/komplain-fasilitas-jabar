import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { createSupabaseAdminClient } from './admin';
import { getSupabaseBridgeSecret, getSupabasePublicConfig } from './config';

export interface SupabaseBridgeContext {
  client: SupabaseClient;
  secret: string;
}

let cachedAnonServerClient: SupabaseClient | null = null;

/**
 * Returns a stateless server-side Supabase client (preferring `service_role` if set,
 * otherwise `anon` + SHA-256 verified `SUPABASE_BRIDGE_SECRET` for `SECURITY DEFINER` RPCs).
 */
export function getSupabaseReadClient(): SupabaseClient | null {
  const admin = createSupabaseAdminClient();
  if (admin) return admin;

  const config = getSupabasePublicConfig();
  if (!config) return null;

  if (!cachedAnonServerClient) {
    cachedAnonServerClient = createClient(config.url, config.anonKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
  }
  return cachedAnonServerClient;
}

export function getSupabaseWriteContext(): SupabaseBridgeContext | null {
  const client = getSupabaseReadClient();
  if (!client) return null;
  const secret = getSupabaseBridgeSecret() ?? '';
  if (!createSupabaseAdminClient() && secret.length < 32) {
    return null;
  }
  return { client, secret };
}
