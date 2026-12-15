export type NavSectionKey = 'beranda' | 'peta' | 'statistik' | 'lapor';

export interface NavItemConfig {
  key: NavSectionKey;
  label: string;
  href: string;
}

export const NAV_ITEMS: readonly NavItemConfig[] = [
  { key: 'beranda', label: 'Beranda', href: '/' },
  { key: 'peta', label: 'Peta', href: '/peta' },
  { key: 'statistik', label: 'Statistik', href: '/statistik' },
  { key: 'lapor', label: 'Lapor', href: '/lapor' },
] as const;

export function resolveActiveNavIndex(pathname: string): number {
  if (pathname.startsWith('/peta')) return 1;
  if (pathname.startsWith('/statistik')) return 2;
  if (pathname.startsWith('/lapor')) return 3;
  return 0;
}

export function NavSectionIcon({
  section,
  className,
}: {
  section: NavSectionKey;
  className?: string;
}) {
  switch (section) {
    case 'beranda':
      return (
        <svg
          className={className}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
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
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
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
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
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
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="8.5" />
          <path d="M12 8.2v7.6M8.2 12h7.6" />
        </svg>
      );
  }
}
