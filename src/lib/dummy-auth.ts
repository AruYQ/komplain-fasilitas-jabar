'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { normalizeMediaUrl } from './media/media-url';
import { DUMMY_PERSONAS, type DummyRole, type DummyUser } from './dummy-personas';
import { DUMMY_AUTH_COOKIE_NAME, findDummyPersonaById } from './dummy-personas-utils';

export { DUMMY_PERSONAS, type DummyRole, type DummyUser };

export type AuthProviderKind = 'website' | 'google' | 'dummy';

export interface ClientAuthUser extends DummyUser {
  provider?: AuthProviderKind;
  email?: string;
  avatarUrl?: string | null;
  bannerUrl?: string | null;
}

const STORAGE_KEY = DUMMY_AUTH_COOKIE_NAME;
const SESSION_PROFILE_KEY = 'kfj-session-profile-v1';
const SESSION_TOMBSTONE_KEY = 'kfj-session-tombstone-v1';
export const AUTH_CHANGE_EVENT = 'kfj-dummy-auth-change';
export const SESSION_EXPIRED_EVENT = 'kfj-session-expired';
const AUTH_BROADCAST_CHANNEL = 'kfj-auth';
const REVALIDATE_MIN_INTERVAL_MS = 3_000;

/* ------------------------------------------------------------------ */
/* Pure helpers (unit-tested in session-preferences.test.ts)           */
/* ------------------------------------------------------------------ */

/** Scope segment for per-account browser storage. Guests get their own. */
export function accountScopeKey(userId: string | null | undefined): string {
  const id = typeof userId === 'string' ? userId.trim() : '';
  return id ? `user:${encodeURIComponent(id)}` : 'guest';
}

export function scopedStorageKey(baseKey: string, userId: string | null | undefined): string {
  return `${baseKey}::${accountScopeKey(userId)}`;
}

export interface SequenceGuard {
  next: () => number;
  isCurrent: (token: number) => boolean;
  invalidate: () => number;
  current: () => number;
}

/** Last-writer-wins token: only the most recent operation may apply. */
export function createSequenceGuard(): SequenceGuard {
  let seq = 0;
  return {
    next: () => {
      seq += 1;
      return seq;
    },
    isCurrent: (token) => token === seq,
    invalidate: () => {
      seq += 1;
      return seq;
    },
    current: () => seq,
  };
}

/**
 * Whether an async response that was started for one account/sequence may
 * still be applied. A slow response for the previous account must never
 * revive its badge/state after logout or an account switch.
 */
export function shouldApplyOwnedResponse(input: {
  startedOwnerId: string | null | undefined;
  currentOwnerId: string | null | undefined;
  startedSeq: number;
  currentSeq: number;
}): boolean {
  return (
    input.startedSeq === input.currentSeq &&
    (input.startedOwnerId ?? null) === (input.currentOwnerId ?? null)
  );
}

export type SessionRevalidationDecision = 'apply-server' | 'clear-stale' | 'discard' | 'keep';

/**
 * Decide what a /api/auth/me response may do to the cached client session.
 * If the local owner changed (new login / persona switch / logout) while the
 * request was in flight, the response is discarded so it cannot overwrite
 * the newer login.
 */
export function resolveSessionRevalidation(input: {
  startedOwnerKey: string;
  currentOwnerKey: string;
  serverUser: ClientAuthUser | null;
  hadSessionProfile: boolean;
  tombstonedUserId?: string | null;
}): SessionRevalidationDecision {
  if (input.startedOwnerKey !== input.currentOwnerKey) return 'discard';
  if (input.serverUser && input.serverUser.provider !== 'dummy') {
    if (input.tombstonedUserId && input.serverUser.id === input.tombstonedUserId) {
      // A previous logout failed server-side; do not resurrect that session.
      return 'discard';
    }
    return 'apply-server';
  }
  if (input.hadSessionProfile) return 'clear-stale';
  return 'keep';
}

export function shouldRevalidateSession(
  lastRevalidatedAt: number,
  now: number,
  force = false,
): boolean {
  if (force || lastRevalidatedAt <= 0) return true;
  return now - lastRevalidatedAt >= REVALIDATE_MIN_INTERVAL_MS;
}

