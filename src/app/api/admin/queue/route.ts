import { NextResponse } from 'next/server';
import { RepositoryError, listModerationData } from '@/features/reports/repository';
import { getServerSession } from '@/lib/auth-session';

export const runtime = 'nodejs';

export async function GET() {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: 'Autentikasi diperlukan.' }, { status: 401 });
  }

  try {
    const data = await listModerationData(session);
    return NextResponse.json(data);
  } catch (error) {
    if (error instanceof RepositoryError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json({ error: 'Gagal memuat antrean moderasi.' }, { status: 500 });
  }
}
