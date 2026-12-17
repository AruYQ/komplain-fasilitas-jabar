import { cache } from 'react';
import type { ActiveSession } from '@/lib/auth-session';
import { hasSupabaseServerWriteAccess } from '@/lib/supabase/config';
import * as localStore from './local-store';
import * as supabaseStore from './supabase-store';
import {
  AUTO_VERIFY_PHOTO_VOTES,
  AUTO_VERIFY_TEXT_VOTES,
  MAX_COMMENTS_PER_HOUR,
  MAX_REPORTS_PER_HOUR,
  RepositoryError,
  detectSensitiveOrSpamReason,
} from './shared';
import type {
  FeedQueryParams,
  SearchOptions,
  SearchScope,
  UpdateReportContentInput,
} from './types';

export {
  AUTO_VERIFY_PHOTO_VOTES,
  AUTO_VERIFY_TEXT_VOTES,
  MAX_COMMENTS_PER_HOUR,
  MAX_REPORTS_PER_HOUR,
  RepositoryError,
  detectSensitiveOrSpamReason,
};

function shouldUseSupabaseBackend(): boolean {
  // Dedicated file override (`KFJ_LOCAL_STORE_PATH`) keeps unit tests strictly isolated on disk
  if (process.env.KFJ_LOCAL_STORE_PATH?.trim()) {
    return false;
  }
  return hasSupabaseServerWriteAccess();
}

function backend() {
  return shouldUseSupabaseBackend() ? supabaseStore : localStore;
}

export function queryFeedReports(params: FeedQueryParams = {}) {
  return backend().queryFeedReports(params);
}

export function findDuplicateCandidates(params: {
  regionSlug: string;
  categorySlug: string;
  title?: string;
}) {
  return backend().findDuplicateCandidates(params);
}

export function getReportDetail(
  id: string,
  viewerUserId?: string | null,
  includeHiddenForMod = false,
) {
  return backend().getReportDetail(id, viewerUserId, includeHiddenForMod);
}

export function createReport(input: Parameters<typeof localStore.createReport>[0]) {
  return backend().createReport(input);
}

export function updateReportContent(input: UpdateReportContentInput) {
  return backend().updateReportContent(input);
}

export function toggleVote(
  reportId: string,
  userId: string,
  direction: 1 | -1 = 1,
  actor?: { username?: string; displayName?: string },
) {
  return backend().toggleVote(reportId, userId, direction, actor);
}

export function runAutoVerificationSweep(actor: ActiveSession) {
  return backend().runAutoVerificationSweep(actor);
}

export function addComment(input: Parameters<typeof localStore.addComment>[0]) {
  return backend().addComment(input);
}

export function updateReportStatus(input: Parameters<typeof localStore.updateReportStatus>[0]) {
  return backend().updateReportStatus(input);
}

export function hideComment(input: Parameters<typeof localStore.hideComment>[0]) {
  return backend().hideComment(input);
}

export function createContentFlag(input: Parameters<typeof localStore.createContentFlag>[0]) {
  return backend().createContentFlag(input);
}

export function listModerationData(actor: ActiveSession) {
  return backend().listModerationData(actor);
}

export function reviewContentFlag(input: Parameters<typeof localStore.reviewContentFlag>[0]) {
  return backend().reviewContentFlag(input);
}

export function getRegionRating(
  regionSlug: string,
  viewerUserId?: string | null,
  includeSeed = true,
) {
  return backend().getRegionRating(regionSlug, viewerUserId, includeSeed);
}

export function submitRegionRating(
  regionSlug: string,
  userId: string,
  score: number,
  note?: string | null,
) {
  return backend().submitRegionRating(regionSlug, userId, score, note);
}

export function searchPlatform(
  query: string,
  regionSlug?: string | null,
  scope: SearchScope = 'all',
  limitOrOptions: number | SearchOptions = 6,
) {
  return backend().searchPlatform(query, regionSlug, scope, limitOrOptions);
}

export function registerUpload(input: Parameters<typeof localStore.registerUpload>[0]) {
  return backend().registerUpload(input);
}

export function cleanupExpiredUploads() {
  return backend().cleanupExpiredUploads();
}

/**
 * Claims a registered avatar/banner upload for the owner's profile so GC
 * keeps it; other people's or unknown media URLs are rejected. Preset /
 * shipped-example values need no claim and resolve { claimed: false }.
 */
export function claimProfileUpload(
  ownerId: string,
  mediaUrl: string,
  purpose: 'avatar' | 'banner',
) {
  return backend().claimProfileUpload(ownerId, mediaUrl, purpose);
}

export function getMediaVisibility(
  mediaPath: string,
  viewer: { userId: string; isModerator: boolean } | null,
) {
  return backend().getMediaVisibility(mediaPath, viewer);
}

export function getStatistics(options?: { includeSeed?: boolean } | boolean) {
  return backend().getStatistics(options);
}

/**
 * Shared per-request statistics getter for Server Components. React
 * cache() dedupes layout + page calls with the same includeSeed flag
 * within one request render, so /statistik, /peta, /daerah/[slug] and
 * the root layout share a single real-only query instead of repeating it.
 * Data behaviour is identical to getStatistics({ includeSeed }).
 */
export const getStatisticsCached = cache(async (includeSeed = false) =>
  backend().getStatistics({ includeSeed }),
);

export function getPublicUserProfile(username: string, viewerUserId?: string | null) {
  return backend().getPublicUserProfile(username, viewerUserId);
}

export function listUserNotifications(userId: string, limit = 25) {
  return backend().listUserNotifications(userId, limit);
}

export function markUserNotificationsRead(userId: string, notificationId?: string | null) {
  return backend().markUserNotificationsRead(userId, notificationId);
}

export function getFollowedRegions(userId: string) {
  return backend().getFollowedRegions(userId);
}

export function setFollowedRegions(userId: string, regionSlugs: string[]) {
  return backend().setFollowedRegions(userId, regionSlugs);
}
