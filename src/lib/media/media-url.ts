/**
 * Legacy report-photo URLs.
 *
 * Older rows in `report_photos.storage_path` / `thumb_path` (and some
 * profile `avatar_url` / `banner_url` values) store the full Supabase
 * Storage public URL, e.g.
 * `https://<ref>.supabase.co/storage/v1/object/public/report-photos/<user>/<file>.webp`.
 * The `report-photos` bucket is private now, so those URLs return 400 and
 * must never reach the browser. Every read surface normalizes them to the
 * app's own media route (`/api/media/<user>/<file>.webp`), which performs
 * the visibility check before serving bytes. Stored data is left untouched.
 */

// Exactly two safe path segments (<user>/<file>.webp), matching what the
// upload route writes and what /api/media/[...path] accepts.
const LEGACY_PUBLIC_STORAGE_RE =
  /^https:\/\/[a-z0-9-]+\.supabase\.co\/storage\/v1\/object\/(?:public|sign)\/report-photos\/([A-Za-z0-9][A-Za-z0-9_-]*)\/([A-Za-z0-9][A-Za-z0-9_-]*\.webp)(?:\?.*)?$/i;

const MEDIA_PATH_RE =
  /^\/api\/media\/([A-Za-z0-9][A-Za-z0-9_-]*)\/([A-Za-z0-9][A-Za-z0-9_-]*\.webp)$/;

/**
 * Rewrites a legacy public storage URL to its `/api/media/...` path.
 * Any other value (already-normalized paths, presets, shipped examples,
 * external avatar URLs) is returned unchanged.
 */
export function normalizeMediaUrl(value: string): string {
  const match = LEGACY_PUBLIC_STORAGE_RE.exec(value.trim());
  if (!match) return value;
  return `/api/media/${match[1]}/${match[2]}`;
}

/** Nullable variant for avatar/banner/photo fields read from the DB. */
export function normalizeMediaUrlOrNull(value: string | null | undefined): string | null {
  if (value == null) return null;
  return normalizeMediaUrl(value);
}

/**
 * True when a stored value (legacy public URL or `/api/media/...` path)
 * refers to the given normalized media path. Used by visibility checks so
 * legacy rows are found while hidden media stays hidden.
 */
export function mediaValueMatchesPath(
  stored: string | null | undefined,
  mediaPath: string,
): boolean {
  if (!stored) return false;
  return normalizeMediaUrl(stored) === mediaPath;
}

/**
 * Storage-object suffixes a legacy row for `mediaPath` may end with.
 * Visibility queries match on these suffixes (host-agnostic) and then
 * verify with {@link mediaValueMatchesPath}, so a lookalike row from a
 * different bucket/path can never pass.
 */
export function legacyStorageSuffixes(mediaPath: string): string[] {
  const match = MEDIA_PATH_RE.exec(mediaPath);
  if (!match) return [];
  const objectPath = `report-photos/${match[1]}/${match[2]}`;
  return [`/storage/v1/object/public/${objectPath}`, `/storage/v1/object/sign/${objectPath}`];
}
