import { queryFeedReports } from '@/features/reports/repository';
import { AccountSettingsView } from '@/features/settings/AccountSettingsView';
import { getServerSession } from '@/lib/auth-session';

export const dynamic = 'force-dynamic';

export default async function PengaturanPage() {
  const session = await getServerSession();
  const myReports = session
    ? (
        await queryFeedReports({
          authorId: session.userId,
          includeSeed: true,
          viewerUserId: session.userId,
          sort: 'terbaru',
          limit: 20,
        })
      ).items
    : [];

  return <AccountSettingsView initialMyReports={myReports} />;
}
