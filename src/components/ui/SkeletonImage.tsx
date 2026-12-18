'use client';

import { useCallback, useState } from 'react';
import styles from './SkeletonImage.module.css';

interface SkeletonImageProps {
  src: string;
  alt: string;
  /** Sizes/positions the wrapper (the skeleton box). */
  className?: string;
  /** Extra classes for the <img> itself (object-fit overrides etc.). */
  imgClassName?: string;
  loading?: 'eager' | 'lazy';
  draggable?: boolean;
  style?: React.CSSProperties;
  onError?: () => void;
}

/**
 * Image with a neutral skeleton shimmer while loading — never a blurred
 * preview. The wrapper owns the geometry (aspect ratio / fixed size from
 * className), so there is no layout shift; the photo fades in on load.
 * On error the skeleton settles into a quiet broken-image state.
 */
export function SkeletonImage({
  src,
  alt,
  className,
  imgClassName,
  loading = 'lazy',
  draggable,
  style,
  onError,
}: SkeletonImageProps) {
  const [tracked, setTracked] = useState<{ src: string; state: 'loading' | 'loaded' | 'error' }>({
    src,
    state: 'loading',
  });
  const state = tracked.src === src ? tracked.state : 'loading';
  // Bail out when nothing changed: the ref callback below runs on every
  // render for cached (complete) images, and an unconditional setState
  // with a fresh object loops render -> ref -> setState forever
  // (React error #185, maximum update depth exceeded).
  const setState = useCallback(
    (next: 'loading' | 'loaded' | 'error') =>
      setTracked((prev) => (prev.src === src && prev.state === next ? prev : { src, state: next })),
    [src],
  );
  const imgRef = useCallback(
    (node: HTMLImageElement | null) => {
      if (node?.complete && node.naturalWidth > 0) setState('loaded');
    },
    [setState],
  );

  return (
    <span
      className={`${styles.root} ${state === 'loaded' ? styles.rootLoaded : ''} ${className ?? ''}`}
      style={style}
      aria-busy={state === 'loading' || undefined}
    >
      {state !== 'loaded' ? (
        <span
          className={`${styles.shimmer} ${state === 'error' ? styles.shimmerError : ''}`}
          aria-hidden="true"
        >
          {state === 'error' ? (
            <svg
              viewBox="0 0 24 24"
              width="20"
              height="20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <rect x="3" y="5" width="18" height="14" rx="2" />
              <circle cx="8.5" cy="10" r="1.5" />
              <path d="m21 15-4.5-4.5L9 18" />
            </svg>
          ) : null}
        </span>
      ) : null}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={imgRef}
        src={src}
        alt={alt}
        className={`${styles.img} ${state === 'loaded' ? styles.imgLoaded : ''} ${imgClassName ?? ''}`}
        loading={loading}
        decoding="async"
        draggable={draggable}
        onLoad={() => setState('loaded')}
        onError={() => {
          setState('error');
          onError?.();
        }}
      />
    </span>
  );
}
