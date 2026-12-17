import type { Metadata, Viewport } from 'next';
import { IBM_Plex_Mono, Plus_Jakarta_Sans } from 'next/font/google';
import { AppShell } from '@/components/nav/AppShell';
import { getStatisticsCached } from '@/features/reports/repository';
import { DEFAULT_THEME, THEME_BG_COLORS, THEME_INIT_SCRIPT } from '@/lib/theme';
import '@/styles/tokens.css';
import '@/styles/base.css';

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-jakarta',
  display: 'swap',
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-ibm-plex-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Komplain Jabar — Forum Laporan Fasilitas Publik Jawa Barat',
  description:
    'Platform laporan fasilitas publik bergaya Reddit khusus 27 kabupaten/kota di Jawa Barat: vote penguatan warga, peta tile 3D, diskusi berulir, dan statistik daerah yang jujur.',
};

export const viewport: Viewport = {
  themeColor: THEME_BG_COLORS[DEFAULT_THEME],
  width: 'device-width',
  initialScale: 1,
};

export const dynamic = 'force-dynamic';

/**
 * Query count: exactly ONE real-only statistics query per request, shared
 * with the page via getStatisticsCached (React cache in the repository).
 * Seed preview lives only behind explicit toggles on /peta and /statistik,
 * so sidebar/mini-map show real data only and stay honest.
 */

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const publicStats = await getStatisticsCached(false);

  return (
    <html
      lang="id"
      data-theme={DEFAULT_THEME}
      className={`${plusJakartaSans.variable} ${ibmPlexMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body>
        <AppShell regions={publicStats.regions} summary={publicStats.summary}>
          {children}
        </AppShell>
      </body>
    </html>
  );
}