/* ------------------------------------------------------------------ */
/* Client session cache                                                */
/* ------------------------------------------------------------------ */

let cachedSnapshotKey: string | null | undefined;
let cachedSnapshotUser: ClientAuthUser | null = null;
const mutationGuard = createSequenceGuard();
let revalidateInFlight: { ownerKey: string; promise: Promise<void> } | null = null;
let lastRevalidatedAt = 0;
let sessionCheckDone = false;
let broadcastChannel: BroadcastChannel | null | undefined;

function isValidRole(value: unknown): value is DummyRole {
  return value === 'user' || value === 'moderator' || value === 'admin';
}

function isValidProvider(value: unknown): value is AuthProviderKind {
  return value === 'website' || value === 'google' || value === 'dummy';
}

function sanitizeClientUser(input: unknown): ClientAuthUser | null {
  if (!input || typeof input !== 'object') return null;
  const record = input as Record<string, unknown>;
  const id = typeof record.id === 'string' ? record.id.trim() : '';
  const username = typeof record.username === 'string' ? record.username.trim() : '';
  const displayName = typeof record.displayName === 'string' ? record.displayName.trim() : '';
  const initials = typeof record.initials === 'string' ? record.initials.trim() : '';
  const regionHint = typeof record.regionHint === 'string' ? record.regionHint.trim() : '';

  if (!id || !username || !displayName) return null;

  const role: DummyRole = isValidRole(record.role) ? record.role : 'user';
  const rawProvider = record.provider;
  const provider: AuthProviderKind | undefined = isValidProvider(rawProvider)
    ? rawProvider
    : rawProvider === 'supabase'
      ? 'google'
      : undefined;
  const email =
    typeof record.email === 'string' && record.email.trim() ? record.email.trim() : undefined;
  const avatarUrl =
    typeof record.avatarUrl === 'string' && record.avatarUrl.trim()
      ? normalizeMediaUrl(record.avatarUrl.trim())
      : null;
  const bannerUrl =
    typeof record.bannerUrl === 'string' && record.bannerUrl.trim()
      ? normalizeMediaUrl(record.bannerUrl.trim())
      : null;

  return {
    id,
    username,
    displayName,
    initials: initials || displayName.slice(0, 2).toUpperCase(),
    role,
    regionHint: regionHint || 'Jawa Barat',
    ...(provider ? { provider } : {}),
    ...(email ? { email } : {}),
    ...(avatarUrl ? { avatarUrl } : {}),
    ...(bannerUrl ? { bannerUrl } : {}),
  };
}

function readRaw(key: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function readRawSessionProfile(): string | null {
  return readRaw(SESSION_PROFILE_KEY);
}

function readRawDummyId(): string | null {
  return readRaw(STORAGE_KEY);
}

function currentOwnerKey(): string {
  return `${readRawSessionProfile() ?? ''}||${readRawDummyId() ?? ''}`;
}

function getClientAuthSnapshot(): ClientAuthUser | null {
  if (typeof window === 'undefined') return null;
  const sessionRaw = readRawSessionProfile();
  const dummyId = readRawDummyId();
  const snapshotKey = `${sessionRaw ?? ''}||${dummyId ?? ''}`;

  if (snapshotKey === cachedSnapshotKey) {
    return cachedSnapshotUser;
  }

  let resolved: ClientAuthUser | null = null;
  if (sessionRaw) {
    try {
      resolved = sanitizeClientUser(JSON.parse(sessionRaw));
    } catch {
      resolved = null;
    }
  }

  if (!resolved && dummyId) {
    const persona = findDummyPersonaById(dummyId);
    if (persona) {
      resolved = { ...persona, provider: 'dummy' };
    }
  }

  cachedSnapshotKey = snapshotKey;
  cachedSnapshotUser = resolved;
  return cachedSnapshotUser;
}

function getServerAuthSnapshot(): ClientAuthUser | null {
  return null;
}

/** Current signed-in user id (or null for guest), read synchronously. */
export function getCurrentAuthUserId(): string | null {
  return getClientAuthSnapshot()?.id ?? null;
}

function getBroadcastChannel(): BroadcastChannel | null {
  if (broadcastChannel !== undefined) return broadcastChannel;
  try {
    broadcastChannel =
      typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(AUTH_BROADCAST_CHANNEL) : null;
  } catch {
    broadcastChannel = null;
  }
  return broadcastChannel;
}

function emitAuthChange(broadcast = true): void {
  cachedSnapshotKey = undefined;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(AUTH_CHANGE_EVENT));
    if (broadcast) {
      try {
        getBroadcastChannel()?.postMessage({ type: 'auth-change' });
      } catch {
        // BroadcastChannel is best-effort; storage events still cover tabs.
      }
    }
  }
}

