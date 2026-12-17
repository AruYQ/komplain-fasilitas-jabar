import { redirect } from 'next/navigation';
import { NotificationBell } from '@/components/nav/NotificationBell';
import { getServerSession } from '@/lib/auth-session';

export default async function NotificationsPage() {
  if (!(await getServerSession())) redirect('/masuk');

  return <NotificationBell fullPage />;
}
