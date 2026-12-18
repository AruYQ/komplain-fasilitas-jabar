'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useI18n } from '@/lib/preferences-store';
import { downloadImage } from '@/lib/download-image';
import { pushToast } from '@/lib/toast-store';
import styles from './ShareMenu.module.css';

interface ShareMenuProps {
  reportId: string;
  title: string;
  regionDisplayName: string;
  categoryName?: string;
  voteCount?: number;
  photoUrl?: string | null;
  compact?: boolean;
}

function toHashtag(text: string): string {
  return text
    .replace(/^(kab\.|kota)\s+/i, '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(0, 28);
}

export function ShareMenu({
  reportId,
  title,
  regionDisplayName,
  categoryName,
  voteCount,
  photoUrl,
  compact = false,
}: ShareMenuProps) {
  const { locale, t } = useI18n();
  const [open, setOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number } | null>(null);
  const anchorRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  // The menu is portalled to <body> with fixed positioning. Inside the
  // card it was trapped in the action row's stacking context (z-index 1),
  // so the next card's meta row painted over it no matter how high the
  // menu's own z-index was.
  const placeMenu = useCallback(() => {
    const anchor = anchorRef.current;
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    const menuWidth = menuRef.current?.offsetWidth ?? 208;
    const menuHeight = menuRef.current?.offsetHeight ?? 320;
    const margin = 8;
    const left = Math.min(
      Math.max(margin, rect.left),
      Math.max(margin, window.innerWidth - menuWidth - margin),
    );
    const below = rect.bottom + 6;
    const top =
      below + menuHeight <= window.innerHeight - margin
        ? below
        : Math.max(margin, rect.top - menuHeight - 6);
    setMenuPos((prev) => (prev && prev.top === top && prev.left === left ? prev : { top, left }));
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    placeMenu();
    // Second pass once the real menu size is known (flip/clamp exact).
    const raf = requestAnimationFrame(placeMenu);
    window.addEventListener('resize', placeMenu);
    window.addEventListener('scroll', placeMenu, true);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', placeMenu);
      window.removeEventListener('scroll', placeMenu, true);
    };
  }, [open, placeMenu]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (target && !anchorRef.current?.contains(target) && !menuRef.current?.contains(target)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const getShareUrl = () => {
    if (typeof window === 'undefined') return `/laporan/${reportId}`;
    return `${window.location.origin}/laporan/${reportId}`;
  };

  const shareText = `${title} — ${regionDisplayName} | ${t.appName}`;

  const handleTriggerClick = (event: React.MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    setOpen((prev) => !prev);
  };

  const handleCopyViralFormat = async (event: React.MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const url = getShareUrl();
    setOpen(false);

    const regionTag = toHashtag(regionDisplayName) || 'Jabar';
    const supportLine =
      typeof voteCount === 'number'
        ? locale === 'en'
          ? `Citizen support: ${voteCount} votes`
          : `Dukungan warga: ${voteCount} suara`
        : '';
    const catPart = categoryName ? ` (${categoryName})` : '';
    const viralCaption =
      locale === 'en'
        ? `[PUBLIC FACILITY ALERT — ${regionDisplayName}]\n${title}${catPart}\n${supportLine ? `${supportLine}\n` : ''}Detail & photo proof: ${url}\n\nPlease help amplify so local officials follow up.\n#LaporJabar #${regionTag} #WestJava #PublicFacility`
        : `[SOROTAN FASILITAS PUBLIK — ${regionDisplayName}]\n${title}${catPart}\n${supportLine ? `${supportLine}\n` : ''}Bukti & lokasi lengkap: ${url}\n\nBantu sebarkan agar segera mendapat tindak lanjut pihak berwenang.\n#LaporJabar #${regionTag} #JawaBarat #FasilitasPublik`;

    try {
      if (!navigator.clipboard?.writeText) throw new Error('clipboard_unavailable');
      await navigator.clipboard.writeText(viralCaption);
      pushToast(
        locale === 'en'
          ? 'Viral post template copied! Ready for X, IG, TikTok, or WhatsApp.'
          : 'Teks siap viral disalin! Tinggal tempel ke X, TikTok, IG, atau WA.',
      );
    } catch {
      pushToast(url);
    }
  };

  const handleCopyLink = async (event: React.MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const url = getShareUrl();
    setOpen(false);
    try {
      if (!navigator.clipboard?.writeText) throw new Error('clipboard_unavailable');
      await navigator.clipboard.writeText(url);
      pushToast(t.feed.shareCopied);
    } catch {
      pushToast(url);
    }
  };

  const handleNativeShare = async (event: React.MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const url = getShareUrl();
    setOpen(false);
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({ title, text: shareText, url });
      }
    } catch {
      // User cancelled native share sheet
    }
  };

  const handleDownloadPhoto = async (event: React.MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    if (!photoUrl) return;
    setOpen(false);
    try {
      const result = await downloadImage(photoUrl, title);
      pushToast(
        result === 'downloaded'
          ? locale === 'en'
            ? 'Photo downloaded.'
            : 'Foto berhasil diunduh.'
          : locale === 'en'
            ? 'Photo opened in a new tab — long-press to save it.'
            : 'Foto dibuka di tab baru — tekan lama untuk menyimpannya.',
      );
    } catch {
      pushToast(
        locale === 'en'
          ? 'This photo cannot be downloaded right now. It may have been hidden by moderation.'
          : 'Foto ini belum bisa diunduh. Mungkin sudah disembunyikan moderasi.',
      );
    }
  };

  const url = open ? getShareUrl() : '';
  const canNativeShare =
    open && typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(`${shareText} ${url}`)}`;
  const xHref = `https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(url)}`;
  const facebookHref = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`;
  const telegramHref = `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(shareText)}`;

  return (
    <div className={styles.anchor} ref={anchorRef} onClick={(event) => event.stopPropagation()}>
      <button
        ref={triggerRef}
        type="button"
        className={`${styles.trigger} ${compact ? styles.triggerCompact : ''} ${open ? styles.triggerOpen : ''}`}
        onClick={handleTriggerClick}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t.feed.share}
        title={t.feed.share}
      >
        <svg
          viewBox="0 0 24 24"
          width={compact ? 14 : 15}
          height={compact ? 14 : 15}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7" />
          <path d="m16 6-4-4-4 4" />
          <path d="M12 2v13" />
        </svg>
        <span className={styles.triggerLabel}>{t.feed.share}</span>
      </button>

      {open && typeof document !== 'undefined'
        ? createPortal(
            <div
              ref={menuRef}
              className={styles.menu}
              role="menu"
              aria-label={t.feed.shareTitle}
              style={
                menuPos
                  ? { top: menuPos.top, left: menuPos.left }
                  : { top: 0, left: 0, visibility: 'hidden' }
              }
              onClick={(event) => event.stopPropagation()}
            >
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                role="menuitem"
                className={styles.menuItem}
                onClick={(event) => {
                  event.stopPropagation();
                  setOpen(false);
                }}
              >
                <svg
                  className={styles.itemIcon}
                  viewBox="0 0 24 24"
                  width="16"
                  height="16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M3 21l1.65-3.8a9 9 0 1 1 3.4 2.9L3 21Z" />
                  <path d="M9 10a.5.5 0 0 0 1 0V9a.5.5 0 0 0-1 0v1a5 5 0 0 0 5 5h1a.5.5 0 0 0 0-1h-1a.5.5 0 0 0 0 1" />
                </svg>
                <span>{t.feed.shareWhatsApp}</span>
              </a>

              <a
                href={xHref}
                target="_blank"
                rel="noopener noreferrer"
                role="menuitem"
                className={styles.menuItem}
                onClick={(event) => {
                  event.stopPropagation();
                  setOpen(false);
                }}
              >
                <svg
                  className={styles.itemIcon}
                  viewBox="0 0 24 24"
                  width="15"
                  height="15"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                </svg>
                <span>{t.feed.shareX}</span>
              </a>

              <a
                href={facebookHref}
                target="_blank"
                rel="noopener noreferrer"
                role="menuitem"
                className={styles.menuItem}
                onClick={(event) => {
                  event.stopPropagation();
                  setOpen(false);
                }}
              >
                <svg
                  className={styles.itemIcon}
                  viewBox="0 0 24 24"
                  width="16"
                  height="16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />
                </svg>
                <span>{t.feed.shareFacebook}</span>
              </a>

              <a
                href={telegramHref}
                target="_blank"
                rel="noopener noreferrer"
                role="menuitem"
                className={styles.menuItem}
                onClick={(event) => {
                  event.stopPropagation();
                  setOpen(false);
                }}
              >
                <svg
                  className={styles.itemIcon}
                  viewBox="0 0 24 24"
                  width="16"
                  height="16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="m22 2-7 20-4-9-9-4Z" />
                  <path d="M22 2 11 13" />
                </svg>
                <span>{t.feed.shareTelegram}</span>
              </a>

              <div className={styles.divider} role="separator" />

              {canNativeShare ? (
                <button
                  type="button"
                  role="menuitem"
                  className={styles.menuItem}
                  onClick={handleNativeShare}
                >
                  <svg
                    className={styles.itemIcon}
                    viewBox="0 0 24 24"
                    width="16"
                    height="16"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.9"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <circle cx="18" cy="5" r="3" />
                    <circle cx="6" cy="12" r="3" />
                    <circle cx="18" cy="19" r="3" />
                    <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
                    <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
                  </svg>
                  <span>{t.feed.shareNative}</span>
                </button>
              ) : null}

              {photoUrl ? (
                <button
                  type="button"
                  role="menuitem"
                  className={styles.menuItem}
                  onClick={handleDownloadPhoto}
                >
                  <svg
                    className={styles.itemIcon}
                    viewBox="0 0 24 24"
                    width="16"
                    height="16"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.9"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                    <path d="m7 10 5 5 5-5" />
                    <path d="M12 15V3" />
                  </svg>
                  <span>{t.feed.shareDownloadPhoto}</span>
                </button>
              ) : null}

              <button
                type="button"
                role="menuitem"
                className={styles.menuItem}
                onClick={handleCopyViralFormat}
              >
                <svg
                  className={styles.itemIcon}
                  viewBox="0 0 24 24"
                  width="16"
                  height="16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M3 11v2a1 1 0 0 0 1 1h3l8 5V5L7 10H4a1 1 0 0 0-1 1Z" />
                  <path d="M19 9a5 5 0 0 1 0 6" />
                </svg>
                <span>{locale === 'en' ? 'Copy Viral Caption' : 'Salin Teks Viralkan'}</span>
              </button>

              <button
                type="button"
                role="menuitem"
                className={styles.menuItem}
                onClick={handleCopyLink}
              >
                <svg
                  className={styles.itemIcon}
                  viewBox="0 0 24 24"
                  width="16"
                  height="16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
                  <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
                </svg>
                <span>{t.feed.shareCopyLink}</span>
              </button>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
