import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getSupabasePublicConfig, getSupabaseServiceRoleKey } from './config';

export function createSupabaseAdminClient(): SupabaseClient | null {
  if (typeof window !== 'undefined') {
    throw new Error('createSupabaseAdminClient hanya boleh dipanggil di server.');
  }

  const config = getSupabasePublicConfig();
  const serviceKey = getSupabaseServiceRoleKey();

  if (!config || !serviceKey) {
    return null;
  }

  return createClient(config.url, serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}
