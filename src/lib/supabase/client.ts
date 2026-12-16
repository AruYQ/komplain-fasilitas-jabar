import { createBrowserClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabasePublicConfig } from './config';

let cachedBrowserClient: SupabaseClient | null = null;

export function createSupabaseBrowserClient(): SupabaseClient | null {
  const config = getSupabasePublicConfig();
  if (!config) return null;

  if (!cachedBrowserClient) {
    cachedBrowserClient = createBrowserClient(config.url, config.anonKey);
  }
  return cachedBrowserClient;
}
