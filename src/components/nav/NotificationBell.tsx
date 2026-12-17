'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { NotificationItem, NotificationsPayload } from '@/features/reports/types';
import { resolveApiErrorMessage, type ApiErrorPayload } from '@/lib/api-error';
import { shouldApplyOwnedResponse, useDummyUser, useSessionCheckPending } from '@/lib/dummy-auth';
import { formatRelativeTime } from '@/lib/format';
import { initialsForName, useI18n } from '@/lib/preferences-store';
import { pushToast } from '@/lib/toast-store';
import styles from './NotificationBell.module.css';

const REFRESH_EVENT = 'kfj-notifications-refresh';

export function NotificationBell({ fullPage = false }: { fullPage?: boolean }) {
  const user = useDummyUser();
  const sessionCheckPending = useSessionCheckPending();
  const { locale, t } = useI18n();
  const isEn = locale === 'en';

  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadErrorPayload, setLoadErrorPayload] = useState<ApiErrorPayload | null>(null);
  const markingAllRef = useRef(false);
  const fetchSeqRef = useRef(0);
  const ownerIdRef = useRef<string | null>(null);
  const [brokenAvatarIds, setBrokenAvatarIds] = useState<Set<string>>(new Set());
  const [fetched, setFetched] = useState<{
    ownerId: string;
    unreadCount: number;
    items: NotificationItem[];
  } | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Logout / account switch: dropdown, badge and fetched items from the
  // previous account are cleared immediately, and any in-flight fetch for
  // that account is invalidated by the sequence bump.
  const [prevOwnerId, setPrevOwnerId] = useState<string | null | undefined>(undefined);
  if (prevOwnerId !== (user?.id ?? null)) {
    setPrevOwnerId(user?.id ?? null);
    setFetched(null);
    setOpen(false);
    setLoadFailed(false);
    setLoadErrorPayload(null);
    setLoading(false);
    setBrokenAvatarIds(new Set());
  }

  useEffect(() => {
    ownerIdRef.current = user?.id ?? null;
    fetchSeqRef.current += 1;
  }, [user?.id]);

  const data: NotificationsPayload =
    user && fetched?.ownerId === user.id
      ? { unreadCount: fetched.unreadCount, items: fetched.items }
      : { unreadCount: 0, items: [] };

  const fetchNotifications = useCallback(
    async (quiet = true) => {
      if (!user) return;
      const targetUserId = user.id;
      const seq = fetchSeqRef.current + 1;
      fetchSeqRef.current = seq;
      const stillOwned = () =>
        shouldApplyOwnedResponse({
          startedOwnerId: targetUserId,
          currentOwnerId: ownerIdRef.current,
          startedSeq: seq,
          currentSeq: fetchSeqRef.current,
        });
      if (!quiet) setLoading(true);
      try {
        const res = await fetch(`/api/notifications?limit=${fullPage ? 50 : 25}`, {
          method: 'GET',
          credentials: 'same-origin',
          cache: 'no-store',
        });
        if (!res.ok) {
          const errPayload = (await res.json().catch(() => ({}))) as {
            error?: string;
            code?: string;
          };
          const failure = new Error('notifications_load_failed') as Error & {
            payload?: ApiErrorPayload;
          };
          failure.payload = errPayload;
          throw failure;
        }
        const payload = (await res.json()) as NotificationsPayload & { userId?: unknown };
        // Stale response for the previous account never revives its badge.
        if (!stillOwned()) return;
        if (typeof payload.userId === 'string' && payload.userId !== targetUserId) return;
        setLoadFailed(false);
        setLoadErrorPayload(null);
        setFetched({
          ownerId: targetUserId,
          unreadCount: Number(payload.unreadCount ?? 0),
          items: Array.isArray(payload.items) ? payload.items : [],
        });
      } catch (error) {
        if (stillOwned() && (fullPage || !quiet)) {
          setLoadFailed(true);
          setLoadErrorPayload((error as { payload?: ApiErrorPayload } | null)?.payload ?? null);
        }
      } finally {
        if (!quiet && stillOwned()) setLoading(false);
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

  if (!user && fullPage) {
    return (
      <div className={styles.page}>
        <div className={styles.pagePanel}>
          <div className={styles.header}>
            <div className={styles.titleCluster}>
              <h1 className={styles.pageTitle}>{t.common.notifications}</h1>
            </div>
          </div>
          <div className={styles.body}>
            <div className={styles.emptyState} role={sessionCheckPending ? 'status' : 'alert'}>
              {sessionCheckPending ? (
                <span>{isEn ? 'Loading notifications...' : 'Memuat notifikasi...'}</span>
              ) : (
                <>
                  <strong>{t.auth.loginRequiredNotifications}</strong>
                  <Link href="/masuk" className={styles.markAllBtn}>
                    {t.auth.signIn}
                  </Link>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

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

    const ownerAtClick = user?.id ?? null;
    setFetched((prev) =>
      prev && prev.ownerId === ownerAtClick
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
      if (res.ok && ownerIdRef.current === ownerAtClick) {
        window.dispatchEvent(new Event(REFRESH_EVENT));
      }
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
        if (ownerIdRef.current === prevSnapshot.ownerId) {
          setFetched(prevSnapshot);
          const errPayload = (await res.json().catch(() => ({}))) as {
            error?: string;
            code?: string;
          };
          pushToast(
            resolveApiErrorMessage(errPayload, locale, t.errors.codes.notifications_failed),
            'accent',
          );
        }
      } else if (fullPage && ownerIdRef.current === prevSnapshot.ownerId) {
        window.dispatchEvent(new Event(REFRESH_EVENT));
      }
    } catch {
      if (ownerIdRef.current === prevSnapshot.ownerId) setFetched(prevSnapshot);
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
      return isEn ? 'replied to your comment' : 'membalas komentar Anda';
    }
    if (item.type === 'region_new_report') {
      const region = item.regionDisplayName ?? item.regionSlug ?? '';
      return isEn
        ? `posted a new report in ${region}, a region you follow`
        : `membuat laporan baru di ${region}, wilayah yang Anda ikuti`;
    }
    return isEn ? 'commented on your report' : 'mengomentari laporan Anda';
  };

  const title = t.common.notifications;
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
              : t.common.notifications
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
                <strong>
                  {resolveApiErrorMessage(
                    loadErrorPayload,
                    locale,
                    t.errors.codes.notifications_failed,
                  )}
                </strong>
                <button
                  type="button"
                  className={styles.markAllBtn}
                  onClick={() => void fetchNotifications(false)}
                >
                  {t.common.retry}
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
                    : 'Dukungan warga, komentar baru, dan laporan baru di wilayah yang Anda ikuti akan muncul di sini.'}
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
                          data-actor-id={item.actorId}
                        >
                          {item.type === 'report_upvote' ? (
                            '▲'
                          ) : (item as { actorAvatarUrl?: string | null }).actorAvatarUrl &&
                            !brokenAvatarIds.has(item.id) ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={
                                (item as { actorAvatarUrl?: string | null }).actorAvatarUrl ?? ''
                              }
                              alt=""
                              style={{
                                width: '100%',
                                height: '100%',
                                objectFit: 'cover',
                                borderRadius: 'inherit',
                              }}
                              onError={() =>
                                setBrokenAvatarIds((prev) => new Set(prev).add(item.id))
                              }
                            />
                          ) : (
                            initialsForName(item.actorName)
                          )}
                        </span>

                        <div className={styles.itemContent}>
                          <p className={styles.itemHeadline} style={{ overflowWrap: 'anywhere' }}>
                            <strong>{item.actorName}</strong> {describeNotification(item)}
                          </p>
                          <p
                            className={styles.itemReportTitle}
                            style={{ overflowWrap: 'anywhere' }}
                          >
                            {item.reportTitle}
                          </p>
                          {item.messagePreview ? (
                            <p className={styles.itemPreview} style={{ overflowWrap: 'anywhere' }}>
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
