'use client';

import { useSyncExternalStore } from 'react';
import { DUMMY_PERSONAS, type DummyRole, type DummyUser } from './dummy-personas';
import { DUMMY_AUTH_COOKIE_NAME, findDummyPersonaById } from './dummy-personas-utils';

export { DUMMY_PERSONAS, type DummyRole, type DummyUser };

const STORAGE_KEY = DUMMY_AUTH_COOKIE_NAME;
const AUTH_CHANGE_EVENT = 'kfj-dummy-auth-change';

function getClientUserId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function getServerUserId(): string | null {
  return null;
}

export function setDummyUser(userId: string | null): void {
  if (typeof window === 'undefined') return;
  try {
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
  window.dispatchEvent(new Event(AUTH_CHANGE_EVENT));
}

function subscribeAuth(onStoreChange: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handleStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY) onStoreChange();
  };
  window.addEventListener(AUTH_CHANGE_EVENT, onStoreChange);
  window.addEventListener('storage', handleStorage);
  return () => {
    window.removeEventListener(AUTH_CHANGE_EVENT, onStoreChange);
    window.removeEventListener('storage', handleStorage);
  };
}

export function useDummyUser(): DummyUser | null {
  const userId = useSyncExternalStore(subscribeAuth, getClientUserId, getServerUserId);
  return findDummyPersonaById(userId);
}