function clearDummyCookie(): void {
  document.cookie = `${DUMMY_AUTH_COOKIE_NAME}=; Path=/; Max-Age=0; SameSite=Lax`;
}

export function setAuthenticatedClientUser(user: ClientAuthUser | DummyUser | null): void {
  if (typeof window === 'undefined') return;
  mutationGuard.invalidate();
  const sanitized = sanitizeClientUser(user);

  try {
    if (sanitized) {
      localStorage.setItem(SESSION_PROFILE_KEY, JSON.stringify(sanitized));
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(SESSION_TOMBSTONE_KEY);
      clearDummyCookie();
    } else {
      localStorage.removeItem(SESSION_PROFILE_KEY);
    }
  } catch {
    // Ignore storage or cookie restriction
  }

  emitAuthChange();
}

async function postLogout(): Promise<boolean> {
  try {
    const res = await fetch('/api/auth/logout', { method: 'POST', keepalive: true });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Switch demo persona (or clear it with null). Rapid switches are
 * last-writer-wins: a superseded call resolves false and applies nothing.
 * If signing out of a real session fails, the previous session is left
 * fully intact instead of a mixed persona/real state. Resolves true only
 * when this call actually applied, so callers toast after success.
 */
export async function setDummyUser(userId: string | null): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const token = mutationGuard.next();
  const hadSessionProfile = Boolean(readRawSessionProfile());

  // Finish signing out of the real (Google/website) session BEFORE the demo
  // persona becomes active. Otherwise an immediate join/vote/notification
  // fetch races the logout and is attributed to the previous account,
  // because the server prefers a real session over the demo cookie.
  if (userId === null || hadSessionProfile) {
    const loggedOut = await postLogout();
    if (!mutationGuard.isCurrent(token)) return false;
    if (!loggedOut && hadSessionProfile) {
      // Keep the real session untouched; caller surfaces the failure.
      return false;
    }
  }
  if (!mutationGuard.isCurrent(token)) return false;

  try {
    localStorage.removeItem(SESSION_PROFILE_KEY);
    localStorage.removeItem(SESSION_TOMBSTONE_KEY);
    if (userId) {
      localStorage.setItem(STORAGE_KEY, userId);
      document.cookie = `${DUMMY_AUTH_COOKIE_NAME}=${encodeURIComponent(userId)}; Path=/; Max-Age=2592000; SameSite=Lax`;
    } else {
      localStorage.removeItem(STORAGE_KEY);
      clearDummyCookie();
    }
  } catch {
    // Ignore storage or cookie restriction
  }

  emitAuthChange();
  return true;
}

/**
 * Sign out everywhere. Local state is cleared even if the server call
 * fails, but a tombstone prevents a later /api/auth/me revalidation from
 * resurrecting that same server session. Resolves false on server failure
 * so callers do not toast success. A superseded call (new login/persona
 * chosen meanwhile) applies nothing.
 */
export async function signOutEverywhere(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const token = mutationGuard.next();
  const previousUserId = getCurrentAuthUserId();
  const hadSessionProfile = Boolean(readRawSessionProfile());

  const loggedOut = await postLogout();
  if (!mutationGuard.isCurrent(token)) return false;

  try {
    localStorage.removeItem(SESSION_PROFILE_KEY);
    localStorage.removeItem(STORAGE_KEY);
    if (!loggedOut && hadSessionProfile && previousUserId) {
      localStorage.setItem(SESSION_TOMBSTONE_KEY, previousUserId);
    } else {
      localStorage.removeItem(SESSION_TOMBSTONE_KEY);
    }
    clearDummyCookie();
  } catch {
    // Ignore storage or cookie restriction
  }

  emitAuthChange();
  return loggedOut || !hadSessionProfile;
}

/**
 * Revalidate the cached session against /api/auth/me. Runs on mount, on
 * window focus, and when the tab becomes visible again, so expiry or a
 * logout in another tab is detected instead of trusting the cache forever.
 */
export function revalidateSessionFromServer(force = false): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  const ownerKey = currentOwnerKey();
  if (revalidateInFlight && revalidateInFlight.ownerKey === ownerKey) {
    return revalidateInFlight.promise;
  }
  if (!shouldRevalidateSession(lastRevalidatedAt, Date.now(), force)) {
    return Promise.resolve();
  }

  const startedOwnerKey = ownerKey;
  const hadSessionProfile = Boolean(readRawSessionProfile());

  const promise: Promise<void> = (async () => {
    try {
      const response = await fetch('/api/auth/me', {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
      });
      lastRevalidatedAt = Date.now();

      if (!response.ok) {
        if (response.status === 401 && hadSessionProfile && currentOwnerKey() === startedOwnerKey) {
          clearStaleSessionProfile();
        }
        return;
      }

      const data = (await response.json()) as { user?: unknown };
      const serverUser = sanitizeClientUser(data.user);
      const decision = resolveSessionRevalidation({
        startedOwnerKey,
        currentOwnerKey: currentOwnerKey(),
        serverUser,
        hadSessionProfile,
        tombstonedUserId: readRaw(SESSION_TOMBSTONE_KEY),
      });

      if (decision === 'apply-server' && serverUser) {
        const nextSerialized = JSON.stringify(serverUser);
        if (readRawSessionProfile() !== nextSerialized) {
          setAuthenticatedClientUser(serverUser);
        }
      } else if (decision === 'clear-stale') {
        clearStaleSessionProfile();
      } else if (decision === 'discard' && serverUser && readRaw(SESSION_TOMBSTONE_KEY)) {
        // Retry the failed logout quietly so the server session really ends.
        void postLogout().then((ok) => {
          if (ok) {
            try {
              localStorage.removeItem(SESSION_TOMBSTONE_KEY);
            } catch {
              // ignore
            }
          }
        });
      }
    } catch {
      // Non-blocking background sync; ignore transient errors
    } finally {
      sessionCheckDone = true;
      if (revalidateInFlight?.ownerKey === startedOwnerKey) revalidateInFlight = null;
      emitAuthChange(false);
    }
  })();

  revalidateInFlight = { ownerKey: startedOwnerKey, promise };
  return promise;
}

