import { NextResponse } from 'next/server';
import { isAdminBootstrapEmail } from '@/lib/security/admin-bootstrap';
import { getSupabaseWriteContext } from '@/lib/supabase/bridge';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');

  if (code) {
    const supabase = await createSupabaseServerClient();
    if (supabase) {
      const { data, error } = await supabase.auth.exchangeCodeForSession(code);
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
            const metaName =
              (data.user.user_metadata?.full_name as string | undefined) ||
              (data.user.user_metadata?.name as string | undefined) ||
              email.split('@')[0] ||
              'Warga Jabar';
            const cleanBase =
              email
                .split('@')[0]
                ?.toLowerCase()
                .replace(/[^a-z0-9._-]/g, '')
                .slice(0, 18) || 'warga';
            const username = `${cleanBase}.${data.user.id.slice(0, 4)}`;
            const parts = metaName.trim().split(/\s+/).filter(Boolean);
            const initials =
              parts.length >= 2
                ? `${parts[0]?.charAt(0) ?? ''}${parts[1]?.charAt(0) ?? ''}`.toUpperCase()
                : metaName.slice(0, 2).toUpperCase();

            await ctx.client.rpc('kfj_ensure_profile', {
              p_secret: ctx.secret,
              p_id: data.user.id,
              p_username: username,
              p_display_name: metaName.slice(0, 80),
              p_role: initialRole,
              p_region_hint: 'Jawa Barat',
              p_initials: initials,
              p_provider: 'google',
            });
          }

          if (initialRole === 'admin' && existingProfile?.role !== 'admin') {
            await ctx.client.rpc('kfj_admin_set_profile_role', {
              p_secret: ctx.secret,
              p_user_id: data.user.id,
              p_role: 'admin',
            });
          }
        }
      }
    }
  }

  return NextResponse.redirect(new URL('/', origin));
}
