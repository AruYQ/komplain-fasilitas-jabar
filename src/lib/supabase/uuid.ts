import { createHash } from 'node:crypto';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string | null | undefined): boolean {
  return Boolean(value && UUID_RE.test(value.trim()));
}

/**
 * Deterministically converts any legacy/demo string identifier (e.g. "dummy-warga-1",
 * "seed-bandung-jalan-1", "seed-voter-12") into a stable UUIDv4-formatted UUID.
 * Existing valid UUIDs pass through lowercased unchanged.
 */
export function toDeterministicUuid(namespace: string, rawId: string): string {
  const trimmed = rawId.trim();
  if (isUuid(trimmed)) {
    return trimmed.toLowerCase();
  }
  const hex = createHash('sha256').update(`${namespace}:${trimmed}`).digest('hex');
  const part1 = hex.slice(0, 8);
  const part2 = hex.slice(8, 12);
  const part3 = `4${hex.slice(13, 16)}`;
  const variantNibble = ['8', '9', 'a', 'b'][parseInt(hex.charAt(16), 16) % 4] ?? '8';
  const part4 = `${variantNibble}${hex.slice(17, 20)}`;
  const part5 = hex.slice(20, 32);
  return `${part1}-${part2}-${part3}-${part4}-${part5}`;
}

export function toSupabaseUserUuid(rawUserId: string): string {
  return toDeterministicUuid('kfj:user', rawUserId);
}

export function toSupabaseReportUuid(rawReportId: string): string {
  return toDeterministicUuid('kfj:report', rawReportId);
}
