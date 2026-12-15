'use client';

import { useSyncExternalStore } from 'react';

export type DummyRole = 'user' | 'moderator' | 'admin';

export interface DummyUser {
  id: string;
  username: string;
  displayName: string;
  initials: string;
  role: DummyRole;
  regionHint: string;
}

export const DUMMY_PERSONAS: readonly DummyUser[] = [
  {
    id: 'dummy-warga-1',
    username: 'raka.bandung',
    displayName: 'Raka Pratama',
    initials: 'RP',
    role: 'user',
    regionHint: 'Kota Bandung',
  },
  {
    id: 'dummy-warga-2',
    username: 'siti.bekasi',
    displayName: 'Siti Nurhaliza',
    initials: 'SN',
    role: 'user',
    regionHint: 'Kota Bekasi',
  },
  {
    id: 'dummy-mod-1',
    username: 'mod.jabar',
    displayName: 'Moderator Jabar',
    initials: 'MJ',
    role: 'moderator',
    regionHint: 'Jawa Barat',
  },
] as const;

const STORAGE_KEY = 'kfj-dummy-user-id';
const AUTH_CHANGE_EVENT = 'kfj-dummy-auth-change';

function resolveUser(id: string | null): DummyUser | null {
  if (!id) return null;
  return DUMMY_PERSONAS.find((persona) => persona.id === id) ?? null;
}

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
    } else {
      localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // Ignore storage restriction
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
  return resolveUser(userId);
}
