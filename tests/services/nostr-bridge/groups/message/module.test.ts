/**
 * The messages module on a fake context: one REQ per channel, the empty-EOSE
 * ladder's three restarts and its last query, the queue's cap and the
 * active channel's priority, the optimistic send settling, and the
 * lifecycle hooks the resets call. `bridge.test.ts` covers the same paths
 * through the facade; these pin the module boundary itself.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Event as NostrEvent, Filter } from 'nostr-tools';
import { MessagesModule, type MessagesContext } from '@/services/nostr-bridge/groups/message/module';
import { MessagesState } from '@/services/nostr-bridge/groups/message/state';
import { groupFixture } from '@tests/support/mocks/nostr-bridge';
import { MAX_BACKGROUND_MESSAGE_STREAMS } from '@/constants/nostr-bridge/groups';
import { StateStore } from '@/services/nostr-bridge/common/state-store';
import { getUnreadMentionCount, useNotificationsStore } from '@/store/notifications';
import type { TrackedSub } from '@/services/nostr-bridge/facade/context';
import type { JsGroup, RelayAccessState } from '@/services/nostr-bridge/common/types';

const RELAY = 'wss://r.example';
const ME = 'a'.repeat(64);

interface Req { filter: Filter; onevent: (ev: NostrEvent) => void; oneose?: () => void; closed: boolean }

function setup({ moderated = false, deleted = false } = {}) {
  const reqs: Req[] = [];
  const queries: Filter[] = [];
  const published: Array<{ kind: number; tags: string[][]; content: string; created_at: number }> = [];
  let publishFails = false;
  const session = { pubKeyHex: ME, loginMethod: 'nsec' as const, relayUrl: RELAY };
  const ctx: MessagesContext = {
    session: () => session,
    relays: () => [RELAY],
    currentRelayUrl: new StateStore(RELAY),
    relayAccess: new StateStore<Record<string, RelayAccessState>>({ [RELAY]: 'ok' }),
    groups: new StateStore<JsGroup[]>([]),
    subscribeWatched: (_relays, filter, onevent, oneose) => {
      const req: Req = { filter, onevent, oneose, closed: false };
      reqs.push(req);
      return { close: () => { req.closed = true; }, setPriority: vi.fn() } satisfies TrackedSub;
    },
    track: vi.fn(),
    untrack: vi.fn(),
    queryRelaysWithConfidence: async (_relays, filter) => { queries.push(filter); return { events: [], complete: true }; },
    signAndPublish: async (template) => {
      if (publishFails) throw new Error('blocked');
      published.push(template);
      return { ...template, id: `id-${published.length}`, pubkey: ME, sig: 's' };
    },
  };
  const state = new MessagesState();
  const m = new MessagesModule(state, ctx, {
    waitForRelayAuth: async () => 'ok',
    moderation: { isModerated: () => moderated, isDeletedByAuthor: () => deleted, ingestEventDeletion: vi.fn(), ingestGroupEventDeletion: vi.fn() },
    pings: { recordRelayUse: vi.fn(), deliverGroupPing: vi.fn() },
    ensureUserMetadata: vi.fn(),
  });
  return { ctx, m, state, reqs, queries, published, failPublish: (v: boolean) => { publishFails = v; } };
}

const msg = (id: string, createdAt = 10, content = id): NostrEvent => ({ id, pubkey: 'b'.repeat(64), kind: 9, created_at: createdAt, content, tags: [['h', 'g']], sig: '' });

describe('groups/messages', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('recovers stalled publication previews early, ignoring unrelated history and warm cards', async () => {
    const { m, ctx, state } = setup();
    ctx.groups.set([groupFixture({ id: 'publication' })]);
    const query = vi.spyOn(ctx, 'queryRelaysWithConfidence').mockResolvedValue({ complete: true, events: [
      msg('wrong'), { ...msg('opening'), tags: [['h', 'publication']] },
    ] });
    m.retry.watchPreview('publication');
    await vi.advanceTimersByTimeAsync(650);
    expect(state.messagesByGroup.get().publication.map(v => v.id)).toEqual(['opening']);
    m.retry.watchPreview('publication');
    await vi.advanceTimersByTimeAsync(650);
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('bounds simultaneous reads and drops pending and in-flight previews on a relay switch', async () => {
    const { m, ctx, state } = setup();
    ctx.groups.set(['g','b','c','d'].map(id => groupFixture({ id })));
    const query = vi.spyOn(ctx, 'queryRelaysWithConfidence').mockImplementation(async () => {
      await new Promise(resolve => setTimeout(resolve, 500));
      return { complete: true, events: [msg('stale')] };
    });
    m.retry.watchPreview('d')();
    for (const id of ['g','b','c']) m.retry.watchPreview(id);
    await vi.advanceTimersByTimeAsync(650);
    expect(query).toHaveBeenCalledTimes(2);
    ctx.currentRelayUrl.set('wss://other.example');
    await vi.advanceTimersByTimeAsync(500);
    expect(query).toHaveBeenCalledTimes(2);
    expect(state.messagesByGroup.get()).toEqual({});
  });

  it('opens one REQ per channel and promotes an empty channel only after three restarts and a last query', async () => {
    const { m, state, reqs, queries } = setup();
    m.stream.subscribe('g');
    m.stream.subscribe('g');
    expect(reqs).toHaveLength(1);
    expect(state.messagesStatusByGroup.get().g).toBe('loading');
    for (const delay of [1500, 3000, 5000]) {
      reqs.at(-1)!.oneose?.();
      expect(state.messagesStatusByGroup.get().g).toBe('empty-unconfirmed');
      await vi.advanceTimersByTimeAsync(delay);
    }
    expect(reqs).toHaveLength(4);
    expect(reqs.slice(0, 3).every((r) => r.closed)).toBe(true);
    reqs.at(-1)!.oneose?.();
    expect(state.messagesStatusByGroup.get().g).toBe('empty-confirmed');
    expect(queries).toHaveLength(1);
    expect(m.retry.attempts('g')).toBeNull();
  });

  it('a message cancels the ladder and settles the channel', () => {
    const { m, state, reqs } = setup();
    m.stream.subscribe('g');
    reqs[0].oneose?.();
    expect(m.retry.attempts('g')).toBe(0);
    reqs[0].onevent(msg('m1'));
    expect(state.messagesStatusByGroup.get().g).toBe('has-messages');
    expect(m.retry.attempts('g')).toBeNull();
    expect(state.messagesByGroup.get().g.map((x) => x.id)).toEqual(['m1']);
  });

  it('queues background channels, caps them, and lets the active channel jump the queue', () => {
    const { m, state, reqs } = setup();
    m.queue.setActiveGroup('active');
    for (let i = 0; i < MAX_BACKGROUND_MESSAGE_STREAMS + 3; i++) m.queue.queue(`bg${i}`);
    m.queue.queue('active');
    expect(reqs.map((r) => r.filter['#h']?.[0])).toEqual(['active']);
    reqs[0].oneose?.();
    vi.advanceTimersByTime(80);
    vi.advanceTimersByTime(80);
    vi.advanceTimersByTime(80);
    const background = [...state.subscribedGroups].filter((g) => g !== 'active');
    expect(background).toHaveLength(MAX_BACKGROUND_MESSAGE_STREAMS);
  });

  it('paints a sent message at once, replaces it with the published event, and marks a refusal failed', async () => {
    const { m, state, published, failPublish } = setup();
    void m.sendMessage('g', 'hello');
    expect(state.messagesByGroup.get().g[0]).toMatchObject({ pending: true, content: 'hello' });
    await vi.runAllTimersAsync();
    expect(published).toHaveLength(1);
    expect(state.messagesByGroup.get().g).toEqual([expect.objectContaining({ id: 'id-1', content: 'hello' })]);
    failPublish(true);
    await m.sendMessage('g', 'again');
    await vi.runAllTimersAsync();
    const failed = state.messagesByGroup.get().g.find((x) => x.content === 'again');
    expect(failed).toMatchObject({ failed: true, pending: false });
  });

  it('the lifecycle hooks clear exactly their share of the state', () => {
    const { m, state } = setup();
    m.queue.setActiveGroup('g');
    m.stream.subscribe('g');
    const hooks = m.lifecycle();
    expect(hooks.subscribedGroups()).toEqual(['g']);
    expect(hooks.activeGroupId()).toBe('g');
    hooks.forgetSubscriptions();
    hooks.resetStatus();
    hooks.clearTimers();
    hooks.clearActiveGroup();
    expect(state.subscribedGroups.size).toBe(0);
    expect(state.messagesStatusByGroup.get()).toEqual({});
    expect(state.priorityDeadline).toBe(0);
    expect(state.activeGroupId).toBeNull();
  });
});

describe('exact message loading', () => {
  const target = 'a'.repeat(64);
  it('does not query a partial message ID or a missing channel from a reply or deep link', async () => {
    const { ctx, m } = setup();
    const query = vi.spyOn(ctx, 'queryRelaysWithConfidence');
    expect(await m.ingestor.ensureMessage('g', target.slice(0, 15))).toBe(false);
    expect(await m.ingestor.ensureMessage('', target)).toBe(false);
    expect(query).not.toHaveBeenCalled();
  });

  it('retires an unloaded mention on a matching author deletion, scoped to the channel', () => {
    const { m } = setup();
    const notifications = useNotificationsStore.getState();
    notifications.reset();
    notifications.pushMention({ relay: RELAY, id: 'old', channelId: 'g', createdAt: 2000, senderPubkey: 'author', preview: 'hi' });
    m.removeDeleted('g', new Set(['old']), 'other');
    m.removeDeleted('other', new Set(['old']), null);
    expect(getUnreadMentionCount(RELAY)).toBe(1);
    m.removeDeleted('g', new Set(['old']), 'author');
    expect(getUnreadMentionCount(RELAY)).toBe(0);
    notifications.reset();
  });

  it('fetches old messages by id and channel from the active relay and ingests them', async () => {
    const { ctx, m, state } = setup();
    const query = vi.spyOn(ctx, 'queryRelaysWithConfidence').mockResolvedValue({ events: [msg(target, 1)], complete: true });
    expect(await m.ingestor.ensureMessage('g', target)).toBe(true);
    expect(query).toHaveBeenCalledWith([RELAY], { kinds: [9], ids: [target], '#h': ['g'], limit: 1 }, 5000, { cache: 'fresh' });
    expect(state.messagesByGroup.get().g[0].id).toBe(target);
    query.mockClear();
    expect(await m.ingestor.ensureMessage('g', target)).toBe(true);
    expect(query).not.toHaveBeenCalled();
    m.lifecycle().clearFlushers();
  });

  it.each([
    { ...msg(target), id: 'b'.repeat(64) },
    { ...msg(target), kind: 1 },
    { ...msg(target), tags: [['h', 'other-channel']] },
  ])('does not ingest a mismatched relay response: %j', async event => {
    const { ctx, m, state } = setup();
    vi.spyOn(ctx, 'queryRelaysWithConfidence').mockResolvedValue({ events: [event], complete: true });
    expect(await m.ingestor.ensureMessage('g', target)).toBe(false);
    expect(state.messagesByGroup.get()).toEqual({});
  });

  it('drops query results after a relay or session reset', async () => {
    const { ctx, m, state } = setup();
    vi.spyOn(ctx, 'queryRelaysWithConfidence').mockImplementation(async () => {
      state.epoch++;
      ctx.currentRelayUrl.set('wss://other.test');
      return { events: [msg(target)], complete: true };
    });
    expect(await m.ingestor.ensureMessage('g', target)).toBe(false);
    expect(state.messagesByGroup.get()).toEqual({});
  });

  it('keeps paging from the live window after a search retrieves an isolated old message', async () => {
    const { ctx, m, state } = setup();
    m.ingestor.ingest('g', msg('live', 100));
    const query = vi.spyOn(ctx, 'queryRelaysWithConfidence')
      .mockResolvedValueOnce({ events: [msg(target, 10)], complete: true })
      .mockResolvedValueOnce({ events: [msg('middle', 60)], complete: true })
      .mockResolvedValueOnce({ events: [msg(target, 10), msg('nearby', 20)], complete: true })
      .mockResolvedValueOnce({ events: [], complete: true });
    await m.ingestor.ensureMessage('g', target);
    expect(await m.ingestor.loadMore('g')).toBe('added');
    expect(await m.ingestor.loadMore('g')).toBe('added');
    expect(await m.ingestor.loadMore('g')).toBe('end');
    expect(query.mock.calls.slice(1).map(call => call[1].until)).toEqual([99, 59, 9]);
    expect(state.messagesByGroup.get().g.map(row => row.id)).toEqual([target, 'nearby', 'middle', 'live']);
    m.lifecycle().clearFlushers();
  });
});

it.each([{ moderated: true }, { deleted: true }])('does not resurrect a removed notification target: %j', async options => {
  const { ctx, m, state } = setup(options);
  const removed = 'c'.repeat(64);
  vi.spyOn(ctx, 'queryRelaysWithConfidence').mockResolvedValue({ events: [msg(removed)], complete: true });
  expect(await m.ingestor.ensureMessage('g', removed)).toBe(false);
  expect(state.messagesByGroup.get()).toEqual({});
});
