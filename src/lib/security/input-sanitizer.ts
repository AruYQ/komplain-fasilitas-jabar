const CONTROL_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

/**
 * Removes ASCII control characters (including NUL bytes) and trims user text
 * while keeping normal newlines/tabs intact.
 */
export function sanitizePlainText(value: string, maxLength?: number): string {
  const cleaned = value.replace(CONTROL_CHARS_RE, '').trim();
  if (typeof maxLength === 'number' && maxLength > 0 && cleaned.length > maxLength) {
    return cleaned.slice(0, maxLength);
  }
  return cleaned;
}

const LOCAL_MEDIA_PATH_RE =
  /^\/api\/media\/[a-zA-Z0-9_-]{1,64}\/[a-zA-Z0-9-]{3,64}(?:_thumb)?\.webp$/;
const EXAMPLE_MEDIA_PATH_RE = /^\/examples\/[a-z0-9-]{3,80}(?:-thumb)?\.webp$/;
const SUPABASE_MEDIA_URL_RE =
  /^https:\/\/[a-z0-9-]+\.supabase\.co\/storage\/v1\/object\/public\/report-photos\/[a-zA-Z0-9_./-]+\.webp$/i;
const BLUR_DATA_URL_RE = /^data:image\/webp;base64,[A-Za-z0-9+/=]{1,2000}$/;

/**
 * Strictly allowlists sanitized image paths/URLs produced by our EXIF pipeline or shipped examples.
 * Blocks `javascript:`, `data:` HTML/SVG payloads, relative path traversal, and arbitrary external SSRF/trackers.
 */
export function isAllowedReportMediaUrl(value: string): boolean {
  if (!value || value.length > 512) return false;
  if (value.includes('..') || value.includes('\\')) return false;
  return (
    LOCAL_MEDIA_PATH_RE.test(value) ||
    EXAMPLE_MEDIA_PATH_RE.test(value) ||
    SUPABASE_MEDIA_URL_RE.test(value)
  );
}

const BANNER_PRESETS = new Set([
  'preset:default',
  'preset:teal',
  'preset:terracotta',
  'preset:slate',
  'preset:forest',
  'preset:indigo',
]);

export function isAllowedBannerValue(value: string): boolean {
  if (!value || value.length > 512) return false;
  return BANNER_PRESETS.has(value) || isAllowedReportMediaUrl(value);
}

export function sanitizeBlurDataUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!BLUR_DATA_URL_RE.test(trimmed)) return undefined;
  return trimmed;
}

export function assertSafeMediaSegment(segment: string, isFileName: boolean): boolean {
  if (!segment || segment.includes('..') || segment.includes('/') || segment.includes('\\')) {
    return false;
  }
  if (isFileName) {
    return /^[a-zA-Z0-9-]{3,64}(?:_thumb)?\.webp$/.test(segment);
  }
  return /^[a-zA-Z0-9_-]{1,64}$/.test(segment);
}