function clearStaleSessionProfile(): void {
  try {
    localStorage.removeItem(SESSION_PROFILE_KEY);
  } catch {
    // ignore
  }
  emitAuthChange();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
  }
}

function subscribeAuth(onStoreChange: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handleStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY || event.key === SESSION_PROFILE_KEY || event.key === null) {
      cachedSnapshotKey = undefined;
      onStoreChange();
      // Another tab signed in/out: confirm against the server too.
      void revalidateSessionFromServer(true);
    }
  };
  const channel = getBroadcastChannel();
  const handleBroadcast = () => {
    cachedSnapshotKey = undefined;
    onStoreChange();
    void revalidateSessionFromServer(true);
  };
  window.addEventListener(AUTH_CHANGE_EVENT, onStoreChange);
  window.addEventListener('storage', handleStorage);
  channel?.addEventListener('message', handleBroadcast);
  return () => {
    window.removeEventListener(AUTH_CHANGE_EVENT, onStoreChange);
    window.removeEventListener('storage', handleStorage);
    channel?.removeEventListener('message', handleBroadcast);
  };
}

export function useDummyUser(): ClientAuthUser | null {
  const user = useSyncExternalStore(subscribeAuth, getClientAuthSnapshot, getServerAuthSnapshot);

  useEffect(() => {
    void revalidateSessionFromServer();
    const handleFocus = () => {
      void revalidateSessionFromServer();
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void revalidateSessionFromServer();
      }
    };
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  return user;
}

/**
 * True while the first /api/auth/me check has not settled, so pages can
 * show loading instead of a false "login required" / empty state.
 */
export function useSessionCheckPending(): boolean {
  return useSyncExternalStore(
    subscribeAuth,
    () => !sessionCheckDone,
    () => true,
  );
}
