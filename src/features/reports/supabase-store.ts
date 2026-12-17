import type { SupabaseClient } from '@supabase/supabase-js';
import type { ActiveSession } from '@/lib/auth-session';
import { getWebsiteUserByUsername } from '@/lib/auth-users-store';
import { type CategorySlug, type ReportStatus } from '@/lib/constants';
import { DUMMY_PERSONAS, isModeratorRole } from '@/lib/dummy-personas-utils';
import { getCategoryBySlug, getRegionBySlug } from '@/lib/format';
import {
  isAllowedReportMediaUrl,
  sanitizeBlurDataUrl,
  sanitizePlainText,
} from '@/lib/security/input-sanitizer';
import { getSupabaseReadClient, getSupabaseWriteContext } from '@/lib/supabase/bridge';
import type {
  ContentReportState,
  ContentReportTarget,
  PhotoKind,
  UserRole,
} from '@/lib/supabase/types';
import { isUuid, toSupabaseReportUuid, toSupabaseUserUuid } from '@/lib/supabase/uuid';
import {
  AUTO_VERIFY_PHOTO_VOTES,
  AUTO_VERIFY_TEXT_VOTES,
  MAX_COMMENTS_PER_HOUR,
  MAX_REPORTS_PER_HOUR,
  RepositoryError,
  buildRegionRatingSummaryFromList,
  buildSearchPayload,
  buildStatisticsPayload,
  detectSensitiveOrSpamReason,
  validateReportContentEdit,
  sortFeedItems,
  type SearchProfileCandidate,
} from './shared';
import type {
  ContentFlagItem,
  FeedQueryParams,
  FeedQueryResult,
  NotificationItem,
  NotificationType,
  NotificationsPayload,
  PublicProfileCommentItem,
  PublicUserProfile,
  RegionRatingSummary,
  ReportCommentItem,
  ReportContent,
  ReportDetailItem,
  ReportFeedItem,
  ReportPhotoItem,
  SearchResultsPayload,
  SearchScope,
  StatisticsPayload,
  StatusHistoryItem,
  UpdateReportContentInput,
  VoteValue,
} from './types';

const NOTIFICATION_UPVOTE_COOLDOWN_SEC = 900; // 15m per actor+report anti-toggle spam
const NOTIFICATION_COMMENT_COOLDOWN_SEC = 45; // 45s per actor+report anti-comment flood
const NOTIFICATION_MAX_PER_HOUR = 25;
const NOTIFICATION_MAX_PER_USER = 50;

interface SummaryRow {
  id: string;
  author_id: string;
  region_id: number;
  category_id: number;
  title: string;
  body: string;
  status: ReportStatus;
  district_name: string | null;
  location_label: string | null;
  is_seed: boolean;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
  vote_count: number;
  comment_count: number;
  has_photo: boolean;
  urgency_score: number;
}

interface ProfileRow {
  id: string;
  username: string;
  display_name: string;
  role: UserRole;
  region_hint: string | null;
  initials: string | null;
  provider: string | null;
  avatar_url?: string | null;
  banner_url?: string | null;
}

interface RefRow {
  id: number;
  slug: string;
  name: string;
  display_name?: string;
}

interface PhotoRow {
  id: string;
  report_id: string;
  uploader_id: string | null;
  storage_path: string;
  thumb_path: string | null;
  blur_data_url: string | null;
  kind: PhotoKind;
  created_at: string;
}

interface CommentRow {
  id: string;
  report_id: string;
  parent_id: string | null;
  author_id: string;
  body: string;
  is_hidden: boolean;
  hidden_reason: string | null;
  hidden_by: string | null;
  hidden_at: string | null;
  created_at: string;
}

interface StatusHistoryRow {
  id: string;
  report_id: string;
  from_status: ReportStatus | null;
  to_status: ReportStatus;
  actor_id: string | null;
  actor_name: string | null;
  note: string | null;
  created_at: string;
}

function getReadClient(): SupabaseClient {
  const client = getSupabaseReadClient();
  if (!client) {
    throw new RepositoryError('Konfigurasi database Supabase belum tersedia.', 503);
  }
  return client;
}

function getWriteCtx() {
  const ctx = getSupabaseWriteContext();
  if (!ctx) {
    throw new RepositoryError('Kredensial tulis server Supabase belum tersedia.', 503);
  }
  return ctx;
}

function normalizeReportId(rawId: string): string | null {
  const trimmed = rawId.trim();
  if (!trimmed) return null;
  if (isUuid(trimmed)) return trimmed.toLowerCase();
  if (trimmed.startsWith('seed-')) return toSupabaseReportUuid(trimmed);
  return null;
}

function buildInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]?.charAt(0) ?? ''}${parts[1]?.charAt(0) ?? ''}`.toUpperCase();
  }
  return (parts[0] ?? 'WJ').slice(0, 2).toUpperCase();
}

async function ensureSessionProfile(actor: ActiveSession): Promise<string> {
  const { client, secret } = getWriteCtx();
  const userUuid = toSupabaseUserUuid(actor.userId);
  const { error } = await client.rpc('kfj_ensure_profile', {
    p_secret: secret,
    p_id: userUuid,
    p_username: actor.username,
    p_display_name: actor.displayName,
    p_role: actor.role,
    p_region_hint: 'Jawa Barat',
    p_initials: buildInitials(actor.displayName),
    p_provider: actor.mode,
  });
  if (error) {
    throw new RepositoryError(`Gagal menyinkronkan profil Supabase: ${error.message}`, 500);
  }
  return userUuid;
}

async function ensureUserUuidProfile(rawUserId: string): Promise<string> {
  const persona = DUMMY_PERSONAS.find((p) => p.id === rawUserId);
  if (persona) {
    return ensureSessionProfile({
      userId: persona.id,
      username: persona.username,
      displayName: persona.displayName,
      role: persona.role,
      mode: 'dummy',
    });
  }
  const userUuid = toSupabaseUserUuid(rawUserId);
  const { client, secret } = getWriteCtx();
  const { data: existing } = await client
    .from('profiles')
    .select('id')
    .eq('id', userUuid)
    .maybeSingle();
  if (existing) return userUuid;

  const suffix = userUuid.slice(0, 6);
  const { error } = await client.rpc('kfj_ensure_profile', {
    p_secret: secret,
    p_id: userUuid,
    p_username: `warga_${suffix}`,
    p_display_name: 'Warga Jabar',
    p_role: 'user',
    p_region_hint: 'Jawa Barat',
    p_initials: 'WJ',
    p_provider: 'website',
  });
  if (error) {
    throw new RepositoryError(`Gagal memastikan profil pemilih: ${error.message}`, 500);
  }
  return userUuid;
}

async function fetchLookupMaps(client: SupabaseClient) {
  const [{ data: regions, error: regErr }, { data: categories, error: catErr }] = await Promise.all(
    [
      client.from('regions').select('id, slug, name, display_name'),
      client.from('categories').select('id, slug, name'),
    ],
  );
  if (regErr || catErr) {
    throw new RepositoryError('Gagal memuat referensi wilayah/kategori dari database.', 500);
  }

  const regionById = new Map<number, RefRow>();
  const regionIdBySlug = new Map<string, number>();
  for (const reg of (regions ?? []) as RefRow[]) {
    regionById.set(reg.id, reg);
    regionIdBySlug.set(reg.slug, reg.id);
  }

  const categoryById = new Map<number, RefRow>();
  const categoryIdBySlug = new Map<string, number>();
  for (const cat of (categories ?? []) as RefRow[]) {
    categoryById.set(cat.id, cat);
    categoryIdBySlug.set(cat.slug, cat.id);
  }

  return { regionById, regionIdBySlug, categoryById, categoryIdBySlug };
}

function mapPhotoRow(p: PhotoRow): ReportPhotoItem {
  return {
    id: p.id,
    storagePath: p.storage_path,
    thumbPath: p.thumb_path ?? p.storage_path,
    blurDataUrl: p.blur_data_url ?? undefined,
    kind: p.kind,
    uploaderId: p.uploader_id ?? 'system',
    createdAt: p.created_at,
  };
}

async function hydrateFeedItems(
  client: SupabaseClient,
  rows: SummaryRow[],
  lookups: Awaited<ReturnType<typeof fetchLookupMaps>>,
  viewerUserId?: string | null,
): Promise<ReportFeedItem[]> {
  if (rows.length === 0) return [];

  const reportIds = rows.map((r) => r.id);
  const authorIds = Array.from(new Set(rows.map((r) => r.author_id)));
  const viewerUuid = viewerUserId ? toSupabaseUserUuid(viewerUserId) : null;

  const [profilesRes, photosRes, viewerVotesRes] = await Promise.all([
    client
      .from('profiles')
      .select('id, username, display_name, role, avatar_url')
      .in('id', authorIds),
    client
      .from('report_photos')
      .select(
        'id, report_id, uploader_id, storage_path, thumb_path, blur_data_url, kind, created_at',
      )
      .in('report_id', reportIds)
      .order('created_at', { ascending: true }),
    viewerUuid
      ? client
          .from('votes')
          .select('report_id, value')
          .eq('user_id', viewerUuid)
          .in('report_id', reportIds)
      : Promise.resolve({ data: [] as Array<{ report_id: string; value: number }>, error: null }),
  ]);

  const profileMap = new Map<string, ProfileRow>();
  for (const p of (profilesRes.data ?? []) as ProfileRow[]) {
    profileMap.set(p.id, p);
  }

  const photosByReport = new Map<string, ReportPhotoItem[]>();
  for (const ph of (photosRes.data ?? []) as PhotoRow[]) {
    const list = photosByReport.get(ph.report_id) ?? [];
    list.push(mapPhotoRow(ph));
    photosByReport.set(ph.report_id, list);
  }

  const viewerVoteMap = new Map<string, VoteValue>();
  for (const v of (viewerVotesRes.data ?? []) as Array<{ report_id: string; value: number }>) {
    viewerVoteMap.set(v.report_id, v.value === -1 ? -1 : 1);
  }

  return rows.map((r) => {
    const reg = lookups.regionById.get(r.region_id);
    const cat = lookups.categoryById.get(r.category_id);
    const author = profileMap.get(r.author_id);
    const photos = photosByReport.get(r.id) ?? [];
    const primaryPhoto = photos.find((p) => p.kind === 'awal') ?? photos[0] ?? null;
    const viewerVote = viewerVoteMap.get(r.id) ?? 0;

    return {
      id: r.id,
      authorId: r.author_id,
      authorUsername: author?.username ?? 'warga',
      authorDisplayName: author?.display_name ?? 'Warga Jabar',
      authorAvatarUrl: author?.avatar_url ?? null,
      regionSlug: reg?.slug ?? 'kota-bandung',
      regionDisplayName: reg?.display_name ?? reg?.name ?? 'Jawa Barat',
      categorySlug: (cat?.slug ?? 'lainnya') as CategorySlug,
      categoryName: cat?.name ?? 'Lainnya',
      title: r.title,
      body: r.body,
      status: r.status,
      districtName: r.district_name,
      locationLabel: r.location_label,
      isSeed: r.is_seed,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      resolvedAt: r.resolved_at,
      voteCount: r.vote_count,
      commentCount: r.comment_count,
      hasPhoto: r.has_photo || photos.length > 0,
      primaryPhoto,
      urgencyScore: r.urgency_score,
      viewerHasVoted: viewerVote === 1,
      viewerVote,
    };
  });
}

export async function queryFeedReports(params: FeedQueryParams = {}): Promise<FeedQueryResult> {
  const client = getReadClient();
  const {
    sort = 'trending',
    categorySlug,
    regionSlug,
    authorId,
    status = 'all',
    query,
    includeSeed = true,
    viewerUserId,
    limit = 20,
    offset = 0,
  } = params;

  const lookups = await fetchLookupMaps(client);
  let dbQuery = client.from('report_summaries').select('*').neq('status', 'disembunyikan');

  if (!includeSeed) {
    dbQuery = dbQuery.eq('is_seed', false);
  }
  if (authorId) {
    dbQuery = dbQuery.eq('author_id', toSupabaseUserUuid(authorId));
  }
  if (regionSlug && regionSlug !== 'all') {
    const regionId = lookups.regionIdBySlug.get(regionSlug);
    if (!regionId) return { items: [], total: 0, hasMore: false };
    dbQuery = dbQuery.eq('region_id', regionId);
  }
  if (categorySlug && categorySlug !== 'all') {
    const catId = lookups.categoryIdBySlug.get(categorySlug);
    if (!catId) return { items: [], total: 0, hasMore: false };
    dbQuery = dbQuery.eq('category_id', catId);
  }
  if (status === 'active') {
    dbQuery = dbQuery.neq('status', 'selesai');
  } else if (status !== 'all') {
    dbQuery = dbQuery.eq('status', status);
  }

  const { data, error } = await dbQuery;
  if (error) {
    throw new RepositoryError(`Gagal membaca feed laporan: ${error.message}`, 500);
  }

  const hydrated = await hydrateFeedItems(
    client,
    (data ?? []) as SummaryRow[],
    lookups,
    viewerUserId,
  );

  const normalizedQuery = query?.trim().toLowerCase() ?? '';
  const filtered = normalizedQuery
    ? hydrated.filter((item) => {
        const haystack = [
          item.title,
          item.body,
          item.districtName ?? '',
          item.locationLabel ?? '',
          item.regionDisplayName,
          item.categoryName,
        ]
          .join(' ')
          .toLowerCase();
        return haystack.includes(normalizedQuery);
      })
    : hydrated;

  const sorted = sortFeedItems(filtered, sort);
  const sliced = sorted.slice(offset, offset + limit);

  return {
    items: sliced,
    total: sorted.length,
    hasMore: offset + sliced.length < sorted.length,
  };
}

export async function findDuplicateCandidates(params: {
  regionSlug: string;
  categorySlug: string;
  title?: string;
}): Promise<ReportFeedItem[]> {
  const client = getReadClient();
  const lookups = await fetchLookupMaps(client);
  const regionId = lookups.regionIdBySlug.get(params.regionSlug);
  const catId = lookups.categoryIdBySlug.get(params.categorySlug);
  if (!regionId || !catId) return [];

  const { data, error } = await client
    .from('report_summaries')
    .select('*')
    .eq('region_id', regionId)
    .eq('category_id', catId)
    .neq('status', 'disembunyikan')
    .neq('status', 'selesai');
  if (error) return [];

  const items = await hydrateFeedItems(client, (data ?? []) as SummaryRow[], lookups, null);
  const keywords = (params.title ?? '')
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length >= 4);

  return items
    .map((item) => {
      const text = `${item.title} ${item.locationLabel ?? ''}`.toLowerCase();
      const overlap = keywords.reduce((sum, kw) => sum + (text.includes(kw) ? 1 : 0), 0);
      return { item, overlap };
    })
    .sort((a, b) => b.overlap - a.overlap || b.item.voteCount - a.item.voteCount)
    .slice(0, 3)
    .map((entry) => entry.item);
}

export async function getReportDetail(
  id: string,
  viewerUserId?: string | null,
  includeHiddenForMod = false,
): Promise<ReportDetailItem | null> {
  const reportUuid = normalizeReportId(id);
  if (!reportUuid) return null;

  const client = getReadClient();
  const lookups = await fetchLookupMaps(client);

  let summaryRow: SummaryRow | null = null;
  const { data: pubData } = await client
    .from('report_summaries')
    .select('*')
    .eq('id', reportUuid)
    .maybeSingle();

  if (pubData) {
    summaryRow = pubData as SummaryRow;
  } else if (includeHiddenForMod) {
    const ctx = getSupabaseWriteContext();
    if (ctx) {
      const { data: modJson } = await ctx.client.rpc('kfj_list_moderation_data', {
        p_secret: ctx.secret,
      });
      const hiddenRows = ((modJson?.hidden_reports as Array<Record<string, unknown>>) ?? []).find(
        (r) => String(r.id) === reportUuid,
      );
      if (hiddenRows) {
        summaryRow = {
          id: String(hiddenRows.id),
          author_id: String(hiddenRows.author_id),
          region_id: Number(hiddenRows.region_id),
          category_id: Number(hiddenRows.category_id),
          title: String(hiddenRows.title),
          body: String(hiddenRows.body),
          status: 'disembunyikan',
          district_name: (hiddenRows.district_name as string | null) ?? null,
          location_label: (hiddenRows.location_label as string | null) ?? null,
          is_seed: Boolean(hiddenRows.is_seed),
          created_at: String(hiddenRows.created_at),
          updated_at: String(hiddenRows.updated_at),
          resolved_at: (hiddenRows.resolved_at as string | null) ?? null,
          vote_count: 0,
          comment_count: 0,
          has_photo: false,
          urgency_score: 0,
        };
      }
    }
  }

  if (!summaryRow) return null;
  const viewerUuid = viewerUserId ? toSupabaseUserUuid(viewerUserId) : null;
  if (
    summaryRow.status === 'disembunyikan' &&
    !includeHiddenForMod &&
    summaryRow.author_id !== viewerUuid
  ) {
    return null;
  }

  const [hydratedList, photosRes, commentsRes, histRes] = await Promise.all([
    hydrateFeedItems(client, [summaryRow], lookups, viewerUserId),
    client
      .from('report_photos')
      .select(
        'id, report_id, uploader_id, storage_path, thumb_path, blur_data_url, kind, created_at',
      )
      .eq('report_id', reportUuid)
      .order('created_at', { ascending: true }),
    (() => {
      let q = client
        .from('comments')
        .select('*')
        .eq('report_id', reportUuid)
        .order('created_at', { ascending: true });
      if (!includeHiddenForMod) {
        q = q.eq('is_hidden', false);
      }
      return q;
    })(),
    client
      .from('status_history')
      .select('*')
      .eq('report_id', reportUuid)
      .order('created_at', { ascending: true }),
  ]);

  const base = hydratedList[0];
  if (!base) return null;

  const commentRows = (commentsRes.data ?? []) as CommentRow[];
  const commentAuthorIds = Array.from(new Set(commentRows.map((c) => c.author_id)));
  const commentProfilesMap = new Map<string, ProfileRow>();
  if (commentAuthorIds.length > 0) {
    const { data: cProfiles } = await client
      .from('profiles')
      .select('id, username, display_name, role, avatar_url')
      .in('id', commentAuthorIds);
    for (const p of (cProfiles ?? []) as ProfileRow[]) {
      commentProfilesMap.set(p.id, p);
    }
  }

  const comments: ReportCommentItem[] = commentRows.map((c) => {
    const cp = commentProfilesMap.get(c.author_id);
    return {
      id: c.id,
      reportId: c.report_id,
      parentId: c.parent_id ?? null,
      authorId: c.author_id,
      authorUsername: cp?.username ?? 'warga',
      authorDisplayName: cp?.display_name ?? 'Warga Jabar',
      authorAvatarUrl: cp?.avatar_url ?? null,
      authorRole: cp?.role ?? 'user',
      body: c.body,
      isHidden: c.is_hidden,
      hiddenReason: c.hidden_reason,
      hiddenBy: c.hidden_by,
      hiddenAt: c.hidden_at,
      createdAt: c.created_at,
    };
  });

  const histRows = (histRes.data ?? []) as StatusHistoryRow[];
  const statusHistory: StatusHistoryItem[] = histRows.map((h) => ({
    id: h.id,
    reportId: h.report_id,
    fromStatus: h.from_status,
    toStatus: h.to_status,
    actorId: h.actor_id ?? 'system-autoverify',
    actorName: h.actor_name ?? 'Moderator Jabar',
    note: h.note,
    createdAt: h.created_at,
  }));

  return {
    ...base,
    photos: ((photosRes.data ?? []) as PhotoRow[]).map(mapPhotoRow),
    comments,
    statusHistory,
  };
}

export async function updateReportContent(input: UpdateReportContentInput): Promise<ReportContent> {
  const { title, body } = validateReportContentEdit(input);
  const reportId = normalizeReportId(input.reportId);
  if (!reportId) throw new RepositoryError('Laporan tidak ditemukan.', 404);

  const { client, secret } = getWriteCtx();
  const { data, error } = await client.rpc('kfj_edit_report_content', {
    p_secret: secret,
    p_report_id: reportId,
    p_author_id: toSupabaseUserUuid(input.actorId),
    p_expected_updated_at: input.expectedUpdatedAt,
    p_title: title,
    p_body: body,
  });

  if (error?.code === 'P0002') throw new RepositoryError('Laporan tidak ditemukan.', 404);
  if (error?.code === '40001') {
    throw new RepositoryError('Laporan telah berubah atau tidak dapat diedit.', 409);
  }
  if (error || !data) throw new RepositoryError('Gagal menyimpan perubahan laporan.', 503);
  return data as ReportContent;
}

export async function createReport(input: {
  author: ActiveSession;
  title: string;
  body: string;
  regionSlug: string;
  categorySlug: string;
  districtName?: string | null;
  locationLabel?: string | null;
  photos?: Array<{
    storagePath: string;
    thumbPath: string;
    blurDataUrl?: string;
    kind?: PhotoKind;
  }>;
}): Promise<ReportDetailItem> {
  const title = sanitizePlainText(input.title, 160);
  const body = sanitizePlainText(input.body, 4000);
  const districtName = input.districtName
    ? sanitizePlainText(input.districtName, 80) || null
    : null;
  const locationLabel = input.locationLabel
    ? sanitizePlainText(input.locationLabel, 140) || null
    : null;

  if (title.length < 8 || title.length > 160) {
    throw new RepositoryError('Judul laporan harus antara 8 hingga 160 karakter.', 400);
  }
  if (body.length < 15 || body.length > 4000) {
    throw new RepositoryError('Deskripsi laporan harus antara 15 hingga 4000 karakter.', 400);
  }
  if (!getRegionBySlug(input.regionSlug)) {
    throw new RepositoryError('Wilayah kabupaten/kota Jawa Barat tidak valid.', 400);
  }
  if (!getCategoryBySlug(input.categorySlug)) {
    throw new RepositoryError('Kategori fasilitas tidak valid.', 400);
  }
  if (input.photos && input.photos.length > 3) {
    throw new RepositoryError('Maksimal 3 foto awal per laporan.', 400);
  }

  const sanitizedPhotos = (input.photos ?? []).map((photo) => {
    if (!isAllowedReportMediaUrl(photo.storagePath) || !isAllowedReportMediaUrl(photo.thumbPath)) {
      throw new RepositoryError(
        'Tautan foto tidak valid atau tidak melalui jalur unggah resmi.',
        400,
      );
    }
    return {
      storage_path: photo.storagePath,
      thumb_path: photo.thumbPath,
      blur_data_url: sanitizeBlurDataUrl(photo.blurDataUrl) ?? null,
      kind: 'awal',
    };
  });

  const { client, secret } = getWriteCtx();
  const authorUuid = await ensureSessionProfile(input.author);

  const oneHourAgoIso = new Date(Date.now() - 3600 * 1000).toISOString();
  const { count: recentCount } = await client
    .from('reports')
    .select('id', { count: 'exact', head: true })
    .eq('author_id', authorUuid)
    .eq('is_seed', false)
    .gte('created_at', oneHourAgoIso);

  if ((recentCount ?? 0) >= MAX_REPORTS_PER_HOUR) {
    throw new RepositoryError(
      `Batas aman tercapai: maksimal ${MAX_REPORTS_PER_HOUR} laporan per jam untuk mencegah spam.`,
      429,
    );
  }

  const { data: reportId, error } = await client.rpc('kfj_create_report', {
    p_secret: secret,
    p_payload: {
      author_id: authorUuid,
      author_name: input.author.displayName,
      region_slug: input.regionSlug,
      category_slug: input.categorySlug,
      title,
      body,
      district_name: districtName,
      location_label: locationLabel,
      photos: sanitizedPhotos,
    },
  });

  if (error || !reportId) {
    throw new RepositoryError(error?.message ?? 'Gagal menyimpan laporan ke database.', 500);
  }

  const created = await getReportDetail(String(reportId), input.author.userId, true);
  if (!created) {
    throw new RepositoryError('Laporan tersimpan tetapi gagal dimuat ulang.', 500);
  }

  // In-app notification for citizens following this region. Delivery failure
  // (including a not-yet-applied migration) must never fail the report itself.
  try {
    const region = getRegionBySlug(input.regionSlug);
    await client.rpc('kfj_notify_region_followers', {
      p_secret: secret,
      p_report_id: String(reportId),
      p_actor_id: authorUuid,
      p_actor_name: input.author.displayName,
      p_actor_username: input.author.username,
      p_report_title: title,
      p_region_slug: input.regionSlug,
      p_region_display_name: region?.displayName ?? input.regionSlug,
      p_max_per_hour: NOTIFICATION_MAX_PER_HOUR,
      p_max_per_user: NOTIFICATION_MAX_PER_USER,
    });
  } catch {
    // Non-blocking notification delivery
  }

  return created;
}

async function evaluateAutoVerifyInSupabase(reportUuid: string): Promise<{
  autoVerified: boolean;
  flagged: boolean;
}> {
  const { client, secret } = getWriteCtx();
  const { data: report } = await client
    .from('report_summaries')
    .select('id, title, body, status, vote_count, has_photo')
    .eq('id', reportUuid)
    .maybeSingle();

  if (!report || report.status !== 'baru') return { autoVerified: false, flagged: false };
  if (String(report.title).trim().length < 12 || String(report.body).trim().length < 25) {
    return { autoVerified: false, flagged: false };
  }

  const piiReason = detectSensitiveOrSpamReason(String(report.title), String(report.body));
  if (piiReason) {
    const guardUuid = await ensureUserUuidProfile('system-guard');
    await client.rpc('kfj_create_content_flag', {
      p_secret: secret,
      p_reporter_id: guardUuid,
      p_target_type: 'report',
      p_target_id: reportUuid,
      p_reason: piiReason,
    });
    return { autoVerified: false, flagged: true };
  }

  const threshold = report.has_photo ? AUTO_VERIFY_PHOTO_VOTES : AUTO_VERIFY_TEXT_VOTES;
  if (Number(report.vote_count) < threshold) {
    return { autoVerified: false, flagged: false };
  }

  const note = report.has_photo
    ? `Terverifikasi otomatis: memiliki bukti foto lapangan, dukungan >= ${AUTO_VERIFY_PHOTO_VOTES} suara warga, serta lolos pemeriksaan privasi & anti-spam.`
    : `Terverifikasi otomatis: mencapai konsensus >= ${AUTO_VERIFY_TEXT_VOTES} suara warga serta lolos pemeriksaan privasi & anti-spam.`;

  const { data: verified } = await client.rpc('kfj_mark_system_verified', {
    p_secret: secret,
    p_report_id: reportUuid,
    p_note: note,
  });

  return { autoVerified: Boolean(verified), flagged: false };
}

async function emitSupabaseNotification(input: {
  recipientId: string;
  actorId: string;
  actorName: string;
  actorUsername: string;
  type: NotificationType;
  reportId: string;
  reportTitle: string;
  commentId?: string | null;
  preview?: string | null;
  cooldownSeconds: number;
}): Promise<void> {
  if (!input.recipientId || !input.actorId || input.recipientId === input.actorId) return;
  try {
    const { client, secret } = getWriteCtx();
    await client.rpc('kfj_create_notification', {
      p_secret: secret,
      p_recipient_id: toSupabaseUserUuid(input.recipientId),
      p_actor_id: toSupabaseUserUuid(input.actorId),
      p_actor_name: input.actorName,
      p_actor_username: input.actorUsername,
      p_type: input.type,
      p_report_id: input.reportId,
      p_report_title: input.reportTitle,
      p_comment_id: input.commentId ?? null,
      p_preview: input.preview ?? null,
      p_cooldown_seconds: input.cooldownSeconds,
      p_max_per_hour: NOTIFICATION_MAX_PER_HOUR,
      p_max_per_user: NOTIFICATION_MAX_PER_USER,
    });
  } catch {
    // Notification delivery must never fail primary civic actions
  }
}

export async function toggleVote(
  reportId: string,
  userId: string,
  direction: 1 | -1 = 1,
  actor?: { username?: string; displayName?: string },
): Promise<{
  voted: boolean;
  viewerVote: VoteValue;
  voteCount: number;
  autoVerified: boolean;
}> {
  if (direction !== 1 && direction !== -1) {
    throw new RepositoryError('Arah suara tidak valid.', 400);
  }
  const reportUuid = normalizeReportId(reportId);
  if (!reportUuid) {
    throw new RepositoryError('Laporan tidak ditemukan.', 404);
  }

  const { client, secret } = getWriteCtx();
  const userUuid = await ensureUserUuidProfile(userId);

  const { data, error } = await client.rpc('kfj_toggle_vote', {
    p_secret: secret,
    p_report_id: reportUuid,
    p_user_id: userUuid,
    p_direction: direction,
  });

  if (error || !data) {
    const status = error?.message?.includes('tidak ditemukan') ? 404 : 400;
    throw new RepositoryError(error?.message ?? 'Gagal memproses dukungan laporan.', status);
  }

  const viewerVote = (
    Number(data.viewerVote) === -1 ? -1 : Number(data.viewerVote) === 1 ? 1 : 0
  ) as VoteValue;
  const voteCount = Number(data.voteCount ?? 0);
  const evalResult = await evaluateAutoVerifyInSupabase(reportUuid);

  if (direction === 1 && viewerVote === 1) {
    const { data: reportMeta } = await client
      .from('reports')
      .select('author_id, title')
      .eq('id', reportUuid)
      .maybeSingle();

    if (reportMeta && String(reportMeta.author_id) !== userUuid) {
      let actorName = actor?.displayName?.trim() ?? '';
      let actorUsername = actor?.username?.trim() ?? '';
      if (!actorName || !actorUsername) {
        const { data: actorProf } = await client
          .from('profiles')
          .select('username, display_name')
          .eq('id', userUuid)
          .maybeSingle();
        actorName = actorName || String(actorProf?.display_name ?? 'Warga Jabar');
        actorUsername = actorUsername || String(actorProf?.username ?? 'warga');
      }

      await emitSupabaseNotification({
        recipientId: String(reportMeta.author_id),
        actorId: userUuid,
        actorName,
        actorUsername,
        type: 'report_upvote',
        reportId: reportUuid,
        reportTitle: String(reportMeta.title ?? 'Laporan Fasilitas'),
        cooldownSeconds: NOTIFICATION_UPVOTE_COOLDOWN_SEC,
      });
    }
  }

  return {
    voted: viewerVote === 1,
    viewerVote,
    voteCount,
    autoVerified: evalResult.autoVerified,
  };
}

export async function runAutoVerificationSweep(actor: ActiveSession): Promise<{
  scannedCount: number;
  verifiedIds: string[];
  flaggedCount: number;
}> {
  if (!isModeratorRole(actor.role)) {
    throw new RepositoryError('Akses ditolak: khusus moderator/admin.', 403);
  }
  const client = getReadClient();
  const { data } = await client.from('reports').select('id').eq('status', 'baru');
  const pendingIds = ((data ?? []) as Array<{ id: string }>).map((r) => r.id);
  const verifiedIds: string[] = [];
  let flaggedCount = 0;

  for (const id of pendingIds) {
    const res = await evaluateAutoVerifyInSupabase(id);
    if (res.autoVerified) verifiedIds.push(id);
    if (res.flagged) flaggedCount += 1;
  }

  return {
    scannedCount: pendingIds.length,
    verifiedIds,
    flaggedCount,
  };
}

export async function addComment(input: {
  reportId: string;
  author: ActiveSession;
  body: string;
  parentId?: string | null;
}): Promise<ReportCommentItem> {
  const reportUuid = normalizeReportId(input.reportId);
  if (!reportUuid) {
    throw new RepositoryError('Laporan tidak ditemukan.', 404);
  }
  const body = sanitizePlainText(input.body, 1500);
  if (body.length < 2 || body.length > 1500) {
    throw new RepositoryError('Komentar harus antara 2 hingga 1500 karakter.', 400);
  }

  const { client, secret } = getWriteCtx();
  const authorUuid = await ensureSessionProfile(input.author);

  const { data: reportExists } = await client
    .from('reports')
    .select('id, author_id, title')
    .eq('id', reportUuid)
    .neq('status', 'disembunyikan')
    .maybeSingle();
  if (!reportExists) {
    throw new RepositoryError('Laporan tidak ditemukan.', 404);
  }

  let parentAuthorId: string | null = null;
  if (input.parentId) {
    if (!isUuid(input.parentId)) {
      throw new RepositoryError('Komentar induk yang dibalas tidak ditemukan.', 404);
    }
    const { data: parent } = await client
      .from('comments')
      .select('id, author_id')
      .eq('id', input.parentId)
      .eq('report_id', reportUuid)
      .eq('is_hidden', false)
      .maybeSingle();
    if (!parent) {
      throw new RepositoryError('Komentar induk yang dibalas tidak ditemukan.', 404);
    }
    parentAuthorId = String(parent.author_id);
  }

  const oneHourAgoIso = new Date(Date.now() - 3600 * 1000).toISOString();
  const { count: recentComments } = await client
    .from('comments')
    .select('id', { count: 'exact', head: true })
    .eq('author_id', authorUuid)
    .gte('created_at', oneHourAgoIso);

  if ((recentComments ?? 0) >= MAX_COMMENTS_PER_HOUR) {
    throw new RepositoryError(
      `Batas aman tercapai: maksimal ${MAX_COMMENTS_PER_HOUR} komentar per jam.`,
      429,
    );
  }

  const { data: commentId, error } = await client.rpc('kfj_add_comment', {
    p_secret: secret,
    p_report_id: reportUuid,
    p_author_id: authorUuid,
    p_body: body,
    p_parent_id: input.parentId ?? null,
  });

  if (error || !commentId) {
    throw new RepositoryError(error?.message ?? 'Gagal menyimpan komentar.', 500);
  }

  const createdCommentId = String(commentId);
  const reportAuthorId = String(reportExists.author_id);
  const reportTitle = String(reportExists.title ?? 'Laporan Fasilitas');

  await emitSupabaseNotification({
    recipientId: reportAuthorId,
    actorId: authorUuid,
    actorName: input.author.displayName,
    actorUsername: input.author.username,
    type: 'report_comment',
    reportId: reportUuid,
    reportTitle,
    commentId: createdCommentId,
    preview: body.slice(0, 140),
    cooldownSeconds: NOTIFICATION_COMMENT_COOLDOWN_SEC,
  });

  if (parentAuthorId && parentAuthorId !== reportAuthorId) {
    await emitSupabaseNotification({
      recipientId: parentAuthorId,
      actorId: authorUuid,
      actorName: input.author.displayName,
      actorUsername: input.author.username,
      type: 'comment_reply',
      reportId: reportUuid,
      reportTitle,
      commentId: createdCommentId,
      preview: body.slice(0, 140),
      cooldownSeconds: NOTIFICATION_COMMENT_COOLDOWN_SEC,
    });
  }

  return {
    id: createdCommentId,
    reportId: reportUuid,
    parentId: input.parentId ?? null,
    authorId: authorUuid,
    authorUsername: input.author.username,
    authorDisplayName: input.author.displayName,
    authorAvatarUrl: input.author.avatarUrl ?? null,
    authorRole: input.author.role,
    body,
    isHidden: false,
    hiddenReason: null,
    hiddenBy: null,
    hiddenAt: null,
    createdAt: new Date().toISOString(),
  };
}

export async function updateReportStatus(input: {
  reportId: string;
  actor: ActiveSession;
  toStatus: ReportStatus;
  note?: string | null;
  proofPhoto?: { storagePath: string; thumbPath: string; blurDataUrl?: string } | null;
}): Promise<ReportDetailItem> {
  if (!isModeratorRole(input.actor.role)) {
    throw new RepositoryError(
      'Hanya moderator atau admin yang dapat mengubah status laporan.',
      403,
    );
  }
  const reportUuid = normalizeReportId(input.reportId);
  if (!reportUuid) {
    throw new RepositoryError('Laporan tidak ditemukan.', 404);
  }

  const note = input.note ? sanitizePlainText(input.note, 500) || null : null;
  if (input.toStatus === 'disembunyikan' && (!note || note.length < 5)) {
    throw new RepositoryError(
      'Alasan penyembunyian wajib diisi (min. 5 karakter) untuk jejak audit moderasi.',
      400,
    );
  }

  let validatedProof: {
    storage_path: string;
    thumb_path: string;
    blur_data_url: string | null;
  } | null = null;
  if (input.proofPhoto) {
    if (
      !isAllowedReportMediaUrl(input.proofPhoto.storagePath) ||
      !isAllowedReportMediaUrl(input.proofPhoto.thumbPath)
    ) {
      throw new RepositoryError('Tautan foto bukti tidak valid.', 400);
    }
    validatedProof = {
      storage_path: input.proofPhoto.storagePath,
      thumb_path: input.proofPhoto.thumbPath,
      blur_data_url: sanitizeBlurDataUrl(input.proofPhoto.blurDataUrl) ?? null,
    };
  }

  const { client, secret } = getWriteCtx();
  if (input.toStatus === 'selesai' && !validatedProof) {
    const { count } = await client
      .from('report_photos')
      .select('id', { count: 'exact', head: true })
      .eq('report_id', reportUuid)
      .eq('kind', 'bukti_selesai');
    if ((count ?? 0) === 0) {
      throw new RepositoryError('Status Selesai wajib disertai unggahan foto bukti sesudah.', 400);
    }
  }

  const actorUuid = await ensureSessionProfile(input.actor);
  const { error } = await client.rpc('kfj_update_report_status', {
    p_secret: secret,
    p_report_id: reportUuid,
    p_actor_id: actorUuid,
    p_actor_name: input.actor.displayName,
    p_to_status: input.toStatus,
    p_note: note,
    p_proof_photo: validatedProof,
  });
  if (error) {
    const status = error.message.includes('tidak ditemukan') ? 404 : 400;
    throw new RepositoryError(error.message, status);
  }

  const updated = await getReportDetail(reportUuid, input.actor.userId, true);
  if (!updated) {
    throw new RepositoryError('Laporan tidak ditemukan.', 404);
  }
  return updated;
}

export async function hideComment(input: {
  commentId: string;
  actor: ActiveSession;
  reason: string;
}): Promise<ReportCommentItem> {
  if (!isModeratorRole(input.actor.role)) {
    throw new RepositoryError(
      'Hanya moderator atau admin yang dapat menyembunyikan komentar.',
      403,
    );
  }
  const reason = input.reason.trim();
  if (reason.length < 5) {
    throw new RepositoryError('Alasan penyembunyian komentar minimal 5 karakter.', 400);
  }
  if (!isUuid(input.commentId)) {
    throw new RepositoryError('Komentar tidak ditemukan.', 404);
  }

  const { client, secret } = getWriteCtx();
  const actorUuid = await ensureSessionProfile(input.actor);
  const { data, error } = await client.rpc('kfj_hide_comment', {
    p_secret: secret,
    p_comment_id: input.commentId,
    p_actor_id: actorUuid,
    p_reason: reason,
  });
  if (error || !data) {
    throw new RepositoryError(error?.message ?? 'Komentar tidak ditemukan.', 404);
  }

  const row = data as CommentRow;
  const { data: authorProfile } = await client
    .from('profiles')
    .select('username, display_name, role')
    .eq('id', row.author_id)
    .maybeSingle();

  return {
    id: row.id,
    reportId: row.report_id,
    parentId: row.parent_id ?? null,
    authorId: row.author_id,
    authorUsername: (authorProfile?.username as string) ?? 'warga',
    authorDisplayName: (authorProfile?.display_name as string) ?? 'Warga Jabar',
    authorRole: (authorProfile?.role as UserRole) ?? 'user',
    body: row.body,
    isHidden: row.is_hidden,
    hiddenReason: row.hidden_reason,
    hiddenBy: row.hidden_by,
    hiddenAt: row.hidden_at,
    createdAt: row.created_at,
  };
}

export async function createContentFlag(input: {
  reporter: ActiveSession;
  targetType: ContentReportTarget;
  targetId: string;
  reason: string;
}): Promise<ContentFlagItem> {
  const reason = input.reason.trim();
  if (reason.length < 5 || reason.length > 500) {
    throw new RepositoryError('Alasan aduan konten harus antara 5 hingga 500 karakter.', 400);
  }
  const targetUuid =
    input.targetType === 'report' ? normalizeReportId(input.targetId) : input.targetId;
  if (!targetUuid || !isUuid(targetUuid)) {
    throw new RepositoryError('Target aduan tidak valid.', 404);
  }

  const { client, secret } = getWriteCtx();
  const reporterUuid = await ensureSessionProfile(input.reporter);

  const { data, error } = await client.rpc('kfj_create_content_flag', {
    p_secret: secret,
    p_reporter_id: reporterUuid,
    p_target_type: input.targetType,
    p_target_id: targetUuid,
    p_reason: reason,
  });

  if (error || !data) {
    if (error?.message?.includes('duplicate key') || error?.code === '23505') {
      throw new RepositoryError('Anda sudah melaporkan konten ini dan sedang dalam antrean.', 409);
    }
    throw new RepositoryError(error?.message ?? 'Gagal menyimpan aduan konten.', 500);
  }

  return {
    id: String(data.id),
    reporterId: String(data.reporter_id),
    reporterName: input.reporter.displayName,
    targetType: data.target_type as ContentReportTarget,
    targetId: String(data.target_id),
    targetPreview: String(data.target_id),
    reason: String(data.reason),
    state: data.state as ContentReportState,
    reviewedBy: (data.reviewed_by as string | null) ?? null,
    reviewedAt: (data.reviewed_at as string | null) ?? null,
    createdAt: String(data.created_at),
  };
}

export async function listModerationData(actor: ActiveSession): Promise<{
  reports: ReportFeedItem[];
  hiddenReports: ReportFeedItem[];
  flags: ContentFlagItem[];
}> {
  if (!isModeratorRole(actor.role)) {
    throw new RepositoryError('Akses ditolak: khusus moderator/admin.', 403);
  }

  const { client, secret } = getWriteCtx();
  const lookups = await fetchLookupMaps(client);
  const [visibleRes, modRes] = await Promise.all([
    client
      .from('report_summaries')
      .select('*')
      .neq('status', 'disembunyikan')
      .order('created_at', { ascending: false }),
    client.rpc('kfj_list_moderation_data', { p_secret: secret }),
  ]);

  const visibleReports = await hydrateFeedItems(
    client,
    (visibleRes.data ?? []) as SummaryRow[],
    lookups,
    actor.userId,
  );

  const hiddenRaw = (modRes.data?.hidden_reports ?? []) as Array<Record<string, unknown>>;
  const hiddenSummaryRows: SummaryRow[] = hiddenRaw.map((r) => ({
    id: String(r.id),
    author_id: String(r.author_id),
    region_id: Number(r.region_id),
    category_id: Number(r.category_id),
    title: String(r.title),
    body: String(r.body),
    status: 'disembunyikan',
    district_name: (r.district_name as string | null) ?? null,
    location_label: (r.location_label as string | null) ?? null,
    is_seed: Boolean(r.is_seed),
    created_at: String(r.created_at),
    updated_at: String(r.updated_at),
    resolved_at: (r.resolved_at as string | null) ?? null,
    vote_count: 0,
    comment_count: 0,
    has_photo: false,
    urgency_score: 0,
  }));
  const hiddenReports = await hydrateFeedItems(client, hiddenSummaryRows, lookups, actor.userId);

  const titleByReportId = new Map<string, string>();
  for (const r of [...visibleReports, ...hiddenReports]) {
    titleByReportId.set(r.id, r.title);
  }

  const flagsRaw = (modRes.data?.flags ?? []) as Array<Record<string, unknown>>;
  const flags: ContentFlagItem[] = flagsRaw.map((f) => {
    const targetId = String(f.target_id);
    const targetType = f.target_type as ContentReportTarget;
    return {
      id: String(f.id),
      reporterId: String(f.reporter_id),
      reporterName: String(f.reporter_name ?? 'Warga'),
      targetType,
      targetId,
      targetPreview:
        targetType === 'report' ? (titleByReportId.get(targetId) ?? targetId) : targetId,
      reason: String(f.reason),
      state: f.state as ContentReportState,
      reviewedBy: (f.reviewed_by as string | null) ?? null,
      reviewedAt: (f.reviewed_at as string | null) ?? null,
      createdAt: String(f.created_at),
    };
  });

  return { reports: visibleReports, hiddenReports, flags };
}

export async function reviewContentFlag(input: {
  flagId: string;
  actor: ActiveSession;
  state: Exclude<ContentReportState, 'open'>;
}): Promise<ContentFlagItem> {
  if (!isModeratorRole(input.actor.role)) {
    throw new RepositoryError('Hanya moderator atau admin yang dapat meninjau aduan.', 403);
  }
  if (!isUuid(input.flagId)) {
    throw new RepositoryError('Data aduan tidak ditemukan.', 404);
  }

  const { client, secret } = getWriteCtx();
  const actorUuid = await ensureSessionProfile(input.actor);
  const { data, error } = await client.rpc('kfj_review_content_flag', {
    p_secret: secret,
    p_flag_id: input.flagId,
    p_actor_id: actorUuid,
    p_state: input.state,
  });

  if (error || !data) {
    throw new RepositoryError(error?.message ?? 'Data aduan tidak ditemukan.', 404);
  }

  return {
    id: String(data.id),
    reporterId: String(data.reporter_id),
    reporterName: 'Warga',
    targetType: data.target_type as ContentReportTarget,
    targetId: String(data.target_id),
    targetPreview: String(data.target_id),
    reason: String(data.reason),
    state: data.state as ContentReportState,
    reviewedBy: (data.reviewed_by as string | null) ?? null,
    reviewedAt: (data.reviewed_at as string | null) ?? null,
    createdAt: String(data.created_at),
  };
}

export async function getRegionRating(
  regionSlug: string,
  viewerUserId?: string | null,
  includeSeed = true,
): Promise<RegionRatingSummary> {
  if (!getRegionBySlug(regionSlug)) {
    throw new RepositoryError('Wilayah kabupaten/kota Jawa Barat tidak valid.', 404);
  }
  const client = getReadClient();
  const lookups = await fetchLookupMaps(client);
  const regionId = lookups.regionIdBySlug.get(regionSlug);
  if (!regionId) {
    return buildRegionRatingSummaryFromList([], regionSlug, null, includeSeed);
  }

  const { data } = await client
    .from('region_ratings')
    .select('user_id, score, is_seed')
    .eq('region_id', regionId);

  const list = ((data ?? []) as Array<{ user_id: string; score: number; is_seed: boolean }>).map(
    (r) => ({
      regionSlug,
      userId: r.user_id,
      score: r.score,
      isSeed: r.is_seed,
    }),
  );

  const viewerUuid = viewerUserId ? toSupabaseUserUuid(viewerUserId) : null;
  return buildRegionRatingSummaryFromList(list, regionSlug, viewerUuid, includeSeed);
}

export async function submitRegionRating(
  regionSlug: string,
  userId: string,
  score: number,
  note?: string | null,
): Promise<RegionRatingSummary> {
  if (!getRegionBySlug(regionSlug)) {
    throw new RepositoryError('Wilayah kabupaten/kota Jawa Barat tidak valid.', 400);
  }
  if (!Number.isInteger(score) || score < 1 || score > 5) {
    throw new RepositoryError('Nilai rating harus berupa bilangan bulat antara 1 hingga 5.', 400);
  }
  const cleanNote = note?.trim() ? note.trim().slice(0, 300) : null;

  const { client, secret } = getWriteCtx();
  const userUuid = await ensureUserUuidProfile(userId);
  const { error } = await client.rpc('kfj_submit_region_rating', {
    p_secret: secret,
    p_region_slug: regionSlug,
    p_user_id: userUuid,
    p_score: score,
    p_note: cleanNote,
  });
  if (error) {
    throw new RepositoryError(error.message, 500);
  }

  return getRegionRating(regionSlug, userId, true);
}

function escapeIlikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

async function fetchSupabaseProfileCandidates(
  query: string,
  items: ReportFeedItem[],
): Promise<SearchProfileCandidate[]> {
  const reportCountByUsername = new Map<string, number>();
  const authoredRegionsByUsername = new Map<string, Set<string>>();
  for (const item of items) {
    const key = item.authorUsername.toLowerCase();
    reportCountByUsername.set(key, (reportCountByUsername.get(key) ?? 0) + 1);
    const regions = authoredRegionsByUsername.get(key) ?? new Set<string>();
    regions.add(item.regionSlug);
    authoredRegionsByUsername.set(key, regions);
  }
  const evidence = (username: string) => ({
    reportCount: reportCountByUsername.get(username.toLowerCase()) ?? 0,
    authoredRegionSlugs: [...(authoredRegionsByUsername.get(username.toLowerCase()) ?? [])],
  });

  // Personas and report authors keep seed/community profiles findable even if
  // they have no row in `profiles` yet; real profile rows below take priority.
  const fallbackCandidates: SearchProfileCandidate[] = [
    ...DUMMY_PERSONAS.map((persona) => ({
      username: persona.username,
      displayName: persona.displayName,
      role: persona.role,
      regionHint: persona.regionHint,
      initials: persona.initials,
      avatarUrl: null,
      ...evidence(persona.username),
    })),
    ...items.map((item) => ({
      username: item.authorUsername,
      displayName: item.authorDisplayName,
      role: 'user' as const,
      regionHint: item.regionDisplayName,
      initials: buildInitials(item.authorDisplayName),
      avatarUrl: item.authorAvatarUrl ?? null,
      ...evidence(item.authorUsername),
    })),
  ];

  const trimmed = query.trim();
  if (!trimmed) return fallbackCandidates;

  try {
    const client = getReadClient();
    const pattern = `%${escapeIlikePattern(trimmed)}%`;
    const columns = 'username, display_name, role, region_hint, initials, avatar_url';
    const [byUsername, byDisplayName] = await Promise.all([
      client.from('profiles').select(columns).ilike('username', pattern).limit(24),
      client.from('profiles').select(columns).ilike('display_name', pattern).limit(24),
    ]);
    const error = byUsername.error ?? byDisplayName.error;
    if (error) throw new Error(error.message);

    const rows = [
      ...((byUsername.data ?? []) as Array<Record<string, unknown>>),
      ...((byDisplayName.data ?? []) as Array<Record<string, unknown>>),
    ];
    const profileCandidates = rows
      .filter((row) => typeof row.username === 'string' && row.username.length > 0)
      .map((row) => {
        const username = String(row.username);
        const displayName = String(row.display_name ?? username);
        return {
          username,
          displayName,
          role: (row.role as UserRole) ?? 'user',
          regionHint: String(row.region_hint ?? 'Jawa Barat'),
          initials: String(row.initials ?? buildInitials(displayName)),
          avatarUrl: (row.avatar_url as string | null) ?? null,
          ...evidence(username),
        };
      });
    return [...profileCandidates, ...fallbackCandidates];
  } catch (error) {
    // Degrade honestly: report/region search must not fail because the
    // profile lookup did. Log server-side (no secrets) and fall back to
    // personas/authors already derived from fetched reports.
    console.error(
      '[search] Supabase profile lookup failed; continuing with personas/authors',
      error instanceof Error ? error.message : 'unknown error',
    );
    return fallbackCandidates;
  }
}

export async function searchPlatform(
  query: string,
  regionSlug?: string | null,
  scope: SearchScope = 'all',
  limit = 6,
): Promise<SearchResultsPayload> {
  const { items } = await queryFeedReports({
    includeSeed: true,
    limit: 500,
    sort: 'didukung',
  });
  // Never query profiles when the user only asked for reports or regions.
  const profileCandidates =
    scope === 'all' || scope === 'profiles'
      ? await fetchSupabaseProfileCandidates(query, items)
      : [];
  return buildSearchPayload(items, query, regionSlug, scope, profileCandidates, limit);
}

export async function getStatistics(
  options?: { includeSeed?: boolean } | boolean,
): Promise<StatisticsPayload> {
  const includeSeed = typeof options === 'boolean' ? options : (options?.includeSeed ?? false);
  const client = getReadClient();
  const lookups = await fetchLookupMaps(client);

  const [reportsRes, ratingsRes] = await Promise.all([
    client.from('report_summaries').select('*').neq('status', 'disembunyikan'),
    client.from('region_ratings').select('region_id, user_id, score, is_seed'),
  ]);

  const allRows = (reportsRes.data ?? []) as SummaryRow[];
  const seedReportsCount = allRows.filter((r) => r.is_seed).length;
  const scopedRows = includeSeed ? allRows : allRows.filter((r) => !r.is_seed);
  const scopedReports = await hydrateFeedItems(client, scopedRows, lookups, null);

  const scopedRatings = (
    (ratingsRes.data ?? []) as Array<{
      region_id: number;
      user_id: string;
      score: number;
      is_seed: boolean;
    }>
  )
    .filter((r) => (includeSeed ? true : !r.is_seed))
    .map((r) => ({
      regionSlug: lookups.regionById.get(r.region_id)?.slug ?? 'kota-bandung',
      userId: r.user_id,
      score: r.score,
      isSeed: r.is_seed,
    }));

  return buildStatisticsPayload({
    includeSeed,
    seedReportsCount,
    scopedReports,
    scopedRatings,
  });
}

export async function getPublicUserProfile(
  username: string,
  viewerUserId?: string | null,
): Promise<PublicUserProfile | null> {
  const normalized = username.trim().toLowerCase();
  if (!normalized) return null;

  const client = getReadClient();
  const [profileRes, registeredUser] = await Promise.all([
    client
      .from('profiles')
      .select(
        'id, username, display_name, role, region_hint, initials, provider, avatar_url, banner_url',
      )
      .ilike('username', normalized)
      .maybeSingle(),
    getWebsiteUserByUsername(normalized),
  ]);

  const profileRow = profileRes.data as ProfileRow | null;
  const dummyPersona = DUMMY_PERSONAS.find((p) => p.username.toLowerCase() === normalized);

  if (!profileRow && !registeredUser && !dummyPersona) {
    return null;
  }

  const targetUuid =
    profileRow?.id ??
    (registeredUser
      ? toSupabaseUserUuid(registeredUser.id)
      : dummyPersona
        ? toSupabaseUserUuid(dummyPersona.id)
        : null);

  let reports: ReportFeedItem[] = [];
  const comments: PublicProfileCommentItem[] = [];

  if (targetUuid) {
    const lookups = await fetchLookupMaps(client);
    const [reportsRes, commentsRes] = await Promise.all([
      client
        .from('report_summaries')
        .select('*')
        .eq('author_id', targetUuid)
        .neq('status', 'disembunyikan')
        .order('created_at', { ascending: false }),
      client
        .from('comments')
        .select('id, report_id, body, created_at')
        .eq('author_id', targetUuid)
        .eq('is_hidden', false)
        .order('created_at', { ascending: false })
        .limit(30),
    ]);

    reports = await hydrateFeedItems(
      client,
      (reportsRes.data ?? []) as SummaryRow[],
      lookups,
      viewerUserId,
    );

    const commentRows = (commentsRes.data ?? []) as Array<{
      id: string;
      report_id: string;
      body: string;
      created_at: string;
    }>;
    const parentReportIds = Array.from(new Set(commentRows.map((c) => c.report_id)));
    if (parentReportIds.length > 0) {
      const { data: parentReports } = await client
        .from('reports')
        .select('id, title, region_id, status')
        .in('id', parentReportIds)
        .neq('status', 'disembunyikan');
      const parentMap = new Map<string, { id: string; title: string; region_id: number }>();
      for (const pr of (parentReports ?? []) as Array<{
        id: string;
        title: string;
        region_id: number;
      }>) {
        parentMap.set(pr.id, pr);
      }
      for (const c of commentRows) {
        const parent = parentMap.get(c.report_id);
        if (!parent) continue;
        const reg = lookups.regionById.get(parent.region_id);
        comments.push({
          id: c.id,
          reportId: parent.id,
          reportTitle: parent.title,
          regionSlug: reg?.slug ?? 'kota-bandung',
          regionDisplayName: reg?.display_name ?? reg?.name ?? 'Jawa Barat',
          body: c.body,
          createdAt: c.created_at,
        });
      }
    }
  }

  const displayName =
    registeredUser?.displayName ??
    dummyPersona?.displayName ??
    profileRow?.display_name ??
    normalized;
  const role: UserRole = registeredUser?.role ?? dummyPersona?.role ?? profileRow?.role ?? 'user';
  const regionHint =
    registeredUser?.regionHint ??
    dummyPersona?.regionHint ??
    profileRow?.region_hint ??
    reports[0]?.regionDisplayName ??
    'Jawa Barat';

  const totalVotesReceived = reports.reduce((sum, r) => sum + r.voteCount, 0);
  const resolvedReports = reports.filter((r) => r.status === 'selesai').length;
  const activeReports = reports.length - resolvedReports;
  const providerRaw = registeredUser?.provider ?? profileRow?.provider;

  return {
    username:
      registeredUser?.username ?? dummyPersona?.username ?? profileRow?.username ?? normalized,
    displayName,
    initials:
      registeredUser?.initials ??
      dummyPersona?.initials ??
      profileRow?.initials ??
      buildInitials(displayName),
    avatarUrl: profileRow?.avatar_url ?? registeredUser?.avatarUrl ?? null,
    bannerUrl: profileRow?.banner_url ?? registeredUser?.bannerUrl ?? null,
    role,
    regionHint,
    provider:
      providerRaw === 'google'
        ? 'google'
        : providerRaw === 'website'
          ? 'website'
          : dummyPersona
            ? 'dummy'
            : 'community',
    isVerifiedAccount: Boolean(registeredUser || (profileRow && profileRow.provider !== 'dummy')),
    stats: {
      totalReports: reports.length,
      activeReports,
      resolvedReports,
      totalVotesReceived,
      totalComments: comments.length,
    },
    reports,
    comments,
  };
}

export async function listUserNotifications(
  userId: string,
  limit = 25,
): Promise<NotificationsPayload> {
  const { client, secret } = getWriteCtx();
  const recipientUuid = toSupabaseUserUuid(userId);
  const { data, error } = await client.rpc('kfj_list_notifications', {
    p_secret: secret,
    p_recipient_id: recipientUuid,
    p_limit: Math.min(50, Math.max(1, limit)),
  });

  if (error || !data) {
    // Surface the failure so the UI error/retry state can appear instead of
    // silently showing an empty inbox.
    throw new RepositoryError(error?.message ?? 'Gagal memuat notifikasi.', 503);
  }

  const payload = data as { unreadCount?: number; items?: NotificationItem[] };
  return {
    unreadCount: Number(payload.unreadCount ?? 0),
    items: Array.isArray(payload.items) ? payload.items : [],
  };
}

export async function markUserNotificationsRead(
  userId: string,
  notificationId?: string | null,
): Promise<{ updatedCount: number; unreadCount: number }> {
  const { client, secret } = getWriteCtx();
  const recipientUuid = toSupabaseUserUuid(userId);
  // An explicitly provided but malformed id must never fall back to
  // "mark everything read" (null means mark-all in the RPC).
  if (notificationId && !isUuid(notificationId)) {
    throw new RepositoryError('ID notifikasi tidak valid.', 400);
  }
  const validNotificationId = notificationId ?? null;

  const { data, error } = await client.rpc('kfj_mark_notifications_read', {
    p_secret: secret,
    p_recipient_id: recipientUuid,
    p_notification_id: validNotificationId,
  });

  if (error || !data) {
    throw new RepositoryError(error?.message ?? 'Gagal memperbarui status notifikasi.', 500);
  }

  const payload = data as { updatedCount?: number; unreadCount?: number };
  return {
    updatedCount: Number(payload.updatedCount ?? 0),
    unreadCount: Number(payload.unreadCount ?? 0),
  };
}

export async function getFollowedRegions(userId: string): Promise<string[]> {
  try {
    const { client, secret } = getWriteCtx();
    const { data, error } = await client.rpc('kfj_get_region_follows', {
      p_secret: secret,
      p_user_id: toSupabaseUserUuid(userId),
    });
    if (error || !Array.isArray(data)) return [];
    return data.filter((slug): slug is string => typeof slug === 'string');
  } catch {
    return [];
  }
}

export async function setFollowedRegions(userId: string, regionSlugs: string[]): Promise<string[]> {
  const valid = [...new Set(regionSlugs)].filter((slug) => getRegionBySlug(slug));
  const { client, secret } = getWriteCtx();
  const userUuid = await ensureUserUuidProfile(userId);
  const { data, error } = await client.rpc('kfj_set_region_follows', {
    p_secret: secret,
    p_user_id: userUuid,
    p_region_slugs: valid,
  });
  if (error) {
    throw new RepositoryError(
      'Gagal menyimpan wilayah yang diikuti. Migrasi notifikasi wilayah mungkin belum diterapkan.',
      503,
    );
  }
  return Array.isArray(data)
    ? data.filter((slug): slug is string => typeof slug === 'string')
    : valid;
}
