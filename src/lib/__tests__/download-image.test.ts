import { describe, expect, it } from 'vitest';
import { downloadFileName } from '@/lib/download-image';

describe('downloadFileName', () => {
  it('slugifies the report title', () => {
    expect(downloadFileName('Jalan Rusak di Kec. Coblong!', 'image/webp')).toBe(
      'komplain-jabar-jalan-rusak-di-kec-coblong.webp',
    );
  });

  it('falls back for empty or symbol-only titles', () => {
    expect(downloadFileName('!!!', 'image/png')).toBe('komplain-jabar-laporan.png');
    expect(downloadFileName('', undefined)).toBe('komplain-jabar-laporan.webp');
  });

  it('maps mime types to extensions and caps length', () => {
    expect(downloadFileName('a'.repeat(200), 'image/jpeg')).toBe(
      `komplain-jabar-${'a'.repeat(60)}.jpg`,
    );
  });
});
