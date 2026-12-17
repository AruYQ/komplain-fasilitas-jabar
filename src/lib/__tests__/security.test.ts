import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RepositoryError, createReport } from '@/features/reports/repository';
import type { ActiveSession } from '@/lib/auth-session';
import { sanitizeReportPhoto } from '@/lib/media/exif-sanitizer';
import {
  assertSafeMediaSegment,
  isAllowedReportMediaUrl,
  sanitizeBlurDataUrl,
  sanitizePlainText,
} from '@/lib/security/input-sanitizer';
import { assertSameOriginRequest, checkIpRateLimit } from '@/lib/security/request-guard';

const TEST_USER: ActiveSession = {
  userId: 'sec-test-user',
  username: 'sec.warga',
  displayName: 'Warga Keamanan',
  role: 'user',
  mode: 'dummy',
};

describe('Security hardening suite (upload, XSS, CSRF, rate limit, path traversal)', () => {
  let tmpDir: string;

  beforeAll(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kfj-sec-'));
    process.env.KFJ_LOCAL_STORE_PATH = path.join(tmpDir, 'store.json');
  });

  afterAll(async () => {
    delete process.env.KFJ_LOCAL_STORE_PATH;
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('blocks path traversal and non-webp filenames in media serving segments', () => {
    expect(assertSafeMediaSegment('user-123', false)).toBe(true);
    expect(assertSafeMediaSegment('550e8400-e29b-41d4-a716-446655440000.webp', true)).toBe(true);
    expect(assertSafeMediaSegment('550e8400-e29b-41d4-a716-446655440000_thumb.webp', true)).toBe(
      true,
    );

    expect(assertSafeMediaSegment('..', false)).toBe(false);
    expect(assertSafeMediaSegment('../etc', false)).toBe(false);
    expect(assertSafeMediaSegment('payload.svg', true)).toBe(false);
    expect(assertSafeMediaSegment('shell.php.webp', true)).toBe(false);
  });

  it('strictly allowlists media URLs and rejects javascript/XSS/arbitrary URLs', () => {
    expect(
      isAllowedReportMediaUrl('/api/media/dummy-warga-1/550e8400-e29b-41d4-a716-446655440000.webp'),
    ).toBe(true);
    expect(isAllowedReportMediaUrl('/examples/bandung-pothole.webp')).toBe(true);

    expect(isAllowedReportMediaUrl('javascript:alert(1)')).toBe(false);
    expect(isAllowedReportMediaUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(isAllowedReportMediaUrl('https://evil.example/tracker.webp')).toBe(false);
    expect(isAllowedReportMediaUrl('/api/media/../secret.webp')).toBe(false);

    expect(sanitizeBlurDataUrl('data:image/svg+xml;base64,PHN2Zz4=')).toBeUndefined();
    expect(sanitizeBlurDataUrl('data:image/webp;base64,UklGRh4AAABXRUJQ')).toBe(
      'data:image/webp;base64,UklGRh4AAABXRUJQ',
    );
  });

  it('strips ASCII control characters while preserving normal text', () => {
    const dirty = 'Jalan\x00 berlubang\x07 di\x1B Bandung\nAman';
    expect(sanitizePlainText(dirty)).toBe('Jalan berlubang di Bandung\nAman');
  });

  it('rejects disguised SVG/HTML payload even when MIME header claims image/png', async () => {
    const fakePng = Buffer.from('<svg onload="alert(1)"></svg>', 'utf8');
    await expect(sanitizeReportPhoto(fakePng, 'image/png')).rejects.toMatchObject({
      statusCode: 415,
    });
  });

  it('rejects forged photo URLs inside createReport repository validation', async () => {
    await expect(
      createReport({
        author: TEST_USER,
        title: 'Laporan dengan tautan gambar berbahaya',
        body: 'Deskripsi cukup panjang untuk uji validasi keamanan server.',
        regionSlug: 'kota-bandung',
        categorySlug: 'jalan-trotoar',
        photos: [
          {
            storagePath: 'javascript:alert(document.cookie)',
            thumbPath: '/examples/bandung-pothole-thumb.webp',
          },
        ],
      }),
    ).rejects.toBeInstanceOf(RepositoryError);
  });

  it('enforces same-origin CSRF check on cross-site mutating requests', () => {
    const crossSiteReq = new Request('https://komplainjabar.id/api/reports', {
      method: 'POST',
      headers: {
        host: 'komplainjabar.id',
        origin: 'https://attacker.example',
        'sec-fetch-site': 'cross-site',
      },
    });
    const blocked = assertSameOriginRequest(crossSiteReq);
    expect(blocked?.status).toBe(403);

    const sameOriginReq = new Request('https://komplainjabar.id/api/reports', {
      method: 'POST',
      headers: {
        host: 'komplainjabar.id',
        origin: 'https://komplainjabar.id',
        'sec-fetch-site': 'same-origin',
      },
    });
    expect(assertSameOriginRequest(sameOriginReq)).toBeNull();
  });

  it('enforces sliding-window per-IP rate limiting', () => {
    const req = new Request('http://localhost:3000/api/upload', {
      method: 'POST',
      headers: { 'x-forwarded-for': '203.0.113.99' },
    });
    expect(checkIpRateLimit(req, 'test-sec-bucket', 2, 60_000)).toBeNull();
    expect(checkIpRateLimit(req, 'test-sec-bucket', 2, 60_000)).toBeNull();
    const blocked = checkIpRateLimit(req, 'test-sec-bucket', 2, 60_000);
    expect(blocked?.status).toBe(429);
  });
});
