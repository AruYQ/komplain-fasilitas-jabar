import fs from 'node:fs/promises';
import path from 'node:path';
import { NextResponse } from 'next/server';
import { getMediaVisibility, RepositoryError } from '@/features/reports/repository';
import { getServerSession } from '@/lib/auth-session';
import { isModeratorRole } from '@/lib/dummy-personas-utils';
import { detectImageFormatByMagicBytes } from '@/lib/media/exif-sanitizer';
import { assertSafeMediaSegment } from '@/lib/security/input-sanitizer';
import { getLocalDataDir } from '@/lib/storage-dir';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { getSupabaseWriteContext } from '@/lib/supabase/bridge';
import { isSupabaseConfigured } from '@/lib/supabase/config';

export const runtime = 'nodejs';

export async function GET(_request: Request, context: { params: Promise<{ path: string[] }> }) {
  const { path: segments } = await context.params;
  if (!segments || segments.length !== 2) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  const [userDir, fileName] = segments;
  if (
    !userDir ||
    !fileName ||
    !assertSafeMediaSegment(userDir, false) ||
    !assertSafeMediaSegment(fileName, true)
  ) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const mediaPath = `/api/media/${userDir}/${fileName}`;
  const session = await getServerSession();
  let visibility;
  try {
    visibility = await getMediaVisibility(
      mediaPath,
      session ? { userId: session.userId, isModerator: isModeratorRole(session.role) } : null,
    );
  } catch (error) {
    if (error instanceof RepositoryError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }
  // Hidden/unknown media is indistinguishable from missing media.
  if (!visibility.allowed) {
    return NextResponse.json(
      { error: 'Not found' },
      { status: 404, headers: { 'Cache-Control': 'private, no-store' } },
    );
  }

  const uploadsRoot = path.join(getLocalDataDir(), 'uploads');
  const resolved = path.resolve(uploadsRoot, userDir, fileName);
  if (!resolved.startsWith(uploadsRoot + path.sep)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  try {
    let file: Buffer | null = null;
    try {
      file = await fs.readFile(resolved);
    } catch {
      if (isSupabaseConfigured()) {
        const writeCtx = getSupabaseWriteContext();
        if (writeCtx) {
          const { data } = await writeCtx.client.rpc('kfj_get_media', {
            p_secret: writeCtx.secret,
            p_id: `${userDir}/${fileName}`,
          });
          if (data?.data_base64) {
            file = Buffer.from(String(data.data_base64), 'base64');
          }
        }
      }
    }
    if (!file) {
      // Legacy uploads live only as objects in the private `report-photos`
      // bucket. Visibility was already checked above; fetch the object
      // server-side with the admin client so the bucket can stay private.
      // Without an admin client (no service-role key) we serve nothing
      // rather than leaking a direct storage URL.
      const adminClient = createSupabaseAdminClient();
      if (adminClient) {
        const { data: blob, error: downloadError } = await adminClient.storage
          .from('report-photos')
          .download(`${userDir}/${fileName}`);
        if (!downloadError && blob) {
          file = Buffer.from(await blob.arrayBuffer());
        }
      }
    }

    if (!file) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }
    if (detectImageFormatByMagicBytes(file) !== 'webp') {
      return NextResponse.json({ error: 'Invalid media asset' }, { status: 415 });
    }
    // Only seed/example media may be cached immutably. User media can be
    // hidden by moderation at any time, so it revalidates quickly; private
    // (owner/moderator-only) media is never shared-cached.
    const cacheControl = visibility.isSeed
      ? 'public, max-age=31536000, immutable'
      : visibility.isPublic
        ? 'public, max-age=300, stale-while-revalidate=60'
        : 'private, no-store';
    return new NextResponse(new Uint8Array(file), {
      status: 200,
      headers: {
        'Content-Type': 'image/webp',
        'Content-Disposition': 'inline',
        'X-Content-Type-Options': 'nosniff',
        'Cross-Origin-Resource-Policy': 'same-origin',
        'Cache-Control': cacheControl,
      },
    });
  } catch {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }
}
