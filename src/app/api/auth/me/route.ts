import { NextResponse } from 'next/server';
import { getServerSession } from '@/lib/auth-session';
import { getWebsiteUserById } from '@/lib/auth-users-store';

export const runtime = 'nodejs';

function buildInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]?.charAt(0) ?? ''}${parts[1]?.charAt(0) ?? ''}`.toUpperCase();
  }
  return (parts[0] ?? 'WJ').slice(0, 2).toUpperCase();
}

export async function GET() {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ user: null });
  }

  if (session.mode === 'website' || session.mode === 'google') {
    const profile = await getWebsiteUserById(session.userId);
    if (profile) {
      return NextResponse.json({ user: profile });
    }
  }

  return NextResponse.json({
    user: {
      id: session.userId,
      username: session.username,
      displayName: session.displayName,
      initials: buildInitials(session.displayName),
      avatarUrl: session.avatarUrl ?? null,
      bannerUrl: session.bannerUrl ?? null,
      role: session.role,
      regionHint: session.regionHint ?? 'Jawa Barat',
      provider: session.mode,
    },
  });
}
