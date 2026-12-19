import { getDictionary, type ApiErrorCode, type Locale } from './i18n';

/**
 * Client-side mapping from API error payloads to localized user messages.
 *
 * The API returns `{ error, code }`: `error` is the server's Indonesian
 * message (kept for backward compatibility) and `code` is a stable
 * machine-readable identifier. Resolution order:
 *
 * 1. Indonesian locale + a usable server message → the server message.
 *    It is already Indonesian and often more specific than the code's
 *    dictionary entry (e.g. which field failed validation, an email
 *    domain typo suggestion, why a vote/comment was rejected).
 * 2. A known `code` → the dictionary message for the active locale.
 * 3. The caller-provided `fallback` (already localized by the caller).
 * 4. The generic `request_failed` dictionary message.
 *
 * Unknown codes (upstream provider codes, future codes this build does
 * not know) never leak to the user: they fall through to 3/4, except in
 * Indonesian where rule 1 keeps the server's own message.
 */
export interface ApiErrorPayload {
  error?: unknown;
  code?: unknown;
  details?: unknown;
}

function fillTemplate(message: string, details: unknown): string {
  if (!details || typeof details !== 'object') return message;
  return message.replace(/\{(\w+)\}/g, (match, key: string) => {
    const value = (details as Record<string, unknown>)[key];
    return typeof value === 'number' && Number.isFinite(value) ? String(value) : match;
  });
}

const MAX_SERVER_MESSAGE_LENGTH = 300;

function usableServerMessage(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const message = value.trim();
  if (!message || message.length > MAX_SERVER_MESSAGE_LENGTH) return null;
  return message;
}

function knownCode(value: unknown, locale: Locale): ApiErrorCode | null {
  if (typeof value !== 'string') return null;
  const codes = getDictionary(locale).errors.codes;
  return Object.prototype.hasOwnProperty.call(codes, value) ? (value as ApiErrorCode) : null;
}

export function resolveApiErrorMessage(
  payload: ApiErrorPayload | null | undefined,
  locale: Locale,
  fallback?: string,
): string {
  const serverMessage = usableServerMessage(payload?.error);
  if (locale === 'id' && serverMessage) return serverMessage;

  const code = knownCode(payload?.code, locale);
  if (code) return fillTemplate(getDictionary(locale).errors.codes[code], payload?.details);

  if (fallback && fallback.trim()) return fallback;
  return getDictionary(locale).errors.codes.request_failed;
}

/** Convenience for `fetch` call sites: parse the body, then resolve. */
export async function resolveApiErrorFromResponse(
  response: Response,
  locale: Locale,
  fallback?: string,
): Promise<string> {
  const payload = (await response.json().catch(() => null)) as ApiErrorPayload | null;
  return resolveApiErrorMessage(payload, locale, fallback);
}
