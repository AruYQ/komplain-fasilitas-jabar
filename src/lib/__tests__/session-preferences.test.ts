import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DUMMY_PERSONAS,
  accountScopeKey,
  createSequenceGuard,
  getCurrentAuthUserId,
  resolveSessionRevalidation,
  revalidateSessionFromServer,
  scopedStorageKey,
  setAuthenticatedClientUser,
  setDummyUser,
  shouldApplyOwnedResponse,
  shouldRevalidateSession,
  signOutEverywhere,
  type ClientAuthUser,
} from '@/lib/dummy-auth';
import {
  nextFollowedRegions,
  parseFollowedPayload,
  shouldShowCardFollowButton,
} from '@/lib/followed-regions-store';
import { DICTIONARIES } from '@/lib/i18n';
import {
  MAX_SEARCH_QUERY_LENGTH,
  authorIdOf,
  canFlagContent,
  clampSearchQuery,
  hasEditedMarker,
  initialsForName,
  isReportInteractionLocked,
  nextRecentSearches,
  parsePreferences,
  preferencesStorageKeyFor,
  recentSearchStorageKeyFor,
  replyDepthAllowsReply,
  resolvePreferencesRaw,
  sanitizeRecentSearches,
  updatePreferences,
} from '@/lib/preferences-store';
import {
  nextRecentPosts,
  recentPostsStorageKeyFor,
  recordRecentPost,
  resolveRecentPostsRaw,
  sanitizeRecentPosts,
} from '@/lib/recent-posts-store';

/* Minimal browser stubs: stores read window/localStorage at call time. */
class MemoryStorage {
  private map = new Map<string, string>();
  getItem(key: string) {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.map.set(key, String(value));
  }
  removeItem(key: string) {
    this.map.delete(key);
  }
  clear() {
    this.map.clear();
  }
}

const storage = new MemoryStorage();
const dispatched: string[] = [];

function user(id: string): ClientAuthUser {
  return {
    id,
    username: id.replace(/[^a-z0-9.]/gi, '.'),
    displayName: `User ${id}`,
    initials: 'UU',
    role: 'user',
    regionHint: 'Kota Bandung',
    provider: 'website',
  };
}

