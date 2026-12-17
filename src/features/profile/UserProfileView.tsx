'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { EmptyState } from '@/components/ui/Primitives';
import { ReportPostCard } from '@/features/reports/components/ReportPostCard';
import type { PublicProfileCommentItem, PublicUserProfile } from '@/features/reports/types';
import { WEST_JAVA_REGIONS } from '@/lib/constants';
import { setAuthenticatedClientUser, useDummyUser, type ClientAuthUser } from '@/lib/dummy-auth';
import { formatRelativeTime } from '@/lib/format';
import { useI18n, usePreferences } from '@/lib/preferences-store';
import { pushToast } from '@/lib/toast-store';
import styles from './UserProfileView.module.css';

type ProfileTab = 'overview' | 'posts' | 'comments';

interface UserProfileViewProps {
  profile: PublicUserProfile;
}

function CommentActivityList({
  comments,
  locale,
}: {
  comments: PublicProfileCommentItem[];
  locale: 'id' | 'en';
}) {
  return (
    <div className={styles.commentList}>
      {comments.map((comment) => (
        <Link
          key={comment.id}
          href={`/laporan/${comment.reportId}#komentar`}
          className={styles.commentCard}
        >
          <div className={styles.commentCardMeta}>
            <span className={styles.commentRegion}>{comment.regionDisplayName}</span>
            <span className={styles.dot} aria-hidden="true">
              ·
            </span>
            <time className={`${styles.commentTime} mono`} dateTime={comment.createdAt}>
              {formatRelativeTime(comment.createdAt, locale)}
            </time>
          </div>
          <p className={styles.commentReportTitle}>{comment.reportTitle}</p>
          <p className={styles.commentSnippet}>{comment.body}</p>
        </Link>
      ))}
    </div>
  );
}

function resolveRegionSlug(regionHint: string): string {
  const match = WEST_JAVA_REGIONS.find(
    (r) =>
      r.displayName.toLowerCase() === regionHint.trim().toLowerCase() ||
      r.name.toLowerCase() === regionHint.trim().toLowerCase(),
  );
  return match?.slug ?? 'kota-bandung';
}

