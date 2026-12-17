// ASCII controls, C1 controls, bidi overrides/isolates, zero-width and
// other invisible format characters. U+200D (ZWJ) is kept only between
// pictographic code points so legitimate emoji sequences survive.
const CONTROL_CHARS_RE =
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u00AD\u061C\u180E\u200B\u200C\u200E\u200F\u202A-\u202E\u2060-\u2064\u2066-\u206F\uFEFF]/g;

const graphemeSegmenter =
  typeof Intl !== 'undefined' && 'Segmenter' in Intl
    ? new Intl.Segmenter('id', { granularity: 'grapheme' })
    : null;

/** Counts user-perceived characters (grapheme clusters), not UTF-16 units. */
export function graphemeLength(value: string): number {
  if (!graphemeSegmenter) return Array.from(value).length;
  let count = 0;
  for (const segment of graphemeSegmenter.segment(value)) {
    void segment;
    count += 1;
  }
  return count;
}

export function sliceGraphemes(value: string, maxGraphemes: number): string {
  if (maxGraphemes <= 0) return '';
  if (!graphemeSegmenter) return Array.from(value).slice(0, maxGraphemes).join('');
  let out = '';
  let count = 0;
  for (const { segment } of graphemeSegmenter.segment(value)) {
    if (count >= maxGraphemes) break;
    out += segment;
    count += 1;
  }
  return out;
}

function stripUnsafeFormatChars(value: string): string {
  const withoutControls = value.replace(CONTROL_CHARS_RE, '');
  // Keep ZWJ only inside emoji sequences; drop it elsewhere (invisible text).
  return withoutControls.replace(/\u200D/g, (match, offset: number, whole: string) => {
    const before = whole.slice(Math.max(0, offset - 2), offset);
    const after = whole.slice(offset + 1, offset + 3);
    const pictographic = /\p{Extended_Pictographic}/u;
    return pictographic.test(before) && pictographic.test(after) ? match : '';
  });
}

/**
 * Removes ASCII control characters (including NUL bytes) and trims user text
 * while keeping normal newlines/tabs intact.
 */
export function sanitizePlainText(value: string, maxLength?: number): string {
  const cleaned = stripUnsafeFormatChars(value.normalize('NFC')).trim();
  if (typeof maxLength === 'number' && maxLength > 0 && graphemeLength(cleaned) > maxLength) {
    return sliceGraphemes(cleaned, maxLength).trimEnd();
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

/**
 * Sanitizes usernames/display names: same invisible/bidi stripping, plus
 * whitespace collapsing. Callers validate length explicitly (no silent cut
 * when they pass no maxLength).
 */
export function sanitizeIdentityText(value: string, maxLength?: number): string {
  const collapsed = sanitizePlainText(value).replace(/\s+/g, ' ').trim();
  if (typeof maxLength === 'number' && maxLength > 0 && graphemeLength(collapsed) > maxLength) {
    return sliceGraphemes(collapsed, maxLength).trimEnd();
  }
  return collapsed;
}
