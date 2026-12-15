import type { Metadata, Viewport } from 'next';
import { Archivo, IBM_Plex_Mono } from 'next/font/google';
import { AppShell } from '@/components/nav/AppShell';
import { DEFAULT_THEME, THEME_BG_COLORS, THEME_INIT_SCRIPT } from '@/lib/theme';
import '@/styles/tokens.css';
import '@/styles/base.css';

const archivo = Archivo({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-archivo',
  display: 'swap',
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-ibm-plex-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Komplain Fasilitas Jawa Barat',
  description:
    'Platform komplain fasilitas publik untuk 27 kabupaten/kota di Jawa Barat: laporan warga, dukungan komunitas, peta 3D, dan statistik daerah yang jujur.',
};

export const viewport: Viewport = {
  themeColor: THEME_BG_COLORS[DEFAULT_THEME],
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="id"
      data-theme={DEFAULT_THEME}
      className={`${archivo.variable} ${ibmPlexMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
