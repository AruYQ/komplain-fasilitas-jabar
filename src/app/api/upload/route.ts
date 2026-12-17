import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { NextResponse } from 'next/server';
import { getServerSession } from '@/lib/auth-session';
import { isModeratorRole } from '@/lib/dummy-personas-utils';
import {
  MAX_PHOTO_BYTES,
  PhotoValidationError,
  sanitizeReportPhoto,
} from '@/lib/media/exif-sanitizer';
import {
  BodyTooLargeError,
  assertSameOriginRequest,
  checkDistributedRateLimit,
  readBodyWithCap,
} from '@/lib/security/request-guard';
import {
  RepositoryError,
  cleanupExpiredUploads,
  registerUpload,
} from '@/features/reports/repository';
import { getLocalDataDir } from '@/lib/storage-dir';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { getSupabaseWriteContext } from '@/lib/supabase/bridge';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import type { PhotoKind } from '@/lib/supabase/types';
import { toSupabaseUserUuid } from '@/lib/supabase/uuid';

export const runtime = 'nodejs';

const VALID_KINDS = new Set<string>(['awal', 'susulan', 'bukti_selesai', 'avatar', 'banner']);
const MAX_MULTIPART_BYTES = MAX_PHOTO_BYTES + 512 * 1024; // 5 MB image + multipart overhead

