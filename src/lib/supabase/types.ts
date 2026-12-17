import type { RegionType, ReportStatus } from '@/lib/constants';

export type UserRole = 'user' | 'moderator' | 'admin';
export type PhotoKind = 'awal' | 'susulan' | 'bukti_selesai';
export type ContentReportTarget = 'report' | 'comment';
export type ContentReportState = 'open' | 'reviewed' | 'dismissed';

export interface ProfileRow {
  id: string;
  username: string;
  display_name: string;
  role: UserRole;
  created_at: string;
}

export interface RegionRow {
  id: number;
  slug: string;
  name: string;
  display_name: string;
  type: RegionType;
  tile_x: number;
  tile_y: number;
}

export interface CategoryRow {
  id: number;
  slug: string;
  name: string;
  icon: string;
  examples: string;
  sort_order: number;
}

export interface ReportRow {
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
}

export interface ReportPhotoRow {
  id: string;
  report_id: string;
  uploader_id: string | null;
  storage_path: string;
  thumb_path: string | null;
  kind: PhotoKind;
  created_at: string;
}

export interface VoteRow {
  report_id: string;
  user_id: string;
  created_at: string;
}

export interface CommentRow {
  id: string;
  report_id: string;
  author_id: string;
  body: string;
  is_hidden: boolean;
  hidden_reason: string | null;
  hidden_by: string | null;
  hidden_at: string | null;
  created_at: string;
}

export interface StatusHistoryRow {
  id: string;
  report_id: string;
  from_status: ReportStatus | null;
  to_status: ReportStatus;
  actor_id: string | null;
  note: string | null;
  created_at: string;
}

export interface ContentReportRow {
  id: string;
  reporter_id: string;
  target_type: ContentReportTarget;
  target_id: string;
  reason: string;
  state: ContentReportState;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
}
