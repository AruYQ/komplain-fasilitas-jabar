import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { UserProfileView } from '@/features/profile/UserProfileView';
import { getPublicUserProfile } from '@/features/reports/repository';
import { getServerSession } from '@/lib/auth-session';

export const dynamic = 'force-dynamic';

function safeDecodeUsername(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ username: string }>;
}): Promise<Metadata> {
  const { username } = await params;
  const decoded = safeDecodeUsername(username);
  const profile = await getPublicUserProfile(decoded, null);
  if (!profile) {
    return { title: 'Profil Tidak Ditemukan — Komplain Jabar' };
  }

  const title = `u/${profile.username} (${profile.displayName}) — Komplain Jabar`;
  const description = `Profil publik u/${profile.username} di Komplain Jabar: ${profile.stats.totalReports} laporan, ${profile.stats.totalVotesReceived} dukungan, dan ${profile.stats.totalComments} komentar.`;
  return {
    title,
    description,
    openGraph: { title, description, type: 'profile' },
    twitter: { card: 'summary', title, description },
  };
}

export default async function UserProfilePage({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  const { username } = await params;
  const decoded = safeDecodeUsername(username);
  const session = await getServerSession();
  const profile = await getPublicUserProfile(decoded, session?.userId ?? null);

  if (!profile) {
    notFound();
  }

  return <UserProfileView profile={profile} />;
}