export async function POST(request: Request) {
  const csrfError = assertSameOriginRequest(request);
  if (csrfError) return csrfError;

  const contentLength = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(contentLength) && contentLength > MAX_MULTIPART_BYTES) {
    return NextResponse.json(
      {
        error: 'Ukuran permintaan unggah foto melebihi batas aman 5 MB.',
        code: 'payload_too_large',
      },
      { status: 413 },
    );
  }

  const session = await getServerSession();
  if (!session) {
    return NextResponse.json(
      {
        error: 'Silakan masuk terlebih dahulu sebelum mengunggah foto.',
        code: 'upload_login_required',
      },
      { status: 401 },
    );
  }

  const rateError = await checkDistributedRateLimit(
    request,
    'upload',
    15,
    15 * 60 * 1000,
    session.userId,
  );
  if (rateError) return rateError;

  // Actual streamed byte cap: Content-Length alone can lie or be absent.
  let bufferedRequest: Request;
  try {
    const rawBody = await readBodyWithCap(request, MAX_MULTIPART_BYTES);
    bufferedRequest = new Request(request.url, {
      method: 'POST',
      headers: request.headers,
      body: rawBody as BodyInit,
    });
  } catch (error) {
    if (error instanceof BodyTooLargeError) {
      return NextResponse.json(
        {
          error: 'Ukuran permintaan unggah foto melebihi batas aman 5 MB.',
          code: 'payload_too_large',
        },
        { status: 413 },
      );
    }
    return NextResponse.json(
      { error: 'Permintaan unggah foto tidak valid.', code: 'invalid_payload' },
      { status: 400 },
    );
  }

  let formData: FormData;
  try {
    formData = await bufferedRequest.formData();
  } catch {
    return NextResponse.json(
      {
        error: 'Permintaan unggah foto tidak valid (harus multipart/form-data).',
        code: 'invalid_payload',
      },
      { status: 400 },
    );
  }

  const rawKindValue = formData.get('kind');
  if (rawKindValue !== null && typeof rawKindValue !== 'string') {
    return NextResponse.json(
      { error: 'Jenis foto tidak dikenali.', code: 'photo_invalid' },
      { status: 400 },
    );
  }
  const rawKind = rawKindValue ?? 'awal';
  if (!VALID_KINDS.has(rawKind)) {
    return NextResponse.json(
      { error: 'Jenis foto tidak dikenali.', code: 'photo_invalid' },
      { status: 400 },
    );
  }
  const kind = rawKind as PhotoKind | 'avatar' | 'banner';

  if (kind === 'bukti_selesai' && !isModeratorRole(session.role)) {
    return NextResponse.json(
      {
        error: 'Hanya moderator atau admin yang dapat mengunggah foto bukti selesai.',
        code: 'forbidden',
      },
      { status: 403 },
    );
  }

  const file = formData.get('file');
  if (!(file instanceof File)) {
    return NextResponse.json(
      { error: 'Berkas foto wajib disertakan.', code: 'photo_required' },
      { status: 400 },
    );
  }

  // Opportunistic orphan GC (expired unused uploads) on each upload.
  await cleanupExpiredUploads().catch(() => 0);

  try {
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const sanitized = await sanitizeReportPhoto(buffer, file.type || undefined);
    const photoId = randomUUID();
    const safeUserDir = session.userId.replace(/[^a-zA-Z0-9_-]/g, '');
    const detailPath = `${safeUserDir}/${photoId}.webp`;
    const thumbPath = `${safeUserDir}/${photoId}_thumb.webp`;

    if (isSupabaseConfigured()) {
      const adminClient = createSupabaseAdminClient();
      if (adminClient) {
        const [detailUpload, thumbUpload] = await Promise.all([
          adminClient.storage.from('report-photos').upload(detailPath, sanitized.detailBuffer, {
            contentType: sanitized.contentType,
            upsert: false,
          }),
          adminClient.storage.from('report-photos').upload(thumbPath, sanitized.thumbBuffer, {
            contentType: sanitized.contentType,
            upsert: false,
          }),
        ]);

        if (!detailUpload.error && !thumbUpload.error) {
          // Bucket is private (migration 0011): hand out short-lived signed
          // URLs for preview; the registry stores the stable media path.
          const [detailSigned, thumbSigned] = await Promise.all([
            adminClient.storage.from('report-photos').createSignedUrl(detailPath, 3600),
            adminClient.storage.from('report-photos').createSignedUrl(thumbPath, 3600),
          ]);
          const storagePath = `/api/media/${detailPath}`;
          const thumbMediaPath = `/api/media/${thumbPath}`;
          await registerUpload({
            ownerId: session.userId,
            storagePath,
            thumbPath: thumbMediaPath,
            purpose: kind,
          });
          return NextResponse.json({
            mode: 'supabase',
            kind,
            storagePath,
            thumbPath: thumbMediaPath,
            signedUrl: detailSigned.data?.signedUrl ?? null,
            signedThumbUrl: thumbSigned.data?.signedUrl ?? null,
            blurDataUrl: sanitized.blurDataUrl,
            exifStripped: true,
            dimensions: {
              width: sanitized.detailWidth,
              height: sanitized.detailHeight,
            },
          });
        }
      }

      // Bridge Postgres media persistence fallback when service_role key isn't set on free tier
      const writeCtx = getSupabaseWriteContext();
      if (!writeCtx) {
        return NextResponse.json(
          { error: 'Koneksi penyimpanan Supabase belum tersedia.', code: 'upload_failed' },
          { status: 503 },
        );
      }

      const uploaderUuid = toSupabaseUserUuid(session.userId);
      const [detailRpc, thumbRpc] = await Promise.all([
        writeCtx.client.rpc('kfj_store_media', {
          p_secret: writeCtx.secret,
          p_id: detailPath,
          p_uploader_id: uploaderUuid,
          p_content_type: sanitized.contentType,
          p_data_base64: sanitized.detailBuffer.toString('base64'),
        }),
        writeCtx.client.rpc('kfj_store_media', {
          p_secret: writeCtx.secret,
          p_id: thumbPath,
          p_uploader_id: uploaderUuid,
          p_content_type: sanitized.contentType,
          p_data_base64: sanitized.thumbBuffer.toString('base64'),
        }),
      ]);

      if (detailRpc.error || thumbRpc.error) {
        return NextResponse.json(
          { error: 'Gagal menyimpan foto ke penyimpanan Supabase.', code: 'upload_failed' },
          { status: 502 },
        );
      }

      await registerUpload({
        ownerId: session.userId,
        storagePath: `/api/media/${detailPath}`,
        thumbPath: `/api/media/${thumbPath}`,
        purpose: kind,
      });
      return NextResponse.json({
        mode: 'supabase',
        kind,
        storagePath: `/api/media/${detailPath}`,
        thumbPath: `/api/media/${thumbPath}`,
        blurDataUrl: sanitized.blurDataUrl,
        exifStripped: true,
        dimensions: {
          width: sanitized.detailWidth,
          height: sanitized.detailHeight,
        },
      });
    }

    // Local/serverless persistent storage for non-Supabase mode
    const uploadsRoot = path.join(getLocalDataDir(), 'uploads', safeUserDir);
    await fs.mkdir(uploadsRoot, { recursive: true });
    await Promise.all([
      fs.writeFile(path.join(uploadsRoot, `${photoId}.webp`), sanitized.detailBuffer),
      fs.writeFile(path.join(uploadsRoot, `${photoId}_thumb.webp`), sanitized.thumbBuffer),
    ]);

    await registerUpload({
      ownerId: session.userId,
      storagePath: `/api/media/${detailPath}`,
      thumbPath: `/api/media/${thumbPath}`,
      purpose: kind,
    });
    return NextResponse.json({
      mode: 'dummy',
      kind,
      storagePath: `/api/media/${detailPath}`,
      thumbPath: `/api/media/${thumbPath}`,
      blurDataUrl: sanitized.blurDataUrl,
      exifStripped: true,
      dimensions: {
        width: sanitized.detailWidth,
        height: sanitized.detailHeight,
      },
    });
  } catch (error) {
    if (error instanceof PhotoValidationError) {
      return NextResponse.json(
        { error: error.message, code: 'photo_invalid' },
        { status: error.statusCode },
      );
    }
    if (error instanceof RepositoryError) {
      return NextResponse.json(
        { error: error.message, code: 'upload_failed' },
        { status: error.statusCode },
      );
    }
    return NextResponse.json(
      { error: 'Terjadi kesalahan saat memproses foto di server.', code: 'upload_failed' },
      { status: 500 },
    );
  }
}
