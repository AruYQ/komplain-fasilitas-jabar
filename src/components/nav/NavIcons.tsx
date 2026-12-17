import type { CategorySlug } from '@/lib/constants';

export type NavSectionKey = 'beranda' | 'peta' | 'statistik' | 'lapor' | 'moderasi' | 'akun';

export interface NavItemConfig {
  key: NavSectionKey;
  label: string;
  href: string;
}

export const NAV_ITEMS: readonly NavItemConfig[] = [
  { key: 'beranda', label: 'Beranda', href: '/' },
  { key: 'peta', label: 'Peta', href: '/peta' },
  { key: 'lapor', label: 'Lapor', href: '/lapor' },
  { key: 'statistik', label: 'Statistik', href: '/statistik' },
  { key: 'akun', label: 'Akun', href: '/pengaturan' },
] as const;

export function resolveActiveNavIndex(pathname: string): number {
  if (pathname.startsWith('/peta')) return 1;
  if (pathname.startsWith('/lapor')) return 2;
  if (pathname.startsWith('/statistik')) return 3;
  if (pathname.startsWith('/pengaturan')) return 4;
  return 0;
}

export function NavSectionIcon({
  section,
  active = false,
  className,
}: {
  section: NavSectionKey;
  active?: boolean;
  className?: string;
}) {
  const sw = active ? '2.2' : '1.85';

  switch (section) {
    case 'beranda':
      return (
        <svg
          className={className}
          viewBox="0 0 24 24"
          width="20"
          height="20"
          fill="none"
          stroke="currentColor"
          strokeWidth={sw}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M3.5 10.5L12 3.5l8.5 7v9.2a1.3 1.3 0 0 1-1.3 1.3H4.8a1.3 1.3 0 0 1-1.3-1.3v-9.2Z" />
          <path d="M9.5 21v-6.5h5V21" />
        </svg>
      );
    case 'peta':
      return (
        <svg
          className={className}
          viewBox="0 0 24 24"
          width="20"
          height="20"
          fill="none"
          stroke="currentColor"
          strokeWidth={sw}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M12 3l8 4.4v9.2L12 21l-8-4.4V7.4L12 3Z" />
          <path d="M12 12l8-4.6M12 12v9M12 12L4 7.4" />
        </svg>
      );
    case 'statistik':
      return (
        <svg
          className={className}
          viewBox="0 0 24 24"
          width="20"
          height="20"
          fill="none"
          stroke="currentColor"
          strokeWidth={sw}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M4.5 19.5h15" />
          <path d="M7.5 16v-4.5M12 16V7M16.5 16v-6.5" />
        </svg>
      );
    case 'lapor':
      return (
        <svg
          className={className}
          viewBox="0 0 24 24"
          width="20"
          height="20"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.3"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M12 5v14M5 12h14" />
        </svg>
      );
    case 'moderasi':
      return (
        <svg
          className={className}
          viewBox="0 0 24 24"
          width="20"
          height="20"
          fill="none"
          stroke="currentColor"
          strokeWidth={sw}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M12 3l7 3v5.5c0 4.6-3 8.1-7 9.5-4-1.4-7-4.9-7-9.5V6l7-3Z" />
          <path d="m9.2 12.2 1.9 1.9 3.8-4" />
        </svg>
      );
    case 'akun':
      return (
        <svg
          className={className}
          viewBox="0 0 24 24"
          width="20"
          height="20"
          fill="none"
          stroke="currentColor"
          strokeWidth={sw}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="8.5" r="3.7" />
          <path d="M5 19.5c1.5-3.2 4-4.7 7-4.7s5.5 1.5 7 4.7" />
        </svg>
      );
  }
}

