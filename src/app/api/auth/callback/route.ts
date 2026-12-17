import { NextResponse } from 'next/server';
import { isAdminBootstrapEmail } from '@/lib/security/admin-bootstrap';
import { sanitizeDisplayName, sanitizeUsernameInput } from '@/lib/security/payload-validation';
import { logSafeError } from '@/lib/security/safe-errors';
import { getSupabaseWriteContext } from '@/lib/supabase/bridge';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const rawCode = searchParams.get('code');
  // Only a bounded opaque code is accepted; no caller-controlled redirect
  // target is honoured anywhere in this handler.
  const code = rawCode && rawCode.length <= 512 ? rawCode : null;

  try {
    if (code) {
      const supabase = await createSupabaseServerClient();
      if (supabase) {
        const { data, error } = await supabase.auth.exchangeCodeForSession(code);
        if (error) logSafeError('auth/callback:exchange', error, 400);
        if (!error && data.user) {
          const ctx = getSupabaseWriteContext();
          if (ctx) {
            const { data: existingProfile } = await ctx.client
              .from('profiles')
              .select('id, role')
              .eq('id', data.user.id)
              .maybeSingle();

            const initialRole = isAdminBootstrapEmail(data.user.email) ? 'admin' : 'user';

            if (!existingProfile) {
              const email = data.user.email ?? '';
              const rawMetaName =
                (typeof data.user.user_metadata?.full_name === 'string'
                  ? data.user.user_metadata.full_name
                  : undefined) ||
                (typeof data.user.user_metadata?.name === 'string'
                  ? data.user.user_metadata.name
                  : undefined) ||
                email.split('@')[0] ||
                'Warga Jabar';
              const metaName = sanitizeDisplayName(rawMetaName, 80) || 'Warga Jabar';
              const cleanBase =
                sanitizeUsernameInput(email.split('@')[0] ?? '')
                  .replace(/[^a-z0-9._-]/g, '')
                  .slice(0, 18) || 'warga';
              const username = `${cleanBase}.${data.user.id.slice(0, 4)}`;
              const parts = metaName.split(/\s+/).filter(Boolean);
              const initials = (
                parts.length >= 2
                  ? `${[...(parts[0] ?? '')][0] ?? ''}${[...(parts[1] ?? '')][0] ?? ''}`
                  : [...metaName].slice(0, 2).join('')
              ).toUpperCase();

              const { error: ensureError } = await ctx.client.rpc('kfj_ensure_profile', {
                p_secret: ctx.secret,
                p_id: data.user.id,
                p_username: username,
                p_display_name: metaName,
                p_role: initialRole,
                p_region_hint: null,
                p_initials: initials,
                p_provider: 'google',
              });
              if (ensureError) logSafeError('auth/callback:ensure-profile', ensureError, 500);
            }

            if (initialRole === 'admin' && existingProfile?.role !== 'admin') {
              const { error: roleError } = await ctx.client.rpc('kfj_admin_set_profile_role', {
                p_secret: ctx.secret,
                p_actor_id: data.user.id,
                p_user_id: data.user.id,
                p_role: 'admin',
              });
              if (roleError) logSafeError('auth/callback:set-role', roleError, 500);
            }
          }
        }
      }
    }
  } catch (error) {
    logSafeError('auth/callback', error, 500);
  }

  const response = NextResponse.redirect(new URL('/', origin));
  response.headers.set('Cache-Control', 'no-store');
  return response;
}
