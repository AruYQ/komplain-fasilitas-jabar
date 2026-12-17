'use client';

import Link from 'next/link';
import { useState } from 'react';
import { EmptyState } from '@/components/ui/Primitives';
import { ReportPostCard } from '@/features/reports/components/ReportPostCard';
import type { PublicProfileCommentItem, PublicUserProfile } from '@/features/reports/types';
import { useDummyUser } from '@/lib/dummy-auth';
import { formatRelativeTime } from '@/lib/format';
import { useI18n, usePreferences } from '@/lib/preferences-store';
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

export function UserProfileView({ profile }: UserProfileViewProps) {
  const viewer = useDummyUser();
  const prefs = usePreferences();
  const { locale } = useI18n();
  const [activeTab, setActiveTab] = useState<ProfileTab>('overview');

  const isOwner =
    viewer !== null && viewer.username.toLowerCase() === profile.username.toLowerCase();
  const isModOrAdmin = profile.role === 'moderator' || profile.role === 'admin';

  const roleLabel =
    profile.role === 'admin'
      ? 'Admin'
      : profile.role === 'moderator'
        ? 'Moderator'
        : locale === 'en'
          ? 'Citizen'
          : 'Warga';

  const labels =
    locale === 'en'
      ? {
          verified: 'Verified',
          editSettings: 'Edit Settings / My Reports',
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
          editSettings: 'Edit Pengaturan / Laporan Saya',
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

  const overviewReports = profile.reports.slice(0, 4);
  const overviewComments = profile.comments.slice(0, 5);

  return (
    <div className={styles.wrapper}>
      {/* Profile Cover & Identity Header */}
      <header className={styles.profileHeader}>
        <div className={styles.banner} aria-hidden="true">
          <svg
            className={styles.bannerPattern}
            viewBox="0 0 800 140"
            preserveAspectRatio="none"
            focusable="false"
          >
            <path
              d="M0 105 Q140 55 280 95 T560 75 T800 105 L800 140 L0 140 Z"
              fill="currentColor"
              fillOpacity="0.12"
            />
            <path
              d="M0 120 Q200 75 400 112 T800 92 L800 140 L0 140 Z"
              fill="currentColor"
              fillOpacity="0.09"
            />
            <circle cx="690" cy="36" r="56" fill="currentColor" fillOpacity="0.08" />
            <circle cx="110" cy="24" r="38" fill="currentColor" fillOpacity="0.07" />
          </svg>
        </div>

        <div className={styles.identityBar}>
          <div className={styles.identityLeft}>
            <span
              className={`${styles.avatar} ${isModOrAdmin ? styles.avatarMod : ''} mono`}
              aria-hidden="true"
            >
              {profile.initials}
            </span>

            <div className={styles.identityText}>
              <div className={styles.nameRow}>
                <h1 className={styles.displayName}>{profile.displayName}</h1>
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
                  <span>{profile.regionHint}</span>
                </span>
              </div>
            </div>
          </div>

          {isOwner ? (
            <Link href="/pengaturan" className={styles.ownerAction}>
              {labels.editSettings}
            </Link>
          ) : null}
        </div>

        {/* 4-Column Mono Stats Bar */}
        <div
          className={styles.statsGrid}
          aria-label={
            locale === 'en' ? 'Public contribution summary' : 'Ringkasan kontribusi publik'
          }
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
      <div className={styles.tabBar} role="tablist" aria-label={profile.displayName}>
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