export function PinIcon({ pinned = false, className }: { pinned?: boolean; className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      width="14"
      height="14"
      fill={pinned ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 17v5" />
      <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" />
    </svg>
  );
}

export function ChevronIcon({ open = false, className }: { open?: boolean; className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      width="15"
      height="15"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{
        transform: open ? 'rotate(180deg)' : 'rotate(0deg)',
        transition: 'transform 160ms var(--ease-out)',
      }}
      aria-hidden="true"
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

export function CategoryIcon({ slug, className }: { slug: CategorySlug; className?: string }) {
  const props = {
    className,
    viewBox: '0 0 24 24',
    width: '16',
    height: '16',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: '1.85',
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  };

  switch (slug) {
    case 'jalan-trotoar':
      return (
        <svg {...props}>
          <path d="M5 19 8.5 5M19 19 15.5 5M12 7v2M12 12v2M12 17v2" />
        </svg>
      );
    case 'lampu-jalan':
      return (
        <svg {...props}>
          <path d="M9 18h6M10 21h4M12 3a5.5 5.5 0 0 0-3.5 9.7c.6.5 1 1.2 1 2v.3h5v-.3c0-.8.4-1.5 1-2A5.5 5.5 0 0 0 12 3Z" />
        </svg>
      );
    case 'drainase-banjir':
      return (
        <svg {...props}>
          <path d="M3 14c1.5-1.5 3-1.5 4.5 0s3 1.5 4.5 0 3-1.5 4.5 0 3 1.5 4.5 0" />
          <path d="M3 18.5c1.5-1.5 3-1.5 4.5 0s3 1.5 4.5 0 3-1.5 4.5 0 3 1.5 4.5 0" />
          <path d="M12 4.5c2 2.4 3 4.1 3 5.3a3 3 0 1 1-6 0c0-1.2 1-2.9 3-5.3Z" />
        </svg>
      );
    case 'sampah':
      return (
        <svg {...props}>
          <path d="M4 7h16M9.5 7V4.8c0-.4.4-.8.8-.8h3.4c.4 0 .8.4.8.8V7" />
          <path d="M6.5 7l1 12.2a1.5 1.5 0 0 0 1.5 1.3h6a1.5 1.5 0 0 0 1.5-1.3L17.5 7" />
        </svg>
      );
    case 'air-bersih':
      return (
        <svg {...props}>
          <path d="M12 3.5c3.5 4.5 5.5 7.4 5.5 10.2a5.5 5.5 0 1 1-11 0C6.5 10.9 8.5 8 12 3.5Z" />
        </svg>
      );
    case 'transportasi':
      return (
        <svg {...props}>
          <rect x="4.5" y="5" width="15" height="12" rx="2.5" />
          <path d="M4.5 11.5h15M7.5 17v2M16.5 17v2M8 14.5h.01M16 14.5h.01" />
        </svg>
      );
    case 'ruang-publik':
      return (
        <svg {...props}>
          <path d="M12 20v-7" />
          <path d="M12 13c-3.3 0-5.5-2.1-5.5-5S8.8 3.5 12 3.5s5.5 1.6 5.5 4.5-2.2 5-5.5 5Z" />
          <path d="M6 20h12" />
        </svg>
      );
    case 'layanan-publik':
      return (
        <svg {...props}>
          <rect x="4" y="5" width="16" height="15" rx="2" />
          <path d="M12 9v6M9 12h6" />
        </svg>
      );
    case 'lainnya':
      return (
        <svg {...props}>
          <circle cx="6.5" cy="12" r="1.4" fill="currentColor" stroke="none" />
          <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
          <circle cx="17.5" cy="12" r="1.4" fill="currentColor" stroke="none" />
        </svg>
      );
  }
}

const REGION_DOT_COLORS = [
  '#0b6656',
  '#1d4ed8',
  '#9333ea',
  '#c2410c',
  '#0f766e',
  '#4338ca',
  '#b45309',
  '#be123c',
  '#0369a1',
] as const;

export function getRegionDotColor(slug: string): string {
  let hash = 0;
  for (let i = 0; i < slug.length; i += 1) {
    hash = (hash * 31 + slug.charCodeAt(i)) >>> 0;
  }
  return REGION_DOT_COLORS[hash % REGION_DOT_COLORS.length] ?? REGION_DOT_COLORS[0];
}

export function getRegionMonogram(displayName: string): string {
  const cleaned = displayName.replace(/^(Kab\.|Kota)\s+/i, '').trim();
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0]?.[0] ?? ''}${words[1]?.[0] ?? ''}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}
