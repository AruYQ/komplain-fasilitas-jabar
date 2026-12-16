'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Button, EmptyState, ErrorState, SeedBadge, StatusBadge } from '@/components/ui/Primitives';
import type { ContentFlagItem, ReportFeedItem } from '@/features/reports/types';
import type { ReportStatus } from '@/lib/constants';
import { formatRelativeTime } from '@/lib/format';
import { useI18n } from '@/lib/preferences-store';
import { pushToast } from '@/lib/toast-store';
import styles from './ModerationPanel.module.css';

export interface ModerationPanelProps {
  authorized: boolean;
  initialReports: ReportFeedItem[];
  initialHidden: ReportFeedItem[];
  initialFlags: ContentFlagItem[];
}

export function ModerationPanel({
  authorized,
  initialReports,
  initialHidden,
  initialFlags,
}: ModerationPanelProps) {
  const { locale, t } = useI18n();
  const [tab, setTab] = useState<'queue' | 'flags' | 'hidden'>('queue');
  const [reports, setReports] = useState(initialReports);
  const [hiddenReports, setHiddenReports] = useState(initialHidden);
  const [flags, setFlags] = useState(initialFlags);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [autoVerifying, setAutoVerifying] = useState(false);
  const [hideTargetId, setHideTargetId] = useState<string | null>(null);
  const [hideReason, setHideReason] = useState('');

  const handleRunAutoVerify = async () => {
    setAutoVerifying(true);
    try {
      const res = await fetch('/api/admin/auto-verify', { method: 'POST' });
      const data = (await res.json()) as {
        scannedCount?: number;
        verifiedIds?: string[];
        flaggedCount?: number;
        error?: string;
      };
      if (!res.ok) {
        pushToast(data.error ?? 'Gagal menjalankan verifikasi otomatis.', 'accent');
        return;
      }

      const verifiedSet = new Set(data.verifiedIds ?? []);
      if (verifiedSet.size > 0) {
        setReports((prev) =>
          prev.map((r) => (verifiedSet.has(r.id) ? { ...r, status: 'terverifikasi' } : r)),
        );
      }

      pushToast(
        locale === 'en'
          ? `Scanned ${data.scannedCount ?? 0} reports: ${verifiedSet.size} auto-verified, ${data.flaggedCount ?? 0} flagged.`
          : `Memindai ${data.scannedCount ?? 0} laporan: ${verifiedSet.size} otomatis Ditinjau, ${data.flaggedCount ?? 0} ditandai cek manual.`,
      );
    } catch {
      pushToast(
        locale === 'en' ? 'Failed to run auto-verification.' : 'Gagal menghubungi server.',
        'accent',
      );
    } finally {
      setAutoVerifying(false);
    }
  };

  if (!authorized) {
    return (
      <ErrorState
        title={t.moderation.accessDeniedTitle}
        description={t.moderation.accessDeniedBody}
        action={
          <Button variant="brand" onClick={() => window.dispatchEvent(new Event('kfj-open-auth'))}>
            {t.auth.signIn}
          </Button>
        }
      />
    );
  }

  const submitStatusChange = async (
    reportId: string,
    toStatus: ReportStatus,
    customNote?: string,
  ) => {
    const note =
      customNote !== undefined
        ? customNote.trim()
        : locale === 'en'
          ? `Updated by moderator to ${t.status[toStatus]}.`
          : `Diubah moderator ke ${t.status[toStatus]}.`;

    if (toStatus === 'disembunyikan' && note.length < 5) {
      pushToast(
        locale === 'en'
          ? 'Hide reason must be at least 5 characters.'
          : 'Alasan penyembunyian minimal 5 karakter.',
        'accent',
      );
      return;
    }

    setBusyId(reportId);
    try {
      const res = await fetch(`/api/reports/${encodeURIComponent(reportId)}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ toStatus, note }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        pushToast(
          data.error ?? (locale === 'en' ? 'Failed to update status.' : 'Gagal mengubah status.'),
          'accent',
        );
        return;
      }

      if (toStatus === 'disembunyikan') {
        const moved = reports.find((r) => r.id === reportId);
        setReports((prev) => prev.filter((r) => r.id !== reportId));
        if (moved) {
          setHiddenReports((prev) => [{ ...moved, status: 'disembunyikan' }, ...prev]);
        }
        setHideTargetId(null);
        setHideReason('');
      } else {
        const restored = hiddenReports.find((r) => r.id === reportId);
        if (restored) {
          setHiddenReports((prev) => prev.filter((r) => r.id !== reportId));
          setReports((prev) => [{ ...restored, status: toStatus }, ...prev]);
        } else {
          setReports((prev) =>
            prev.map((r) => (r.id === reportId ? { ...r, status: toStatus } : r)),
          );
        }
      }
      pushToast(
        locale === 'en'
          ? `Status updated to ${t.status[toStatus]}.`
          : `Status diperbarui ke ${t.status[toStatus]}.`,
      );
    } finally {
      setBusyId(null);
    }
  };

  const reviewFlag = async (flagId: string, state: 'reviewed' | 'dismissed') => {
    setBusyId(flagId);
    try {
      const res = await fetch(`/api/admin/flags/${encodeURIComponent(flagId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ state }),
      });
      if (!res.ok) {
        pushToast(
          locale === 'en' ? 'Failed to update flag.' : 'Gagal memperbarui aduan.',
          'accent',
        );
        return;
      }
      setFlags((prev) => prev.map((f) => (f.id === flagId ? { ...f, state } : f)));
      pushToast(state === 'reviewed' ? t.moderation.markReviewed : t.moderation.dismissFlag);
    } finally {
      setBusyId(null);
    }
  };

  const openFlagsCount = flags.filter((f) => f.state === 'open').length;

  return (
    <div className={styles.stack}>
      <header className={styles.header}>
        <h1 className={styles.title}>{t.moderation.pageTitle}</h1>
        <Button variant="brand" size="sm" onClick={handleRunAutoVerify} disabled={autoVerifying}>
          {autoVerifying
            ? locale === 'en'
              ? 'Scanning...'
              : 'Memindai...'
            : locale === 'en'
              ? 'Run Auto-Verify Now'
              : 'Jalankan Auto-Verify'}
        </Button>
      </header>

      <p className={styles.roleNote}>
        {locale === 'en'
          ? 'Auto-verify promotes eligible New reports cleanly (photo + >= 5 votes or >= 10 votes, zero PII/spam, 0 open flags). Moderator duties: handle flagged PII/spam, review disputes, and require after-photo proof before marking any case Resolved.'
          : 'Auto-Verify otomatis menaikkan laporan Baru yang memenuhi syarat (foto + >= 5 dukungan atau >= 10 dukungan, bebas nomor HP/NIK/spam, dan 0 aduan). Tugas moderator: menindak konten sensitif/spam dengan alasan audit wajib, serta mewajibkan foto bukti sesudah sebelum status Selesai.'}
      </p>

      {/* Clean underline tab bar with pill counts */}
      <div className={styles.tabBar} role="tablist" aria-label={t.moderation.pageTitle}>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'queue'}
          className={`${styles.tabBtn} ${tab === 'queue' ? styles.tabActive : ''}`}
          onClick={() => setTab('queue')}
        >
          <span>{t.moderation.tabQueue}</span>
          <span className={`${styles.tabCount} mono`}>{reports.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'flags'}
          className={`${styles.tabBtn} ${tab === 'flags' ? styles.tabActive : ''}`}
          onClick={() => setTab('flags')}
        >
          <span>{t.moderation.tabFlags}</span>
          <span
            className={`${styles.tabCount} ${openFlagsCount > 0 ? styles.tabCountAlert : ''} mono`}
          >
            {openFlagsCount}
          </span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'hidden'}
          className={`${styles.tabBtn} ${tab === 'hidden' ? styles.tabActive : ''}`}
          onClick={() => setTab('hidden')}
        >
          <span>{t.moderation.tabHidden}</span>
          <span className={`${styles.tabCount} mono`}>{hiddenReports.length}</span>
        </button>
      </div>

      {/* Report Queue Tab */}
      {tab === 'queue' ? (
        reports.length === 0 ? (
          <EmptyState title={t.feed.emptyTitle} description={t.feed.emptyDescription} />
        ) : (
          <div className={styles.listCard}>
            {reports.map((report) => {
              const isHiding = hideTargetId === report.id;
              const isBusy = busyId === report.id;

              return (
                <article key={report.id} className={styles.row}>
                  <div className={styles.rowHeader}>
                    <div className={styles.rowMeta}>
                      <span className={styles.regionName}>{report.regionDisplayName}</span>
                      <span className="mono">· {formatRelativeTime(report.createdAt, locale)}</span>
                      <StatusBadge status={report.status} label={t.status[report.status]} />
                      {report.isSeed ? <SeedBadge label={t.feed.seedBadge} /> : null}
                    </div>
                  </div>

                  <div className={styles.rowMain}>
                    <h2 className={styles.rowTitle}>{report.title}</h2>

                    <div className={styles.inlineActions}>
                      <button
                        type="button"
                        className={styles.actionChip}
                        disabled={isBusy || report.status === 'terverifikasi'}
                        onClick={() => submitStatusChange(report.id, 'terverifikasi')}
                      >
                        {t.status.terverifikasi}
                      </button>
                      <button
                        type="button"
                        className={styles.actionChip}
                        disabled={isBusy || report.status === 'ditangani'}
                        onClick={() => submitStatusChange(report.id, 'ditangani')}
                      >
                        {t.status.ditangani}
                      </button>
                      <button
                        type="button"
                        className={`${styles.actionChip} ${styles.actionDanger} ${isHiding ? styles.actionDangerActive : ''}`}
                        disabled={isBusy}
                        aria-expanded={isHiding}
                        onClick={() => {
                          if (isHiding) {
                            setHideTargetId(null);
                            setHideReason('');
                          } else {
                            setHideTargetId(report.id);
                            setHideReason('');
                          }
                        }}
                      >
                        {t.status.disembunyikan}
                      </button>
                      <Link href={`/laporan/${report.id}`} className={styles.detailLink}>
                        Detail →
                      </Link>
                    </div>
                  </div>

                  {/* Clean inline popover for mandatory hide reason (replaces window.prompt) */}
                  {isHiding ? (
                    <form
                      className={styles.hidePopover}
                      onSubmit={(event) => {
                        event.preventDefault();
                        void submitStatusChange(report.id, 'disembunyikan', hideReason);
                      }}
                      onKeyDown={(event) => {
                        if (event.key === 'Escape') {
                          setHideTargetId(null);
                          setHideReason('');
                        }
                      }}
                    >
                      <label htmlFor={`hide-reason-${report.id}`} className={styles.popoverLabel}>
                        {t.moderation.hideReasonPrompt}
                      </label>
                      <div className={styles.popoverControls}>
                        <input
                          id={`hide-reason-${report.id}`}
                          type="text"
                          className={styles.popoverInput}
                          value={hideReason}
                          onChange={(event) => setHideReason(event.target.value)}
                          placeholder={t.detail.flagPlaceholder}
                          autoFocus
                          minLength={5}
                          required
                        />
                        <div className={styles.popoverBtns}>
                          <button
                            type="button"
                            className={styles.cancelBtn}
                            onClick={() => {
                              setHideTargetId(null);
                              setHideReason('');
                            }}
                          >
                            {locale === 'en' ? 'Cancel' : 'Batal'}
                          </button>
                          <button
                            type="submit"
                            className={styles.confirmHideBtn}
                            disabled={isBusy || hideReason.trim().length < 5}
                          >
                            {t.moderation.saveStatus}
                          </button>
                        </div>
                      </div>
                    </form>
                  ) : null}
                </article>
              );
            })}
          </div>
        )
      ) : null}

      {/* Flagged Content Tab */}
      {tab === 'flags' ? (
        flags.length === 0 ? (
          <EmptyState
            title={locale === 'en' ? 'No flagged content' : 'Belum ada aduan konten'}
            description={t.detail.flagPlaceholder}
          />
        ) : (
          <div className={styles.listCard}>
            {flags.map((flag) => (
              <article key={flag.id} className={styles.row}>
                <div className={styles.rowHeader}>
                  <div className={styles.rowMeta}>
                    <span className={`${styles.flagBadge} mono`}>{flag.targetType}</span>
                    <span className="mono">{flag.state}</span>
                    <span className="mono">
                      · {flag.reporterName} · {formatRelativeTime(flag.createdAt, locale)}
                    </span>
                  </div>
                </div>

                <div className={styles.rowMain}>
                  <div className={styles.flagBody}>
                    <p className={styles.flagPreview}>{flag.targetPreview}</p>
                    <p className={styles.flagReason}>{flag.reason}</p>
                  </div>

                  {flag.state === 'open' ? (
                    <div className={styles.inlineActions}>
                      <button
                        type="button"
                        className={`${styles.actionChip} ${styles.actionBrand}`}
                        disabled={busyId === flag.id}
                        onClick={() => reviewFlag(flag.id, 'reviewed')}
                      >
                        {t.moderation.markReviewed}
                      </button>
                      <button
                        type="button"
                        className={styles.actionChip}
                        disabled={busyId === flag.id}
                        onClick={() => reviewFlag(flag.id, 'dismissed')}
                      >
                        {t.moderation.dismissFlag}
                      </button>
                    </div>
                  ) : null}
                </div>
              </article>
            ))}
          </div>
        )
      ) : null}

      {/* Hidden Reports Tab */}
      {tab === 'hidden' ? (
        hiddenReports.length === 0 ? (
          <EmptyState
            title={locale === 'en' ? 'No hidden reports' : 'Tidak ada laporan tersembunyi'}
            description={t.moderation.hideReasonPrompt}
          />
        ) : (
          <div className={styles.listCard}>
            {hiddenReports.map((report) => (
              <article key={report.id} className={styles.row}>
                <div className={styles.rowHeader}>
                  <div className={styles.rowMeta}>
                    <span className={styles.regionName}>{report.regionDisplayName}</span>
                    <StatusBadge status="disembunyikan" label={t.status.disembunyikan} />
                  </div>
                </div>

                <div className={styles.rowMain}>
                  <h2 className={styles.rowTitle}>{report.title}</h2>
                  <div className={styles.inlineActions}>
                    <button
                      type="button"
                      className={styles.actionChip}
                      disabled={busyId === report.id}
                      onClick={() => submitStatusChange(report.id, 'baru')}
                    >
                      {t.status.baru}
                    </button>
                    <Link href={`/laporan/${report.id}`} className={styles.detailLink}>
                      Detail →
                    </Link>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )
      ) : null}
    </div>
  );
}
