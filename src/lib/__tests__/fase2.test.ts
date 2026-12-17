import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { FACILITY_CATEGORIES, WEST_JAVA_REGIONS, calculateUrgencyScore } from '@/lib/constants';
import {
  MAX_PHOTO_BYTES,
  PhotoValidationError,
  detectImageFormatByMagicBytes,
  sanitizeReportPhoto,
} from '@/lib/media/exif-sanitizer';

describe('Master Data Jawa Barat & Kategori (docs/04)', () => {
  it('memuat tepat 27 wilayah (18 kabupaten + 9 kota) dengan slug dan koordinat unik', () => {
    expect(WEST_JAVA_REGIONS).toHaveLength(27);
    const kabupatenCount = WEST_JAVA_REGIONS.filter((r) => r.type === 'kabupaten').length;
    const kotaCount = WEST_JAVA_REGIONS.filter((r) => r.type === 'kota').length;
    expect(kabupatenCount).toBe(18);
    expect(kotaCount).toBe(9);

    const slugs = new Set(WEST_JAVA_REGIONS.map((r) => r.slug));
    expect(slugs.size).toBe(27);

    const coords = new Set(WEST_JAVA_REGIONS.map((r) => `${r.tileX},${r.tileY}`));
    expect(coords.size).toBe(27);

    // Dual names must explicitly distinguish Kab. vs Kota
    for (const dual of ['bandung', 'bekasi', 'bogor', 'cirebon', 'sukabumi', 'tasikmalaya']) {
      expect(slugs.has(`kab-${dual}`)).toBe(true);
      expect(slugs.has(`kota-${dual}`)).toBe(true);
    }
  });

  it('memuat tepat 9 kategori fasilitas awal dengan slug unik', () => {
    expect(FACILITY_CATEGORIES).toHaveLength(9);
    const slugs = new Set(FACILITY_CATEGORIES.map((c) => c.slug));
    expect(slugs.size).toBe(9);
  });

  it('menghitung skor urgensi sesuai rumus docs/04', () => {
    const score = calculateUrgencyScore({
      votes: 0,
      ageDays: 0,
      status: 'baru',
      hasPhoto: false,
    });
    expect(score).toBe(0);

    const verifiedWithPhoto = calculateUrgencyScore({
      votes: 10,
      ageDays: 45, // clamped at 30 -> +3.0
      status: 'terverifikasi', // +1.0
      hasPhoto: true, // +0.5
    });
    expect(verifiedWithPhoto).toBeCloseTo(Math.log1p(10) * 2 + 3 + 1 + 0.5, 6);
  });
});

describe('Migrasi SQL & Kebijakan RLS (Fase 2)', () => {
  it('mengaktifkan ENABLE ROW LEVEL SECURITY di seluruh 9 tabel inti', () => {
    const rlsSql = fs.readFileSync(
      path.resolve(process.cwd(), 'supabase/migrations/0002_rls_and_storage.sql'),
      'utf8',
    );
    const requiredTables = [
      'profiles',
      'regions',
      'categories',
      'reports',
      'report_photos',
      'votes',
      'comments',
      'status_history',
      'content_reports',
    ];
    for (const table of requiredTables) {
      expect(rlsSql).toContain(`ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY;`);
    }
  });

  it('menyimpan seluruh 27 slug wilayah dan 9 kategori di file seed SQL', () => {
    const seedSql = fs.readFileSync(
      path.resolve(process.cwd(), 'supabase/migrations/0003_seed_regions_categories.sql'),
      'utf8',
    );
    for (const region of WEST_JAVA_REGIONS) {
      expect(seedSql).toContain(`'${region.slug}'`);
    }
    for (const category of FACILITY_CATEGORIES) {
      expect(seedSql).toContain(`'${category.slug}'`);
    }
  });
});

describe('Keamanan Upload Foto & Penghapusan EXIF Server-Side', () => {
  it('menghapus seluruh metadata EXIF/GPS saat memproses JPEG', async () => {
    // Generate a JPEG containing EXIF metadata tags
    const jpegWithExif = await sharp({
      create: {
        width: 800,
        height: 600,
        channels: 3,
        background: { r: 120, g: 90, b: 80 },
      },
    })
      .jpeg({ quality: 90 })
      .withMetadata({
        exif: {
          IFD0: {
            Make: 'TestCameraCorp',
            Model: 'SecretPhoneGPS',
          },
        },
      })
      .toBuffer();

    const beforeMeta = await sharp(jpegWithExif).metadata();
    expect(beforeMeta.exif).toBeDefined();

    const sanitized = await sanitizeReportPhoto(jpegWithExif, 'image/jpeg');
    expect(sanitized.contentType).toBe('image/webp');
    expect(sanitized.detailWidth).toBeLessThanOrEqual(1600);
    expect(sanitized.thumbWidth).toBeLessThanOrEqual(480);

    const detailMeta = await sharp(sanitized.detailBuffer).metadata();
    const thumbMeta = await sharp(sanitized.thumbBuffer).metadata();
    expect(detailMeta.exif).toBeUndefined();
    expect(detailMeta.xmp).toBeUndefined();
    expect(detailMeta.iptc).toBeUndefined();
    expect(thumbMeta.exif).toBeUndefined();
  });

  it('menolak file spoofed non-gambar walaupun mengaku image/jpeg', async () => {
    const fakePayload = Buffer.from('<html><script>alert(1)</script></html>', 'utf8');
    expect(detectImageFormatByMagicBytes(fakePayload)).toBeNull();
    await expect(sanitizeReportPhoto(fakePayload, 'image/jpeg')).rejects.toThrow(
      PhotoValidationError,
    );
  });

  it('menolak ukuran berkas melebihi 5 MB dan MIME type terlarang', async () => {
    const oversized = Buffer.alloc(MAX_PHOTO_BYTES + 1, 0xff);
    await expect(sanitizeReportPhoto(oversized, 'image/jpeg')).rejects.toThrow(
      PhotoValidationError,
    );

    const validPng = await sharp({
      create: { width: 32, height: 32, channels: 3, background: { r: 20, g: 20, b: 20 } },
    })
      .png()
      .toBuffer();

    await expect(sanitizeReportPhoto(validPng, 'image/svg+xml')).rejects.toThrow(
      PhotoValidationError,
    );
  });
});
