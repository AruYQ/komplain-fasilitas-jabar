'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import {
  Button,
  Card,
  FlairBadge,
  SeedBadge,
  SelectField,
  StatusBadge,
  SubtleBox,
} from '@/components/ui/Primitives';
import type { ReportCommentItem, ReportDetailItem } from '@/features/reports/types';
import type { ReportStatus } from '@/lib/constants';
import { useDummyUser } from '@/lib/dummy-auth';
import { isModeratorRole } from '@/lib/dummy-personas-utils';
import { formatRelativeTime } from '@/lib/format';
import { useI18n } from '@/lib/preferences-store';
import { pushToast } from '@/lib/toast-store';
import { VotePill } from './VotePill';
import styles from './ReportDetailView.module.css';

const MILESTONE_STEPS: readonly ReportStatus[] = ['baru', 'terverifikasi', 'ditangani', 'selesai'];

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

export function ReportDetailView({ initialReport }: { initialReport: ReportDetailItem }) {
  const user = useDummyUser();
  const { locale, t } = useI18n();
  const [report, setReport] = useState<ReportDetailItem>(initialReport);
  const [commentBody, setCommentBody] = useState('');
  const [postingComment, setPostingComment] = useState(false);
  const [replyTargetId, setReplyTargetId] = useState<string | null>(null);
  const [replyBody, setReplyBody] = useState('');
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(new Set());

  // Flag modal state
  const [flagTarget, setFlagTarget] = useState<{ type: 'report' | 'comment'; id: string } | null>(
    null,
  );
  const [flagReason, setFlagReason] = useState('');

  // Moderator quick status state
  const [nextStatus, setNextStatus] = useState<ReportStatus>(report.status);
  const [statusNote, setStatusNote] = useState('');
  const [proofPhoto, setProofPhoto] = useState<{
    storagePath: string;
    thumbPath: string;
    blurDataUrl?: string;
  } | null>(null);
  const [uploadingProof, setUploadingProof] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const isMod = isModeratorRole(user?.role);

  const commentTree = useMemo(
    () => buildCommentTree(report.comments.filter((c) => !c.isHidden)),
    [report.comments],
  );

  const initialPhotos = report.photos.filter((p) => p.kind === 'awal');
  const proofPhotos = report.photos.filter((p) => p.kind === 'bukti_selesai');
  const followUpPhotos = report.photos.filter((p) => p.kind === 'susulan');

  const activeMilestoneIndex = MILESTONE_STEPS.indexOf(report.status);

  const submitComment = async (parentId: string | null) => {
    const text = (parentId ? replyBody : commentBody).trim();
    if (!text) return;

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
        pushToast(data.error ?? 'Gagal mengirim komentar.', 'accent');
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
      }
      pushToast('Komentar terkirim.');
    } catch {
      pushToast('Koneksi bermasalah saat mengirim komentar.', 'accent');
    } finally {
      setPostingComment(false);
    }
  };

  const handleHideComment = async (commentId: string) => {
    const reason = window.prompt(t.moderation.hideReasonPrompt);
    if (!reason || reason.trim().length < 5) return;

    const res = await fetch(`/api/admin/comments/${encodeURIComponent(commentId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      pushToast(data.error ?? 'Gagal menyembunyikan komentar.', 'accent');
      return;
    }
    setReport((prev) => ({
      ...prev,
      comments: prev.comments.map((c) =>
        c.id === commentId ? { ...c, isHidden: true, hiddenReason: reason } : c,
      ),
      commentCount: Math.max(0, prev.commentCount - 1),
    }));
    pushToast('Komentar disembunyikan dengan catatan audit.');
  };

  const handleFlagSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!flagTarget) return;
    if (!user) {
      pushToast(t.auth.loginRequiredComment, 'accent');
      window.dispatchEvent(new Event('kfj-open-auth'));
      return;
    }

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
      pushToast(data.error ?? 'Gagal melaporkan konten.', 'accent');
      return;
    }
    pushToast('Aduan konten masuk ke antrean moderator.');
    setFlagTarget(null);
    setFlagReason('');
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
        pushToast(data.error ?? 'Gagal mengunggah bukti.', 'accent');
        return;
      }
      setProofPhoto(data);
      pushToast('Foto bukti selesai siap dilampirkan (EXIF dibersihkan).');
    } finally {
      setUploadingProof(false);
      event.target.value = '';
    }
  };

  const handleStatusUpdate = async (event: React.FormEvent) => {
    event.preventDefault();
    setUpdatingStatus(true);
    try {
      const res = await fetch(`/api/reports/${encodeURIComponent(report.id)}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          toStatus: nextStatus,
          note: statusNote,
          proofPhoto,
        }),
      });
      const data = (await res.json()) as ReportDetailItem & { error?: string };
      if (!res.ok) {
        pushToast(data.error ?? 'Gagal memperbarui status.', 'accent');
        return;
      }
      setReport(data);
      setStatusNote('');
      setProofPhoto(null);
      pushToast(`Status diperbarui ke ${t.status[data.status]}.`);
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

  const renderCommentNode = (node: CommentNode, depth: number) => {
    const { item, children } = node;
    const isCollapsed = collapsedIds.has(item.id);
    const isReplyOpen = replyTargetId === item.id;

    return (
      <div
        key={item.id}
        className={`${styles.commentNode} ${depth > 0 ? styles.commentNested : ''}`}
      >
        <div className={styles.commentRow}>
          <button
            type="button"
            className={styles.threadLineBtn}
            onClick={() => toggleCollapse(item.id)}
            aria-label={isCollapsed ? t.detail.expandThread : t.detail.collapseThread}
            title={isCollapsed ? t.detail.expandThread : t.detail.collapseThread}
          >
            <span className={styles.threadLine} />
          </button>

          <div className={styles.commentMain}>
            <div className={styles.commentMeta}>
              <strong className={styles.commentAuthor}>{item.authorDisplayName}</strong>
              <span className={`${styles.commentHandle} mono`}>@{item.authorUsername}</span>
              {item.authorRole !== 'user' ? (
                <span className={`${styles.modBadge} mono`}>{item.authorRole}</span>
              ) : null}
              <span className={`${styles.commentTime} mono`}>
                · {formatRelativeTime(item.createdAt, locale)}
              </span>
              {isCollapsed ? (
                <button
                  type="button"
                  className={styles.expandChip}
                  onClick={() => toggleCollapse(item.id)}
                >
                  + {children.length + 1}
                </button>
              ) : null}
            </div>

            {!isCollapsed ? (
              <>
                <p className={styles.commentBody}>{item.body}</p>
                <div className={styles.commentActions}>
                  <button
                    type="button"
                    className={styles.commentActionBtn}
                    onClick={() => setReplyTargetId(isReplyOpen ? null : item.id)}
                  >
                    {t.detail.replyButton}
                  </button>
                  <button
                    type="button"
                    className={styles.commentActionBtn}
                    onClick={() => setFlagTarget({ type: 'comment', id: item.id })}
                  >
                    {t.feed.flagContent}
                  </button>
                  {isMod ? (
                    <button
                      type="button"
                      className={styles.commentActionDanger}
                      onClick={() => handleHideComment(item.id)}
                    >
                      Sembunyikan
                    </button>
                  ) : null}
                </div>

                {isReplyOpen ? (
                  <div className={styles.replyBox}>
                    <textarea
                      className={styles.commentInput}
                      rows={2}
                      placeholder={t.detail.replyPlaceholder}
                      value={replyBody}
                      onChange={(event) => setReplyBody(event.target.value)}
                    />
                    <div className={styles.replyBtns}>
                      <Button variant="ghost" size="sm" onClick={() => setReplyTargetId(null)}>
                        Batal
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
    <div className={styles.stack}>
      <div className={styles.breadcrumb}>
        <Link href="/" className={styles.backLink}>
          ← {t.detail.backToFeed}
        </Link>
        <span>/</span>
        <Link href={`/daerah/${report.regionSlug}`} className={styles.backLink}>
          {report.regionDisplayName}
        </Link>
      </div>

      <Card className={styles.postCard}>
        <div className={styles.metaRow}>
          <Link href={`/daerah/${report.regionSlug}`} className={styles.regionStrong}>
            {report.regionDisplayName}
          </Link>
          <span className="mono">· @{report.authorUsername}</span>
          <span className="mono">· {formatRelativeTime(report.createdAt, locale)}</span>
          <StatusBadge status={report.status} label={t.status[report.status]} />
          {report.isSeed ? <SeedBadge label={t.feed.seedBadge} /> : null}
        </div>

        <h1 className={styles.title}>{report.title}</h1>

        <div className={styles.flairRow}>
          <FlairBadge label={t.categories[report.categorySlug]} />
          {report.districtName ? (
            <span className={styles.locText}>Kec. {report.districtName}</span>
          ) : null}
          {report.locationLabel ? (
            <span className={styles.locText}>· {report.locationLabel}</span>
          ) : null}
        </div>

        <p className={styles.bodyText}>{report.body}</p>

        {/* Honest Resolved Claim Banner + Before/After Comparison */}
        {report.status === 'selesai' ? (
          <SubtleBox className={styles.honestResolvedBox}>
            <p className={styles.honestText}>{t.statusHonestNote}</p>
            {proofPhotos.length > 0 ? (
              <div className={styles.beforeAfterGrid}>
                {initialPhotos[0] ? (
                  <figure className={styles.proofFig}>
                    <figcaption className="mono">{t.detail.beforePhoto}</figcaption>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={initialPhotos[0].storagePath}
                      alt={t.detail.beforePhoto}
                      className={styles.detailImg}
                    />
                  </figure>
                ) : null}
                <figure className={styles.proofFig}>
                  <figcaption className="mono">{t.detail.afterPhoto}</figcaption>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={proofPhotos[0]!.storagePath}
                    alt={t.detail.afterPhoto}
                    className={styles.detailImg}
                  />
                </figure>
              </div>
            ) : null}
          </SubtleBox>
        ) : null}

        {/* Initial & follow-up photo gallery */}
        {initialPhotos.length > 0 || followUpPhotos.length > 0 ? (
          <div className={styles.photoGrid}>
            {[...initialPhotos, ...followUpPhotos].map((photo) => (
              <div
                key={photo.id}
                className={styles.photoWrap}
                style={
                  photo.blurDataUrl
                    ? { backgroundImage: `url(${photo.blurDataUrl})`, backgroundSize: 'cover' }
                    : undefined
                }
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photo.storagePath} alt={report.title} className={styles.detailImg} />
              </div>
            ))}
          </div>
        ) : null}

        <div className={styles.actionRow}>
          <VotePill
            reportId={report.id}
            initialCount={report.voteCount}
            initialVoted={report.viewerHasVoted}
          />
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setFlagTarget({ type: 'report', id: report.id })}
          >
            ⚑ {t.feed.flagContent}
          </Button>
          <span className={styles.collectiveText}>
            {t.feed.collectiveSupport(report.voteCount)}
          </span>
        </div>
      </Card>

      {/* 4-Stage Milestone Tracker + Status History */}
      <Card className={styles.timelineCard}>
        <h2 className={styles.sectionTitle}>{t.detail.statusTimeline}</h2>
        <div className={styles.milestoneStrip} aria-label="Tahap penyelesaian">
          {MILESTONE_STEPS.map((step, idx) => {
            const reached = activeMilestoneIndex >= idx;
            return (
              <div
                key={step}
                className={`${styles.milestoneStep} ${reached ? styles.milestoneReached : ''}`}
              >
                <span className={`${styles.milestoneDot} mono`}>{idx + 1}</span>
                <span className={styles.milestoneLabel}>{t.status[step]}</span>
              </div>
            );
          })}
        </div>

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
      </Card>

      {/* Inline Moderator Quick Controls */}
      {isMod ? (
        <Card className={styles.modCard}>
          <h2 className={styles.sectionTitle}>{t.detail.modQuickBox}</h2>
          <form className={styles.modForm} onSubmit={handleStatusUpdate}>
            <div className={styles.modRow}>
              <SelectField
                id="mod-next-status"
                label={t.moderation.changeStatus}
                value={nextStatus}
                onChange={(event) => setNextStatus(event.target.value as ReportStatus)}
              >
                <option value="baru">{t.status.baru}</option>
                <option value="terverifikasi">{t.status.terverifikasi}</option>
                <option value="ditangani">{t.status.ditangani}</option>
                <option value="selesai">{t.status.selesai}</option>
                <option value="disembunyikan">{t.status.disembunyikan}</option>
              </SelectField>

              <div className={styles.proofUploadField}>
                <label htmlFor="mod-proof-file" className={styles.smallLabel}>
                  {t.detail.afterPhoto} (wajib untuk Selesai)
                </label>
                <input
                  id="mod-proof-file"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  disabled={uploadingProof}
                  onChange={handleProofUpload}
                />
                {proofPhoto ? (
                  <span className={`${styles.proofReady} mono`}>Bukti siap</span>
                ) : null}
              </div>
            </div>

            <textarea
              className={styles.commentInput}
              rows={2}
              placeholder={t.moderation.noteLabel}
              value={statusNote}
              onChange={(event) => setStatusNote(event.target.value)}
            />

            <div className={styles.modActions}>
              <Button
                type="submit"
                variant="brand"
                size="sm"
                disabled={updatingStatus || uploadingProof}
              >
                {t.moderation.saveStatus}
              </Button>
            </div>
          </form>
        </Card>
      ) : null}

      {/* Threaded Comments Section */}
      <Card className={styles.commentsCard}>
        <h2 id="komentar" className={styles.sectionTitle}>
          {t.detail.commentsTitle} ({report.commentCount})
        </h2>

        <div className={styles.composer}>
          <textarea
            className={styles.commentInput}
            rows={3}
            placeholder={t.detail.commentPlaceholder}
            value={commentBody}
            onChange={(event) => setCommentBody(event.target.value)}
          />
          <div className={styles.composerFooter}>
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

        {commentTree.length === 0 ? (
          <p className={styles.emptyComments}>{t.detail.noComments}</p>
        ) : (
          <div className={styles.treeRoot}>
            {commentTree.map((node) => renderCommentNode(node, 0))}
          </div>
        )}
      </Card>

      {/* Flag Content Modal */}
      {flagTarget ? (
        <div
          className={styles.modalBackdrop}
          role="dialog"
          aria-modal="true"
          onClick={(event) => {
            if (event.target === event.currentTarget) setFlagTarget(null);
          }}
        >
          <Card className={styles.flagDialog}>
            <h3 className={styles.sectionTitle}>{t.detail.flagTitle}</h3>
            <form className={styles.modForm} onSubmit={handleFlagSubmit}>
              <textarea
                className={styles.commentInput}
                rows={3}
                placeholder={t.detail.flagPlaceholder}
                value={flagReason}
                onChange={(event) => setFlagReason(event.target.value)}
                minLength={5}
                required
              />
              <div className={styles.replyBtns}>
                <Button variant="ghost" size="sm" onClick={() => setFlagTarget(null)}>
                  Batal
                </Button>
                <Button type="submit" variant="accent" size="sm">
                  {t.detail.flagSubmit}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
