import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Event as NostrEvent } from 'nostr-tools';
import { invalidateRuntimeCaches } from '@/services/local-data/runtime-caches';
import { removeLocalDataCategory } from '@/services/local-data/remove';
import { lowerAllWriteFences } from '@/services/local-data/write-fence';

const query = vi.hoisted(() => vi.fn());
vi.mock('@/services/social/pool', () => ({
  querySocial: query, socialRelays: () => ['wss://profiles.example'],
}));
import { _resetSocialProfiles, ensureSocialProfiles, getSocialProfile, rememberSelectedPerson, subscribeSocialProfile } from '@/services/social/profiles';
import { userSearchHits } from '@/utils/identity/user-search';

const pubkey = 'a'.repeat(64);
const note = (name: string): NostrEvent => ({ id: name, pubkey, kind: 0, tags: [], content: JSON.stringify({ name }), created_at: 1, sig: '' });
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}
beforeEach(() => { _resetSocialProfiles(); localStorage.clear(); query.mockReset(); });
afterEach(() => { _resetSocialProfiles(); lowerAllWriteFences(); localStorage.clear(); });

it('keeps the website from the latest social profile', async () => {
  query.mockResolvedValueOnce([{ ...note('New'), content: JSON.stringify({ website: 'social.example' }), created_at: 2 }, note('Old')]);
  await ensureSocialProfiles([pubkey]);
  expect(getSocialProfile(pubkey)?.website).toBe('social.example');
});

it('releases profile lookups on disconnect and ignores late replies from the old sockets', async () => {
  const old = deferred<NostrEvent[]>();
  query.mockReturnValueOnce(old.promise).mockResolvedValueOnce([note('Recovered')]);
  const first = ensureSocialProfiles([pubkey]);
  const read = query.mock.calls[0][1].read;
  window.dispatchEvent(new Event('offline'));
  expect(read.signal.aborted).toBe(true);
  await ensureSocialProfiles([pubkey]);
  old.resolve([{ ...note('Stale'), created_at: 4 }]);
  await first;
  expect(getSocialProfile(pubkey)?.name).toBe('Recovered');
});

it('keeps only the chosen result for a thread and lets newer metadata update it', async () => {
  const other = 'b'.repeat(64);
  const event = { ...note('Alice'), sig: 'from-hub', created_at: 3,
    content: JSON.stringify({ display_name: 'Alice', picture: 'https://img.example/alice', nip05: 'alice@example.org' }) };
  const hits = userSearchHits([event, { ...event, pubkey: other }], 'alice');
  expect(hits).toHaveLength(2);
  expect(getSocialProfile(pubkey)).toBeNull();
  rememberSelectedPerson(hits[0]);
  expect(getSocialProfile(pubkey)).toMatchObject({ displayName: 'Alice', picture: 'https://img.example/alice', nip05: 'alice@example.org' });
  expect(getSocialProfile(other)).toBeNull();
  query.mockResolvedValueOnce([{ ...note('New'), created_at: 4 }]);
  await ensureSocialProfiles([pubkey]);
  rememberSelectedPerson(hits[0]);
  expect(getSocialProfile(pubkey)?.name).toBe('New');
});

it('paints verified partial batches before EOSE and retains them if a relay times out', async () => {
  const keys = Array.from({ length: 61 }, (_, i) => i.toString(16).padStart(64, '0'));
  const pending = deferred<NostrEvent[]>();
  query.mockReturnValue(pending.promise);
  const work = ensureSocialProfiles([...keys, keys[0]]);
  expect(query.mock.calls.map(([filters]) => filters[0].authors.length)).toEqual([50, 11]);
  const batch = query.mock.calls[0][1].read.onBatch;
  batch([{ ...note('Early'), pubkey: keys[0], created_at: 5 }, { ...note('Wrong batch'), pubkey: keys[52] },
    { ...note('Private'), pubkey: keys[1], tags: [['h', 'room']] }]);
  expect(getSocialProfile(keys[0])?.name).toBe('Early');
  expect(getSocialProfile(keys[1])).toBeNull();
  expect(getSocialProfile(keys[52])).toBeNull();
  batch([{ ...note('Stale'), pubkey: keys[0] }]);
  pending.resolve([]);
  await work;
  expect(getSocialProfile(keys[0])?.name).toBe('Early');
});

it('keeps active subscribers and refetches visible profiles without reseeding old persisted values', async () => {
  query.mockResolvedValueOnce([note('Old')]);
  await ensureSocialProfiles([pubkey]);
  const seen: Array<string | null> = [];
  const unsubscribe = subscribeSocialProfile(pubkey, () => seen.push(getSocialProfile(pubkey)?.name ?? null));
  const next = deferred<NostrEvent[]>();
  query.mockReturnValueOnce(next.promise);
  invalidateRuntimeCaches({ categories: ['profiles'], scope: 'public' });
  expect(getSocialProfile(pubkey)).toBeNull();
  expect(seen).toContain(null);
  expect(query).toHaveBeenCalledTimes(2);
  next.resolve([note('New')]);
  await vi.waitFor(() => expect(getSocialProfile(pubkey)?.name).toBe('New'));
  expect(seen.at(-1)).toBe('New');
  unsubscribe();
  invalidateRuntimeCaches({ categories: ['profiles'], scope: 'public' });
  expect(query).toHaveBeenCalledTimes(2);
});

it('restarts a subscribed first lookup and prevents the retired request from clearing its replacement', async () => {
  const old = deferred<NostrEvent[]>();
  const next = deferred<NostrEvent[]>();
  query.mockReturnValueOnce(old.promise).mockReturnValueOnce(next.promise);
  const unsubscribe = subscribeSocialProfile(pubkey, vi.fn());
  const first = ensureSocialProfiles([pubkey]);
  invalidateRuntimeCaches({ categories: ['profiles'], scope: 'public' });
  expect(query).toHaveBeenCalledTimes(2);
  old.resolve([note('Stale')]);
  await first;
  expect(getSocialProfile(pubkey)).toBeNull();
  expect(localStorage.length).toBe(0);
  await ensureSocialProfiles([pubkey]);
  expect(query).toHaveBeenCalledTimes(2);
  next.resolve([note('Current')]);
  await vi.waitFor(() => expect(getSocialProfile(pubkey)?.name).toBe('Current'));
  unsubscribe();
});

it('category removal clears visible profiles without starting network work before reload', async () => {
  query.mockResolvedValueOnce([note('Old')]);
  await ensureSocialProfiles([pubkey]);
  const onChange = vi.fn(() => expect(getSocialProfile(pubkey)).toBeNull());
  const unsubscribe = subscribeSocialProfile(pubkey, onChange);
  onChange.mockClear();
  const reload = vi.fn();
  await removeLocalDataCategory('profiles', { logout: vi.fn(), reload, relocate: vi.fn() });
  expect(getSocialProfile(pubkey)).toBeNull();
  expect(onChange).toHaveBeenCalledOnce();
  expect(query).toHaveBeenCalledTimes(1);
  expect(reload).toHaveBeenCalledOnce();
  expect(localStorage.length).toBe(0);
  unsubscribe();
});
