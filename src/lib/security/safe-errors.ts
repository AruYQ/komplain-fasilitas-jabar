import { NextResponse } from 'next/server';

/**
 * Safe API error responses.
 *
 * Clients only ever see a generic Indonesian message (plus a stable code).
 * Raw upstream errors (Supabase/Postgres messages, stack traces, connection
 * details) are never forwarded: they leak schema and infrastructure detail.
 * Server logs get structured JSON with the route, status, and error
 * name/code only — never the raw message, which may embed emails or other
 * PII supplied by the caller.
 */

const LEAK_PATTERNS: readonly RegExp[] = [
  /[^\s@]+@[^\s@]+\.[^\s@]+/, // email address
  /supabase|postgres|pgrst|sqlstate|service[_-]?role|bridge[_-]?secret/i,
  /duplicate key|violates|relation\s+"|column\s+"|constraint/i,
  /node_modules|\.tsx?:\d+|at\s+\w+\s+\(/, // stack traces / file paths
  /(?:token|secret|password|api[_-]?key)\s*[:=]/i,
  /https?:\/\/[^\s]*[?&](?:token|key|secret)=/i,
];

export function isSafeClientMessage(message: string): boolean {
  if (!message || message.length > 300) return false;
  return !LEAK_PATTERNS.some((pattern) => pattern.test(message));
}

interface ErrorShape {
  name?: unknown;
  message?: unknown;
  statusCode?: unknown;
  code?: unknown;
  details?: unknown;
}

function errorDetails(error: unknown): Record<string, number> | undefined {
  const details = (error as ErrorShape | null)?.details;
  if (!details || typeof details !== 'object') return undefined;
  const entries = Object.entries(details as Record<string, unknown>).filter(
    ([key, value]) =>
      /^[a-zA-Z][a-zA-Z0-9_]{0,31}$/.test(key) &&
      typeof value === 'number' &&
      Number.isFinite(value),
  ) as Array<[string, number]>;
  return entries.length ? Object.fromEntries(entries) : undefined;
}

function errorName(error: unknown): string {
  if (error instanceof Error) return error.name;
  const name = (error as ErrorShape | null)?.name;
  return typeof name === 'string' && /^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(name) ? name : 'Error';
}

function errorCode(error: unknown): string | undefined {
  const code = (error as ErrorShape | null)?.code;
  // Postgres SQLSTATEs and provider codes are safe; free-form text is not.
  return typeof code === 'string' && /^[A-Za-z0-9_]{1,64}$/.test(code) ? code : undefined;
}

function errorStatus(error: unknown): number | undefined {
  const status = (error as ErrorShape | null)?.statusCode;
  return typeof status === 'number' && Number.isInteger(status) && status >= 400 && status <= 599
    ? status
    : undefined;
}

/** Structured, PII-free server log line for an API failure. */
export function logSafeError(route: string, error: unknown, status: number): void {
  const entry: Record<string, unknown> = {
    level: status >= 500 ? 'error' : 'warn',
    event: 'api_error',
    route,
    status,
    errorName: errorName(error),
  };
  const code = errorCode(error);
  if (code) entry.errorCode = code;
  console.error(JSON.stringify(entry));
}

export interface SafeErrorOptions {
  route: string;
  /** Generic message for 5xx / unsafe messages. */
  fallbackMessage?: string;
  /** Force a status instead of the error's own statusCode. */
  status?: number;
  /** Stable machine-readable code for the client. */
  code?: string;
}

/**
 * Builds a client-safe error response from any thrown value.
 *
 * Domain errors (AuthStoreError, RepositoryError, PayloadValidationError)
 * keep their status and message only for 4xx with a leak-free message;
 * everything else collapses to the generic fallback.
 */
export function safeErrorResponse(error: unknown, options: SafeErrorOptions): NextResponse {
  const ownStatus = errorStatus(error);
  const status = options.status ?? ownStatus ?? 500;
  const fallback = options.fallbackMessage ?? 'Terjadi kesalahan. Coba lagi sebentar lagi.';

  let message = fallback;
  if (status < 500 && error instanceof Error && isSafeClientMessage(error.message)) {
    message = error.message;
  }

  if (status >= 500 || message !== (error instanceof Error ? error.message : undefined)) {
    logSafeError(options.route, error, status);
  }

  const details = errorDetails(error);
  return NextResponse.json(
    {
      error: message,
      code: options.code ?? errorCode(error) ?? 'request_failed',
      ...(details ? { details } : {}),
    },
    { status, headers: { 'Cache-Control': 'no-store' } },
  );
}

/** Generic error response without a thrown error (e.g. mapped upstream auth failures). */
export function genericErrorResponse(
  message: string,
  status: number,
  code = 'request_failed',
): NextResponse {
  return NextResponse.json(
    { error: message, code },
    { status, headers: { 'Cache-Control': 'no-store' } },
  );
}
