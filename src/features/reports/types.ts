import type { CategorySlug, RegionType, ReportStatus } from '@/lib/constants';
import type {
  ContentReportState,
  ContentReportTarget,
  PhotoKind,
  UserRole,
} from '@/lib/supabase/types';

export type FeedSortMode = 'trending' | 'terbaru' | 'didukung';

export type VoteValue = 1 | -1 | 0;

export interface ReportPhotoItem {
  id: string;
  storagePath: string;
  thumbPath: string;
  blurDataUrl?: string;
  kind: PhotoKind;
  uploaderId: string;
  createdAt: string;
}

export interface ReportCommentItem {
  id: string;
  reportId: string;
  parentId: string | null;
  authorId: string;
  authorUsername: string;
  authorDisplayName: string;
  authorAvatarUrl?: string | null;
  authorRole: UserRole;
  body: string;
  isHidden: boolean;
  autoHidden?: boolean;
  hiddenReason: string | null;
  hiddenBy: string | null;
  hiddenAt: string | null;
  createdAt: string;
}

export interface StatusHistoryItem {
  id: string;
  reportId: string;
  fromStatus: ReportStatus | null;
  toStatus: ReportStatus;
  actorId: string;
  actorName: string;
  note: string | null;
  createdAt: string;
}

export interface ContentFlagItem {
  id: string;
  reporterId: string;
  reporterName: string;
  targetType: ContentReportTarget;
  targetId: string;
  targetPreview: string;
  reason: string;
  state: ContentReportState;
  reviewedBy: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

export interface ReportFeedItem {
  id: string;
  authorId: string;
  authorUsername: string;
  authorDisplayName: string;
  authorAvatarUrl?: string | null;
  regionSlug: string;
  regionDisplayName: string;
  categorySlug: CategorySlug;
  categoryName: string;
  title: string;
  body: string;
  status: ReportStatus;
  /** Status to restore on unhide; only meaningful while disembunyikan. */
  statusBeforeHide?: ReportStatus | null;
  districtName: string | null;
  locationLabel: string | null;
  isSeed: boolean;
  createdAt: string;
  updatedAt: string;
  /** Last content edit by the author; null when never edited. */
  editedAt: string | null;
  editCount: number;
  resolvedAt: string | null;
  voteCount: number;
  commentCount: number;
  hasPhoto: boolean;
  primaryPhoto: ReportPhotoItem | null;
  /** All visible photos, for the card carousel. */
  photos: ReportPhotoItem[];
  urgencyScore: number;
  viewerHasVoted: boolean;
  viewerVote: VoteValue;
}

/** One desired initial ('awal') photo in a create/edit payload. */
export interface ReportPhotoInput {
  storagePath: string;
  thumbPath: string;
  blurDataUrl?: string;
}

export interface UpdateReportContentInput {
  reportId: string;
  actorId: string;
  expectedUpdatedAt: string;
  title: string;
  body: string;
  /**
   * Desired final set of initial ('awal') photos, max 3 like create.
   * Entries matching a current photo of this report are kept; any other
   * entry must be an unused upload owned by the actor and is claimed on
   * save. `null`/omitted leaves the photos unchanged.
   */
  photos?: ReportPhotoInput[] | null;
}

export type ReportContent = Pick<
  ReportFeedItem,
  | 'title'
  | 'body'
  | 'status'
  | 'updatedAt'
  | 'editedAt'
  | 'editCount'
  | 'voteCount'
  | 'hasPhoto'
  | 'primaryPhoto'
> & {
  /** All photos of the report after the edit (every kind). */
  photos: ReportPhotoItem[];
};

export interface RegionRatingSummary {
  regionSlug: string;
  averageScore: number | null;
  totalRatings: number;
  distribution: [number, number, number, number, number];
  viewerRating: number | null;
  isSmallSample: boolean;
  includesSeed: boolean;
}

export interface ReportDetailItem extends ReportFeedItem {
  comments: ReportCommentItem[];
  statusHistory: StatusHistoryItem[];
}

export interface RegionStatsItem {
  regionSlug: string;
  regionName: string;
  regionDisplayName: string;
  regionType: RegionType;
  tileX: number;
  tileY: number;
  totalReports: number;
  activeReports: number;
  resolvedReports: number;
  resolvedPct: number | null;
  avgActiveUrgency: number;
  normalizedUrgency: number;
  dominantCategorySlug: CategorySlug | null;
  dominantCategoryName: string | null;
  reportsLast30d: number;
  reportsPrev30d: number;
  medianResolutionDays: number | null;
  ratingAvg: number | null;
  ratingCount: number;
}

export interface CategoryStatsItem {
  slug: CategorySlug;
  name: string;
  totalReports: number;
  activeReports: number;
  resolvedReports: number;
}

export interface TrendPoint {
  date: string;
  label: string;
  count: number;
}

export interface ProvinceStatsSummary {
  totalReports: number;
  activeReports: number;
  resolvedReports: number;
  resolvedPct: number | null;
  seedReportsCount: number;
  regionsWithData: number;
  totalRegions: number;
}

export interface StatusBreakdown {
  baru: number;
  ditinjau: number;
  diproses: number;
  selesai: number;
}

export interface StatisticsPayload {
  includeSeed: boolean;
  summary: ProvinceStatsSummary;
  statusBreakdown: StatusBreakdown;
  averageProvinceRating: number | null;
  totalProvinceRatings: number;
  regions: RegionStatsItem[];
  categories: CategoryStatsItem[];
  trend30d: TrendPoint[];
}

export type SearchScope = 'all' | 'reports' | 'profiles' | 'regions';

export interface SearchProfileItem {
  /** Stable author identity; username is only a display/lookup label. */
  authorId: string;
  username: string;
  displayName: string;
  role: UserRole;
  regionHint: string;
  initials: string;
  avatarUrl: string | null;
  reportCount: number;
}

export interface SearchTotals {
  reports: number;
  profiles: number;
  regions: number;
  categories: number;
}

export interface SearchOptions {
  page?: number;
  pageSize?: number;
  /** Seed/example content is excluded unless explicitly requested. */
  includeSeed?: boolean;
}

export interface SearchResultsPayload {
  query: string;
  scope: SearchScope;
  regionSlug: string | null;
  /** True when a region filter was supplied but is not a real Jabar region. */
  invalidRegion: boolean;
  totals: SearchTotals;
  page: number;
  pageSize: number;
  profiles: SearchProfileItem[];
  regions: Array<{
    slug: string;
    displayName: string;
    type: RegionType;
    activeReports: number;
  }>;
  categories: Array<{
    slug: CategorySlug;
    name: string;
    count: number;
  }>;
  reports: Array<{
    id: string;
    title: string;
    regionSlug: string;
    regionDisplayName: string;
    categorySlug: CategorySlug;
    status: ReportStatus;
    voteCount: number;
    thumbPath: string | null;
    isSeed: boolean;
    editedAt: string | null;
  }>;
}

export interface FeedQueryParams {
  sort?: FeedSortMode;
  categorySlug?: string;
  regionSlug?: string;
  authorId?: string;
  status?: 'all' | 'active' | ReportStatus;
  query?: string;
  includeSeed?: boolean;
  viewerUserId?: string | null;
  limit?: number;
  offset?: number;
}

export interface FeedQueryResult {
  items: ReportFeedItem[];
  total: number;
  hasMore: boolean;
}

export interface PublicProfileCommentItem {
  id: string;
  reportId: string;
  reportTitle: string;
  regionSlug: string;
  regionDisplayName: string;
  body: string;
  createdAt: string;
}

export interface PublicUserProfile {
  username: string;
  displayName: string;
  initials: string;
  avatarUrl: string | null;
  bannerUrl?: string | null;
  role: UserRole;
  regionHint: string;
  provider: 'website' | 'google' | 'dummy' | 'community';
  isVerifiedAccount: boolean;
  stats: {
    totalReports: number;
    activeReports: number;
    resolvedReports: number;
    totalVotesReceived: number;
    totalComments: number;
  };
  reports: ReportFeedItem[];
  comments: PublicProfileCommentItem[];
}

export type NotificationType =
  'report_upvote' | 'report_comment' | 'comment_reply' | 'region_new_report';

export interface NotificationItem {
  id: string;
  /** Recipient user id (the inbox owner this payload was listed for). */
  userId: string;
  type: NotificationType;
  actorId: string;
  actorName: string;
  actorUsername: string;
  actorAvatarUrl?: string | null;
  reportId: string;
  reportTitle: string;
  commentId: string | null;
  messagePreview: string | null;
  regionSlug?: string | null;
  regionDisplayName?: string | null;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationsPayload {
  unreadCount: number;
  items: NotificationItem[];
}
