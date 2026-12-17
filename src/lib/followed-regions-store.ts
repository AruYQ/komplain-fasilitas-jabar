'use client';

import { useEffect, useSyncExternalStore } from 'react';

/**
 * Server-backed followed regions ("Ikuti Wilayah"), per account.
 *
 * This is deliberately separate from the local sidebar pin preference:
 * pins are a browser-local layout choice (with Bandung/Bekasi defaults),
 * while following a region is a notification subscription stored on the
 * server for one specific account. Conflating the two meant a default pin
 * looked like "Mengikuti" without any subscription, and one browser's pins
 * were mirrored onto whichever account signed in next.
 */

export function nextFollowedRegions(current: string[], slug: string): string[] {
  return current.includes(slug) ? current.filter((item) => item !== slug) : [...current, slug];
}

interface FollowedState {
  userId: string;
  slugs: string[];
  status: 'loading' | 'ready' | 'error';
}

const states = new Map<string, FollowedState>();
const listeners = new Set<() => void>();
const loadInFlight = new Map<string, Promise<FollowedState>>();
const toggleQueues = new Map<string, Promise<unknown>>();

function emit(): void {
  for (const listener of listeners) listener();
}

function setState(state: FollowedState): void {
  states.set(state.userId, state);
  emit();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

interface FollowedPayload {
  userId?: unknown;
  regionSlugs?: unknown;
}

/** Exported for regression tests: a payload for another account is rejected. */
export function parseFollowedPayload(
  payload: FollowedPayload,
  expectedUserId: string,
): string[] | null {
  // Guard against account-switch races: a response produced for the previous
  // server session must never be cached under the newly selected account.
  if (payload.userId !== expectedUserId) return null;
  if (!Array.isArray(payload.regionSlugs)) return null;
  return payload.regionSlugs.filter((slug): slug is string => typeof slug === 'string');
}

async function fetchFollowed(userId: string): Promise<string[] | null> {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const res = await fetch('/api/profile/followed-regions', {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const payload = (await res.json().catch(() => ({}))) as FollowedPayload;
    const slugs = parseFollowedPayload(payload, userId);
    if (slugs) return slugs;
    // Session still belongs to the previous account (logout in flight); retry.
    await new Promise((resolve) => window.setTimeout(resolve, 400));
  }
  return null;
}

export function loadFollowedRegions(userId: string, force = false): Promise<FollowedState> {
  const existing = states.get(userId);
  if (existing && existing.status === 'ready' && !force) {
    return Promise.resolve(existing);
  }
  const inFlight = loadInFlight.get(userId);
  if (inFlight && !force) return inFlight;

  if (!existing || existing.status !== 'ready') {
    setState({ userId, slugs: existing?.slugs ?? [], status: 'loading' });
  }

  const holder: { promise?: Promise<FollowedState> } = {};
  const promise: Promise<FollowedState> = (async (): Promise<FollowedState> => {
    try {
      const slugs = await fetchFollowed(userId);
      const next: FollowedState =
        slugs === null
          ? { userId, slugs: states.get(userId)?.slugs ?? [], status: 'error' }
          : { userId, slugs, status: 'ready' };
      setState(next);
      return next;
    } catch {
      const next: FollowedState = {
        userId,
        slugs: states.get(userId)?.slugs ?? [],
        status: 'error',
      };
      setState(next);
      return next;
    } finally {
      if (loadInFlight.get(userId) === holder.promise) loadInFlight.delete(userId);
    }
  })();

  holder.promise = promise;
  loadInFlight.set(userId, promise);
  return promise;
}

/**
 * Toggles one region follow for the account and resolves to whether the
 * region is followed after the change. Throws when the server rejects the
 * change so the UI can roll back and tell the citizen instead of pretending.
 */
export function toggleFollowedRegion(userId: string, slug: string): Promise<boolean> {
  const previous = toggleQueues.get(userId) ?? Promise.resolve();
  const run = previous.then(async (): Promise<boolean> => {
    const loaded = await loadFollowedRegions(userId);
    if (loaded.status !== 'ready') {
      throw new Error('followed-regions-unavailable');
    }
    const before = loaded.slugs;
    const next = nextFollowedRegions(before, slug);
    setState({ userId, slugs: next, status: 'ready' });
    try {
      const res = await fetch('/api/profile/followed-regions', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ regionSlugs: next, expectedUserId: userId }),
      });
      if (!res.ok) throw new Error(`followed-regions-${res.status}`);
      const payload = (await res.json().catch(() => ({}))) as FollowedPayload;
      const saved = parseFollowedPayload(payload, userId);
      if (!saved) throw new Error('followed-regions-account-mismatch');
      setState({ userId, slugs: saved, status: 'ready' });
      return saved.includes(slug);
    } catch (error) {
      setState({ userId, slugs: before, status: 'ready' });
      throw error;
    }
  });
  // Keep the queue alive even when one toggle fails.
  toggleQueues.set(
    userId,
    run.catch(() => undefined),
  );
  return run;
}

/** Drop cached follows for one account (e.g. after logout). */
export function invalidateFollowedRegions(userId: string): void {
  states.delete(userId);
  loadInFlight.delete(userId);
  emit();
}

/**
 * Feed-card "Ikuti" visibility: only when the region is known NOT to be
 * followed. Guests definitively follow nothing (click prompts sign-in);
 * a signed-in account must wait for `ready` so an already-followed region
 * never flickers an "Ikuti" button while loading (or on error, when the
 * follow state is unknown). Unfollowing lives on the region page header,
 * so a followed region shows no button on the card at all.
 */
export function shouldShowCardFollowButton(
  status: FollowedRegionsView['status'],
  isFollowing: boolean,
): boolean {
  return status === 'guest' || (status === 'ready' && !isFollowing);
}

export interface FollowedRegionsView {
  slugs: string[];
  status: 'loading' | 'ready' | 'error' | 'guest';
  isFollowing: (slug: string) => boolean;
}

const GUEST_VIEW: FollowedRegionsView = {
  slugs: [],
  status: 'guest',
  isFollowing: () => false,
};

export function useFollowedRegions(userId: string | null | undefined): FollowedRegionsView {
  const state = useSyncExternalStore(
    subscribe,
    () => (userId ? (states.get(userId) ?? null) : null),
    () => null,
  );

  useEffect(() => {
    if (userId) {
      void loadFollowedRegions(userId);
    }
  }, [userId]);

  if (!userId) return GUEST_VIEW;
  const slugs = state?.slugs ?? [];
  return {
    slugs,
    status: state?.status ?? 'loading',
    isFollowing: (slug: string) => slugs.includes(slug),
  };
}
