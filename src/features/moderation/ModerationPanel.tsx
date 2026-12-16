'use client';

import Link from 'next/link';
import { useState } from 'react';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  SeedBadge,
  StatusBadge,
} from '@/components/ui/Primitives';
import type { ContentFlagItem, ReportFeedItem } from '@/features/reports/types';
import type { ReportStatus } from '@/lib/constants';
import { formatRelativeTime } from '@/lib/format';
import { useI18n } from '@/lib/preferences-store';
import { pushToast } from '@/lib/toast-store';
import styles from './ModerationPanel.module.css';

interface ModerationPanelProps {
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

  const quickStatusChange = async (reportId: string, toStatus: ReportStatus) => {
    let note = '';
    if (toStatus === 'disembunyikan') {
      const promptRes = window.prompt(t.moderation.hideReasonPrompt);
      if (!promptRes || promptRes.trim().length < 5) {
        pushToast('Alasan penyembunyian minimal 5 karakter.', 'accent');
        return;
      }
      note = promptRes.trim();
    } else {
      note = `Diubah moderator ke ${t.status[toStatus]}.`;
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
        pushToast(data.error ?? 'Gagal mengubah status.', 'accent');
        return;
      }

      if (toStatus === 'disembunyikan') {
        const moved = reports.find((r) => r.id === reportId);
        setReports((prev) => prev.filter((r) => r.id !== reportId));
        if (moved) {
          setHiddenReports((prev) => [{ ...moved, status: 'disembunyikan' }, ...prev]);
        }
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
      pushToast(`Status berhasil diperbarui ke ${t.status[toStatus]}.`);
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
        pushToast('Gagal memperbarui aduan.', 'accent');
        return;
      }
      setFlags((prev) => prev.map((f) => (f.id === flagId ? { ...f, state } : f)));
      pushToast(`Aduan ditandai ${state}.`);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className={styles.stack}>
      <header className={styles.header}>
        <h1 className={styles.title}>{t.moderation.pageTitle}</h1>
        <p className={styles.subtitle}>{t.moderation.pageSubtitle}</p>
      </header>

      <div className={styles.tabs} role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'queue'}
          className={`${styles.tabBtn} ${tab === 'queue' ? styles.tabActive : ''}`}
          onClick={() => setTab('queue')}
        >
          {t.moderation.tabQueue} ({reports.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'flags'}
          className={`${styles.tabBtn} ${tab === 'flags' ? styles.tabActive : ''}`}
          onClick={() => setTab('flags')}
        >
          {t.moderation.tabFlags} ({flags.filter((f) => f.state === 'open').length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'hidden'}
          className={`${styles.tabBtn} ${tab === 'hidden' ? styles.tabActive : ''}`}
          onClick={() => setTab('hidden')}
        >
          {t.moderation.tabHidden} ({hiddenReports.length})
        </button>
      </div>

      {tab === 'queue' ? (
        <div className={styles.list}>
          {reports.map((report) => (
            <Card key={report.id} className={styles.row}>
              <div className={styles.rowTop}>
                <div className={styles.rowMeta}>
                  <span className={styles.regionName}>{report.regionDisplayName}</span>
                  <span className="mono">· {formatRelativeTime(report.createdAt, locale)}</span>
                  <StatusBadge status={report.status} label={t.status[report.status]} />
                  {report.isSeed ? <SeedBadge label={t.feed.seedBadge} /> : null}
                </div>
                <Link href={`/laporan/${report.id}`} className={styles.detailLink}>
                  Buka detail & unggah bukti selesai →
                </Link>
              </div>

              <h3 className={styles.rowTitle}>{report.title}</h3>

              <div className={styles.actions}>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busyId === report.id || report.status === 'terverifikasi'}
                  onClick={() => quickStatusChange(report.id, 'terverifikasi')}
                >
                  {t.status.terverifikasi}
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busyId === report.id || report.status === 'ditangani'}
                  onClick={() => quickStatusChange(report.id, 'ditangani')}
                >
                  {t.status.ditangani}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busyId === report.id}
                  onClick={() => quickStatusChange(report.id, 'disembunyikan')}
                >
                  {t.status.disembunyikan}
                </Button>
              </div>
            </Card>
          ))}
        </div>
      ) : null}

      {tab === 'flags' ? (
        flags.length === 0 ? (
          <EmptyState
            title="Belum ada aduan konten"
            description="Aduan warga dari tombol Laporkan di halaman detail akan tampil di sini."
          />
        ) : (
          <div className={styles.list}>
            {flags.map((flag) => (
              <Card key={flag.id} className={styles.row}>
                <div className={styles.rowTop}>
                  <span className={`${styles.flagType} mono`}>
                    {flag.targetType} · {flag.state}
                  </span>
                  <span className="mono">
                    {flag.reporterName} · {formatRelativeTime(flag.createdAt, locale)}
                  </span>
                </div>
                <p className={styles.flagPreview}>{flag.targetPreview}</p>
                <p className={styles.flagReason}>Alasan: {flag.reason}</p>
                {flag.state === 'open' ? (
                  <div className={styles.actions}>
                    <Button
                      size="sm"
                      variant="brand"
                      disabled={busyId === flag.id}
                      onClick={() => reviewFlag(flag.id, 'reviewed')}
                    >
                      {t.moderation.markReviewed}
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={busyId === flag.id}
                      onClick={() => reviewFlag(flag.id, 'dismissed')}
                    >
                      {t.moderation.dismissFlag}
                    </Button>
                  </div>
                ) : null}
              </Card>
            ))}
          </div>
        )
      ) : null}

      {tab === 'hidden' ? (
        hiddenReports.length === 0 ? (
          <EmptyState
            title="Tidak ada laporan tersembunyi"
            description="Laporan yang disembunyikan karena spam atau pelanggaran aturan akan tercatat di sini."
          />
        ) : (
          <div className={styles.list}>
            {hiddenReports.map((report) => (
              <Card key={report.id} className={styles.row}>
                <div className={styles.rowTop}>
                  <span className={styles.regionName}>{report.regionDisplayName}</span>
                  <StatusBadge status="disembunyikan" label={t.status.disembunyikan} />
                </div>
                <h3 className={styles.rowTitle}>{report.title}</h3>
                <div className={styles.actions}>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busyId === report.id}
                    onClick={() => quickStatusChange(report.id, 'baru')}
                  >
                    Pulihkan ke Baru
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        )
      ) : null}
    </div>
  );
}
