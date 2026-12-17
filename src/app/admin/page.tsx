import { ModerationPanel } from '@/features/moderation/ModerationPanel';
import { listModerationData } from '@/features/reports/repository';
import { getServerSession } from '@/lib/auth-session';
import { listWebsiteUsersForAdmin } from '@/lib/auth-users-store';
import { isModeratorRole } from '@/lib/dummy-personas-utils';
import { isAdminRole } from '@/lib/security/rbac';

export const dynamic = 'force-dynamic';

export default async function AdminModerationPage() {
  const session = await getServerSession();
  const authorized = Boolean(session && isModeratorRole(session.role));
  const viewerRole = session?.role ?? 'user';
  const viewerUserId = session?.userId ?? '';

  if (!authorized || !session) {
    return (
      <ModerationPanel
        authorized={false}
        viewerRole={viewerRole}
        viewerUserId={viewerUserId}
        initialReports={[]}
        initialHidden={[]}
        initialFlags={[]}
        initialUsers={[]}
      />
    );
  }

  const isAdmin = isAdminRole(session.role);
  const [data, initialUsers] = await Promise.all([
    listModerationData(session),
    isAdmin ? listWebsiteUsersForAdmin() : Promise.resolve([]),
  ]);

  return (
    <ModerationPanel
      authorized
      viewerRole={viewerRole}
      viewerUserId={viewerUserId}
      initialReports={data.reports}
      initialHidden={data.hiddenReports}
      initialFlags={data.flags}
      initialUsers={initialUsers}
    />
  );
}
