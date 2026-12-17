'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { NotificationItem, NotificationsPayload } from '@/features/reports/types';
import { useDummyUser } from '@/lib/dummy-auth';
import { formatRelativeTime } from '@/lib/format';
import {
  hasExplicitPinnedRegions,
  syncFollowedRegionsToServer,
  useI18n,
  usePreferences,
} from '@/lib/preferences-store';
import styles from './NotificationBell.module.css';

const REFRESH_EVENT = 'kfj-notifications-refresh';

function getActorInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]?.charAt(0) ?? ''}${parts[1]?.charAt(0) ?? ''}`.toUpperCase();
  }
  return (parts[0] ?? 'WJ').slice(0, 2).toUpperCase();
}

export function NotificationBell({ fullPage = false }: { fullPage?: boolean }) {
  const user = useDummyUser();
  const prefs = usePreferences();
  const { locale } = useI18n();
  const isEn = locale === 'en';

  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const markingAllRef = useRef(false);
  const [fetched, setFetched] = useState<{
    ownerId: string;
    unreadCount: number;
    items: NotificationItem[];
  } | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const data: NotificationsPayload =
    user && fetched?.ownerId === user.id
      ? { unreadCount: fetched.unreadCount, items: fetched.items }
      : { unreadCount: 0, items: [] };

  const fetchNotifications = useCallback(
    async (quiet = true) => {
      if (!user) return;
      const targetUserId = user.id;
      if (!quiet) setLoading(true);
      try {
        const res = await fetch(`/api/notifications?limit=${fullPage ? 50 : 25}`, {
          method: 'GET',
          credentials: 'same-origin',
          cache: 'no-store',
        });
        if (!res.ok) throw new Error('Failed to load notifications');
        const payload = (await res.json()) as NotificationsPayload;
        setLoadFailed(false);
        setFetched({
          ownerId: targetUserId,
          unreadCount: Number(payload.unreadCount ?? 0),
          items: Array.isArray(payload.items) ? payload.items : [],
        });
      } catch {
        if (fullPage || !quiet) setLoadFailed(true);
      } finally {
        if (!quiet) setLoading(false);
      }
    },
    [fullPage, user],
  );

  useEffect(() => {
    if (!user) {
      return;
    }

    const initialTimer = window.setTimeout(() => {
      void fetchNotifications(true);
    }, 0);

    const handleRefresh = () => {
      void fetchNotifications(true);
    };
    const handleFocus = () => {
      if (document.visibilityState === 'visible') {
        void fetchNotifications(true);
      }
    };

    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void fetchNotifications(true);
      }
    }, 45_000);

    window.addEventListener(REFRESH_EVENT, handleRefresh);
    document.addEventListener('visibilitychange', handleFocus);
    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(interval);
      window.removeEventListener(REFRESH_EVENT, handleRefresh);
      document.removeEventListener('visibilitychange', handleFocus);
    };
  }, [user, fetchNotifications]);

  // Keep the server copy of followed regions in sync for region notifications.
  const pinnedKey = prefs.pinnedRegions.join(',');
  useEffect(() => {
    if (!user || !hasExplicitPinnedRegions()) return;
    syncFollowedRegionsToServer(pinnedKey ? pinnedKey.split(',') : []);
  }, [user, pinnedKey]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  if (!user && !fullPage) return null;

  const handleToggle = () => {
    const next = !open;
    setOpen(next);
    if (next) {
      void fetchNotifications(false);
    }
  };

  const handleMarkItemRead = async (item: NotificationItem) => {
    setOpen(false);
    if (item.isRead) return;

    setFetched((prev) =>
      prev
        ? {
            ownerId: prev.ownerId,
            unreadCount: Math.max(0, prev.unreadCount - 1),
            items: prev.items.map((n) => (n.id === item.id ? { ...n, isRead: true } : n)),
          }
        : prev,
    );

    try {
      const res = await fetch('/api/notifications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: item.id }),
      });
      if (res.ok) window.dispatchEvent(new Event(REFRESH_EVENT));
    } catch {
      // Non-blocking read receipt
    }
  };

  const handleMarkAllRead = async () => {
    if (markingAllRef.current || data.unreadCount === 0 || !fetched) return;
    markingAllRef.current = true;
    setMarkingAll(true);
    const prevSnapshot = fetched;

    setFetched({
      ownerId: fetched.ownerId,
      unreadCount: 0,
      items: fetched.items.map((n) => ({ ...n, isRead: true })),
    });

    try {
      const res = await fetch('/api/notifications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      if (!res.ok) {
        setFetched(prevSnapshot);
      } else if (fullPage) {
        window.dispatchEvent(new Event(REFRESH_EVENT));
      }
    } catch {
      setFetched(prevSnapshot);
    } finally {
      markingAllRef.current = false;
      setMarkingAll(false);
    }
  };

  const describeNotification = (item: NotificationItem): string => {
    if (item.type === 'report_upvote') {
      return isEn ? 'supported your report' : 'mendukung laporanmu';
    }
    if (item.type === 'comment_reply') {
      return isEn ? 'replied to your comment' : 'membalas komentarmu';
    }
    if (item.type === 'region_new_report') {
      const region = item.regionDisplayName ?? item.regionSlug ?? '';
      return isEn
        ? `posted a new report in ${region}, a region you follow`
        : `membuat laporan baru di ${region}, wilayah yang kamu ikuti`;
    }
    return isEn ? 'commented on your report' : 'mengomentari laporanmu';
  };

  const title = isEn ? 'Notifications' : 'Notifikasi';
  const badgeText = data.unreadCount > 9 ? '9+' : String(data.unreadCount);

  return (
    <div className={fullPage ? styles.page : styles.anchor} ref={containerRef}>
      {!fullPage ? (
        <button
          type="button"
          className={`${styles.bellBtn} ${open ? styles.bellBtnActive : ''}`}
          onClick={handleToggle}
          aria-expanded={open}
          aria-haspopup="dialog"
          aria-label={
            data.unreadCount > 0
              ? isEn
                ? `Notifications (${data.unreadCount} unread)`
                : `Notifikasi (${data.unreadCount} belum dibaca)`
              : isEn
                ? 'Notifications'
                : 'Notifikasi'
          }
        >
          <svg
            viewBox="0 0 24 24"
            width="19"
            height="19"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M6.5 9.5a5.5 5.5 0 0 1 11 0c0 4.5 2 6 2 6H4.5s2-1.5 2-6Z" />
            <path d="M10 19a2 2 0 0 0 4 0" />
          </svg>
          {data.unreadCount > 0 ? (
            <span className={`${styles.badge} mono`} aria-hidden="true">
              {badgeText}
            </span>
          ) : null}
        </button>
      ) : null}

      {open || fullPage ? (
        <div
          className={fullPage ? styles.pagePanel : styles.popover}
          role={fullPage ? undefined : 'dialog'}
          aria-label={fullPage ? undefined : title}
        >
          <div className={styles.header}>
            <div className={styles.titleCluster}>
              {fullPage ? (
                <h1 className={styles.pageTitle}>{title}</h1>
              ) : (
                <Link
                  href="/notifikasi"
                  className={styles.titleLink}
                  onClick={() => setOpen(false)}
                >
                  <h2 className={styles.title}>{title}</h2>
                  <span aria-hidden="true">↗</span>
                </Link>
              )}
              {data.unreadCount > 0 ? (
                <span className={`${styles.unreadPill} mono`}>{data.unreadCount}</span>
              ) : null}
            </div>
            {data.unreadCount > 0 ? (
              <button
                type="button"
                className={styles.markAllBtn}
                disabled={markingAll}
                onClick={handleMarkAllRead}
              >
                {isEn ? 'Mark all read' : 'Tandai dibaca'}
              </button>
            ) : null}
          </div>

          <div className={styles.body}>
            {(loading || (fullPage && !fetched && !loadFailed)) && data.items.length === 0 ? (
              <div className={styles.emptyState} role="status">
                <span>{isEn ? 'Loading notifications...' : 'Memuat notifikasi...'}</span>
              </div>
            ) : loadFailed && data.items.length === 0 ? (
              <div className={styles.emptyState} role="alert">
                <strong>{isEn ? 'Could not load notifications' : 'Gagal memuat notifikasi'}</strong>
                <button
                  type="button"
                  className={styles.markAllBtn}
                  onClick={() => void fetchNotifications(false)}
                >
                  {isEn ? 'Try again' : 'Coba lagi'}
                </button>
              </div>
            ) : data.items.length === 0 ? (
              <div className={styles.emptyState}>
                <svg
                  viewBox="0 0 24 24"
                  width="24"
                  height="24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M6.5 9.5a5.5 5.5 0 0 1 11 0c0 4.5 2 6 2 6H4.5s2-1.5 2-6Z" />
                  <path d="M10 19a2 2 0 0 0 4 0" />
                </svg>
                <strong>{isEn ? 'All caught up' : 'Belum ada notifikasi'}</strong>
                <span>
                  {isEn
                    ? 'Support votes, new comments, and new reports in regions you follow will show up here.'
                    : 'Dukungan warga, komentar baru, dan laporan baru di wilayah yang kamu ikuti akan muncul di sini.'}
                </span>
              </div>
            ) : (
              <ul className={styles.list}>
                {data.items.map((item) => {
                  const href = item.commentId
                    ? `/laporan/${item.reportId}#komentar`
                    : `/laporan/${item.reportId}`;
                  return (
                    <li key={item.id} className={styles.item}>
                      <Link
                        href={href}
                        className={`${styles.itemLink} ${!item.isRead ? styles.itemUnread : ''}`}
                        onClick={() => {
                          void handleMarkItemRead(item);
                        }}
                      >
                        <span
                          className={`${styles.actorAvatar} ${
                            item.type === 'report_upvote' ? styles.actorAvatarVote : ''
                          } mono`}
                          aria-hidden="true"
                        >
                          {item.type === 'report_upvote' ? '▲' : getActorInitials(item.actorName)}
                        </span>

                        <div className={styles.itemContent}>
                          <p className={styles.itemHeadline}>
                            <strong>{item.actorName}</strong> {describeNotification(item)}
                          </p>
                          <p className={styles.itemReportTitle}>{item.reportTitle}</p>
                          {item.messagePreview ? (
                            <p className={styles.itemPreview}>
                              &ldquo;{item.messagePreview}&rdquo;
                            </p>
                          ) : null}
                          <time className={`${styles.itemTime} mono`} dateTime={item.createdAt}>
                            {formatRelativeTime(item.createdAt, locale)}
                          </time>
                        </div>

                        {!item.isRead ? (
                          <span className={styles.unreadDot} aria-hidden="true" />
                        ) : null}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className={styles.footer}>
            {fullPage ? (
              <span>
                {isEn ? 'Up to 50 notifications are kept' : 'Maksimal 50 notifikasi tersimpan'}
              </span>
            ) : (
              <Link href="/notifikasi" className={styles.markAllBtn} onClick={() => setOpen(false)}>
                {isEn ? 'View all notifications' : 'Lihat semua notifikasi'}
              </Link>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
