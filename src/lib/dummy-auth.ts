'use client';

import { useEffect, useSyncExternalStore } from 'react';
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
const AUTH_CHANGE_EVENT = 'kfj-dummy-auth-change';

let cachedSnapshotKey: string | null | undefined;
let cachedSnapshotUser: ClientAuthUser | null = null;
let hasSyncedServerSession = false;
let serverSyncInFlight: Promise<void> | null = null;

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
      ? record.avatarUrl.trim()
      : null;
  const bannerUrl =
    typeof record.bannerUrl === 'string' && record.bannerUrl.trim()
      ? record.bannerUrl.trim()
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

function readRawSessionProfile(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return localStorage.getItem(SESSION_PROFILE_KEY);
  } catch {
    return null;
  }
}

function readRawDummyId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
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

function emitAuthChange(): void {
  cachedSnapshotKey = undefined;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(AUTH_CHANGE_EVENT));
  }
}

export function setAuthenticatedClientUser(user: ClientAuthUser | DummyUser | null): void {
  if (typeof window === 'undefined') return;
  const sanitized = sanitizeClientUser(user);

  try {
    if (sanitized) {
      localStorage.setItem(SESSION_PROFILE_KEY, JSON.stringify(sanitized));
      localStorage.removeItem(STORAGE_KEY);
      document.cookie = `${DUMMY_AUTH_COOKIE_NAME}=; Path=/; Max-Age=0; SameSite=Lax`;
    } else {
      localStorage.removeItem(SESSION_PROFILE_KEY);
    }
  } catch {
    // Ignore storage or cookie restriction
  }

  emitAuthChange();
}

export function setDummyUser(userId: string | null): void {
  if (typeof window === 'undefined') return;
  const hadSessionProfile = Boolean(readRawSessionProfile());

  try {
    localStorage.removeItem(SESSION_PROFILE_KEY);
    if (userId) {
      localStorage.setItem(STORAGE_KEY, userId);
      document.cookie = `${DUMMY_AUTH_COOKIE_NAME}=${encodeURIComponent(userId)}; Path=/; Max-Age=2592000; SameSite=Lax`;
    } else {
      localStorage.removeItem(STORAGE_KEY);
      document.cookie = `${DUMMY_AUTH_COOKIE_NAME}=; Path=/; Max-Age=0; SameSite=Lax`;
    }
  } catch {
    // Ignore storage or cookie restriction
  }

  emitAuthChange();

  if (userId === null || hadSessionProfile) {
    void fetch('/api/auth/logout', { method: 'POST', keepalive: true }).catch(() => {
      // Ignore network errors when clearing session quietly
    });
  }
}

export async function signOutEverywhere(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(SESSION_PROFILE_KEY);
    localStorage.removeItem(STORAGE_KEY);
    document.cookie = `${DUMMY_AUTH_COOKIE_NAME}=; Path=/; Max-Age=0; SameSite=Lax`;
  } catch {
    // Ignore storage or cookie restriction
  }

  emitAuthChange();

  try {
    await fetch('/api/auth/logout', { method: 'POST', keepalive: true });
  } catch {
    // Ignore network errors during sign out
  }
}

async function syncSessionFromServer(): Promise<void> {
  if (typeof window === 'undefined' || hasSyncedServerSession) return;
  if (serverSyncInFlight) return serverSyncInFlight;

  hasSyncedServerSession = true;
  serverSyncInFlight = (async () => {
    try {
      const response = await fetch('/api/auth/me', {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (!response.ok) return;

      const data = (await response.json()) as { user?: unknown };
      const serverUser = sanitizeClientUser(data.user);

      if (serverUser && serverUser.provider !== 'dummy') {
        const nextSerialized = JSON.stringify(serverUser);
        if (readRawSessionProfile() !== nextSerialized) {
          setAuthenticatedClientUser(serverUser);
        }
      } else if (readRawSessionProfile()) {
        // Clear stale cached server session when server session has expired or signed out
        setAuthenticatedClientUser(null);
      }
    } catch {
      // Non-blocking background sync; ignore transient errors
    } finally {
      serverSyncInFlight = null;
    }
  })();

  return serverSyncInFlight;
}

function subscribeAuth(onStoreChange: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handleStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY || event.key === SESSION_PROFILE_KEY || event.key === null) {
      cachedSnapshotKey = undefined;
      onStoreChange();
    }
  };
  window.addEventListener(AUTH_CHANGE_EVENT, onStoreChange);
  window.addEventListener('storage', handleStorage);
  return () => {
    window.removeEventListener(AUTH_CHANGE_EVENT, onStoreChange);
    window.removeEventListener('storage', handleStorage);
  };
}

export function useDummyUser(): ClientAuthUser | null {
  const user = useSyncExternalStore(subscribeAuth, getClientAuthSnapshot, getServerAuthSnapshot);

  useEffect(() => {
    void syncSessionFromServer();
  }, []);

  return user;
}
