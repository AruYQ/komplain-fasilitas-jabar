'use client';

import Link from 'next/link';
import { useCallback, useRef, useState } from 'react';
import type { Locale } from '@/lib/i18n';
import styles from './PhotoCarousel.module.css';

export interface CarouselPhoto {
  id: string;
  src: string;
  blurDataUrl?: string;
  alt: string;
}

/**
 * One slide photo with the neutral skeleton shimmer. Cached images can
 * finish before React attaches onLoad, so the ref checks `complete`
 * (same pattern as SkeletonImage); the setState bails out when nothing
 * changed so the ref running on every render cannot loop render ->
 * ref -> setState forever (React error #185).
 */
function CarouselPhotoImage({ photo, eager }: { photo: CarouselPhoto; eager: boolean }) {
  const [tracked, setTracked] = useState<{ src: string; loaded: boolean }>({
    src: photo.src,
    loaded: false,
  });
  const loaded = tracked.src === photo.src && tracked.loaded;
  const markLoaded = useCallback(
    () =>
      setTracked((prev) =>
        prev.src === photo.src && prev.loaded ? prev : { src: photo.src, loaded: true },
      ),
    [photo.src],
  );
  const imgRef = useCallback(
    (node: HTMLImageElement | null) => {
      if (node?.complete) markLoaded();
    },
    [markLoaded],
  );

  return (
    <>
      <span
        className={`${styles.shimmer} ${loaded ? styles.shimmerHidden : ''}`}
        aria-hidden="true"
      />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={imgRef}
        src={photo.src}
        alt={photo.alt}
        className={`${styles.img} ${loaded ? styles.imgLoaded : ''}`}
        loading={eager ? 'eager' : 'lazy'}
        decoding="async"
        draggable={false}
        onLoad={markLoaded}
        onError={markLoaded}
      />
    </>
  );
}

interface PhotoCarouselProps {
  photos: CarouselPhoto[];
  locale: Locale;
  /** Card: clicking a slide opens the report. Detail: opens the lightbox. */
  href?: string;
  onOpen?: (index: number) => void;
  onNavigate?: () => void;
  variant?: 'card' | 'compact' | 'detail';
  badge?: React.ReactNode;
}

/**
 * Photo carousel with native scroll-snap swipe, prev/next buttons,
 * dot + counter indicator, and arrow-key support. A drag/swipe never
 * triggers the slide click. Single photo renders without controls.
 */
export function PhotoCarousel({
  photos,
  locale,
  href,
  onOpen,
  onNavigate,
  variant = 'card',
  badge,
}: PhotoCarouselProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const dragStartX = useRef<number | null>(null);
  const suppressClick = useRef(false);
  const [index, setIndex] = useState(0);
  const multi = photos.length > 1;

  const goTo = useCallback(
    (next: number) => {
      const track = trackRef.current;
      if (!track) return;
      const clamped = Math.max(0, Math.min(photos.length - 1, next));
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      track.scrollTo({
        left: clamped * track.clientWidth,
        behavior: reduced ? 'auto' : 'smooth',
      });
      setIndex(clamped);
    },
    [photos.length],
  );

  if (photos.length === 0) return null;

  const handleScroll = () => {
    const track = trackRef.current;
    if (!track || track.clientWidth === 0) return;
    const next = Math.round(track.scrollLeft / track.clientWidth);
    if (next !== index) setIndex(Math.max(0, Math.min(photos.length - 1, next)));
  };

  const slideContent = (photo: CarouselPhoto, i: number) => (
    <CarouselPhotoImage photo={photo} eager={i === 0} />
  );

  return (
    <div
      className={`${styles.root} ${styles[variant]}`}
      role="region"
      aria-roledescription="carousel"
      aria-label={
        locale === 'en'
          ? `Report photos, ${photos.length} photos`
          : `Foto laporan, ${photos.length} foto`
      }
      tabIndex={multi ? 0 : undefined}
      onKeyDown={(event) => {
        if (!multi) return;
        if (event.key === 'ArrowRight') {
          event.preventDefault();
          goTo(index + 1);
        } else if (event.key === 'ArrowLeft') {
          event.preventDefault();
          goTo(index - 1);
        }
      }}
    >
      <div
        ref={trackRef}
        className={styles.track}
        onScroll={handleScroll}
        onPointerDown={(event) => {
          dragStartX.current = event.clientX;
          suppressClick.current = false;
        }}
        onPointerMove={(event) => {
          if (dragStartX.current !== null && Math.abs(event.clientX - dragStartX.current) > 8) {
            suppressClick.current = true;
          }
        }}
        onClickCapture={(event) => {
          if (suppressClick.current) {
            event.preventDefault();
            event.stopPropagation();
            suppressClick.current = false;
          }
        }}
      >
        {photos.map((photo, i) =>
          href ? (
            <Link
              key={photo.id}
              href={href}
              className={styles.slide}
              onClick={onNavigate}
              aria-label={
                locale === 'en'
                  ? `Open report, photo ${i + 1} of ${photos.length}`
                  : `Buka laporan, foto ${i + 1} dari ${photos.length}`
              }
              tabIndex={i === index ? 0 : -1}
            >
              {slideContent(photo, i)}
            </Link>
          ) : (
            <button
              key={photo.id}
              type="button"
              className={styles.slide}
              onClick={() => onOpen?.(i)}
              aria-label={
                locale === 'en'
                  ? `Open full-size photo ${i + 1} of ${photos.length}`
                  : `Buka foto ukuran penuh ${i + 1} dari ${photos.length}`
              }
              tabIndex={i === index ? 0 : -1}
            >
              {slideContent(photo, i)}
            </button>
          ),
        )}
      </div>

      {badge}

      {multi ? (
        <>
          <button
            type="button"
            className={`${styles.navBtn} ${styles.navPrev}`}
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              goTo(index - 1);
            }}
            disabled={index === 0}
            aria-label={locale === 'en' ? 'Previous photo' : 'Foto sebelumnya'}
          >
            <svg
              viewBox="0 0 24 24"
              width="18"
              height="18"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="m15 18-6-6 6-6" />
            </svg>
          </button>
          <button
            type="button"
            className={`${styles.navBtn} ${styles.navNext}`}
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              goTo(index + 1);
            }}
            disabled={index === photos.length - 1}
            aria-label={locale === 'en' ? 'Next photo' : 'Foto berikutnya'}
          >
            <svg
              viewBox="0 0 24 24"
              width="18"
              height="18"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="m9 18 6-6-6-6" />
            </svg>
          </button>
          <span className={`${styles.counter} mono`} aria-hidden="true">
            {index + 1}/{photos.length}
          </span>
          <span className={styles.dots}>
            {photos.map((photo, i) => (
              <button
                key={photo.id}
                type="button"
                className={`${styles.dot} ${i === index ? styles.dotActive : ''}`}
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  goTo(i);
                }}
                aria-label={locale === 'en' ? `Go to photo ${i + 1}` : `Ke foto ${i + 1}`}
                aria-current={i === index ? 'true' : undefined}
              />
            ))}
          </span>
          <span className={styles.srOnly} aria-live="polite">
            {locale === 'en'
              ? `Photo ${index + 1} of ${photos.length}`
              : `Foto ${index + 1} dari ${photos.length}`}
          </span>
        </>
      ) : null}
    </div>
  );
}
