import { NextResponse } from 'next/server';
import { RepositoryError, toggleVote } from '@/features/reports/repository';
import { getServerSession } from '@/lib/auth-session';

export const runtime = 'nodejs';

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json(
      { error: 'Masuk terlebih dahulu untuk menguatkan laporan.' },
      { status: 401 },
    );
  }

  const { id } = await context.params;
  try {
    const result = await toggleVote(id, session.userId);
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof RepositoryError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json({ error: 'Gagal memproses dukungan.' }, { status: 500 });
  }
}
