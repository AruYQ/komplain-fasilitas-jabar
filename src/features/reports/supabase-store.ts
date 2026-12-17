import type { SupabaseClient } from '@supabase/supabase-js';
import type { ActiveSession } from '@/lib/auth-session';
import { getWebsiteUserByUsername } from '@/lib/auth-users-store';
import { type CategorySlug, type ReportStatus } from '@/lib/constants';
import { DUMMY_PERSONAS, isModeratorRole } from '@/lib/dummy-personas-utils';
import { getCategoryBySlug, getRegionBySlug } from '@/lib/format';
import {
  legacyStorageSuffixes,
  mediaValueMatchesPath,
  normalizeMediaUrl,
  normalizeMediaUrlOrNull,
} from '@/lib/media/media-url';
import {
  graphemeLength,
  isAllowedReportMediaUrl,
  sanitizeBlurDataUrl,
  sanitizeIdentityText,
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
  COMMENT_MAX,
  COMMENT_MIN,
  MAX_COMMENT_DEPTH,
  MAX_COMMENTS_PER_HOUR,
  MAX_IDENTICAL_COMMENTS_PER_HOUR,
  MAX_REPORTS_PER_HOUR,
  RepositoryError,
  assertGraphemeLength,
  assertStatusTransition,
  buildRegionRatingSummaryFromList,
  buildSearchPayload,
  buildStatisticsPayload,
  detectSensitiveOrSpamReason,
  normalizeSearchPagination,
  searchTokens,
  validateReportContentEdit,
  validateReportText,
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
  edited_at?: string | null;
  edit_count?: number | null;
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

interface SupabaseErrorLike {
  code?: string;
  message?: string;
}

/**
 * Maps PostgREST/RPC errors to safe RepositoryErrors. Raw database messages
 * never reach clients; logs are structured with operation + code only.
 */
function mapSupabaseError(
  operation: string,
  error: SupabaseErrorLike | null | undefined,
  fallbackMessage: string,
): RepositoryError {
  const code = error?.code ?? 'unknown';
  console.error(JSON.stringify({ event: 'supabase_error', operation, code }));
  const message = error?.message ?? '';
  if (code === 'P0002' || /tidak ditemukan|not found/i.test(message)) {
    return new RepositoryError('Data tidak ditemukan.', 404);
  }
  if (code === '23505')
    return new RepositoryError('Data sudah ada atau sedang dalam antrean.', 409);
  if (code === '40001' || code === '40P01') {
    return new RepositoryError('Data telah berubah. Muat ulang lalu coba lagi.', 409);
  }
  if (code === '42501') return new RepositoryError('Akses ditolak.', 403);
  if (code === '22023' || code === '22P02' || code === '23514') {
    return new RepositoryError('Data yang dikirim tidak valid.', 400);
  }
  if (/sudah|terkunci|tidak diizinkan|tidak dapat/i.test(message)) {
    return new RepositoryError('Operasi tidak dapat dilakukan pada keadaan data saat ini.', 409);
  }
  return new RepositoryError(fallbackMessage, 503);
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
    p_username: sanitizeIdentityText(actor.username, 40),
    p_display_name: sanitizeIdentityText(actor.displayName, 80),
    p_role: actor.role,
    p_region_hint: 'Jawa Barat',
    p_initials: buildInitials(actor.displayName),
    p_provider: actor.mode,
  });
  if (error) {
    throw mapSupabaseError('ensure_profile', error, 'Gagal menyinkronkan profil.');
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
    throw mapSupabaseError('ensure_voter_profile', error, 'Gagal memastikan profil pemilih.');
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
    throw mapSupabaseError(
      'fetch_lookups',
      regErr ?? catErr,
      'Gagal memuat referensi wilayah/kategori.',
    );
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
    // Legacy rows store the full public storage URL; the bucket is
    // private now, so only the /api/media path may reach the browser.
    storagePath: normalizeMediaUrl(p.storage_path),
    thumbPath: normalizeMediaUrl(p.thumb_path ?? p.storage_path),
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

  const hydrateError = profilesRes.error ?? photosRes.error ?? viewerVotesRes.error;
  if (hydrateError) {
    throw mapSupabaseError('hydrate_feed', hydrateError, 'Gagal memuat data laporan.');
  }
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
      authorAvatarUrl: normalizeMediaUrlOrNull(author?.avatar_url),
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
      editedAt: r.edited_at ?? null,
      editCount: r.edit_count ?? 0,
      resolvedAt: r.resolved_at,
      voteCount: Math.max(0, r.vote_count),
      commentCount: r.comment_count,
      hasPhoto: r.has_photo || photos.length > 0,
      primaryPhoto,
      urgencyScore: r.urgency_score,
      viewerHasVoted: viewerVote === 1,
      viewerVote,
    };
  });
}

function escapeIlikeValue(value: string): string {
  return value.replace(/[\\%_,()]/g, (char) => `\\${char}`);
}

