import { useId } from 'react';

interface BrandLogoProps {
  size?: number;
}

/**
 * Custom civic megaphone + beacon logo mark for Komplain Jabar.
 */
export function BrandLogo({ size = 32 }: BrandLogoProps) {
  const gradId = useId();

  return (
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      fill="none"
      aria-hidden="true"
      style={{ flexShrink: 0, display: 'block' }}
    >
      <defs>
        <linearGradient id={gradId} x1="6" y1="6" x2="58" y2="58" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#e3441d" />
          <stop offset="55%" stopColor="#c23514" />
          <stop offset="100%" stopColor="#0b6656" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="17" fill={`url(#${gradId})`} />
      {/* Civic Megaphone silhouette */}
      <path
        d="M17.5 36.5v-9a3.5 3.5 0 0 1 3.5-3.5h8l13.8-7.2v30.4L29 40h-8a3.5 3.5 0 0 1-3.5-3.5Z"
        fill="#ffffff"
      />
      <path
        d="M24.2 40l2.1 8.4a2.2 2.2 0 0 0 2.13 1.65h2.15a1.8 1.8 0 0 0 1.73-2.3L30 40"
        fill="#ffffff"
        fillOpacity="0.88"
      />
      {/* Broadcast pulse arc */}
      <path
        d="M48.5 23c3.6 5 3.6 13 0 18"
        stroke="#ffffff"
        strokeWidth="3.6"
        strokeLinecap="round"
      />
    </svg>
  );
}
