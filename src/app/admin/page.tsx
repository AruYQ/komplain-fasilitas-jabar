import { ModerationPanel } from '@/features/moderation/ModerationPanel';
import { listModerationData } from '@/features/reports/repository';
import { getServerSession } from '@/lib/auth-session';
import { isModeratorRole } from '@/lib/dummy-personas-utils';

export const dynamic = 'force-dynamic';

export default async function AdminModerationPage() {
  const session = await getServerSession();
  const authorized = Boolean(session && isModeratorRole(session.role));

  if (!authorized || !session) {
    return (
      <ModerationPanel
        authorized={false}
        initialReports={[]}
        initialHidden={[]}
        initialFlags={[]}
      />
    );
  }

  const data = await listModerationData(session);
  return (
    <ModerationPanel
      authorized
      initialReports={data.reports}
      initialHidden={data.hiddenReports}
      initialFlags={data.flags}
    />
  );
}
