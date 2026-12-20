// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';
import { GET } from '@/app/api/profile-connections/route';

const mocks = vi.hoisted(() => ({ contacts: vi.fn(), events: vi.fn(), profiles: vi.fn() }));
vi.mock('@/services/server/viewer/profile-reads', () => ({ profileContacts: mocks.contacts, profileEvents: mocks.events }));
vi.mock('@/services/server/viewer/nostr-fetch', () => ({ fetchProfilesForViewer: mocks.profiles }));
const key = 'a'.repeat(64);
const keys = Array.from({ length: 24 }, (_, i) => i.toString(16).padStart(64, '0'));
const read = (list: string, cursor = '0', pk = key) => GET(new Request(`https://example.org/api/profile-connections?pubkey=${pk}&list=${list}&cursor=${cursor}`));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.profiles.mockResolvedValue([]);
});

it('rejects bad keys, list types and cursors before opening relay queries', async () => {
  for (const res of await Promise.all([read('friends'), read('followers', '-2'), read('following', '10', 'bogus')])) {
    expect(res.status).toBe(400);
  }
  expect(mocks.events).not.toHaveBeenCalled();
  expect(mocks.contacts).not.toHaveBeenCalled();
});

it('pages the actual following order, keeping unresolved people and dropping unrelated metadata', async () => {
  mocks.contacts.mockResolvedValue(keys);
  mocks.profiles.mockResolvedValue([{ pubkey: keys[21], displayName: 'River', picture: 'file:///x', about: 'bio' }]);
  const first = await (await read('following')).json();
  expect(first.next).toBe(20);
  expect(mocks.profiles).toHaveBeenCalledWith(keys.slice(0, 20));
  const last = await (await read('following', first.next)).json();
  expect(last.next).toBeNull();
  expect(last.people).toHaveLength(4);
  expect(last.people[0].pubkey).toBe(keys[20]);
  expect(last.people[1]).toEqual({ pubkey: keys[21], name: 'River', picture: null });
  expect(mocks.events).not.toHaveBeenCalled();
});

it('uses reverse p tags, merges authors, and keeps tied timestamps when moving to older followers', async () => {
  const events = keys.map((pubkey, i) => ({ pubkey, created_at: i === 20 ? 81 : 100 - i }));
  mocks.events.mockResolvedValueOnce([...events.reverse(), { pubkey: keys[1], created_at: 70 }]).mockResolvedValueOnce([]);
  const first = await (await read('followers')).json();
  expect(mocks.events).toHaveBeenCalledWith({ kinds: [3], '#p': [key], limit: 21 });
  expect(mocks.profiles).toHaveBeenCalledWith(keys.slice(0, 21));
  expect(first.next).toBe(80);
  const last = await read('followers', first.next);
  expect(mocks.events).toHaveBeenLastCalledWith(expect.objectContaining({ until: 80 }));
  expect(last.headers.get('cache-control')).toBe('no-store');
  expect(mocks.contacts).not.toHaveBeenCalled();
});
