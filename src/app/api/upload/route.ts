import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { getServerSession } from '@/lib/auth-session';
import { isModeratorRole } from '@/lib/dummy-personas-utils';
import { PhotoValidationError, sanitizeReportPhoto } from '@/lib/media/exif-sanitizer';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import type { PhotoKind } from '@/lib/supabase/types';

export const runtime = 'nodejs';

const VALID_KINDS = new Set<PhotoKind>(['awal', 'susulan', 'bukti_selesai']);

export async function POST(request: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json(
      { error: 'Silakan masuk terlebih dahulu sebelum mengunggah foto.' },
      { status: 401 },
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: 'Permintaan unggah foto tidak valid (harus multipart/form-data).' },
      { status: 400 },
    );
  }

  const rawKind = (formData.get('kind') as string | null) ?? 'awal';
  if (!VALID_KINDS.has(rawKind as PhotoKind)) {
    return NextResponse.json({ error: 'Jenis foto tidak dikenali.' }, { status: 400 });
  }
  const kind = rawKind as PhotoKind;

  if (kind === 'bukti_selesai' && !isModeratorRole(session.role)) {
    return NextResponse.json(
      { error: 'Hanya moderator atau admin yang dapat mengunggah foto bukti selesai.' },
      { status: 403 },
    );
  }

  const file = formData.get('file');
  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'Berkas foto wajib disertakan.' }, { status: 400 });
  }

  try {
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const sanitized = await sanitizeReportPhoto(buffer, file.type || undefined);
    const photoId = randomUUID();
    const detailPath = `${session.userId}/${photoId}.webp`;
    const thumbPath = `${session.userId}/${photoId}_thumb.webp`;

    if (isSupabaseConfigured()) {
      const storageClient = createSupabaseAdminClient() ?? (await createSupabaseServerClient());
      if (!storageClient) {
        return NextResponse.json(
          { error: 'Koneksi penyimpanan Supabase belum tersedia.' },
          { status: 503 },
        );
      }

      const [detailUpload, thumbUpload] = await Promise.all([
        storageClient.storage.from('report-photos').upload(detailPath, sanitized.detailBuffer, {
          contentType: sanitized.contentType,
          upsert: false,
        }),
        storageClient.storage.from('report-photos').upload(thumbPath, sanitized.thumbBuffer, {
          contentType: sanitized.contentType,
          upsert: false,
        }),
      ]);

      if (detailUpload.error || thumbUpload.error) {
        return NextResponse.json(
          { error: 'Gagal menyimpan foto ke penyimpanan Supabase.' },
          { status: 502 },
        );
      }

      return NextResponse.json({
        mode: 'supabase',
        kind,
        storagePath: detailPath,
        thumbPath,
        exifStripped: true,
        dimensions: {
          width: sanitized.detailWidth,
          height: sanitized.detailHeight,
        },
      });
    }

    // Dummy development fallback: return sanitized, EXIF-free preview without writing to Supabase
    return NextResponse.json({
      mode: 'dummy',
      kind,
      storagePath: `dummy://${detailPath}`,
      thumbPath: `dummy://${thumbPath}`,
      previewDataUrl: `data:image/webp;base64,${sanitized.thumbBuffer.toString('base64')}`,
      exifStripped: true,
      dimensions: {
        width: sanitized.detailWidth,
        height: sanitized.detailHeight,
      },
    });
  } catch (error) {
    if (error instanceof PhotoValidationError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json(
      { error: 'Terjadi kesalahan saat memproses foto di server.' },
      { status: 500 },
    );
  }
}