beforeEach(() => {
  storage.clear();
  dispatched.length = 0;
  vi.stubGlobal('BroadcastChannel', undefined);
  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal('window', {
    localStorage: storage,
    dispatchEvent: (event: Event) => {
      dispatched.push(event.type);
      return true;
    },
    addEventListener: () => {},
    removeEventListener: () => {},
    setTimeout,
  });
  vi.stubGlobal('document', {
    cookie: '',
    documentElement: { setAttribute: () => {} },
  });
  setAuthenticatedClientUser(null);
  storage.clear();
  dispatched.length = 0;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('account scoping (item 14)', () => {
  it('guest and each account get distinct storage keys', () => {
    expect(accountScopeKey(null)).toBe('guest');
    expect(accountScopeKey('user-a')).not.toBe(accountScopeKey('user-b'));
    expect(preferencesStorageKeyFor(null)).not.toBe(preferencesStorageKeyFor('user-a'));
    expect(recentPostsStorageKeyFor('user-a')).not.toBe(recentPostsStorageKeyFor('user-b'));
    expect(recentSearchStorageKeyFor('user-a')).not.toBe(recentSearchStorageKeyFor(null));
    expect(scopedStorageKey('k', 'a/b c')).toBe('k::user:a%2Fb%20c');
  });

  it('legacy unscoped keys are only read for the guest scope', () => {
    expect(resolvePreferencesRaw({ userId: null, scopedRaw: null, legacyRaw: 'legacy' })).toBe(
      'legacy',
    );
    expect(resolvePreferencesRaw({ userId: 'user-a', scopedRaw: null, legacyRaw: 'legacy' })).toBe(
      null,
    );
    expect(resolveRecentPostsRaw({ userId: 'user-a', scopedRaw: null, legacyRaw: 'legacy' })).toBe(
      null,
    );
    expect(resolveRecentPostsRaw({ userId: undefined, scopedRaw: null, legacyRaw: 'legacy' })).toBe(
      'legacy',
    );
  });

  it('pins/home/density/hide-seed do not leak across accounts or guest', () => {
    setAuthenticatedClientUser(user('user-a'));
    updatePreferences({
      pinnedRegions: ['kota-bogor'],
      homeRegionSlug: 'kota-bogor',
      density: 'compact',
      showSeedInFeed: false,
    });

    setAuthenticatedClientUser(user('user-b'));
    const prefsB = updatePreferences({});
    expect(prefsB.pinnedRegions).toEqual(['kota-bandung', 'kota-bekasi']);
    expect(prefsB.homeRegionSlug).toBe('kota-bandung');
    expect(prefsB.density).toBe('card');
    expect(prefsB.showSeedInFeed).toBe(true);

    setAuthenticatedClientUser(null);
    const guestPrefs = updatePreferences({});
    expect(guestPrefs.pinnedRegions).toEqual(['kota-bandung', 'kota-bekasi']);

    setAuthenticatedClientUser(user('user-a'));
    const prefsA = updatePreferences({});
    expect(prefsA.pinnedRegions).toEqual(['kota-bogor']);
    expect(prefsA.density).toBe('compact');
    expect(prefsA.showSeedInFeed).toBe(false);
  });

  it('recent posts are stored per account', () => {
    const entry = {
      id: 'r1',
      title: 'Jalan berlubang',
      regionSlug: 'kota-bandung',
      regionDisplayName: 'Kota Bandung',
      voteCount: 1,
      commentCount: 0,
      thumbPath: null,
      isSeed: false,
    };
    setAuthenticatedClientUser(user('user-a'));
    recordRecentPost(entry);
    expect(storage.getItem(recentPostsStorageKeyFor('user-a'))).toContain('r1');
    expect(storage.getItem(recentPostsStorageKeyFor('user-b'))).toBeNull();
    expect(storage.getItem(recentPostsStorageKeyFor(null))).toBeNull();
  });

  it('parsePreferences sanitizes pins/home and caps overflow', () => {
    const prefs = parsePreferences(
      JSON.stringify({
        density: 'compact',
        pinnedRegions: ['kota-bogor', 'kota-bogor', 'BAD SLUG!!', 42, 'x'.repeat(200)],
        homeRegionSlug: 'not a slug',
      }),
      null,
    );
    expect(prefs.pinnedRegions).toEqual(['kota-bogor']);
    expect(prefs.homeRegionSlug).toBe('kota-bandung');
    expect(parsePreferences('not json', 'en').locale).toBe('en');
  });
});

describe('session revalidation (items 13, 15)', () => {
  it('slow /api/auth/me response does not overwrite a newer login', async () => {
    setAuthenticatedClientUser(user('user-old'));
    let resolveFetch: (value: unknown) => void = () => {};
    vi.stubGlobal(
      'fetch',
      vi.fn(
        () =>
          new Promise((resolve) => {
            resolveFetch = resolve;
          }),
      ),
    );
    const pending = revalidateSessionFromServer(true);
    setAuthenticatedClientUser(user('user-new'));
    resolveFetch({
      ok: true,
      status: 200,
      json: async () => ({ user: user('user-old') }),
    });
    await pending;
    expect(getCurrentAuthUserId()).toBe('user-new');
  });

  it('expired server session clears the cached profile and signals expiry', async () => {
    setAuthenticatedClientUser(user('user-a'));
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ user: null }) })),
    );
    await revalidateSessionFromServer(true);
    expect(getCurrentAuthUserId()).toBeNull();
    expect(dispatched).toContain('kfj-session-expired');
  });

  it('401 clears stale profile; transient errors keep it', async () => {
    setAuthenticatedClientUser(user('user-a'));
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: false, status: 500, json: async () => ({}) })),
    );
    await revalidateSessionFromServer(true);
    expect(getCurrentAuthUserId()).toBe('user-a');

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: false, status: 401, json: async () => ({}) })),
    );
    await revalidateSessionFromServer(true);
    expect(getCurrentAuthUserId()).toBeNull();
  });

  it('resolveSessionRevalidation discards owner changes and tombstones', () => {
    const base = { serverUser: user('user-a'), hadSessionProfile: true };
    expect(
      resolveSessionRevalidation({ ...base, startedOwnerKey: 'a', currentOwnerKey: 'b' }),
    ).toBe('discard');
    expect(
      resolveSessionRevalidation({
        ...base,
        startedOwnerKey: 'a',
        currentOwnerKey: 'a',
        tombstonedUserId: 'user-a',
      }),
    ).toBe('discard');
    expect(
      resolveSessionRevalidation({
        startedOwnerKey: 'a',
        currentOwnerKey: 'a',
        serverUser: null,
        hadSessionProfile: true,
      }),
    ).toBe('clear-stale');
    expect(shouldRevalidateSession(0, 1000)).toBe(true);
    expect(shouldRevalidateSession(1000, 1500)).toBe(false);
    expect(shouldRevalidateSession(1000, 1500, true)).toBe(true);
  });

  it('owned responses from a previous account/sequence are not applied', () => {
    expect(
      shouldApplyOwnedResponse({
        startedOwnerId: 'user-a',
        currentOwnerId: 'user-b',
        startedSeq: 1,
        currentSeq: 1,
      }),
    ).toBe(false);
    expect(
      shouldApplyOwnedResponse({
        startedOwnerId: 'user-a',
        currentOwnerId: null,
        startedSeq: 2,
        currentSeq: 3,
      }),
    ).toBe(false);
    expect(
      shouldApplyOwnedResponse({
        startedOwnerId: 'user-a',
        currentOwnerId: 'user-a',
        startedSeq: 2,
        currentSeq: 2,
      }),
    ).toBe(true);
  });
});

