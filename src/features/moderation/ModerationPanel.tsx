'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Button, EmptyState, ErrorState, SeedBadge, StatusBadge } from '@/components/ui/Primitives';
import type { ContentFlagItem, ReportFeedItem } from '@/features/reports/types';
import type { AdminUserSummary } from '@/lib/auth-users-store';
import { legalStatusTargets, type ReportStatus } from '@/lib/constants';
import { formatRelativeTime } from '@/lib/format';
import { useI18n } from '@/lib/preferences-store';
import type { UserRole } from '@/lib/supabase/types';
import { resolveApiErrorMessage } from '@/lib/api-error';
import { pushToast } from '@/lib/toast-store';
import styles from './ModerationPanel.module.css';

export interface ModerationPanelProps {
  authorized: boolean;
  viewerRole?: UserRole;
  viewerUserId?: string;
  initialReports: ReportFeedItem[];
  initialHidden: ReportFeedItem[];
  initialFlags: ContentFlagItem[];
  initialUsers?: AdminUserSummary[];
}

export function ModerationPanel({
  authorized,
  viewerRole = 'user',
  viewerUserId = '',
  initialReports,
  initialHidden,
  initialFlags,
  initialUsers = [],
}: ModerationPanelProps) {
  const { locale, t } = useI18n();
  const [tab, setTab] = useState<'queue' | 'flags' | 'hidden' | 'roles'>('queue');
  const [reports, setReports] = useState(initialReports);
  const [hiddenReports, setHiddenReports] = useState(initialHidden);
  const [flags, setFlags] = useState(initialFlags);
  const [users, setUsers] = useState<AdminUserSummary[]>(initialUsers);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [roleBusyId, setRoleBusyId] = useState<string | null>(null);
  const [roleSearch, setRoleSearch] = useState('');
  const [autoVerifying, setAutoVerifying] = useState(false);
  const [hideTargetId, setHideTargetId] = useState<string | null>(null);
  const [hideReason, setHideReason] = useState('');
  const [unhideTargetId, setUnhideTargetId] = useState<string | null>(null);
  const [unhideReason, setUnhideReason] = useState('');

  const ROLE_META: Record<UserRole, { id: string; en: string; badgeClass: string }> = {
    user: { id: 'Warga', en: 'Citizen', badgeClass: styles.roleBadgeUser ?? '' },
    moderator: { id: 'Moderator', en: 'Moderator', badgeClass: styles.roleBadgeMod ?? '' },
    admin: { id: 'Admin', en: 'Admin', badgeClass: styles.roleBadgeAdmin ?? '' },
  };

  const RBAC_LEGEND: Array<{
    role: UserRole;
    titleId: string;
    titleEn: string;
    descId: string;
    descEn: string;
  }> = [
    {
      role: 'user',
      titleId: 'Warga',
      titleEn: 'Citizen',
      descId: 'Buat laporan, upvote/downvote, komentar, rating daerah, laporkan penyalahgunaan.',
      descEn: 'Create reports, upvote/downvote, comment, rate regions, flag abusive content.',
    },
    {
      role: 'moderator',
      titleId: 'Moderator',
      titleEn: 'Moderator',
      descId:
        'Semua izin Warga + verifikasi status, Auto-Verify, sembunyikan konten sensitif, tinjau aduan.',
      descEn:
        'All Citizen permissions + status verification, Auto-Verify, hide sensitive content, review flags.',
    },
    {
      role: 'admin',
      titleId: 'Admin',
      titleEn: 'Admin',
      descId: 'Semua izin Moderator + kelola role pengguna (/api/admin/roles, dijaga di proxy.ts).',
      descEn:
        'All Moderator permissions + manage user roles (/api/admin/roles, guarded in proxy.ts).',
    },
  ];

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
        pushToast(
          resolveApiErrorMessage(
            data,
            locale,
            locale === 'en'
              ? 'Failed to run auto-verification.'
              : 'Gagal menjalankan verifikasi otomatis.',
          ),
          'accent',
        );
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

    if ((toStatus === 'disembunyikan' || customNote !== undefined) && note.length < 5) {
      pushToast(
        locale === 'en'
          ? 'A reason of at least 5 characters is required.'
          : 'Alasan wajib diisi minimal 5 karakter.',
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
          resolveApiErrorMessage(
            data,
            locale,
            locale === 'en' ? 'Failed to update status.' : 'Gagal mengubah status.',
          ),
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
        setUnhideTargetId(null);
        setUnhideReason('');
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

  const handleRoleChange = async (userId: string, nextRole: UserRole) => {
    const target = users.find((u) => u.id === userId);
    if (!target || target.role === nextRole) return;
    if (userId === viewerUserId) {
      pushToast(
        locale === 'en'
          ? 'You cannot change your own role to prevent self-lockout.'
          : 'Admin tidak dapat mengubah role akun miliknya sendiri demi mencegah terkunci.',
        'accent',
      );
      return;
    }

    const previousRole = target.role;
    setRoleBusyId(userId);
    setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, role: nextRole } : u)));

    try {
      const res = await fetch('/api/admin/roles', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, role: nextRole }),
      });
      const data = (await res.json()) as { user?: AdminUserSummary; error?: string };
      if (!res.ok) {
        setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, role: previousRole } : u)));
        pushToast(
          resolveApiErrorMessage(
            data,
            locale,
            locale === 'en' ? 'Failed to update user role.' : 'Gagal memperbarui role pengguna.',
          ),
          'accent',
        );
        return;
      }

      if (data.user) {
        const updatedUser = data.user;
        setUsers((prev) => prev.map((u) => (u.id === userId ? updatedUser : u)));
      }

      const roleLabel = locale === 'en' ? ROLE_META[nextRole].en : ROLE_META[nextRole].id;
      pushToast(
        locale === 'en'
          ? `${target.displayName} role updated to ${roleLabel}.`
          : `Role ${target.displayName} diperbarui menjadi ${roleLabel}.`,
      );
    } catch {
      setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, role: previousRole } : u)));
      pushToast(
        locale === 'en'
          ? 'Failed to contact server while updating role.'
          : 'Gagal menghubungi server saat mengubah role.',
        'accent',
      );
    } finally {
      setRoleBusyId(null);
    }
  };

  const openFlagsCount = flags.filter((f) => f.state === 'open').length;

  const normalizedRoleSearch = roleSearch
    .trim()
    .toLowerCase()
    .replace(/^(?:u\/|@)/, '');
  const filteredUsers = normalizedRoleSearch
    ? users.filter(
        (u) =>
          u.username.toLowerCase().includes(normalizedRoleSearch) ||
          u.displayName.toLowerCase().includes(normalizedRoleSearch),
      )
    : users;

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
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'roles'}
          className={`${styles.tabBtn} ${tab === 'roles' ? styles.tabActive : ''}`}
          onClick={() => setTab('roles')}
        >
          <span>{locale === 'en' ? 'Role Management' : 'Manajemen Role'}</span>
          <span className={`${styles.tabCount} mono`}>{users.length}</span>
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
                        disabled={
                          isBusy ||
                          !legalStatusTargets(report.status, report.statusBeforeHide).includes(
                            'terverifikasi',
                          )
                        }
                        onClick={() => submitStatusChange(report.id, 'terverifikasi')}
                      >
                        {t.status.terverifikasi}
                      </button>
                      <button
                        type="button"
                        className={styles.actionChip}
                        disabled={
                          isBusy ||
                          report.status === 'selesai' ||
                          !legalStatusTargets(report.status, report.statusBeforeHide).includes(
                            'ditangani',
                          )
                        }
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
                            {t.common.cancel}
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
                      aria-expanded={unhideTargetId === report.id}
                      onClick={() => {
                        if (unhideTargetId === report.id) {
                          setUnhideTargetId(null);
                          setUnhideReason('');
                        } else {
                          setUnhideTargetId(report.id);
                          setUnhideReason('');
                        }
                      }}
                    >
                      {t.moderation.unhide}
                      {' → '}
                      {t.status[report.statusBeforeHide ?? 'baru']}
                    </button>
                    <Link href={`/laporan/${report.id}`} className={styles.detailLink}>
                      Detail →
                    </Link>
                  </div>
                  {unhideTargetId === report.id ? (
                    <form
                      className={styles.hidePopover}
                      onSubmit={(event) => {
                        event.preventDefault();
                        void submitStatusChange(
                          report.id,
                          report.statusBeforeHide ?? 'baru',
                          unhideReason,
                        );
                      }}
                    >
                      <label htmlFor={`unhide-reason-${report.id}`} className={styles.popoverLabel}>
                        {t.moderation.moderationReason}
                      </label>
                      <div className={styles.popoverControls}>
                        <input
                          id={`unhide-reason-${report.id}`}
                          type="text"
                          className={styles.popoverInput}
                          value={unhideReason}
                          onChange={(event) => setUnhideReason(event.target.value)}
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
                              setUnhideTargetId(null);
                              setUnhideReason('');
                            }}
                          >
                            {t.common.cancel}
                          </button>
                          <button
                            type="submit"
                            className={styles.confirmHideBtn}
                            disabled={busyId === report.id || unhideReason.trim().length < 5}
                          >
                            {t.moderation.saveStatus}
                          </button>
                        </div>
                      </div>
                    </form>
                  ) : null}
                </div>
              </article>
            ))}
          </div>
        )
      ) : null}

      {/* RBAC Role Management Tab */}
      {tab === 'roles' ? (
        <div className={styles.rolesPanel}>
          <section
            className={styles.rbacLegendCard}
            aria-label={locale === 'en' ? 'RBAC Role Permissions' : 'Ringkasan Hak Akses RBAC'}
          >
            <h2 className={styles.rbacLegendTitle}>
              {locale === 'en' ? 'Strict RBAC Role Hierarchy' : 'Hierarki Hak Akses RBAC Ketat'}
            </h2>
            <div className={styles.rbacLegendGrid}>
              {RBAC_LEGEND.map((item) => {
                const meta = ROLE_META[item.role];
                return (
                  <div key={item.role} className={styles.rbacLegendItem}>
                    <div className={styles.rbacLegendHead}>
                      <span className={`${styles.roleBadge} ${meta.badgeClass}`}>
                        {locale === 'en' ? item.titleEn : item.titleId}
                      </span>
                      <code className={`${styles.rbacLegendCode} mono`}>{item.role}</code>
                    </div>
                    <p className={styles.rbacLegendDesc}>
                      {locale === 'en' ? item.descEn : item.descId}
                    </p>
                  </div>
                );
              })}
            </div>
          </section>

          <section
            className={styles.roleHowCard}
            aria-label={locale === 'en' ? 'How roles work' : 'Cara kerja role'}
          >
            <h2 className={styles.roleHowTitle}>
              {locale === 'en' ? 'How roles work' : 'Cara kerja role'}
            </h2>
            <ul className={styles.roleHowList}>
              <li>
                {locale === 'en'
                  ? 'A regular Google account starts as a Citizen — signing in with Google alone never grants Moderator or Admin.'
                  : 'Akun Google biasa mulai sebagai Warga — masuk dengan Google saja tidak otomatis memberi role Moderator atau Admin.'}
              </li>
              <li>
                {locale === 'en'
                  ? 'Moderators are only created when an Admin promotes a user here.'
                  : 'Moderator hanya ada bila Admin mempromosikan pengguna di sini.'}
              </li>
              <li>
                {locale === 'en'
                  ? 'The first Admin comes from bootstrap setup; further Admins are promoted by an existing Admin.'
                  : 'Admin pertama berasal dari bootstrap; Admin berikutnya dipromosikan oleh Admin yang sudah ada.'}
              </li>
              <li>
                {locale === 'en'
                  ? 'Role changes are saved, and take effect for that user after they refresh or sign in again.'
                  : 'Perubahan role tersimpan, dan berlaku bagi pengguna tersebut setelah ia refresh atau login ulang.'}
              </li>
            </ul>
          </section>

          {viewerRole !== 'admin' ? (
            <div className={styles.roleNoticeBanner} role="status">
              {locale === 'en'
                ? 'Only Admin Provinsi can promote or demote user roles. Judges/testers can switch to Admin Provinsi in demo mode or sign in with an Admin account.'
                : 'Hanya Admin Provinsi yang berhak menaikkan atau menurunkan role pengguna. Penguji/juri dapat beralih ke persona Admin Provinsi pada mode demo atau masuk menggunakan akun Admin.'}
            </div>
          ) : users.length === 0 ? (
            <EmptyState
              title={
                locale === 'en' ? 'No registered user accounts yet' : 'Belum ada akun terdaftar'
              }
              description={
                locale === 'en'
                  ? 'Every real account (Website, Google, or Supabase) appears here for role promotion/demotion, including accounts whose email is not verified yet. Demo personas are configured separately.'
                  : 'Semua akun nyata (Website, Google, atau Supabase) muncul di sini untuk promosi/demosi role, termasuk akun yang emailnya belum terverifikasi. Persona demo dikonfigurasi secara terpisah.'
              }
            />
          ) : (
            <>
              <div className={styles.roleSearchBar}>
                <div className={styles.roleSearchField}>
                  <label htmlFor="role-user-search" className={styles.roleSearchLabel}>
                    {locale === 'en' ? 'Search users' : 'Cari pengguna'}
                  </label>
                  <input
                    id="role-user-search"
                    type="search"
                    className={styles.roleSearchInput}
                    value={roleSearch}
                    onChange={(event) => setRoleSearch(event.target.value)}
                    placeholder={
                      locale === 'en' ? 'Search by username or name…' : 'Cari username atau nama…'
                    }
                    autoComplete="off"
                  />
                </div>
                {roleSearch ? (
                  <button
                    type="button"
                    className={styles.roleSearchClear}
                    onClick={() => setRoleSearch('')}
                  >
                    {locale === 'en' ? 'Clear search' : 'Hapus pencarian'}
                  </button>
                ) : null}
                <p className={styles.roleSearchCount} role="status" aria-live="polite">
                  {locale === 'en'
                    ? `Showing ${filteredUsers.length} of ${users.length} users`
                    : `Menampilkan ${filteredUsers.length} dari ${users.length} pengguna`}
                </p>
              </div>

              {filteredUsers.length === 0 ? (
                <EmptyState
                  title={
                    locale === 'en' ? 'No users match your search' : 'Tidak ada pengguna yang cocok'
                  }
                  description={
                    locale === 'en'
                      ? `No username or name matches “${roleSearch.trim()}”. Try a different search.`
                      : `Tidak ada username atau nama yang cocok dengan “${roleSearch.trim()}”. Coba kata pencarian lain.`
                  }
                  action={
                    <Button variant="brand" size="sm" onClick={() => setRoleSearch('')}>
                      {locale === 'en' ? 'Clear search' : 'Hapus pencarian'}
                    </Button>
                  }
                />
              ) : (
                <div className={styles.listCard}>
                  {filteredUsers.map((u) => {
                    const isSelf = u.id === viewerUserId;
                    const isUpdating = roleBusyId === u.id;
                    const meta = ROLE_META[u.role];
                    const providerLabel =
                      u.provider === 'google'
                        ? 'Google'
                        : u.provider === 'supabase'
                          ? 'Supabase'
                          : 'Website';

                    return (
                      <article key={u.id} className={styles.userRow}>
                        <div className={styles.userIdentity}>
                          <div className={styles.userAvatar} aria-hidden="true">
                            {u.initials}
                          </div>
                          <div className={styles.userInfo}>
                            <div className={styles.userNameLine}>
                              <span className={styles.userDisplayName}>{u.displayName}</span>
                              <span className={`${styles.userHandle} mono`}>u/{u.username}</span>
                              <span className={styles.providerPill}>{providerLabel}</span>
                              <span
                                className={`${styles.providerPill} ${u.emailVerified ? '' : styles.unverifiedPill}`}
                              >
                                {u.emailVerified
                                  ? locale === 'en'
                                    ? 'Email verified'
                                    : 'Email terverifikasi'
                                  : locale === 'en'
                                    ? 'Email not verified yet'
                                    : 'Email belum terverifikasi'}
                              </span>
                              <span className={`${styles.roleBadge} ${meta.badgeClass}`}>
                                {locale === 'en' ? meta.en : meta.id}
                              </span>
                            </div>
                            <div className={styles.userMetaLine}>
                              <span className="mono">{u.maskedEmail}</span>
                              <span>·</span>
                              <span>{u.regionHint}</span>
                            </div>
                          </div>
                        </div>

                        <div className={styles.userControls}>
                          {isSelf ? (
                            <span className={styles.selfLockHint}>
                              {locale === 'en'
                                ? 'Current account (locked)'
                                : 'Akun aktif (terkunci)'}
                            </span>
                          ) : null}
                          <select
                            className={styles.roleSelect}
                            value={u.role}
                            disabled={isSelf || isUpdating}
                            aria-label={
                              locale === 'en'
                                ? `Change role for ${u.displayName}`
                                : `Ubah role untuk ${u.displayName}`
                            }
                            onChange={(event) =>
                              void handleRoleChange(u.id, event.target.value as UserRole)
                            }
                          >
                            <option value="user">
                              {locale === 'en' ? 'Citizen (user)' : 'Warga (user)'}
                            </option>
                            <option value="moderator">Moderator (moderator)</option>
                            <option value="admin">Admin (admin)</option>
                          </select>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