/** Adds token-AND text matching at DB level: each token must hit some field. */
function applyTokenFilter<T extends { or: (filter: string) => T }>(query: T, tokens: string[]): T {
  let current = query;
  for (const token of tokens) {
    const pattern = `%${escapeIlikeValue(token)}%`;
    current = current.or(
      `title.ilike.${pattern},body.ilike.${pattern},district_name.ilike.${pattern},location_label.ilike.${pattern}`,
    );
  }
  return current;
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
  const safeLimit = Math.max(1, Math.min(100, Math.floor(limit) || 20));
  const safeOffset = Math.max(0, Math.floor(offset) || 0);

  const lookups = await fetchLookupMaps(client);
  // Hidden/seed filtering happens in SQL BEFORE ordering/limiting.
  let dbQuery = client
    .from('report_summaries')
    .select('*', { count: 'exact' })
    .neq('status', 'disembunyikan');

  if (!includeSeed) dbQuery = dbQuery.eq('is_seed', false);
  if (authorId) dbQuery = dbQuery.eq('author_id', toSupabaseUserUuid(authorId));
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
  if (status === 'active') dbQuery = dbQuery.neq('status', 'selesai');
  else if (status !== 'all') dbQuery = dbQuery.eq('status', status);

  const tokens = searchTokens(query ?? '');
  if (tokens.length > 0) dbQuery = applyTokenFilter(dbQuery, tokens);

  if (sort === 'terbaru') {
    dbQuery = dbQuery.order('created_at', { ascending: false });
  } else if (sort === 'didukung') {
    dbQuery = dbQuery
      .order('vote_count', { ascending: false })
      .order('created_at', { ascending: false });
  } else {
    dbQuery = dbQuery
      .order('urgency_score', { ascending: false })
      .order('created_at', { ascending: false });
  }

  const { data, error, count } = await dbQuery.range(safeOffset, safeOffset + safeLimit - 1);
  if (error) throw mapSupabaseError('query_feed', error, 'Gagal membaca feed laporan.');

  const items = await hydrateFeedItems(client, (data ?? []) as SummaryRow[], lookups, viewerUserId);
  const total = count ?? items.length;
  return { items, total, hasMore: safeOffset + items.length < total };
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

  // Resolved reports are included: a fixed problem recurring is a duplicate
  // signal too, and the payload carries its status.
  const { data, error } = await client
    .from('report_summaries')
    .select('*')
    .eq('region_id', regionId)
    .eq('category_id', catId)
    .neq('status', 'disembunyikan')
    .order('created_at', { ascending: false })
    .limit(200);
  if (error) throw mapSupabaseError('find_duplicates', error, 'Gagal memeriksa laporan serupa.');

  const items = await hydrateFeedItems(client, (data ?? []) as SummaryRow[], lookups, null);
  const keywords = (params.title ?? '')
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => graphemeLength(w) >= 4);

  return items
    .map((item) => {
      const text = `${item.title} ${item.locationLabel ?? ''}`.toLowerCase();
      const overlap = keywords.reduce((sum, kw) => sum + (text.includes(kw) ? 1 : 0), 0);
      return { item, overlap };
    })
    .filter((entry) => entry.overlap >= Math.max(1, Math.min(2, keywords.length)))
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
  const { data: pubData, error: pubError } = await client
    .from('report_summaries')
    .select('*')
    .eq('id', reportUuid)
    .maybeSingle();

  if (pubError) throw mapSupabaseError('get_report_detail', pubError, 'Gagal memuat laporan.');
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
          edited_at: (hiddenRows.edited_at as string | null) ?? null,
          edit_count: Number(hiddenRows.edit_count ?? 0),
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

  const detailError = photosRes.error ?? commentsRes.error ?? histRes.error;
  if (detailError)
    throw mapSupabaseError('get_report_detail_parts', detailError, 'Gagal memuat detail laporan.');
  const base = hydratedList[0];
  if (!base) return null;

  let commentRows = (commentsRes.data ?? []) as CommentRow[];
  if (!includeHiddenForMod && commentRows.length > 0) {
    const { data: hiddenRows, error: hiddenError } = await client
      .from('comments')
      .select('id')
      .eq('report_id', reportUuid)
      .eq('is_hidden', true);
    if (hiddenError)
      throw mapSupabaseError('get_hidden_comments', hiddenError, 'Gagal memuat komentar.');
    const hiddenIds = new Set(((hiddenRows ?? []) as Array<{ id: string }>).map((r) => r.id));
    const byId = new Map(commentRows.map((c) => [c.id, c]));
    commentRows = commentRows.filter((c) => {
      let parentId = c.parent_id;
      const seen = new Set<string>();
      while (parentId && !seen.has(parentId)) {
        if (hiddenIds.has(parentId)) return false;
        seen.add(parentId);
        parentId = byId.get(parentId)?.parent_id ?? null;
      }
      return true;
    });
  }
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
      authorAvatarUrl: normalizeMediaUrlOrNull(cp?.avatar_url),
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

  if (error || !data) {
    throw mapSupabaseError('edit_report', error, 'Gagal menyimpan perubahan laporan.');
  }
  const row = data as Partial<ReportContent>;
  return {
    title: String(row.title ?? title),
    body: String(row.body ?? body),
    updatedAt: String(row.updatedAt ?? input.expectedUpdatedAt),
    editedAt: row.editedAt ?? null,
    editCount: Number(row.editCount ?? 0),
  };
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
  const { title, body } = validateReportText(input);
  const districtName = input.districtName ? sanitizePlainText(input.districtName) || null : null;
  const locationLabel = input.locationLabel ? sanitizePlainText(input.locationLabel) || null : null;
  if (districtName) {
    assertGraphemeLength(
      districtName,
      1,
      80,
      'Nama kecamatan terlalu panjang (maks. 80 karakter).',
    );
  }
  if (locationLabel) {
    assertGraphemeLength(
      locationLabel,
      1,
      140,
      'Label lokasi kasar terlalu panjang (maks. 140 karakter).',
    );
  }
  if (!getRegionBySlug(input.regionSlug)) {
    throw new RepositoryError('Wilayah kabupaten/kota Jawa Barat tidak valid.', 400);
  }
  if (!getCategoryBySlug(input.categorySlug)) {
    throw new RepositoryError('Kategori fasilitas tidak valid.', 400);
  }
  const sensitiveReason = detectSensitiveOrSpamReason(
    title,
    [body, districtName ?? '', locationLabel ?? ''].join('\n'),
  );
  if (sensitiveReason) {
    throw new RepositoryError(sensitiveReason, 422);
  }
  if (input.photos && input.photos.length > 3) {
    throw new RepositoryError('Maksimal 3 foto awal per laporan.', 400);
  }

  const seenPhotoPaths = new Set<string>();
  const sanitizedPhotos = (input.photos ?? []).map((photo) => {
    if (
      !photo ||
      typeof photo.storagePath !== 'string' ||
      typeof photo.thumbPath !== 'string' ||
      photo.storagePath.startsWith('/examples/') ||
      photo.thumbPath.startsWith('/examples/') ||
      seenPhotoPaths.has(photo.storagePath)
    ) {
      throw new RepositoryError(
        'Foto contoh atau foto duplikat tidak dapat dipakai sebagai bukti laporan.',
        400,
      );
    }
    seenPhotoPaths.add(photo.storagePath);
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
  const { count: recentCount, error: recentError } = await client
    .from('reports')
    .select('id', { count: 'exact', head: true })
    .eq('author_id', authorUuid)
    .eq('is_seed', false)
    .gte('created_at', oneHourAgoIso);
  if (recentError)
    throw mapSupabaseError('create_rate_check', recentError, 'Gagal memeriksa batas laporan.');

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
    throw mapSupabaseError('create_report', error, 'Gagal menyimpan laporan ke database.');
  }

  const created = await getReportDetail(String(reportId), input.author.userId, true);
  if (!created) {
    throw new RepositoryError('Laporan tersimpan tetapi gagal dimuat ulang.', 500);
  }

  // In-app notification for citizens following this region. Delivery failure
  // (including a not-yet-applied migration) must never fail the report itself.
  try {
    const region = getRegionBySlug(input.regionSlug);
    const { error: notifyError } = await client.rpc('kfj_notify_region_followers', {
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
    if (notifyError) {
      console.error(
        JSON.stringify({ event: 'region_notify_failed', code: notifyError.code ?? 'unknown' }),
      );
    }
  } catch {
    // Non-blocking for the report itself, but never silent.
    console.error(JSON.stringify({ event: 'region_notify_failed', code: 'threw' }));
  }

  return created;
}

async function evaluateAutoVerifyInSupabase(reportUuid: string): Promise<{
  autoVerified: boolean;
  flagged: boolean;
}> {
  const { client, secret } = getWriteCtx();
  const { data: report, error: reportError } = await client
    .from('report_summaries')
    .select('id, author_id, title, body, status, vote_count, has_photo, is_seed')
    .eq('id', reportUuid)
    .maybeSingle();
  if (reportError)
    throw mapSupabaseError('autoverify_read', reportError, 'Gagal memeriksa verifikasi otomatis.');

  if (!report || report.status !== 'baru' || report.is_seed) {
    return { autoVerified: false, flagged: false };
  }
  if (
    graphemeLength(String(report.title).trim()) < 8 ||
    graphemeLength(String(report.body).trim()) < 15
  ) {
    return { autoVerified: false, flagged: false };
  }
  const { count: openFlags, error: flagError } = await client
    .from('content_reports')
    .select('id', { count: 'exact', head: true })
    .eq('target_type', 'report')
    .eq('target_id', reportUuid)
    .eq('state', 'open');
  if (flagError)
    throw mapSupabaseError('autoverify_flags', flagError, 'Gagal memeriksa aduan terbuka.');
  if ((openFlags ?? 0) > 0) return { autoVerified: false, flagged: false };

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

  const { data: voteRows, error: voteError } = await client
    .from('votes')
    .select('user_id, value')
    .eq('report_id', reportUuid)
    .neq('user_id', String(report.author_id));
  if (voteError)
    throw mapSupabaseError('autoverify_votes', voteError, 'Gagal memeriksa dukungan warga.');
  const nonAuthorNet = ((voteRows ?? []) as Array<{ value: number }>).reduce(
    (sum, v) => sum + (v.value === -1 ? -1 : 1),
    0,
  );
  const threshold = report.has_photo ? AUTO_VERIFY_PHOTO_VOTES : AUTO_VERIFY_TEXT_VOTES;
  if (nonAuthorNet < threshold) {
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
  const { data: voteTarget, error: voteTargetError } = await client
    .from('reports')
    .select('author_id, status, is_seed')
    .eq('id', reportUuid)
    .maybeSingle();
  if (voteTargetError)
    throw mapSupabaseError('vote_target', voteTargetError, 'Gagal memuat laporan.');
  if (!voteTarget || voteTarget.status === 'disembunyikan') {
    throw new RepositoryError('Laporan tidak ditemukan.', 404);
  }
  if (voteTarget.is_seed)
    throw new RepositoryError('Laporan contoh tidak dapat diberi suara.', 409);
  if (voteTarget.status === 'selesai') {
    throw new RepositoryError('Laporan selesai terkunci untuk suara baru.', 409);
  }
  if (direction === -1 && String(voteTarget.author_id) === userUuid) {
    throw new RepositoryError('Penulis tidak dapat menurunkan suara laporannya sendiri.', 403);
  }

  const { data, error } = await client.rpc('kfj_toggle_vote', {
    p_secret: secret,
    p_report_id: reportUuid,
    p_user_id: userUuid,
    p_direction: direction,
  });

  if (error || !data) {
    throw mapSupabaseError('toggle_vote', error, 'Gagal memproses dukungan laporan.');
  }

  const viewerVote = (
    Number(data.viewerVote) === -1 ? -1 : Number(data.viewerVote) === 1 ? 1 : 0
  ) as VoteValue;
  const voteCount = Math.max(0, Number(data.voteCount ?? 0));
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
  const { data, error: sweepError } = await client
    .from('reports')
    .select('id')
    .eq('status', 'baru');
  if (sweepError)
    throw mapSupabaseError(
      'autoverify_sweep',
      sweepError,
      'Gagal menjalankan verifikasi otomatis.',
    );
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
  const body = sanitizePlainText(input.body);
  assertGraphemeLength(
    body,
    COMMENT_MIN,
    COMMENT_MAX,
    'Komentar harus antara 2 hingga 1500 karakter.',
  );
  const commentSensitiveReason = detectSensitiveOrSpamReason('', body);
  if (commentSensitiveReason) {
    throw new RepositoryError(commentSensitiveReason, 422);
  }

  const { client, secret } = getWriteCtx();
  const authorUuid = await ensureSessionProfile(input.author);

  const { data: reportExists, error: reportError } = await client
    .from('reports')
    .select('id, author_id, title, status, is_seed')
    .eq('id', reportUuid)
    .neq('status', 'disembunyikan')
    .maybeSingle();
  if (reportError) throw mapSupabaseError('comment_target', reportError, 'Gagal memuat laporan.');
  if (!reportExists) {
    throw new RepositoryError('Laporan tidak ditemukan.', 404);
  }
  if (reportExists.is_seed)
    throw new RepositoryError('Laporan contoh tidak dapat dikomentari.', 409);
  if (reportExists.status === 'selesai') {
    throw new RepositoryError('Laporan selesai terkunci untuk komentar baru.', 409);
  }

  let parentAuthorId: string | null = null;
  if (input.parentId) {
    if (!isUuid(input.parentId)) {
      throw new RepositoryError('Komentar induk yang dibalas tidak ditemukan.', 404);
    }
    const { data: parent, error: parentError } = await client
      .from('comments')
      .select('id, author_id, parent_id')
      .eq('id', input.parentId)
      .eq('report_id', reportUuid)
      .eq('is_hidden', false)
      .maybeSingle();
    if (parentError)
      throw mapSupabaseError('comment_parent', parentError, 'Gagal memuat komentar induk.');
    if (!parent) {
      throw new RepositoryError('Komentar induk yang dibalas tidak ditemukan.', 404);
    }
    parentAuthorId = String(parent.author_id);
    let depth = 1;
    let ancestorId = (parent.parent_id as string | null) ?? null;
    const seenAncestors = new Set<string>();
    while (ancestorId && !seenAncestors.has(ancestorId)) {
      seenAncestors.add(ancestorId);
      depth += 1;
      const { data: ancestor, error: ancestorError } = await client
        .from('comments')
        .select('parent_id, is_hidden')
        .eq('id', ancestorId)
        .maybeSingle();
      if (ancestorError)
        throw mapSupabaseError('comment_ancestors', ancestorError, 'Gagal memuat utas komentar.');
      if (!ancestor || ancestor.is_hidden) {
        throw new RepositoryError('Komentar induk yang dibalas tidak ditemukan.', 404);
      }
      ancestorId = (ancestor.parent_id as string | null) ?? null;
    }
    if (depth >= MAX_COMMENT_DEPTH) {
      throw new RepositoryError('Balasan komentar sudah mencapai kedalaman maksimum.', 400);
    }
  }

  const oneHourAgoIso = new Date(Date.now() - 3600 * 1000).toISOString();
  const { count: recentComments, error: recentCommentError } = await client
    .from('comments')
    .select('id', { count: 'exact', head: true })
    .eq('author_id', authorUuid)
    .gte('created_at', oneHourAgoIso);
  if (recentCommentError) {
    throw mapSupabaseError(
      'comment_rate_check',
      recentCommentError,
      'Gagal memeriksa batas komentar.',
    );
  }
  const { data: identicalRows, error: identicalError } = await client
    .from('comments')
    .select('body')
    .eq('report_id', reportUuid)
    .eq('author_id', authorUuid)
    .eq('is_hidden', false)
    .gte('created_at', oneHourAgoIso);
  if (identicalError)
    throw mapSupabaseError('comment_identical', identicalError, 'Gagal memeriksa komentar.');
  const normalizedBody = body.toLowerCase().replace(/\s+/g, ' ');
  const identicalCount = ((identicalRows ?? []) as Array<{ body: string }>).filter(
    (row) => row.body.toLowerCase().replace(/\s+/g, ' ') === normalizedBody,
  ).length;
  if (identicalCount >= MAX_IDENTICAL_COMMENTS_PER_HOUR) {
    throw new RepositoryError('Komentar yang sama berulang terlalu sering.', 429);
  }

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
    throw mapSupabaseError('add_comment', error, 'Gagal menyimpan komentar.');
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
    authorUsername: sanitizeIdentityText(input.author.username, 40),
    authorDisplayName: sanitizeIdentityText(input.author.displayName, 80),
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

  const note = input.note ? sanitizePlainText(input.note) || null : null;
  if (note) assertGraphemeLength(note, 1, 500, 'Catatan status maksimal 500 karakter.');
  if (input.proofPhoto && input.toStatus !== 'selesai') {
    throw new RepositoryError(
      'Foto bukti selesai hanya boleh disertakan pada transisi ke status selesai.',
      400,
    );
  }
  if (input.toStatus === 'disembunyikan' && (!note || graphemeLength(note) < 5)) {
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
      typeof input.proofPhoto.storagePath !== 'string' ||
      typeof input.proofPhoto.thumbPath !== 'string' ||
      input.proofPhoto.storagePath.startsWith('/examples/') ||
      input.proofPhoto.thumbPath.startsWith('/examples/') ||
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
  const { data: current, error: currentError } = await client
    .from('reports')
    .select('status')
    .eq('id', reportUuid)
    .maybeSingle();
  if (currentError) throw mapSupabaseError('status_current', currentError, 'Gagal memuat laporan.');
  if (!current) throw new RepositoryError('Laporan tidak ditemukan.', 404);
  assertStatusTransition(current.status as ReportStatus, input.toStatus);
  if (current.status === 'disembunyikan' && (!note || graphemeLength(note) < 5)) {
    throw new RepositoryError('Alasan menampilkan kembali wajib diisi (min. 5 karakter).', 400);
  }
  if (
    current.status === 'selesai' &&
    input.toStatus === 'ditangani' &&
    (!note || graphemeLength(note) < 5)
  ) {
    throw new RepositoryError('Alasan membuka kembali wajib diisi (min. 5 karakter).', 400);
  }
  if (input.toStatus === 'selesai' && !validatedProof) {
    throw new RepositoryError(
      'Status Selesai wajib disertai unggahan foto bukti baru pada transisi ini.',
      400,
    );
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
    throw mapSupabaseError('update_status', error, 'Gagal memperbarui status laporan.');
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
  action?: 'hide' | 'unhide';
}): Promise<ReportCommentItem> {
  if (!isModeratorRole(input.actor.role)) {
    throw new RepositoryError(
      'Hanya moderator atau admin yang dapat menyembunyikan komentar.',
      403,
    );
  }
  const reason = sanitizePlainText(input.reason);
  if (graphemeLength(reason) < 5) {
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
    p_action: input.action ?? 'hide',
  });
  if (error || !data) {
    throw mapSupabaseError('hide_comment', error, 'Gagal memperbarui komentar.');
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
  const reason = sanitizePlainText(input.reason);
  assertGraphemeLength(reason, 5, 500, 'Alasan aduan konten harus antara 5 hingga 500 karakter.');
  const targetUuid =
    input.targetType === 'report' ? normalizeReportId(input.targetId) : input.targetId;
  if (!targetUuid || !isUuid(targetUuid)) {
    throw new RepositoryError('Target aduan tidak valid.', 404);
  }

  const { client, secret } = getWriteCtx();
  const reporterUuid = await ensureSessionProfile(input.reporter);
  const targetTable = input.targetType === 'report' ? 'reports' : 'comments';
  const { data: flagTarget, error: flagTargetError } = await client
    .from(targetTable)
    .select('author_id')
    .eq('id', targetUuid)
    .maybeSingle();
  if (flagTargetError)
    throw mapSupabaseError('flag_target', flagTargetError, 'Gagal memuat konten.');
  if (!flagTarget) throw new RepositoryError('Konten yang dilaporkan tidak ditemukan.', 404);
  if (String(flagTarget.author_id) === reporterUuid) {
    throw new RepositoryError('Anda tidak dapat melaporkan konten sendiri.', 403);
  }

  const { data, error } = await client.rpc('kfj_create_content_flag', {
    p_secret: secret,
    p_reporter_id: reporterUuid,
    p_target_type: input.targetType,
    p_target_id: targetUuid,
    p_reason: reason,
  });

  if (error || !data) {
    throw mapSupabaseError('create_flag', error, 'Gagal menyimpan aduan konten.');
  }

  return {
    id: String(data.id),
    reporterId: String(data.reporter_id),
    reporterName: sanitizeIdentityText(input.reporter.displayName, 80),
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

  const moderationError = visibleRes.error ?? modRes.error;
  if (moderationError) {
    throw mapSupabaseError('list_moderation', moderationError, 'Gagal memuat antrean moderasi.');
  }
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
    edited_at: (r.edited_at as string | null) ?? null,
    edit_count: Number(r.edit_count ?? 0),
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
  reason?: string | null;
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
    p_reason: input.reason ? sanitizePlainText(input.reason, 500) : null,
  });

  if (error || !data) {
    throw mapSupabaseError('review_flag', error, 'Gagal meninjau aduan.');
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

  const { data, error: ratingError } = await client
    .from('region_ratings')
    .select('user_id, score, is_seed')
    .eq('region_id', regionId);
  if (ratingError)
    throw mapSupabaseError('get_rating', ratingError, 'Gagal memuat rating wilayah.');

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
  const cleanNote = note ? sanitizePlainText(note) || null : null;
  if (cleanNote) assertGraphemeLength(cleanNote, 1, 300, 'Catatan rating maksimal 300 karakter.');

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
    throw mapSupabaseError('submit_rating', error, 'Gagal menyimpan rating wilayah.');
  }

  return getRegionRating(regionSlug, userId, true);
}

function escapeIlikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

async function fetchSupabaseProfileCandidates(
  query: string,
  includeSeed: boolean,
): Promise<SearchProfileCandidate[]> {
  const tokens = searchTokens(query);
  if (tokens.length === 0) return [];
  const client = getReadClient();
  let profileQuery = client
    .from('profiles')
    .select('id, username, display_name, role, region_hint, initials, avatar_url, provider');
  for (const token of tokens) {
    const pattern = `%${escapeIlikeValue(token)}%`;
    profileQuery = profileQuery.or(`username.ilike.${pattern},display_name.ilike.${pattern}`);
  }
  const { data, error } = await profileQuery;
  if (error) throw mapSupabaseError('search_profiles', error, 'Gagal mencari profil.');

  const rows = ((data ?? []) as Array<Record<string, unknown>>).filter(
    (row) => includeSeed || row.provider !== 'dummy',
  );
  const authorIds = rows.map((row) => String(row.id));
  const reportCountByAuthor = new Map<string, number>();
  const regionsByAuthor = new Map<string, Set<string>>();
  if (authorIds.length > 0) {
    const lookups = await fetchLookupMaps(client);
    let reportsQuery = client
      .from('reports')
      .select('author_id, region_id')
      .in('author_id', authorIds)
      .neq('status', 'disembunyikan');
    if (!includeSeed) reportsQuery = reportsQuery.eq('is_seed', false);
    const { data: reportRows, error: reportError } = await reportsQuery;
    if (reportError)
      throw mapSupabaseError('search_profile_evidence', reportError, 'Gagal mencari profil.');
    for (const row of (reportRows ?? []) as Array<{ author_id: string; region_id: number }>) {
      reportCountByAuthor.set(row.author_id, (reportCountByAuthor.get(row.author_id) ?? 0) + 1);
      const slug = lookups.regionById.get(row.region_id)?.slug;
      if (slug) {
        const set = regionsByAuthor.get(row.author_id) ?? new Set<string>();
        set.add(slug);
        regionsByAuthor.set(row.author_id, set);
      }
    }
  }

  const candidates: SearchProfileCandidate[] = rows
    .filter((row) => typeof row.username === 'string' && row.username.length > 0)
    .map((row) => {
      const username = String(row.username);
      const displayName = String(row.display_name ?? username);
      return {
        authorId: String(row.id),
        username,
        displayName,
        role: (row.role as UserRole) ?? 'user',
        regionHint: String(row.region_hint ?? 'Jawa Barat'),
        initials: String(row.initials ?? buildInitials(displayName)),
        avatarUrl: normalizeMediaUrlOrNull(row.avatar_url as string | null),
        reportCount: reportCountByAuthor.get(String(row.id)) ?? 0,
        authoredRegionSlugs: [...(regionsByAuthor.get(String(row.id)) ?? [])],
      };
    });

  if (includeSeed) {
    for (const persona of DUMMY_PERSONAS) {
      candidates.push({
        authorId: toSupabaseUserUuid(persona.id),
        username: persona.username,
        displayName: persona.displayName,
        role: persona.role,
        regionHint: persona.regionHint,
        initials: persona.initials,
        avatarUrl: null,
        reportCount: 0,
        authoredRegionSlugs: [],
      });
    }
  }
  return candidates;
}

export async function searchPlatform(
  query: string,
  regionSlug?: string | null,
  scope: SearchScope = 'all',
  limitOrOptions: number | { page?: number; pageSize?: number; includeSeed?: boolean } = 6,
): Promise<SearchResultsPayload> {
  const includeSeed =
    typeof limitOrOptions === 'object' ? limitOrOptions.includeSeed !== false : true;
  const pagination = normalizeSearchPagination(limitOrOptions);
  const tokens = searchTokens(query);
  const invalidRegion = Boolean(regionSlug && regionSlug !== 'all' && !getRegionBySlug(regionSlug));
  if (invalidRegion || tokens.length === 0) {
    return buildSearchPayload([], query, regionSlug, scope, [], limitOrOptions);
  }

  const client = getReadClient();
  const lookups = await fetchLookupMaps(client);
  const scopedRegionId =
    regionSlug && regionSlug !== 'all' ? lookups.regionIdBySlug.get(regionSlug) : undefined;

  // Reports: token-AND + seed/region filters in SQL, exact total, DB paging.
  let reportsQuery = client
    .from('report_summaries')
    .select('*', { count: 'exact' })
    .neq('status', 'disembunyikan');
  if (!includeSeed) reportsQuery = reportsQuery.eq('is_seed', false);
  if (scopedRegionId) reportsQuery = reportsQuery.eq('region_id', scopedRegionId);
  reportsQuery = applyTokenFilter(reportsQuery, tokens)
    .order('vote_count', { ascending: false })
    .order('created_at', { ascending: false });
  const offset = (pagination.page - 1) * pagination.pageSize;
  const reportsRes =
    scope === 'all' || scope === 'reports'
      ? await reportsQuery.range(offset, offset + pagination.pageSize - 1)
      : { data: [], error: null, count: 0 };
  if (reportsRes.error)
    throw mapSupabaseError('search_reports', reportsRes.error, 'Gagal mencari laporan.');
  const reportItems = await hydrateFeedItems(
    client,
    (reportsRes.data ?? []) as SummaryRow[],
    lookups,
    null,
  );

  // Region/category totals + counts via exact-count queries (no row caps).
  const profileCandidates =
    scope === 'all' || scope === 'profiles'
      ? await fetchSupabaseProfileCandidates(query, includeSeed)
      : [];

  // Compose through the shared builder for ranking/totals/pagination of
  // profiles/regions/categories, then override reports with the DB page.
  const payload = buildSearchPayload(reportItems, query, regionSlug, scope, profileCandidates, {
    ...pagination,
    includeSeed,
  });
  payload.totals.reports = reportsRes.count ?? reportItems.length;
  payload.reports = reportItems.map((entry) => ({
    id: entry.id,
    title: entry.title,
    regionSlug: entry.regionSlug,
    regionDisplayName: entry.regionDisplayName,
    categorySlug: entry.categorySlug,
    status: entry.status,
    voteCount: entry.voteCount,
    thumbPath: entry.primaryPhoto?.thumbPath ?? null,
    isSeed: entry.isSeed,
    editedAt: entry.editedAt ?? null,
  }));

  // Exact active counts for matched regions and matched category counts.
  if (payload.regions.length > 0 || payload.totals.regions > 0) {
    const allMatched = buildSearchPayload([], query, null, 'regions', [], {
      page: 1,
      pageSize: 50,
      includeSeed,
    }).regions;
    const counts = await Promise.all(
      allMatched.map(async (region) => {
        const regionId = lookups.regionIdBySlug.get(region.slug);
        let countQuery = client
          .from('reports')
          .select('id', { count: 'exact', head: true })
          .eq('region_id', regionId as number)
          .neq('status', 'disembunyikan')
          .neq('status', 'selesai');
        if (!includeSeed) countQuery = countQuery.eq('is_seed', false);
        const { count, error } = await countQuery;
        if (error) throw mapSupabaseError('search_region_counts', error, 'Gagal mencari wilayah.');
        return { ...region, activeReports: count ?? 0 };
      }),
    );
    counts.sort(
      (a, b) => b.activeReports - a.activeReports || a.displayName.localeCompare(b.displayName),
    );
    payload.totals.regions = counts.length;
    payload.regions = counts.slice(offset, offset + pagination.pageSize);
  }
  if (scope === 'all' && payload.totals.categories > 0) {
    const allMatched = buildSearchPayload([], query, regionSlug, 'all', [], {
      page: 1,
      pageSize: 50,
      includeSeed,
    }).categories;
    const counts = await Promise.all(
      allMatched.map(async (category) => {
        const categoryId = lookups.categoryIdBySlug.get(category.slug);
        let countQuery = client
          .from('reports')
          .select('id', { count: 'exact', head: true })
          .eq('category_id', categoryId as number)
          .neq('status', 'disembunyikan');
        if (!includeSeed) countQuery = countQuery.eq('is_seed', false);
        if (scopedRegionId) countQuery = countQuery.eq('region_id', scopedRegionId);
        const { count, error } = await countQuery;
        if (error)
          throw mapSupabaseError('search_category_counts', error, 'Gagal mencari kategori.');
        return { ...category, count: count ?? 0 };
      }),
    );
    counts.sort((a, b) => b.count - a.count);
    payload.totals.categories = counts.length;
    payload.categories = counts.slice(offset, offset + pagination.pageSize);
  }
  return payload;
}

export async function getStatistics(
  options?: { includeSeed?: boolean } | boolean,
): Promise<StatisticsPayload> {
  const includeSeed = typeof options === 'boolean' ? options : (options?.includeSeed ?? false);
  const client = getReadClient();
  const lookups = await fetchLookupMaps(client);

  const [reportsRes, ratingsRes] = await Promise.all([
    client
      .from('report_summaries')
      .select(
        'id, author_id, region_id, category_id, title, body, status, district_name, location_label, is_seed, created_at, updated_at, resolved_at, vote_count, comment_count, has_photo, urgency_score',
      )
      .neq('status', 'disembunyikan'),
    client.from('region_ratings').select('region_id, user_id, score, is_seed'),
  ]);
  const statsError = reportsRes.error ?? ratingsRes.error;
  if (statsError) throw mapSupabaseError('get_statistics', statsError, 'Gagal memuat statistik.');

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
      .ilike('username', escapeIlikePattern(normalized))
      .maybeSingle(),
    getWebsiteUserByUsername(normalized),
  ]);

  if (profileRes.error) {
    throw mapSupabaseError('get_profile', profileRes.error, 'Gagal memuat profil.');
  }
  const profileRow = profileRes.data as ProfileRow | null;
  const dummyPersona = DUMMY_PERSONAS.find((p) => p.username.toLowerCase() === normalized);

  if (!profileRow && !registeredUser && !dummyPersona) {
    return null;
  }

  // Content links by author_id. A registered account's stable id wins
  // over any stale profile row still carrying the same username, so a
  // reused username never inherits the previous owner's reports/comments.
  const targetUuid = registeredUser
    ? toSupabaseUserUuid(registeredUser.id)
    : (profileRow?.id ?? (dummyPersona ? toSupabaseUserUuid(dummyPersona.id) : null));

  let reports: ReportFeedItem[] = [];
  const comments: PublicProfileCommentItem[] = [];
  let totalComments = 0;

  if (targetUuid) {
    const lookups = await fetchLookupMaps(client);
    const [reportsRes, commentsRes, commentCountRes] = await Promise.all([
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
      client
        .from('comments')
        .select('id, report_id, parent_id, is_hidden', { count: 'exact' })
        .eq('author_id', targetUuid)
        .eq('is_hidden', false),
    ]);
    const profileDataError = reportsRes.error ?? commentsRes.error ?? commentCountRes.error;
    if (profileDataError) {
      throw mapSupabaseError('get_profile_data', profileDataError, 'Gagal memuat profil.');
    }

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
      const { data: parentReports, error: parentReportsError } = await client
        .from('reports')
        .select('id, title, region_id, status')
        .in('id', parentReportIds)
        .neq('status', 'disembunyikan');
      if (parentReportsError) {
        throw mapSupabaseError(
          'get_profile_comment_parents',
          parentReportsError,
          'Gagal memuat profil.',
        );
      }
      const parentMap = new Map<string, { id: string; title: string; region_id: number }>();
      // Actual total: visible comments on visible reports (not the 30-row page).
      const allCommentRows = (commentCountRes.data ?? []) as Array<{
        report_id: string;
        parent_id: string | null;
      }>;
      const visibleParentIds = Array.from(new Set(allCommentRows.map((c) => c.report_id)));
      if (visibleParentIds.length > 0) {
        const { data: visibleParents, error: visibleParentsError } = await client
          .from('reports')
          .select('id')
          .in('id', visibleParentIds)
          .neq('status', 'disembunyikan');
        if (visibleParentsError) {
          throw mapSupabaseError(
            'get_profile_comment_total',
            visibleParentsError,
            'Gagal memuat profil.',
          );
        }
        const visibleSet = new Set(
          ((visibleParents ?? []) as Array<{ id: string }>).map((r) => r.id),
        );
        totalComments = allCommentRows.filter((c) => visibleSet.has(c.report_id)).length;
      }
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
    avatarUrl: normalizeMediaUrlOrNull(registeredUser?.avatarUrl ?? profileRow?.avatar_url),
    bannerUrl: normalizeMediaUrlOrNull(registeredUser?.bannerUrl ?? profileRow?.banner_url),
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
      totalComments,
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
    throw mapSupabaseError('list_notifications', error, 'Gagal memuat notifikasi.');
  }

  const payload = data as { unreadCount?: number; items?: NotificationItem[] };
  return {
    unreadCount: Number(payload.unreadCount ?? 0),
    items: (Array.isArray(payload.items) ? payload.items : []).map((item) => ({
      ...item,
      // Recipient is always the inbox owner; older RPC payloads omitted it.
      userId: item.userId ?? recipientUuid,
      actorAvatarUrl: normalizeMediaUrlOrNull(item.actorAvatarUrl),
    })),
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
    throw mapSupabaseError('mark_notifications', error, 'Gagal memperbarui status notifikasi.');
  }

  const payload = data as { updatedCount?: number; unreadCount?: number };
  return {
    updatedCount: Number(payload.updatedCount ?? 0),
    unreadCount: Number(payload.unreadCount ?? 0),
  };
}

export async function getFollowedRegions(userId: string): Promise<string[]> {
  const { client, secret } = getWriteCtx();
  const { data, error } = await client.rpc('kfj_get_region_follows', {
    p_secret: secret,
    p_user_id: toSupabaseUserUuid(userId),
  });
  if (error || !Array.isArray(data)) {
    throw mapSupabaseError('get_region_follows', error, 'Gagal memuat wilayah yang diikuti.');
  }
  return data.filter((slug): slug is string => typeof slug === 'string');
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

export async function registerUpload(input: {
  ownerId: string;
  storagePath: string;
  thumbPath: string;
  purpose: string;
}): Promise<{ storagePath: string }> {
  const { client, secret } = getWriteCtx();
  const { error } = await client.rpc('kfj_register_upload', {
    p_secret: secret,
    p_owner_id: toSupabaseUserUuid(input.ownerId),
    p_storage_path: input.storagePath,
    p_thumb_path: input.thumbPath,
    p_purpose: input.purpose,
  });
  if (error) throw mapSupabaseError('register_upload', error, 'Gagal mencatat unggahan foto.');
  return { storagePath: input.storagePath };
}

export async function cleanupExpiredUploads(): Promise<number> {
  const { client, secret } = getWriteCtx();
  const { data, error } = await client.rpc('kfj_gc_expired_uploads', { p_secret: secret });
  if (error)
    throw mapSupabaseError('gc_uploads', error, 'Gagal membersihkan unggahan kedaluwarsa.');
  return Number(data ?? 0);
}

/**
 * Claims a registered avatar/banner upload for its owner's profile via
 * kfj_claim_profile_upload (migration 0011): owner + purpose must match,
 * expired-unused or other people's uploads are rejected, and claiming
 * your own already-claimed image is idempotent. Preset / shipped-example
 * values need no claim.
 */
export async function claimProfileUpload(
  ownerId: string,
  mediaUrl: string,
  purpose: 'avatar' | 'banner',
): Promise<{ claimed: boolean }> {
  const value = mediaUrl.trim();
  if (value.startsWith('preset:') || value.startsWith('/examples/')) {
    return { claimed: false };
  }
  const registryPath = normalizeMediaUrl(value);
  const { client, secret } = getWriteCtx();
  const { error } = await client.rpc('kfj_claim_profile_upload', {
    p_secret: secret,
    p_owner_id: toSupabaseUserUuid(ownerId),
    p_storage_path: registryPath,
    p_purpose: purpose,
  });
  if (error) {
    throw mapSupabaseError(
      'claim_profile_upload',
      error,
      purpose === 'avatar'
        ? 'Foto profil harus berasal dari unggahan akun Anda sendiri yang belum kedaluwarsa.'
        : 'Banner profil harus berasal dari unggahan akun Anda sendiri yang belum kedaluwarsa.',
    );
  }
  return { claimed: true };
}

export type MediaVisibility =
  { allowed: true; isSeed: boolean; isPublic: boolean } | { allowed: false };

export async function getMediaVisibility(
  mediaPath: string,
  viewer: { userId: string; isModerator: boolean } | null,
): Promise<MediaVisibility> {
  const client = getReadClient();
  // Legacy rows store the full public storage URL instead of the
  // /api/media path, so match both spellings: exact path, or a legacy
  // storage suffix (host-agnostic) verified in JS before trusting it.
  const suffixFilters = legacyStorageSuffixes(mediaPath).flatMap((suffix) => [
    `storage_path.like.*${suffix}`,
    `thumb_path.like.*${suffix}`,
  ]);
  const pathFilters = [
    `storage_path.eq.${mediaPath}`,
    `thumb_path.eq.${mediaPath}`,
    ...suffixFilters,
  ].join(',');
  const { data: photoRows, error: photoError } = await client
    .from('report_photos')
    .select('report_id, storage_path, thumb_path')
    .or(pathFilters)
    .limit(10);
  if (photoError)
    throw mapSupabaseError('media_visibility_photo', photoError, 'Gagal memeriksa foto.');
  const photos = ((photoRows ?? []) as Array<Record<string, unknown>>).filter(
    (row) =>
      mediaValueMatchesPath(row.storage_path as string | null, mediaPath) ||
      mediaValueMatchesPath(row.thumb_path as string | null, mediaPath),
  );
  if (photos.length > 0) {
    const reportIds = [...new Set(photos.map((row) => String(row.report_id)))];
    const { data: reportRows, error: reportError } = await client
      .from('reports')
      .select('author_id, status, is_seed')
      .in('id', reportIds);
    if (reportError)
      throw mapSupabaseError('media_visibility_report', reportError, 'Gagal memeriksa foto.');
    const reports = (reportRows ?? []) as Array<Record<string, unknown>>;
    if (reports.length === 0) return { allowed: false };
    if (reports.some((report) => report.is_seed)) {
      return { allowed: true, isSeed: true, isPublic: true };
    }
    if (reports.some((report) => report.status !== 'disembunyikan')) {
      return { allowed: true, isSeed: false, isPublic: true };
    }
    // Every referencing report is hidden: owner/moderator only.
    const viewerUuid = viewer ? toSupabaseUserUuid(viewer.userId) : null;
    const allowed = Boolean(
      viewer &&
      (viewer.isModerator || reports.some((report) => viewerUuid === String(report.author_id))),
    );
    return allowed ? { allowed: true, isSeed: false, isPublic: false } : { allowed: false };
  }
  const { data: uploadRows, error: uploadError } = await client
    .from('upload_registry')
    .select('owner_id, purpose, used_at, storage_path, thumb_path')
    .or(pathFilters)
    .limit(10);
  if (uploadError) {
    // Registry table arrives with migration 0011; before that, unknown media
    // is denied rather than served blindly (profile check below may still
    // vouch for a legacy avatar/banner).
    console.error(
      JSON.stringify({ event: 'media_registry_unavailable', code: uploadError.code ?? 'unknown' }),
    );
  }
  const upload = ((uploadRows ?? []) as Array<Record<string, unknown>>).find(
    (row) =>
      mediaValueMatchesPath(row.storage_path as string | null, mediaPath) ||
      mediaValueMatchesPath(row.thumb_path as string | null, mediaPath),
  );
  if (upload) {
    if (upload.purpose === 'avatar' || upload.purpose === 'banner') {
      return { allowed: true, isSeed: false, isPublic: true };
    }
    const viewerUuid = viewer ? toSupabaseUserUuid(viewer.userId) : null;
    const allowed = Boolean(
      viewer && (viewer.isModerator || viewerUuid === String(upload.owner_id)),
    );
    return allowed ? { allowed: true, isSeed: false, isPublic: false } : { allowed: false };
  }
  // Legacy avatar/banner saved before the upload registry existed is still
  // referenced by its owner's public profile; that reference vouches for it.
  const profileFilters = [
    `avatar_url.eq.${mediaPath}`,
    `banner_url.eq.${mediaPath}`,
    ...legacyStorageSuffixes(mediaPath).flatMap((suffix) => [
      `avatar_url.like.*${suffix}`,
      `banner_url.like.*${suffix}`,
    ]),
  ].join(',');
  const { data: profileRows, error: profileError } = await client
    .from('profiles')
    .select('avatar_url, banner_url')
    .or(profileFilters)
    .limit(10);
  if (profileError) return { allowed: false };
  const referenced = ((profileRows ?? []) as Array<Record<string, unknown>>).some(
    (row) =>
      mediaValueMatchesPath(row.avatar_url as string | null, mediaPath) ||
      mediaValueMatchesPath(row.banner_url as string | null, mediaPath),
  );
  return referenced ? { allowed: true, isSeed: false, isPublic: true } : { allowed: false };
}