describe('persona switching (item 16)', () => {
  it('rapid switches: last choice wins, superseded call applies nothing', async () => {
    setAuthenticatedClientUser(user('user-real'));
    const logoutResolvers: Array<(value: unknown) => void> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(
        () =>
          new Promise((resolve) => {
            logoutResolvers.push(resolve);
          }),
      ),
    );
    const first = setDummyUser(DUMMY_PERSONAS[0]!.id);
    const second = setDummyUser(DUMMY_PERSONAS[1]!.id);
    for (const resolve of logoutResolvers) resolve({ ok: true, status: 200 });
    await expect(first).resolves.toBe(false);
    await expect(second).resolves.toBe(true);
    expect(getCurrentAuthUserId()).toBe(DUMMY_PERSONAS[1]!.id);
  });

  it('failed logout keeps the real session intact (no mixed state)', async () => {
    setAuthenticatedClientUser(user('user-real'));
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: false, status: 500 })),
    );
    await expect(setDummyUser(DUMMY_PERSONAS[0]!.id)).resolves.toBe(false);
    expect(getCurrentAuthUserId()).toBe('user-real');
  });

  it('failed sign-out clears locally, reports failure, and tombstones', async () => {
    setAuthenticatedClientUser(user('user-real'));
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: false, status: 500 })),
    );
    await expect(signOutEverywhere()).resolves.toBe(false);
    expect(getCurrentAuthUserId()).toBeNull();
    expect(storage.getItem('kfj-session-tombstone-v1')).toBe('user-real');
  });

  it('sequence guard only lets the latest token apply', () => {
    const guard = createSequenceGuard();
    const a = guard.next();
    const b = guard.next();
    expect(guard.isCurrent(a)).toBe(false);
    expect(guard.isCurrent(b)).toBe(true);
  });
});

describe('followed regions per account (stage-1 regression)', () => {
  it('payload for another account is rejected', () => {
    expect(
      parseFollowedPayload({ userId: 'siti-id', regionSlugs: ['kota-bekasi'] }, 'other-id'),
    ).toBeNull();
    expect(
      parseFollowedPayload({ userId: 'siti-id', regionSlugs: ['kota-bekasi'] }, 'siti-id'),
    ).toEqual(['kota-bekasi']);
    expect(nextFollowedRegions(['kota-bekasi'], 'kota-bekasi')).toEqual([]);
  });

  it('feed card shows Ikuti only when known not followed, never while loading', () => {
    // Already followed: no "✓ Mengikuti" button/status on the card.
    expect(shouldShowCardFollowButton('ready', true)).toBe(false);
    expect(shouldShowCardFollowButton('ready', false)).toBe(true);
    // Unknown state must not flicker Ikuti for an already-followed region.
    expect(shouldShowCardFollowButton('loading', false)).toBe(false);
    expect(shouldShowCardFollowButton('loading', true)).toBe(false);
    expect(shouldShowCardFollowButton('error', false)).toBe(false);
    // Guests follow nothing; the button prompts sign-in.
    expect(shouldShowCardFollowButton('guest', false)).toBe(true);
  });
});

describe('search recent/query caps', () => {
  it('query is capped at 120 and giant queries are not stored whole', () => {
    const giant = 'x'.repeat(5000);
    expect(clampSearchQuery(giant)).toHaveLength(MAX_SEARCH_QUERY_LENGTH);
    const next = nextRecentSearches([], giant);
    expect(next[0]).toHaveLength(MAX_SEARCH_QUERY_LENGTH);
    expect(sanitizeRecentSearches([giant, 'jalan', 'JALAN', 42, ''])).toEqual([
      'x'.repeat(MAX_SEARCH_QUERY_LENGTH),
      'jalan',
    ]);
  });
});

