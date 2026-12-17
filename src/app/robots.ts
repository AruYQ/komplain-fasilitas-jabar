import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: [
          '/',
          '/daerah/',
          '/laporan/',
          '/peta',
          '/statistik',
          '/aturan',
          '/syarat',
          '/privasi',
        ],
        disallow: ['/api/', '/admin'],
      },
    ],
  };
}
