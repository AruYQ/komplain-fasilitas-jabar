'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, FlairBadge, SeedBadge, StatusBadge } from '@/components/ui/Primitives';
import { SkeletonImage } from '@/components/ui/SkeletonImage';
import type { ReportCommentItem, ReportDetailItem } from '@/features/reports/types';
import {
  legalStatusTargets,
  statusChangeNeedsReason,
  STATUS_REASON_MIN_LENGTH,
  type ReportStatus,
} from '@/lib/constants';
import { useDummyUser } from '@/lib/dummy-auth';
import { isModeratorRole } from '@/lib/dummy-personas-utils';
import { formatRelativeTime } from '@/lib/format';
import {
  canFlagContent,
  editedAtOf,
  hasEditedMarker,
  initialsForName,
  isReportInteractionLocked,
  replyDepthAllowsReply,
  useI18n,
} from '@/lib/preferences-store';
import { recordRecentPost } from '@/lib/recent-posts-store';
import { downloadImage } from '@/lib/download-image';
import { resolveApiErrorMessage } from '@/lib/api-error';
import { pushToast } from '@/lib/toast-store';
import { PhotoCarousel } from './PhotoCarousel';
import { ReportEditDialog } from './ReportEditDialog';
import { ShareMenu } from './ShareMenu';
import { VotePill } from './VotePill';
import styles from './ReportDetailView.module.css';

const MILESTONE_STEPS: readonly ReportStatus[] = ['baru', 'terverifikasi', 'ditangani', 'selesai'];

type CompareMode = 'after' | 'before' | 'compare';

interface CommentNode {
  item: ReportCommentItem;
  children: CommentNode[];
}

function buildCommentTree(comments: ReportCommentItem[]): CommentNode[] {
  const map = new Map<string, CommentNode>();
  const roots: CommentNode[] = [];
  for (const item of comments) {
    map.set(item.id, { item, children: [] });
  }
  for (const item of comments) {
    const node = map.get(item.id);
    if (!node) continue;
    if (item.parentId && map.has(item.parentId)) {
      map.get(item.parentId)!.children.push(node);
    } else {
      roots.push(node);
    }
  }
  return roots;
}

function countDescendants(node: CommentNode): number {
  let total = 1;
  for (const child of node.children) {
    total += countDescendants(child);
  }
  return total;
}

function getRegionInitials(displayName: string): string {
  const cleaned = displayName.replace(/^(Kota|Kab\.|Kabupaten)\s+/i, '').trim();
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0]![0] ?? ''}${words[1]![0] ?? ''}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase() || 'JB';
}