describe('recent posts sanitization / overflow', () => {
  it('caps title length, dedupes, keeps seed flag', () => {
    const posts = sanitizeRecentPosts([
      {
        id: 'r1',
        title: 'y'.repeat(1000),
        regionSlug: 'kota-bandung',
        regionDisplayName: 'Kota Bandung',
        isSeed: true,
      },
      { id: 'r1', title: 'dup', regionSlug: 'kota-bandung' },
      { id: 42, title: 'bad', regionSlug: 'x' },
    ]);
    expect(posts).toHaveLength(1);
    expect(posts[0]!.title).toHaveLength(200);
    expect(posts[0]!.isSeed).toBe(true);
    const next = nextRecentPosts(posts, { ...posts[0]!, title: 'Baru' }, '2026-12-17T00:00:00Z');
    expect(next).toHaveLength(1);
    expect(next[0]!.title).toBe('Baru');
  });
});

describe('UI state rules (items 17, 18 + additions)', () => {
  it('edited marker only with edit metadata', () => {
    expect(hasEditedMarker({ editedAt: '2026-12-17T00:00:00Z' })).toBe(true);
    expect(hasEditedMarker({ editCount: 2 })).toBe(true);
    expect(hasEditedMarker({ editCount: 0 })).toBe(false);
    expect(hasEditedMarker({ updatedAt: '2026-12-17T00:00:00Z' })).toBe(false);
    expect(hasEditedMarker(null)).toBe(false);
  });

  it('resolved and seed reports are locked', () => {
    expect(isReportInteractionLocked({ status: 'selesai', isSeed: false })).toBe('resolved');
    expect(isReportInteractionLocked({ status: 'baru', isSeed: true })).toBe('seed');
    expect(isReportInteractionLocked({ status: 'baru', isSeed: false })).toBeNull();
  });

  it('own content cannot be flagged; author id is read defensively', () => {
    expect(canFlagContent('user-a', 'user-a')).toBe(false);
    expect(canFlagContent('user-a', 'user-b')).toBe(true);
    expect(canFlagContent(null, 'user-b')).toBe(true);
    expect(authorIdOf({ authorId: 'a1' })).toBe('a1');
    expect(authorIdOf({ userId: 'u1' })).toBe('u1');
    expect(authorIdOf({ username: 'siti.bekasi' })).toBeNull();
  });

  it('reply depth is capped and initials fall back safely', () => {
    expect(replyDepthAllowsReply(0)).toBe(true);
    expect(replyDepthAllowsReply(3)).toBe(true);
    expect(replyDepthAllowsReply(4)).toBe(false);
    expect(initialsForName('Siti Nurhaliza')).toBe('SN');
    expect(initialsForName('')).toBe('WJ');
    expect(initialsForName('x'.repeat(500))).toBe('XX');
  });

  it('new i18n keys exist in ID and EN', () => {
    for (const locale of ['id', 'en'] as const) {
      const t = DICTIONARIES[locale];
      expect(t.feed.edited).toBeTruthy();
      expect(t.feed.seedExample).toBeTruthy();
      expect(t.feed.lockedResolved).toBeTruthy();
      expect(t.feed.lockedSeed).toBeTruthy();
      expect(t.auth.sessionExpired).toBeTruthy();
      expect(t.auth.loginRequiredNotifications).toBeTruthy();
      expect(t.search.searchError).toBeTruthy();
      expect(t.search.invalidRegion).toBeTruthy();
      expect(t.moderation.unhide).toBeTruthy();
      expect(t.moderation.moderationReason).toBeTruthy();
      expect(t.detail.hiddenComment).toBeTruthy();
      expect(t.detail.replyDepthLimit).toBeTruthy();
    }
  });

  it('demo personas stay opt-in in production (stage-1 regression)', () => {
    const modal = fs.readFileSync(
      path.join(process.cwd(), 'src/components/nav/DummyAuthModal.tsx'),
      'utf8',
    );
    expect(modal).toContain("process.env.NEXT_PUBLIC_ENABLE_DEMO_PERSONAS === 'true'");
    expect(modal).toContain("process.env.NEXT_PUBLIC_DISABLE_DEMO_PERSONAS !== 'true'");
  });

  it('owned CSS guards long unbroken text', () => {
    for (const file of [
      'src/components/nav/TopHeader.module.css',
      'src/features/profile/UserProfileView.module.css',
    ]) {
      const css = fs.readFileSync(path.join(process.cwd(), file), 'utf8');
      expect(css).toContain('overflow-wrap: anywhere');
    }
  });
});