export function UserProfileView({ profile }: UserProfileViewProps) {
  const router = useRouter();
  const viewer = useDummyUser();
  const prefs = usePreferences();
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const [activeTab, setActiveTab] = useState<ProfileTab>('overview');

  // Local profile display state so edits update cleanly right away
  const [profileDisplayName, setProfileDisplayName] = useState(profile.displayName);
  const [profileInitials, setProfileInitials] = useState(profile.initials);
  const [profileAvatarUrl, setProfileAvatarUrl] = useState<string | null>(profile.avatarUrl);
  const [profileRegionHint, setProfileRegionHint] = useState(profile.regionHint);

  // Edit profile state
  const [editOpen, setEditOpen] = useState(false);
  const [draftName, setDraftName] = useState(profile.displayName);
  const [draftRegionSlug, setDraftRegionSlug] = useState(() =>
    resolveRegionSlug(profile.regionHint),
  );
  const [draftAvatarUrl, setDraftAvatarUrl] = useState<string | null>(profile.avatarUrl);
  const [clearAvatar, setClearAvatar] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const isOwner =
    viewer !== null && viewer.username.toLowerCase() === profile.username.toLowerCase();
  const isModOrAdmin = profile.role === 'moderator' || profile.role === 'admin';

  const roleLabel =
    profile.role === 'admin'
      ? 'Admin'
      : profile.role === 'moderator'
        ? 'Moderator'
        : isEn
          ? 'Citizen'
          : 'Warga';

  const labels = isEn
    ? {
        verified: 'Verified',
        editProfile: 'Edit Profile',
        settingsShort: 'Settings',
        statReports: 'Reports',
        statVotes: 'Support',
        statComments: 'Comments',
        statResolved: 'Resolved',
        tabOverview: 'Overview',
        tabPosts: 'Reports',
        tabComments: 'Comments',
        latestReports: 'Latest Reports',
        latestComments: 'Latest Comments',
        viewAll: 'View all',
        emptyOverviewTitle: 'No public activity yet',
        emptyOverviewDesc:
          'This account has not published any public reports or comments on Komplain Jabar yet.',
        emptyPostsTitle: 'No reports uploaded yet',
        emptyPostsDesc: 'Public facility reports submitted by this user will appear here.',
        emptyCommentsTitle: 'No comments yet',
        emptyCommentsDesc: 'Discussion replies posted by this user will appear here.',
        createReportCta: 'Create Report',
      }
    : {
        verified: 'Terverifikasi',
        editProfile: 'Edit Profil',
        settingsShort: 'Pengaturan',
        statReports: 'Laporan',
        statVotes: 'Dukungan',
        statComments: 'Komentar',
        statResolved: 'Selesai',
        tabOverview: 'Ringkasan',
        tabPosts: 'Laporan',
        tabComments: 'Komentar',
        latestReports: 'Laporan Terbaru',
        latestComments: 'Komentar Terbaru',
        viewAll: 'Lihat semua',
        emptyOverviewTitle: 'Belum ada aktivitas publik',
        emptyOverviewDesc:
          'Akun ini belum mengirim laporan atau komentar publik di Komplain Jabar.',
        emptyPostsTitle: 'Belum ada laporan',
        emptyPostsDesc: 'Laporan fasilitas publik yang dikirim pengguna ini akan tampil di sini.',
        emptyCommentsTitle: 'Belum ada komentar',
        emptyCommentsDesc: 'Komentar diskusi yang dikirim pengguna ini akan tampil di sini.',
        createReportCta: 'Buat Laporan',
      };

  const openEditor = () => {
    setDraftName(profileDisplayName);
    setDraftRegionSlug(resolveRegionSlug(profileRegionHint));
    setDraftAvatarUrl(profileAvatarUrl);
    setClearAvatar(false);
    setEditError(null);
    setEditOpen((prev) => !prev);
  };

  const handleAvatarFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setEditError(null);
    setUploadingAvatar(true);
    try {
      const formData = new FormData();
      formData.append('kind', 'avatar');
      formData.append('file', file);

      const res = await fetch('/api/upload', {
        method: 'POST',
        body: formData,
      });
      const payload = (await res.json().catch(() => ({}))) as {
        thumbPath?: string;
        storagePath?: string;
        error?: string;
      };

      if (!res.ok) {
        setEditError(
          payload.error ?? (isEn ? 'Failed to upload profile photo.' : 'Gagal mengunggah foto.'),
        );
        return;
      }

      const uploadedUrl = payload.thumbPath || payload.storagePath || null;
      if (uploadedUrl) {
        setDraftAvatarUrl(uploadedUrl);
        setClearAvatar(false);
      }
    } catch {
      setEditError(
        isEn ? 'Network error while uploading photo.' : 'Gangguan jaringan saat unggah.',
      );
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSaveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    if (savingProfile || uploadingAvatar) return;

    const cleanName = draftName.trim();
    if (cleanName.length < 3 || cleanName.length > 60) {
      setEditError(
        isEn
          ? 'Display name must be between 3 and 60 characters.'
          : 'Nama tampilan harus antara 3 hingga 60 karakter.',
      );
      return;
    }

    setEditError(null);
    setSavingProfile(true);
    try {
      const res = await fetch('/api/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          displayName: cleanName,
          regionSlug: draftRegionSlug,
          ...(clearAvatar
            ? { clearAvatar: true }
            : draftAvatarUrl && draftAvatarUrl !== profileAvatarUrl
              ? { avatarUrl: draftAvatarUrl }
              : {}),
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        user?: ClientAuthUser;
        error?: string;
      };

      if (!res.ok || !payload.user) {
        setEditError(
          payload.error ?? (isEn ? 'Unable to update profile.' : 'Gagal memperbarui profil.'),
        );
        return;
      }

      setProfileDisplayName(payload.user.displayName);
      setProfileInitials(payload.user.initials);
      setProfileAvatarUrl(payload.user.avatarUrl ?? null);
      setProfileRegionHint(payload.user.regionHint);
      setAuthenticatedClientUser(payload.user);
      setEditOpen(false);
      pushToast(isEn ? 'Profile updated.' : 'Profil berhasil diperbarui.');
      router.refresh();
    } catch {
      setEditError(
        isEn ? 'Network error while saving profile.' : 'Gangguan jaringan saat menyimpan profil.',
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const overviewReports = profile.reports.slice(0, 4);
  const overviewComments = profile.comments.slice(0, 5);

  return (
    <div className={styles.wrapper}>
      {/* Profile Cover & Clean Non-Overlapping Identity Header */}
      <header className={styles.profileHeader}>
        <div className={styles.banner} aria-hidden="true" />

        <div className={styles.avatarRow}>
          {profileAvatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={profileAvatarUrl} alt={profileDisplayName} className={styles.avatarImg} />
          ) : (
            <span
              className={`${styles.avatar} ${isModOrAdmin ? styles.avatarMod : ''} mono`}
              aria-hidden="true"
            >
              {profileInitials}
            </span>
          )}

          {isOwner ? (
            <div className={styles.ownerActionsRow}>
              <button
                type="button"
                className={`${styles.ownerAction} ${editOpen ? styles.ownerActionActive : ''}`}
                onClick={openEditor}
                aria-expanded={editOpen}
              >
                {editOpen ? (isEn ? 'Close' : 'Tutup') : labels.editProfile}
              </button>
              <Link href="/pengaturan" className={styles.ownerActionSecondary}>
                {labels.settingsShort}
              </Link>
            </div>
          ) : null}
        </div>

        <div className={styles.identityBlock}>
          <div className={styles.nameRow}>
            <h1 className={styles.displayName}>{profileDisplayName}</h1>
            {profile.isVerifiedAccount ? (
              <span className={styles.verifiedBadge}>
                <svg
                  viewBox="0 0 24 24"
                  width="12"
                  height="12"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="12" r="10" />
                  <path d="m9 12 2 2 4-4" />
                </svg>
                <span>{labels.verified}</span>
              </span>
            ) : null}
          </div>

          <div className={styles.metaRow}>
            <span className={`${styles.handle} mono`}>u/{profile.username}</span>
            <span className={styles.dot} aria-hidden="true">
              ·
            </span>
            <span className={`${styles.roleBadge} ${isModOrAdmin ? styles.roleBadgeMod : ''}`}>
              {roleLabel}
            </span>
            <span className={styles.regionPill}>
              <svg
                viewBox="0 0 24 24"
                width="11"
                height="11"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M12 21s-6-5.3-6-10a6 6 0 1 1 12 0c0 4.7-6 10-6 10Z" />
                <circle cx="12" cy="11" r="2.2" />
              </svg>
              <span>{profileRegionHint}</span>
            </span>
          </div>
        </div>

        {isOwner && editOpen ? (
          <form className={styles.editPanel} onSubmit={handleSaveProfile} noValidate>
            <div className={styles.editHead}>
              <h2 className={styles.editTitle}>
                {isEn ? 'Edit Display Name & Photo' : 'Ubah Nama & Foto Profil'}
              </h2>
            </div>

            {viewer?.provider === 'dummy' ? (
              <p className={styles.demoWarning}>
                {isEn
                  ? 'Preview demo accounts cannot save permanent profile changes. Sign in with Google or a citizen account first.'
                  : 'Akun demo pratinjau tidak menyimpan perubahan permanen. Masuk dengan Google atau akun warga terlebih dahulu.'}
              </p>
            ) : null}

            <div className={styles.avatarEditRow}>
              {!clearAvatar && draftAvatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={draftAvatarUrl}
                  alt={draftName || profileDisplayName}
                  className={styles.avatarPreviewImg}
                />
              ) : (
                <span className={`${styles.avatarPreviewFallback} mono`} aria-hidden="true">
                  {profileInitials}
                </span>
              )}

              <div className={styles.avatarEditControls}>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  onChange={handleAvatarFileChange}
                />
                <div className={styles.avatarButtons}>
                  <button
                    type="button"
                    className={styles.uploadPhotoBtn}
                    disabled={uploadingAvatar || savingProfile || viewer?.provider === 'dummy'}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    {uploadingAvatar
                      ? isEn
                        ? 'Uploading...'
                        : 'Mengunggah...'
                      : isEn
                        ? 'Choose Photo'
                        : 'Pilih Foto'}
                  </button>
                  {(!clearAvatar && draftAvatarUrl) || profileAvatarUrl ? (
                    <button
                      type="button"
                      className={styles.removePhotoBtn}
                      disabled={uploadingAvatar || savingProfile || viewer?.provider === 'dummy'}
                      onClick={() => {
                        setDraftAvatarUrl(null);
                        setClearAvatar(true);
                      }}
                    >
                      {isEn ? 'Remove Photo' : 'Hapus Foto'}
                    </button>
                  ) : null}
                </div>
                <span className={styles.avatarHint}>
                  {isEn
                    ? 'JPG, PNG, or WebP (max 5 MB). EXIF metadata is stripped automatically.'
                    : 'JPG, PNG, atau WebP (maks. 5 MB). Metadata EXIF dihapus otomatis.'}
                </span>
              </div>
            </div>

            <div className={styles.editFieldsGrid}>
              <label className={styles.fieldLabel}>
                <span>{isEn ? 'Display Name' : 'Nama Tampilan'}</span>
                <input
                  type="text"
                  className={styles.fieldInput}
                  minLength={3}
                  maxLength={60}
                  required
                  disabled={savingProfile || viewer?.provider === 'dummy'}
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                />
              </label>

              <label className={styles.fieldLabel}>
                <span>{isEn ? 'Regency / City' : 'Kabupaten / Kota'}</span>
                <select
                  className={styles.fieldSelect}
                  disabled={savingProfile || viewer?.provider === 'dummy'}
                  value={draftRegionSlug}
                  onChange={(e) => setDraftRegionSlug(e.target.value)}
                >
                  {WEST_JAVA_REGIONS.map((reg) => (
                    <option key={reg.slug} value={reg.slug}>
                      {reg.displayName}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {editError ? (
              <p className={styles.editError} role="alert">
                {editError}
              </p>
            ) : null}

            <div className={styles.editFooter}>
              <button
                type="button"
                className={styles.cancelEditBtn}
                onClick={() => setEditOpen(false)}
              >
                {isEn ? 'Cancel' : 'Batal'}
              </button>
              <button
                type="submit"
                className={styles.saveEditBtn}
                disabled={savingProfile || uploadingAvatar || viewer?.provider === 'dummy'}
              >
                {savingProfile
                  ? isEn
                    ? 'Saving...'
                    : 'Menyimpan...'
                  : isEn
                    ? 'Save Changes'
                    : 'Simpan Perubahan'}
              </button>
            </div>
          </form>
        ) : null}

        {/* 4-Column Mono Stats Bar */}
        <div
          className={styles.statsGrid}
          aria-label={isEn ? 'Public contribution summary' : 'Ringkasan kontribusi publik'}
        >
          <div className={styles.statCell}>
            <span className={`${styles.statValue} mono`}>{profile.stats.totalReports}</span>
            <span className={styles.statLabel}>{labels.statReports}</span>
          </div>
          <div className={styles.statCell}>
            <span className={`${styles.statValue} mono`}>{profile.stats.totalVotesReceived}</span>
            <span className={styles.statLabel}>{labels.statVotes}</span>
          </div>
          <div className={styles.statCell}>
            <span className={`${styles.statValue} mono`}>{profile.stats.totalComments}</span>
            <span className={styles.statLabel}>{labels.statComments}</span>
          </div>
          <div className={styles.statCell}>
            <span className={`${styles.statValue} mono`}>{profile.stats.resolvedReports}</span>
            <span className={styles.statLabel}>{labels.statResolved}</span>
          </div>
        </div>
      </header>

      {/* Reddit Underline Tab Bar */}
      <div className={styles.tabBar} role="tablist" aria-label={profileDisplayName}>
        <button
          type="button"
          role="tab"
          id="profile-tab-overview"
          aria-selected={activeTab === 'overview'}
          aria-controls="profile-panel-overview"
          className={`${styles.tabBtn} ${activeTab === 'overview' ? styles.tabBtnActive : ''}`}
          onClick={() => setActiveTab('overview')}
        >
          <span>{labels.tabOverview}</span>
        </button>

        <button
          type="button"
          role="tab"
          id="profile-tab-posts"
          aria-selected={activeTab === 'posts'}
          aria-controls="profile-panel-posts"
          className={`${styles.tabBtn} ${activeTab === 'posts' ? styles.tabBtnActive : ''}`}
          onClick={() => setActiveTab('posts')}
        >
          <span>{labels.tabPosts}</span>
          <span className={`${styles.tabCount} mono`}>{profile.reports.length}</span>
        </button>

        <button
          type="button"
          role="tab"
          id="profile-tab-comments"
          aria-selected={activeTab === 'comments'}
          aria-controls="profile-panel-comments"
          className={`${styles.tabBtn} ${activeTab === 'comments' ? styles.tabBtnActive : ''}`}
          onClick={() => setActiveTab('comments')}
        >
          <span>{labels.tabComments}</span>
          <span className={`${styles.tabCount} mono`}>{profile.comments.length}</span>
        </button>
      </div>

      {/* Tab Panels */}
      {activeTab === 'overview' ? (
        <section
          id="profile-panel-overview"
          role="tabpanel"
          aria-labelledby="profile-tab-overview"
          className={styles.tabPanel}
        >
          {overviewReports.length === 0 && overviewComments.length === 0 ? (
            <EmptyState
              title={labels.emptyOverviewTitle}
              description={labels.emptyOverviewDesc}
              action={
                isOwner ? (
                  <Link href="/lapor" className={styles.emptyCta}>
                    {labels.createReportCta}
                  </Link>
                ) : undefined
              }
            />
          ) : (
            <>
              {overviewReports.length > 0 ? (
                <div className={styles.sectionBlock}>
                  <div className={styles.sectionHead}>
                    <h2 className={styles.sectionTitle}>{labels.latestReports}</h2>
                    {profile.reports.length > 4 ? (
                      <button
                        type="button"
                        className={styles.viewAllBtn}
                        onClick={() => setActiveTab('posts')}
                      >
                        {labels.viewAll} ({profile.reports.length})
                      </button>
                    ) : null}
                  </div>
                  <div className={styles.reportList}>
                    {overviewReports.map((report) => (
                      <ReportPostCard key={report.id} report={report} density={prefs.density} />
                    ))}
                  </div>
                </div>
              ) : null}

              {overviewComments.length > 0 ? (
                <div className={styles.sectionBlock}>
                  <div className={styles.sectionHead}>
                    <h2 className={styles.sectionTitle}>{labels.latestComments}</h2>
                    {profile.comments.length > 5 ? (
                      <button
                        type="button"
                        className={styles.viewAllBtn}
                        onClick={() => setActiveTab('comments')}
                      >
                        {labels.viewAll} ({profile.comments.length})
                      </button>
                    ) : null}
                  </div>
                  <CommentActivityList comments={overviewComments} locale={locale} />
                </div>
              ) : null}
            </>
          )}
        </section>
      ) : null}

      {activeTab === 'posts' ? (
        <section
          id="profile-panel-posts"
          role="tabpanel"
          aria-labelledby="profile-tab-posts"
          className={styles.tabPanel}
        >
          {profile.reports.length === 0 ? (
            <EmptyState
              title={labels.emptyPostsTitle}
              description={labels.emptyPostsDesc}
              action={
                isOwner ? (
                  <Link href="/lapor" className={styles.emptyCta}>
                    {labels.createReportCta}
                  </Link>
                ) : undefined
              }
            />
          ) : (
            <div className={styles.reportList}>
              {profile.reports.map((report) => (
                <ReportPostCard key={report.id} report={report} density={prefs.density} />
              ))}
            </div>
          )}
        </section>
      ) : null}

      {activeTab === 'comments' ? (
        <section
          id="profile-panel-comments"
          role="tabpanel"
          aria-labelledby="profile-tab-comments"
          className={styles.tabPanel}
        >
          {profile.comments.length === 0 ? (
            <EmptyState title={labels.emptyCommentsTitle} description={labels.emptyCommentsDesc} />
          ) : (
            <CommentActivityList comments={profile.comments} locale={locale} />
          )}
        </section>
      ) : null}
    </div>
  );
}