export function ReportDetailView({
  initialReport,
  ownerSessionId,
}: {
  initialReport: ReportDetailItem;
  ownerSessionId: string | null;
}) {
  const router = useRouter();
  const user = useDummyUser();
  const { locale, t } = useI18n();
  const [report, setReport] = useState<ReportDetailItem>(initialReport);
  const [editing, setEditing] = useState(false);
  const postMenuButtonRef = useRef<HTMLButtonElement>(null);
  const canEdit =
    user &&
    (user.id === ownerSessionId || user.id === report.authorId) &&
    !report.isSeed &&
    (report.status === 'baru' || report.status === 'terverifikasi');
  const lockKind = isReportInteractionLocked({ status: report.status, isSeed: report.isSeed });
  const lockedReason = lockKind === 'seed' ? t.feed.lockedSeed : t.feed.lockedResolved;
  const [brokenAvatarSrcs, setBrokenAvatarSrcs] = useState<Set<string>>(new Set());
  const markAvatarBroken = (src: string) => setBrokenAvatarSrcs((prev) => new Set(prev).add(src));

  // Interactive Before/After viewer state
  const [compareMode, setCompareMode] = useState<CompareMode>('compare');
  const [splitPct, setSplitPct] = useState(50);
  const compareStageRef = useRef<HTMLDivElement | null>(null);
  const draggingSplitRef = useRef(false);

  // Menus & collapsible sections
  const [postMenuOpen, setPostMenuOpen] = useState(false);
  const [openCommentMenuId, setOpenCommentMenuId] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [modPanelOpen, setModPanelOpen] = useState(false);

  // Comment composer & tree state
  const [composerExpanded, setComposerExpanded] = useState(false);
  const [commentBody, setCommentBody] = useState('');
  const [postingComment, setPostingComment] = useState(false);
  const [replyTargetId, setReplyTargetId] = useState<string | null>(null);
  const [replyBody, setReplyBody] = useState('');
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(new Set());
  const commentTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Flag modal state
  const [flagTarget, setFlagTarget] = useState<{ type: 'report' | 'comment'; id: string } | null>(
    null,
  );
  const [flagReason, setFlagReason] = useState('');
  const [submittingFlag, setSubmittingFlag] = useState(false);

  // Hide comment modal state (replaces window.prompt)
  const [hideTargetId, setHideTargetId] = useState<string | null>(null);
  const [hideMode, setHideMode] = useState<'hide' | 'unhide'>('hide');
  const [hideReason, setHideReason] = useState('');
  const [hidingComment, setHidingComment] = useState(false);

  // Fullscreen photo lightbox
  const [lightbox, setLightbox] = useState<{
    photos: Array<{ src: string; caption: string }>;
    index: number;
  } | null>(null);
  const lightboxPhoto = lightbox ? lightbox.photos[lightbox.index] : null;
  const setLightboxPhoto = (value: null) => setLightbox(value);
  const lightboxTouchX = useRef<number | null>(null);

  // Moderator quick status state. Default to the first legal transition so
  // Save never starts on the current (illegal same-status) value.
  const [nextStatus, setNextStatus] = useState<ReportStatus>(
    () => legalStatusTargets(report.status, report.statusBeforeHide)[0] ?? report.status,
  );
  const [statusNote, setStatusNote] = useState('');
  const [proofPhoto, setProofPhoto] = useState<{
    storagePath: string;
    thumbPath: string;
    blurDataUrl?: string;
  } | null>(null);
  const [uploadingProof, setUploadingProof] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const proofInputRef = useRef<HTMLInputElement | null>(null);
  const postMenuRef = useRef<HTMLDivElement | null>(null);

  const isMod = isModeratorRole(user?.role);
  const legalTargets = legalStatusTargets(report.status, report.statusBeforeHide);
  // Derive the effective selection so a status change (e.g. after Save)
  // never leaves the panel pointing at a now-illegal target.
  const effectiveNextStatus = legalTargets.includes(nextStatus)
    ? nextStatus
    : (legalTargets[0] ?? report.status);
  const statusNeedsReason = statusChangeNeedsReason(report.status, effectiveNextStatus);
  const statusNeedsProof = effectiveNextStatus === 'selesai';

  const commentTree = useMemo(() => buildCommentTree(report.comments), [report.comments]);

  const initialPhotos = report.photos.filter((p) => p.kind === 'awal');
  const proofPhotos = report.photos.filter((p) => p.kind === 'bukti_selesai');
  const followUpPhotos = report.photos.filter((p) => p.kind === 'susulan');

  const hasBeforeAfter = report.status === 'selesai' && proofPhotos.length > 0;
  const hasBothBeforeAfter = hasBeforeAfter && initialPhotos.length > 0;

  // Prevent duplicate rendering of initialPhotos[0] when shown inside the Before/After viewer
  const secondaryPhotos = hasBeforeAfter
    ? [...initialPhotos.slice(1), ...followUpPhotos, ...proofPhotos.slice(1)]
    : [...initialPhotos, ...followUpPhotos];

  const activeMilestoneIndex = MILESTONE_STEPS.indexOf(report.status);

  // Record viewed report in recent posts external store
  useEffect(() => {
    const thumbPath = report.primaryPhoto?.thumbPath ?? report.photos[0]?.thumbPath ?? null;
    recordRecentPost({
      id: report.id,
      title: report.title,
      regionSlug: report.regionSlug,
      regionDisplayName: report.regionDisplayName,
      voteCount: report.voteCount,
      commentCount: report.commentCount,
      thumbPath,
      isSeed: report.isSeed,
    });
  }, [
    report.id,
    report.title,
    report.regionSlug,
    report.regionDisplayName,
    report.voteCount,
    report.commentCount,
    report.primaryPhoto?.thumbPath,
    report.photos,
    report.isSeed,
  ]);

  // Close menus & modals on Escape or outside click
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
        setLightbox((current) =>
          current
            ? {
                ...current,
                index: Math.max(
                  0,
                  Math.min(
                    current.photos.length - 1,
                    current.index + (event.key === 'ArrowRight' ? 1 : -1),
                  ),
                ),
              }
            : current,
        );
      }
      if (event.key === 'Escape') {
        setPostMenuOpen(false);
        setOpenCommentMenuId(null);
        setFlagTarget(null);
        setHideTargetId(null);
        setLightboxPhoto(null);
      }
    };

    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (postMenuRef.current && target && !postMenuRef.current.contains(target)) {
        setPostMenuOpen(false);
      }
      if (target && !target.closest('[data-comment-menu]')) {
        setOpenCommentMenuId(null);
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handlePointerDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handlePointerDown);
    };
  }, []);

  const updateSplitFromClientX = (clientX: number) => {
    const stage = compareStageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0) return;
    const rawPct = ((clientX - rect.left) / rect.width) * 100;
    setSplitPct(Math.max(5, Math.min(95, Math.round(rawPct))));
  };

  const handleSplitPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (compareMode !== 'compare' || !hasBothBeforeAfter) return;
    if ((event.target as HTMLElement).closest('button')) return;
    draggingSplitRef.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
    updateSplitFromClientX(event.clientX);
  };

  const handleSplitPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingSplitRef.current) return;
    updateSplitFromClientX(event.clientX);
  };

  const handleSplitPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingSplitRef.current) return;
    draggingSplitRef.current = false;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const handleShare = async () => {
    setPostMenuOpen(false);
    try {
      const url = window.location.href;
      if (!navigator.clipboard?.writeText) throw new Error('clipboard_unavailable');
      await navigator.clipboard.writeText(url);
      pushToast(t.feed.shareCopied);
    } catch {
      pushToast(window.location.href);
    }
  };

  const submitComment = async (parentId: string | null) => {
    const text = (parentId ? replyBody : commentBody).trim();
    if (!text) return;
    if (lockKind) {
      pushToast(lockedReason, 'accent');
      return;
    }

    if (!user) {
      pushToast(t.auth.loginRequiredComment, 'accent');
      window.dispatchEvent(new Event('kfj-open-auth'));
      return;
    }

    setPostingComment(true);
    try {
      const res = await fetch(`/api/reports/${encodeURIComponent(report.id)}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body: text, parentId }),
      });
      const data = (await res.json()) as ReportCommentItem & { error?: string };
      if (!res.ok) {
        pushToast(
          resolveApiErrorMessage(
            data,
            locale,
            locale === 'en' ? 'Failed to post comment.' : 'Gagal mengirim komentar.',
          ),
          'accent',
        );
        return;
      }

      setReport((prev) => ({
        ...prev,
        comments: [...prev.comments, data],
        commentCount: prev.commentCount + 1,
      }));
      if (parentId) {
        setReplyBody('');
        setReplyTargetId(null);
      } else {
        setCommentBody('');
        setComposerExpanded(false);
      }
      pushToast(locale === 'en' ? 'Comment posted.' : 'Komentar terkirim.');
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('kfj-notifications-refresh'));
      }
    } catch {
      pushToast(
        locale === 'en'
          ? 'Connection issue while posting comment.'
          : 'Koneksi bermasalah saat mengirim komentar.',
        'accent',
      );
    } finally {
      setPostingComment(false);
    }
  };

  const handleHideCommentSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!hideTargetId || hidingComment) return;
    const reason = hideReason.trim();
    if (reason.length < 5) return;

    setHidingComment(true);
    try {
      const isUnhide = hideMode === 'unhide';
      const res = await fetch(`/api/admin/comments/${encodeURIComponent(hideTargetId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        // Defensive: unhide fields are sent only in unhide mode; if the API
        // does not support it yet, its error is surfaced honestly below.
        body: JSON.stringify(isUnhide ? { reason, action: 'unhide', isHidden: false } : { reason }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        pushToast(
          resolveApiErrorMessage(
            data,
            locale,
            isUnhide
              ? locale === 'en'
                ? 'Failed to unhide comment.'
                : 'Gagal menampilkan lagi komentar.'
              : locale === 'en'
                ? 'Failed to hide comment.'
                : 'Gagal menyembunyikan komentar.',
          ),
          'accent',
        );
        return;
      }
      const hiddenId = hideTargetId;
      setReport((prev) => ({
        ...prev,
        comments: prev.comments.map((c) =>
          c.id === hiddenId
            ? isUnhide
              ? { ...c, isHidden: false, hiddenReason: null }
              : { ...c, isHidden: true, hiddenReason: reason }
            : c,
        ),
        commentCount: isUnhide ? prev.commentCount + 1 : Math.max(0, prev.commentCount - 1),
      }));
      setHideTargetId(null);
      setHideReason('');
      pushToast(
        isUnhide
          ? locale === 'en'
            ? 'Comment restored with audit note.'
            : 'Komentar ditampilkan lagi dengan catatan audit.'
          : locale === 'en'
            ? 'Comment hidden with audit note.'
            : 'Komentar disembunyikan dengan catatan audit.',
      );
    } catch {
      pushToast(
        locale === 'en' ? 'Connection issue.' : 'Koneksi bermasalah saat menyembunyikan komentar.',
        'accent',
      );
    } finally {
      setHidingComment(false);
    }
  };

  const handleFlagSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!flagTarget || submittingFlag) return;
    if (!user) {
      pushToast(t.auth.loginRequiredComment, 'accent');
      window.dispatchEvent(new Event('kfj-open-auth'));
      return;
    }

    setSubmittingFlag(true);
    try {
      const res = await fetch('/api/flags', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetType: flagTarget.type,
          targetId: flagTarget.id,
          reason: flagReason,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        pushToast(
          resolveApiErrorMessage(
            data,
            locale,
            locale === 'en' ? 'Failed to flag content.' : 'Gagal melaporkan konten.',
          ),
          'accent',
        );
        return;
      }
      pushToast(
        locale === 'en'
          ? 'Report sent to moderation queue.'
          : 'Aduan konten masuk ke antrean moderator.',
      );
      setFlagTarget(null);
      setFlagReason('');
    } catch {
      pushToast(
        locale === 'en' ? 'Connection issue.' : 'Koneksi bermasalah saat mengirim aduan.',
        'accent',
      );
    } finally {
      setSubmittingFlag(false);
    }
  };

  const handleProofUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploadingProof(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('kind', 'bukti_selesai');
      const res = await fetch('/api/upload', { method: 'POST', body: fd });
      const data = (await res.json()) as {
        storagePath: string;
        thumbPath: string;
        blurDataUrl?: string;
        error?: string;
      };
      if (!res.ok) {
        pushToast(
          resolveApiErrorMessage(
            data,
            locale,
            locale === 'en' ? 'Failed to upload proof.' : 'Gagal mengunggah bukti.',
          ),
          'accent',
        );
        return;
      }
      setProofPhoto(data);
      pushToast(
        locale === 'en'
          ? 'Proof photo ready (EXIF stripped).'
          : 'Foto bukti selesai siap dilampirkan (EXIF dibersihkan).',
      );
    } finally {
      setUploadingProof(false);
      event.target.value = '';
    }
  };

  const handleStatusUpdate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!legalTargets.includes(effectiveNextStatus)) {
      pushToast(
        locale === 'en'
          ? 'That status change is not allowed from the current status.'
          : 'Perubahan status itu tidak diizinkan dari status laporan saat ini.',
        'accent',
      );
      return;
    }
    if (statusNeedsReason && statusNote.trim().length < STATUS_REASON_MIN_LENGTH) {
      pushToast(
        locale === 'en'
          ? `A reason of at least ${STATUS_REASON_MIN_LENGTH} characters is required for this status change.`
          : `Alasan wajib diisi (min. ${STATUS_REASON_MIN_LENGTH} karakter) untuk perubahan status ini.`,
        'accent',
      );
      return;
    }
    if (statusNeedsProof && !proofPhoto) {
      pushToast(t.moderation.proofPhotoRequired, 'accent');
      return;
    }
    setUpdatingStatus(true);
    try {
      const res = await fetch(`/api/reports/${encodeURIComponent(report.id)}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          toStatus: effectiveNextStatus,
          note: statusNote.trim() ? statusNote : null,
          // Proof photo belongs only to the Resolved transition; sending a
          // stale upload with e.g. Hidden made the server reject the save.
          proofPhoto: statusNeedsProof ? proofPhoto : null,
        }),
      });
      const data = (await res.json()) as ReportDetailItem & { error?: string };
      if (!res.ok) {
        pushToast(
          resolveApiErrorMessage(
            data,
            locale,
            locale === 'en' ? 'Failed to update status.' : 'Gagal memperbarui status.',
          ),
          'accent',
        );
        return;
      }
      setReport(data);
      setStatusNote('');
      setProofPhoto(null);
      setModPanelOpen(false);
      pushToast(
        locale === 'en'
          ? `Status updated to ${t.status[data.status]}.`
          : `Status diperbarui ke ${t.status[data.status]}.`,
      );
    } finally {
      setUpdatingStatus(false);
    }
  };

  const toggleCollapse = (id: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const openExpandedComposer = () => {
    if (lockKind) {
      pushToast(lockedReason, 'accent');
      return;
    }
    if (!user) {
      pushToast(t.auth.loginRequiredComment, 'accent');
      window.dispatchEvent(new Event('kfj-open-auth'));
      return;
    }
    setComposerExpanded(true);
    window.setTimeout(() => {
      commentTextareaRef.current?.focus();
    }, 0);
  };

  const requestFlagModal = (target: { type: 'report' | 'comment'; id: string }) => {
    const targetAuthorId =
      target.type === 'report'
        ? report.authorId
        : report.comments.find((c) => c.id === target.id)?.authorId;
    if (!canFlagContent(user?.id, targetAuthorId)) return;
    if (!user) {
      pushToast(t.auth.loginRequiredComment, 'accent');
      window.dispatchEvent(new Event('kfj-open-auth'));
      return;
    }
    setFlagTarget(target);
  };

  const honestCaptionShort =
    locale === 'en'
      ? 'Community proof · Not an official agency statement'
      : 'Bukti komunitas · Bukan pernyataan resmi instansi';

  const renderCommentNode = (node: CommentNode, depth: number) => {
    const { item, children } = node;
    const isCollapsed = collapsedIds.has(item.id);
    const isReplyOpen = replyTargetId === item.id;
    const isMenuOpen = openCommentMenuId === item.id;
    const hiddenCount = countDescendants(node);
    const isAuthorMod = item.authorRole !== 'user';

    if (item.isHidden) {
      // Safe placeholder: no author, body, or reason leaks, but children of
      // a hidden parent stay reachable. Moderators may unhide with a reason.
      return (
        <div
          key={item.id}
          className={`${styles.commentNode} ${depth > 0 ? styles.commentNested : ''}`}
          data-depth={depth}
        >
          <div className={styles.commentGrid}>
            <div className={styles.commentRail}>
              <span className={styles.commentAvatar} aria-hidden="true">
                —
              </span>
            </div>
            <div className={styles.commentMain}>
              <p className={styles.commentBody} role="note">
                {t.detail.hiddenComment}
              </p>
              {isMod ? (
                <div className={styles.commentActions}>
                  <button
                    type="button"
                    className={styles.commentActionBtn}
                    onClick={() => {
                      setHideMode('unhide');
                      setHideReason('');
                      setHideTargetId(item.id);
                    }}
                  >
                    <span>{t.moderation.unhide}</span>
                  </button>
                </div>
              ) : null}
              {children.length > 0 ? (
                <div className={styles.childrenList}>
                  {children.map((child) => renderCommentNode(child, depth + 1))}
                </div>
              ) : null}
            </div>
          </div>
        </div>
      );
    }

    return (
      <div
        key={item.id}
        className={`${styles.commentNode} ${depth > 0 ? styles.commentNested : ''}`}
        data-depth={depth}
        style={{ marginLeft: depth > 0 ? `${Math.min(depth, 5) * 0.35}rem` : undefined }}
      >
        <div className={styles.commentGrid}>
          {/* Left rail: 24px circular user avatar (photo or initials) + clickable vertical thread line */}
          <div className={styles.commentRail}>
            {item.authorAvatarUrl && !brokenAvatarSrcs.has(item.authorAvatarUrl) ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={item.authorAvatarUrl}
                alt=""
                aria-hidden="true"
                className={styles.commentAvatarImg}
                onError={() => markAvatarBroken(item.authorAvatarUrl ?? '')}
              />
            ) : (
              <span
                className={`${styles.commentAvatar} ${isAuthorMod ? styles.commentAvatarMod : ''}`}
                aria-hidden="true"
              >
                {initialsForName(item.authorDisplayName)}
              </span>
            )}
            {!isCollapsed ? (
              <button
                type="button"
                className={styles.threadLineBtn}
                onClick={() => toggleCollapse(item.id)}
                aria-label={t.detail.collapseThread}
                title={t.detail.collapseThread}
              >
                <span className={styles.threadLine} />
              </button>
            ) : null}
          </div>

          <div className={styles.commentMain}>
            <div className={styles.commentMeta}>
              <Link
                href={`/u/${encodeURIComponent(item.authorUsername)}`}
                className={styles.commentAuthorLink}
                data-author-id={item.authorId}
                style={{ overflowWrap: 'anywhere' }}
              >
                {item.authorDisplayName}
              </Link>
              {hasEditedMarker(item) ? (
                <span className={`${styles.commentTime} mono`}>· {t.feed.edited}</span>
              ) : null}
              {isAuthorMod ? (
                <span className={styles.modRoleBadge}>
                  {item.authorRole === 'admin' ? 'Admin' : 'Mod'}
                </span>
              ) : null}
              <span className={styles.metaSep} aria-hidden="true">
                ·
              </span>
              <span className={`${styles.commentTime} mono`}>
                {formatRelativeTime(item.createdAt, locale)}
              </span>
              {isCollapsed ? (
                <button
                  type="button"
                  className={`${styles.expandChip} mono`}
                  onClick={() => toggleCollapse(item.id)}
                  aria-label={t.detail.expandThread}
                >
                  + {hiddenCount}
                </button>
              ) : null}
            </div>

            {!isCollapsed ? (
              <>
                <p className={styles.commentBody} style={{ overflowWrap: 'anywhere' }}>
                  {item.body}
                </p>

                <div className={styles.commentActions}>
                  {lockKind ? (
                    <span className={`${styles.commentTime}`} role="note">
                      {lockedReason}
                    </span>
                  ) : !replyDepthAllowsReply(depth) ? (
                    <span className={`${styles.commentTime}`} role="note">
                      {t.detail.replyDepthLimit}
                    </span>
                  ) : (
                    <button
                      type="button"
                      className={styles.commentActionBtn}
                      onClick={() => {
                        if (!user) {
                          pushToast(t.auth.loginRequiredComment, 'accent');
                          window.dispatchEvent(new Event('kfj-open-auth'));
                          return;
                        }
                        setReplyTargetId(isReplyOpen ? null : item.id);
                      }}
                    >
                      <svg
                        viewBox="0 0 24 24"
                        width="13"
                        height="13"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                      </svg>
                      <span>{t.detail.replyButton}</span>
                    </button>
                  )}

                  <div className={styles.menuAnchor} data-comment-menu>
                    <button
                      type="button"
                      className={styles.commentMoreBtn}
                      aria-label={
                        locale === 'en' ? 'More comment actions' : 'Aksi komentar lainnya'
                      }
                      aria-expanded={isMenuOpen}
                      aria-haspopup="menu"
                      onClick={() => setOpenCommentMenuId(isMenuOpen ? null : item.id)}
                    >
                      ⋯
                    </button>
                    {isMenuOpen ? (
                      <div className={styles.popoverMenu} role="menu">
                        {canFlagContent(user?.id, item.authorId) ? (
                          <button
                            type="button"
                            role="menuitem"
                            className={styles.popoverItem}
                            onClick={() => {
                              setOpenCommentMenuId(null);
                              requestFlagModal({ type: 'comment', id: item.id });
                            }}
                          >
                            {t.feed.flagContent}
                          </button>
                        ) : null}
                        {isMod ? (
                          <button
                            type="button"
                            role="menuitem"
                            className={`${styles.popoverItem} ${styles.popoverDanger}`}
                            onClick={() => {
                              setOpenCommentMenuId(null);
                              setHideMode('hide');
                              setHideReason('');
                              setHideTargetId(item.id);
                            }}
                          >
                            {locale === 'en' ? 'Hide comment' : 'Sembunyikan'}
                          </button>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                </div>

                {isReplyOpen ? (
                  <div className={styles.replyBox}>
                    <textarea
                      className={styles.replyTextarea}
                      rows={2}
                      placeholder={t.detail.replyPlaceholder}
                      value={replyBody}
                      onChange={(event) => setReplyBody(event.target.value)}
                      autoFocus
                    />
                    <div className={styles.replyBtns}>
                      <Button variant="ghost" size="sm" onClick={() => setReplyTargetId(null)}>
                        {locale === 'en' ? 'Cancel' : 'Batal'}
                      </Button>
                      <Button
                        variant="brand"
                        size="sm"
                        disabled={postingComment || !replyBody.trim()}
                        onClick={() => submitComment(item.id)}
                      >
                        {t.detail.replyButton}
                      </Button>
                    </div>
                  </div>
                ) : null}

                {children.length > 0 ? (
                  <div className={styles.childrenList}>
                    {children.map((child) => renderCommentNode(child, depth + 1))}
                  </div>
                ) : null}
              </>
            ) : null}
          </div>
        </div>
      </div>
    );
  };

  return (
    <article className={styles.surface}>
      {/* Slim top bar: Back link + Overflow menu so post metadata stays flush-left */}
      <div className={styles.topUtilityBar}>
        <Link href="/" className={styles.backBarBtn}>
          <svg
            viewBox="0 0 24 24"
            width="16"
            height="16"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="m15 18-6-6 6-6" />
          </svg>
          <span>{t.detail.backToFeed}</span>
        </Link>

        {/* Overflow menu: Share, Flag Content, Moderator Panel toggle */}
        <div className={styles.menuAnchor} ref={postMenuRef}>
          <button
            type="button"
            className={styles.overflowBtn}
            ref={postMenuButtonRef}
            aria-label={locale === 'en' ? 'More options' : 'Menu lainnya'}
            aria-expanded={postMenuOpen}
            aria-haspopup="menu"
            onClick={() => setPostMenuOpen((prev) => !prev)}
          >
            ⋯
          </button>

          {postMenuOpen ? (
            <div className={styles.popoverMenu} role="menu">
              {canEdit ? (
                <button
                  type="button"
                  role="menuitem"
                  className={styles.popoverItem}
                  onClick={() => {
                    setPostMenuOpen(false);
                    setEditing(true);
                  }}
                >
                  {t.reportEdit.title}
                </button>
              ) : null}
              <button
                type="button"
                role="menuitem"
                className={styles.popoverItem}
                onClick={handleShare}
              >
                {t.feed.share}
              </button>
              {canFlagContent(user?.id, report.authorId) ? (
                <button
                  type="button"
                  role="menuitem"
                  className={styles.popoverItem}
                  onClick={() => {
                    setPostMenuOpen(false);
                    requestFlagModal({ type: 'report', id: report.id });
                  }}
                >
                  {t.feed.flagContent}
                </button>
              ) : null}
              {isMod ? (
                <button
                  type="button"
                  role="menuitem"
                  className={`${styles.popoverItem} ${styles.popoverBrand}`}
                  onClick={() => {
                    setPostMenuOpen(false);
                    setModPanelOpen((prev) => !prev);
                  }}
                >
                  {locale === 'en' ? 'Moderator Panel' : 'Panel Moderator'}
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>

      {editing && canEdit ? (
        <ReportEditDialog
          report={report}
          onClose={() => {
            setEditing(false);
            postMenuButtonRef.current?.focus();
          }}
          onSaved={(content) => {
            setReport((current) => ({ ...current, ...content }));
            router.refresh();
          }}
        />
      ) : null}

      {/* Flush-left Post Header: Region · time · status, then u/username byline (no avatar) + location */}
      <header className={styles.postHeader}>
        <div className={styles.headerMeta}>
          <div className={styles.headerMetaTop}>
            <Link href={`/daerah/${report.regionSlug}`} className={styles.regionStrongLink}>
              <span className={styles.regionMiniBadge} aria-hidden="true">
                {getRegionInitials(report.regionDisplayName)}
              </span>
              <span>{report.regionDisplayName}</span>
            </Link>
            <span className={styles.metaSep} aria-hidden="true">
              ·
            </span>
            <span className={`${styles.relTime} mono`}>
              {formatRelativeTime(report.createdAt, locale)}
            </span>
            <StatusBadge status={report.status} label={t.status[report.status]} />
            {hasEditedMarker(report) ? (
              <span
                className={`${styles.relTime} mono`}
                title={
                  editedAtOf(report)
                    ? formatRelativeTime(editedAtOf(report) ?? '', locale)
                    : undefined
                }
              >
                · {t.feed.edited}
              </span>
            ) : null}
            {report.isSeed ? <SeedBadge label={t.feed.seedExample} /> : null}
          </div>

          <div className={styles.authorByline}>
            <Link
              href={`/u/${encodeURIComponent(report.authorUsername)}`}
              className={styles.authorBylineLink}
              data-author-id={report.authorId}
            >
              <span className="mono" style={{ overflowWrap: 'anywhere' }}>
                u/{report.authorUsername}
              </span>
            </Link>
            {report.districtName ? ` · Kec. ${report.districtName}` : ''}
            {report.locationLabel ? ` · ${report.locationLabel}` : ''}
          </div>
        </div>
      </header>

      {/* Main Post Body + Media */}
      <div className={styles.postSection}>
        <div className={styles.titleBlock}>
          <h1 className={styles.title} style={{ overflowWrap: 'anywhere' }}>
            {report.title}
          </h1>
          <div className={styles.flairRow}>
            <FlairBadge label={t.categories[report.categorySlug]} />
          </div>
        </div>

        <p className={styles.bodyText} style={{ overflowWrap: 'anywhere' }}>
          {report.body}
        </p>

        {/* Unified Interactive Before/After Photo Viewer (fixes duplicate image bug) */}
        {hasBeforeAfter ? (
          <div className={styles.mediaGroup}>
            <div
              ref={compareStageRef}
              className={`${styles.compareStage} ${
                hasBothBeforeAfter && compareMode === 'compare'
                  ? styles.compareStageInteractive
                  : ''
              }`}
              onPointerDown={handleSplitPointerDown}
              onPointerMove={handleSplitPointerMove}
              onPointerUp={handleSplitPointerUp}
              onPointerCancel={handleSplitPointerUp}
            >
              {hasBothBeforeAfter ? (
                <>
                  {/* Base image: After (or Before if mode==='before') */}
                  <SkeletonImage
                    src={
                      compareMode === 'before'
                        ? initialPhotos[0]!.storagePath
                        : proofPhotos[0]!.storagePath
                    }
                    alt={compareMode === 'before' ? t.detail.beforePhoto : t.detail.afterPhoto}
                    className={styles.stageImg}
                    loading="eager"
                    draggable={false}
                  />

                  {/* Clipped Before overlay for interactive split comparison */}
                  {compareMode === 'compare' ? (
                    <>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={initialPhotos[0]!.storagePath}
                        alt={t.detail.beforePhoto}
                        className={styles.stageBeforeOverlay}
                        style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
                        draggable={false}
                      />

                      <div
                        className={styles.splitDivider}
                        style={{ left: `${splitPct}%` }}
                        aria-hidden="true"
                      >
                        <span className={styles.splitHandle}>
                          <svg
                            viewBox="0 0 24 24"
                            width="14"
                            height="14"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2.4"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          >
                            <path d="m9 18-6-6 6-6" />
                            <path d="m15 6 6 6-6 6" />
                          </svg>
                        </span>
                      </div>

                      <input
                        type="range"
                        min={5}
                        max={95}
                        value={splitPct}
                        onChange={(event) => setSplitPct(Number(event.target.value))}
                        className={styles.splitRangeInput}
                        aria-label={
                          locale === 'en'
                            ? 'Before and after photo comparison slider'
                            : 'Geser perbandingan foto sebelum dan sesudah'
                        }
                      />

                      <span className={`${styles.cornerTag} ${styles.cornerTagLeft}`}>
                        {locale === 'en' ? 'Before' : 'Sebelum'}
                      </span>
                      <span className={`${styles.cornerTag} ${styles.cornerTagRight}`}>
                        {locale === 'en' ? 'After' : 'Sesudah'}
                      </span>
                    </>
                  ) : null}

                  {/* Segmented overlay toggle: Sesudah | Sebelum | Bandingkan */}
                  <div
                    className={styles.segmentedOverlay}
                    role="tablist"
                    aria-label={t.detail.beforeAfterTitle}
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={compareMode === 'after'}
                      className={`${styles.segBtn} ${compareMode === 'after' ? styles.segBtnActive : ''}`}
                      onClick={() => setCompareMode('after')}
                    >
                      {locale === 'en' ? 'After' : 'Sesudah'}
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={compareMode === 'before'}
                      className={`${styles.segBtn} ${compareMode === 'before' ? styles.segBtnActive : ''}`}
                      onClick={() => setCompareMode('before')}
                    >
                      {locale === 'en' ? 'Before' : 'Sebelum'}
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={compareMode === 'compare'}
                      className={`${styles.segBtn} ${compareMode === 'compare' ? styles.segBtnActive : ''}`}
                      onClick={() => setCompareMode('compare')}
                    >
                      {locale === 'en' ? 'Compare' : 'Bandingkan'}
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <SkeletonImage
                    src={proofPhotos[0]!.storagePath}
                    alt={t.detail.afterPhoto}
                    className={styles.stageImg}
                    loading="eager"
                  />
                  <span className={`${styles.cornerTag} ${styles.cornerTagRight}`}>
                    {locale === 'en' ? 'After' : 'Sesudah'}
                  </span>
                </>
              )}
            </div>

            <p className={styles.honestCaption} title={t.statusHonestNote}>
              <svg
                className={styles.honestIcon}
                viewBox="0 0 24 24"
                width="13"
                height="13"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="10" />
                <path d="m9 12 2 2 4-4" />
              </svg>
              <span>{honestCaptionShort}</span>
            </p>
          </div>
        ) : report.status === 'selesai' ? (
          <p className={styles.honestCaption} title={t.statusHonestNote}>
            <svg
              className={styles.honestIcon}
              viewBox="0 0 24 24"
              width="13"
              height="13"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="10" />
              <path d="m9 12 2 2 4-4" />
            </svg>
            <span>{honestCaptionShort}</span>
          </p>
        ) : null}

        {/* Photo carousel: swipe, buttons, dots. Before/after reports keep
            the compare stage above; remaining photos slide here. */}
        {secondaryPhotos.length > 0 ? (
          <PhotoCarousel
            key={secondaryPhotos.map((photo) => photo.id).join(',')}
            photos={secondaryPhotos.map((photo) => ({
              id: photo.id,
              src: photo.storagePath,
              blurDataUrl: photo.blurDataUrl,
              alt: report.title,
            }))}
            locale={locale}
            variant="detail"
            onOpen={(index) =>
              setLightbox({
                photos: secondaryPhotos.map((photo, idx) => ({
                  src: photo.storagePath,
                  caption:
                    photo.kind === 'bukti_selesai'
                      ? t.detail.afterPhoto
                      : `${report.title} (${idx + 1}/${secondaryPhotos.length})`,
                })),
                index,
              })
            }
          />
        ) : null}

        {/* Sleek Action Bar: VotePill + Comments pill + Share menu */}
        <div className={styles.actionRow}>
          <VotePill
            reportId={report.id}
            initialCount={report.voteCount}
            initialVote={report.viewerVote}
            locked={lockKind !== null}
            lockedReason={lockedReason}
            authorId={report.authorId}
          />

          <a href="#komentar" className={styles.actionChip}>
            <svg
              viewBox="0 0 24 24"
              width="15"
              height="15"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
            </svg>
            <span className="mono">{report.commentCount}</span>
          </a>

          <ShareMenu
            reportId={report.id}
            title={report.title}
            regionDisplayName={report.regionDisplayName}
            categoryName={t.categories[report.categorySlug]}
            voteCount={report.voteCount}
            photoUrl={report.primaryPhoto?.storagePath ?? report.photos[0]?.storagePath ?? null}
          />
        </div>
      </div>

      {/* Compact 1-Row Status Stepper + Expandable History Accordion */}
      <section className={styles.dividerSection} aria-label={t.detail.statusTimeline}>
        <div className={styles.stepperBar}>
          <ol className={styles.stepperDots} aria-label="Tahap penyelesaian">
            {MILESTONE_STEPS.map((step, idx) => {
              const reached = activeMilestoneIndex >= idx;
              const current = activeMilestoneIndex === idx;
              return (
                <li
                  key={step}
                  data-status={step}
                  className={`${styles.stepNode} ${reached ? styles.stepReached : ''} ${
                    current ? styles.stepCurrent : ''
                  }`}
                >
                  {idx > 0 ? (
                    <span
                      className={`${styles.stepTrack} ${reached ? styles.stepTrackReached : ''}`}
                      aria-hidden="true"
                    />
                  ) : null}
                  <span className={styles.stepDot} aria-hidden="true" />
                  <span className={styles.stepLabel}>{t.status[step]}</span>
                </li>
              );
            })}
          </ol>

          <button
            type="button"
            className={styles.historyToggle}
            onClick={() => setHistoryOpen((prev) => !prev)}
            aria-expanded={historyOpen}
          >
            <span>
              {locale === 'en' ? 'History' : 'Riwayat'} ({report.statusHistory.length})
            </span>
            <svg
              className={`${styles.chevronIcon} ${historyOpen ? styles.chevronOpen : ''}`}
              viewBox="0 0 24 24"
              width="14"
              height="14"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>
        </div>

        {historyOpen ? (
          <ul className={styles.historyList}>
            {report.statusHistory.map((item) => (
              <li key={item.id} className={styles.historyItem}>
                <div className={styles.historyTop}>
                  <StatusBadge status={item.toStatus} label={t.status[item.toStatus]} />
                  <span className={`${styles.historyMeta} mono`}>
                    {item.actorName} · {formatRelativeTime(item.createdAt, locale)}
                  </span>
                </div>
                {item.note ? <p className={styles.historyNote}>{item.note}</p> : null}
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      {/* Collapsible Moderator Drawer/Panel */}
      {isMod ? (
        <section className={styles.dividerSection} aria-label={t.detail.modQuickBox}>
          <button
            type="button"
            className={styles.modDrawerToggle}
            onClick={() => setModPanelOpen((prev) => !prev)}
            aria-expanded={modPanelOpen}
          >
            <span className={styles.modDrawerTitle}>
              <span className={styles.modDot} aria-hidden="true" />
              {locale === 'en' ? 'Moderator Panel' : 'Panel Moderator'}
            </span>
            <svg
              className={`${styles.chevronIcon} ${modPanelOpen ? styles.chevronOpen : ''}`}
              viewBox="0 0 24 24"
              width="14"
              height="14"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>

          {modPanelOpen ? (
            <form className={styles.modDrawerBody} onSubmit={handleStatusUpdate}>
              <div className={styles.modRow}>
                <div className={styles.modField}>
                  <label htmlFor="mod-next-status" className={styles.smallLabel}>
                    {t.moderation.changeStatus}
                  </label>
                  <select
                    id="mod-next-status"
                    className={styles.modSelect}
                    value={effectiveNextStatus}
                    onChange={(event) => setNextStatus(event.target.value as ReportStatus)}
                  >
                    {legalTargets.map((status) => (
                      <option key={status} value={status}>
                        {t.status[status]}
                      </option>
                    ))}
                  </select>
                </div>

                {statusNeedsProof ? (
                  <div className={styles.modField}>
                    <span className={styles.smallLabel}>
                      {t.detail.afterPhoto}{' '}
                      <span className={styles.optionalNote}>
                        ({locale === 'en' ? 'required for Resolved' : 'wajib untuk Selesai'})
                      </span>
                    </span>
                    <input
                      ref={proofInputRef}
                      id="mod-proof-file"
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      disabled={uploadingProof}
                      onChange={handleProofUpload}
                      className={styles.hiddenInput}
                    />
                    <div className={styles.proofControlRow}>
                      <button
                        type="button"
                        className={styles.proofPickerBtn}
                        disabled={uploadingProof}
                        onClick={() => proofInputRef.current?.click()}
                      >
                        {uploadingProof
                          ? t.reportForm.uploadingPhoto
                          : proofPhoto
                            ? locale === 'en'
                              ? 'Replace proof photo'
                              : 'Ganti foto bukti'
                            : locale === 'en'
                              ? 'Upload proof photo'
                              : 'Unggah foto bukti'}
                      </button>
                      {proofPhoto ? (
                        <span className={`${styles.proofReady} mono`}>
                          {locale === 'en' ? 'Proof ready' : 'Bukti siap'}
                        </span>
                      ) : null}
                    </div>
                  </div>
                ) : null}
              </div>

              {statusNeedsReason ? (
                <p className={styles.optionalNote}>
                  {locale === 'en'
                    ? `Reason required (min. ${STATUS_REASON_MIN_LENGTH} characters) for the audit log.`
                    : `Alasan wajib diisi (min. ${STATUS_REASON_MIN_LENGTH} karakter) untuk catatan audit.`}
                </p>
              ) : null}
              <textarea
                className={styles.modTextarea}
                rows={2}
                aria-label={
                  statusNeedsReason ? t.moderation.moderationReason : t.moderation.noteLabel
                }
                placeholder={
                  statusNeedsReason ? t.moderation.moderationReason : t.moderation.noteLabel
                }
                value={statusNote}
                onChange={(event) => setStatusNote(event.target.value)}
              />

              <div className={styles.modActions}>
                <Button
                  type="submit"
                  variant="brand"
                  size="sm"
                  disabled={
                    updatingStatus ||
                    uploadingProof ||
                    !legalTargets.includes(effectiveNextStatus) ||
                    (statusNeedsReason && statusNote.trim().length < STATUS_REASON_MIN_LENGTH) ||
                    (statusNeedsProof && !proofPhoto)
                  }
                >
                  {t.moderation.saveStatus}
                </Button>
              </div>
            </form>
          ) : null}
        </section>
      ) : null}

      {/* Shreddit Nested Comment Tree */}
      <section id="komentar" className={styles.commentsSection} aria-labelledby="comments-heading">
        <div className={styles.commentsHeader}>
          <h2 id="comments-heading" className={styles.commentsTitle}>
            {t.detail.commentsTitle}
          </h2>
          <span className={`${styles.commentsCount} mono`}>{report.commentCount}</span>
        </div>

        {/* Clean 1-line pill composer that expands smoothly when focused */}
        {lockKind ? (
          <p className={styles.emptyComments} role="note">
            {lockedReason}
          </p>
        ) : !composerExpanded && !commentBody ? (
          <button
            type="button"
            className={styles.pillComposerTrigger}
            onClick={openExpandedComposer}
          >
            <span>
              {user
                ? locale === 'en'
                  ? 'Write a comment...'
                  : 'Tulis komentar...'
                : locale === 'en'
                  ? 'Sign in to write a comment...'
                  : 'Masuk untuk menulis komentar...'}
            </span>
          </button>
        ) : (
          <div className={styles.expandedComposer}>
            <textarea
              ref={commentTextareaRef}
              className={styles.composerTextarea}
              rows={3}
              placeholder={t.detail.commentPlaceholder}
              value={commentBody}
              onChange={(event) => setCommentBody(event.target.value)}
            />
            <div className={styles.composerFooter}>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setCommentBody('');
                  setComposerExpanded(false);
                }}
              >
                {locale === 'en' ? 'Cancel' : 'Batal'}
              </Button>
              <Button
                variant="brand"
                size="sm"
                disabled={postingComment || !commentBody.trim()}
                onClick={() => submitComment(null)}
              >
                {t.detail.sendComment}
              </Button>
            </div>
          </div>
        )}

        {commentTree.length === 0 ? (
          <p className={styles.emptyComments}>{t.detail.noComments}</p>
        ) : (
          <div className={styles.treeRoot}>
            {commentTree.map((node) => renderCommentNode(node, 0))}
          </div>
        )}
      </section>

      {/* Flag Content Modal */}
      {flagTarget ? (
        <div
          className={styles.modalBackdrop}
          role="dialog"
          aria-modal="true"
          aria-labelledby="flag-dialog-title"
          onClick={(event) => {
            if (event.target === event.currentTarget) setFlagTarget(null);
          }}
        >
          <div className={styles.dialogSurface}>
            <h3 id="flag-dialog-title" className={styles.dialogTitle}>
              {t.detail.flagTitle}
            </h3>
            <form className={styles.dialogForm} onSubmit={handleFlagSubmit}>
              <textarea
                className={styles.replyTextarea}
                rows={3}
                placeholder={t.detail.flagPlaceholder}
                value={flagReason}
                onChange={(event) => setFlagReason(event.target.value)}
                minLength={5}
                required
                autoFocus
              />
              <div className={styles.replyBtns}>
                <Button variant="ghost" size="sm" onClick={() => setFlagTarget(null)}>
                  {locale === 'en' ? 'Cancel' : 'Batal'}
                </Button>
                <Button type="submit" variant="accent" size="sm" disabled={submittingFlag}>
                  {t.detail.flagSubmit}
                </Button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Hide Comment Modal (clean replacement for window.prompt) */}
      {hideTargetId ? (
        <div
          className={styles.modalBackdrop}
          role="dialog"
          aria-modal="true"
          aria-labelledby="hide-dialog-title"
          onClick={(event) => {
            if (event.target === event.currentTarget) setHideTargetId(null);
          }}
        >
          <div className={styles.dialogSurface}>
            <h3 id="hide-dialog-title" className={styles.dialogTitle}>
              {hideMode === 'unhide'
                ? `${t.moderation.unhide} (${locale === 'en' ? 'Audit Log' : 'Catatan Audit'})`
                : locale === 'en'
                  ? 'Hide Comment (Audit Log)'
                  : 'Sembunyikan Komentar'}
            </h3>
            <form className={styles.dialogForm} onSubmit={handleHideCommentSubmit}>
              <textarea
                className={styles.replyTextarea}
                rows={3}
                placeholder={t.moderation.moderationReason}
                aria-label={t.moderation.moderationReason}
                value={hideReason}
                onChange={(event) => setHideReason(event.target.value)}
                minLength={5}
                required
                autoFocus
              />
              <div className={styles.replyBtns}>
                <Button variant="ghost" size="sm" onClick={() => setHideTargetId(null)}>
                  {locale === 'en' ? 'Cancel' : 'Batal'}
                </Button>
                <Button
                  type="submit"
                  variant="accent"
                  size="sm"
                  disabled={hidingComment || hideReason.trim().length < 5}
                >
                  {hideMode === 'unhide'
                    ? t.moderation.unhide
                    : locale === 'en'
                      ? 'Hide Comment'
                      : 'Sembunyikan'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Fullscreen Photo Lightbox Modal */}
      {lightboxPhoto ? (
        <div
          className={styles.lightboxBackdrop}
          role="dialog"
          aria-modal="true"
          aria-label={lightboxPhoto.caption}
          onClick={(event) => {
            if (event.target === event.currentTarget) setLightboxPhoto(null);
          }}
        >
          <button
            type="button"
            className={styles.lightboxDownloadBtn}
            onClick={async () => {
              try {
                const result = await downloadImage(lightboxPhoto.src, report.title);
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
                    ? 'This photo cannot be downloaded right now.'
                    : 'Foto ini belum bisa diunduh.',
                );
              }
            }}
            aria-label={locale === 'en' ? 'Download photo' : 'Unduh foto'}
            title={locale === 'en' ? 'Download photo' : 'Unduh foto'}
          >
            <svg
              viewBox="0 0 24 24"
              width="18"
              height="18"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <path d="m7 10 5 5 5-5" />
              <path d="M12 15V3" />
            </svg>
          </button>
          <button
            type="button"
            className={styles.lightboxCloseBtn}
            onClick={() => setLightboxPhoto(null)}
            aria-label={locale === 'en' ? 'Close photo preview' : 'Tutup pratinjau foto'}
          >
            ×
          </button>
          {lightbox && lightbox.photos.length > 1 ? (
            <>
              <button
                type="button"
                className={`${styles.lightboxNavBtn} ${styles.lightboxNavPrev}`}
                disabled={lightbox.index === 0}
                onClick={() => setLightbox({ ...lightbox, index: Math.max(0, lightbox.index - 1) })}
                aria-label={locale === 'en' ? 'Previous photo' : 'Foto sebelumnya'}
              >
                <svg
                  viewBox="0 0 24 24"
                  width="20"
                  height="20"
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
                className={`${styles.lightboxNavBtn} ${styles.lightboxNavNext}`}
                disabled={lightbox.index === lightbox.photos.length - 1}
                onClick={() =>
                  setLightbox({
                    ...lightbox,
                    index: Math.min(lightbox.photos.length - 1, lightbox.index + 1),
                  })
                }
                aria-label={locale === 'en' ? 'Next photo' : 'Foto berikutnya'}
              >
                <svg
                  viewBox="0 0 24 24"
                  width="20"
                  height="20"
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
              <span className={`${styles.lightboxCounter} mono`} aria-live="polite">
                {lightbox.index + 1}/{lightbox.photos.length}
              </span>
            </>
          ) : null}
          <figure
            className={styles.lightboxFigure}
            onTouchStart={(event) => {
              lightboxTouchX.current = event.touches[0]?.clientX ?? null;
            }}
            onTouchEnd={(event) => {
              if (!lightbox || lightboxTouchX.current === null) return;
              const endX = event.changedTouches[0]?.clientX ?? lightboxTouchX.current;
              const delta = endX - lightboxTouchX.current;
              lightboxTouchX.current = null;
              if (Math.abs(delta) < 40) return;
              setLightbox({
                ...lightbox,
                index: Math.max(
                  0,
                  Math.min(lightbox.photos.length - 1, lightbox.index + (delta < 0 ? 1 : -1)),
                ),
              });
            }}
          >
            <SkeletonImage
              src={lightboxPhoto.src}
              alt={lightboxPhoto.caption}
              className={styles.lightboxImg}
              loading="eager"
            />
            <figcaption className={styles.lightboxCaption}>{lightboxPhoto.caption}</figcaption>
          </figure>
        </div>
      ) : null}
    </article>
  );
}
