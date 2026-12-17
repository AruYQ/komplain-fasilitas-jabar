import fs from 'node:fs/promises';
import path from 'node:path';
import { NextResponse } from 'next/server';
import { detectImageFormatByMagicBytes } from '@/lib/media/exif-sanitizer';
import { assertSafeMediaSegment } from '@/lib/security/input-sanitizer';
import { getLocalDataDir } from '@/lib/storage-dir';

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

  const uploadsRoot = path.join(getLocalDataDir(), 'uploads');
  const resolved = path.resolve(uploadsRoot, userDir, fileName);

  // Prevent path traversal outside .local-dev/uploads
  if (!resolved.startsWith(uploadsRoot + path.sep)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  try {
    const file = await fs.readFile(resolved);
    if (detectImageFormatByMagicBytes(file) !== 'webp') {
      return NextResponse.json({ error: 'Invalid media asset' }, { status: 415 });
    }
    return new NextResponse(file, {
      status: 200,
      headers: {
        'Content-Type': 'image/webp',
        'Content-Disposition': 'inline',
        'X-Content-Type-Options': 'nosniff',
        'Cross-Origin-Resource-Policy': 'same-origin',
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
    });
  } catch {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }
}
