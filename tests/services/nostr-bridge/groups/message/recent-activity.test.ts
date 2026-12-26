import { afterEach, expect, it, vi } from 'vitest';
import type { Event, Filter } from 'nostr-tools';
import { catchUpChannelActivity } from '@/services/nostr-bridge/groups/message/recent-activity';
import { PingsModule, type PingsContext, type PingsDeps } from '@/services/nostr-bridge/groups/message/pings';
import { useReadStateStore } from '@/store/read-state';
import { getChannelPref, useChannelPrefsStore } from '@/store/chat/channel-prefs';
import { groupFixture } from '@tests/support/mocks/nostr-bridge';

const relay = 'wss://migration.test';
const owner = 'a'.repeat(64);

afterEach(() => {
  vi.useRealTimers();
  useChannelPrefsStore.getState().reset();
  useReadStateStore.getState().reset();
});

it('streams tagged history before the bulk query or EOSE and keeps it until channel discovery', () => {
  vi.useFakeTimers();
  const session = { pubKeyHex: owner };
  let groups = [groupFixture({ id: 'general' })];
  let notify = (_groups: typeof groups) => {};
  const subscribeWatched = vi.fn((_relays: string[], _filter: Filter, _receive: (e: Event) => void, _eose?: () => void) => ({ close: vi.fn() }));
  const queryRelaysWithConfidence = vi.fn(() => new Promise(() => {}));
  const ctx = { session: () => session, currentRelayUrl: { get: () => relay }, relays: () => [relay],
    groups: { get: () => groups, subscribe: (fn: typeof notify) => { notify = fn; return vi.fn(); } },
    messagesByGroup: { get: () => ({}) }, queryRelaysWithConfidence, subscribeWatched, track: vi.fn(),
    closeTracked: (sub: { close(): void }) => sub.close(),
  } as unknown as PingsContext;
  const ingestMessage = vi.fn();
  const pings = new PingsModule(ctx, { ingestMessage, isMuted: () => false } as unknown as PingsDeps);
  const now = Math.floor(Date.now() / 1000);
  const ping = (id: string, channel: string) => ({ kind: 9, id, content: 'hello', created_at: now - 90000,
    pubkey: 'b'.repeat(64), tags: [['h', channel], ['p', owner]] }) as Event;
  try {
    pings.subscribeLivePings();
    const sub = subscribeWatched.mock.calls.find(([, filter]) => filter['#p']?.includes(owner));
    expect(sub).toBeDefined();
    const [relays, filter, receive, eose] = sub!;
    expect(relays).toEqual([relay]);
    expect(filter).toMatchObject({ kinds: [9], since: now - 259200, until: now - 31, limit: 200 });
    const first = ping('first', 'general'), early = ping('early', 'later');
    receive(first);receive(early);receive(early);receive({ ...first, id: 'live', created_at: now - 30 });
    receive({ ...first, id: 'other', tags: [['h', 'general'], ['p', 'other']] });
    expect(ingestMessage).toHaveBeenCalledExactlyOnceWith('general', first, true);
    expect(queryRelaysWithConfidence).not.toHaveBeenCalled();
    eose?.();
    expect(subscribeWatched.mock.results[subscribeWatched.mock.calls.indexOf(sub!)].value.close).toHaveBeenCalledOnce();
    groups = [...groups, groupFixture({ id: 'later' })];notify(groups);
    expect(ingestMessage).toHaveBeenLastCalledWith('later', early, true);
    expect(ingestMessage).toHaveBeenCalledTimes(2);
    pings.stop();receive(ping('stale', 'general'));
    expect(ingestMessage).toHaveBeenCalledTimes(2);
  } finally { pings.stop(); }
});

it('tracks ordinary events in known active groups by default until opted out', () => {
  const ctx = {
    session: () => ({ pubKeyHex: owner }), currentRelayUrl: { get: () => relay },
    groups: { get: () => [groupFixture({ id: 'general' })] },
  } as unknown as PingsContext;
  const ingestMessage = vi.fn();
  const pings = new PingsModule(ctx, { ingestMessage, isMuted: () => false, hasOwnMessageStream: () => false } as unknown as PingsDeps);
  const event = { kind: 9, content: 'hello', created_at: 120, pubkey: 'b'.repeat(64), tags: [['h', 'general']] } as Event;
  pings.ingestPing(relay, event, 'active');
  expect(ingestMessage).toHaveBeenCalledExactlyOnceWith('general', event);
  useReadStateStore.getState().setGroupSync(relay, false);
  pings.ingestPing(relay, { ...event, id: 'second' }, 'active');
  expect(ingestMessage).toHaveBeenCalledOnce();
});

it('recovers historical participation and ranks it using the latest message by any author', async () => {
  const session = { pubKeyHex: owner };
  const groups = ['parent', 'posted', 'tagged', 'unfollowed', 'retry'].map((id) => (
    groupFixture({ id, parent: id === 'parent' ? undefined : 'parent' })
  ));
  const old = 100;
  const latest = 200;
  const message = (id: string, pubkey: string, created_at: number, tags: string[][] = []) => ({
    kind: 9, pubkey, created_at, tags: [['h', id], ...tags],
  }) as Event;
  const queryRelaysWithConfidence = vi.fn(async (_relays: string[], filter: Filter) => {
    const id = filter['#h']?.[0];
    if (id === 'retry') return { complete: false, events: [] };
    if (!id) return { complete: true, events: [] };
    const events = filter.authors
      ? (id === 'posted' ? [message(id, owner, old)] : [])
      : filter['#p']
        ? (id === 'tagged' ? [message(id, 'other', old, [['p', owner]])] : [])
        : [message(id, 'other', latest)];
    return { complete: true, events };
  });
  const ctx = {
    session: () => session,
    currentRelayUrl: { get: () => relay },
    messagesByGroup: { get: () => ({}) },
    groups: { get: () => groups },
    queryRelaysWithConfidence,
  } as unknown as PingsContext;
  useChannelPrefsStore.getState().setFollowing(relay, 'unfollowed', false);
  await catchUpChannelActivity(ctx, relay);
  expect(queryRelaysWithConfidence.mock.calls.every(([, filter]) => !filter['#p'])).toBe(true);
  expect(getChannelPref(relay, 'posted')).toMatchObject({ followed: true, latestMessageAt: latest });
  expect(getChannelPref(relay, 'tagged').followed).toBeFalsy();
  expect(getChannelPref(relay, 'unfollowed').unfollowed).toBe(true);
  expect(getChannelPref(relay, 'retry').historyChecked).toBeUndefined();
  expect(queryRelaysWithConfidence.mock.calls.map(([, filter]) => filter['#h']?.[0]))
    .not.toContain('parent');
});
