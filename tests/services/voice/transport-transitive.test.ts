/**
 * Transitive-discovery tests for the voice transport.
 *
 * Even when a peer's own presence beacon is dropped by every relay we
 * subscribe to, we should still discover them, provided some OTHER peer
 * in the channel mentions them in their beacon's `p` tags. That's what
 * makes the mesh converge on flaky relays.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KIND_VOICE_PRESENCE } from '@/constants/nostr/nip-kinds';

interface FakeEvent {
  pubkey: string;
  kind: number;
  content: string;
  tags: string[][];
  created_at: number;
}

interface SubFilter { kinds?: number[]; '#e'?: string[]; '#p'?: string[]; since?: number }

const bridgeFake = vi.hoisted(() => {
  const subs: { filter: SubFilter; sink: (ev: FakeEvent) => void }[] = [];
  let selfPubkey = 'self-pk';

  function matches(filter: SubFilter, ev: FakeEvent): boolean {
    if (filter.kinds && !filter.kinds.includes(ev.kind)) return false;
    if (filter['#e']) {
      const eTags = ev.tags.filter((t) => t[0] === 'e').map((t) => t[1]);
      if (!filter['#e'].some((c) => eTags.includes(c))) return false;
    }
    return true;
  }

  const impl = {
    getPublicKey: () => selfPubkey,
    publishEvent: vi.fn(async (_input: { kind: number; content: string; tags: string[][] }) => {}),
    subscribeFilter: vi.fn((filter: SubFilter, sink: (ev: FakeEvent) => void) => {
      const sub = { filter, sink };
      subs.push(sub);
      return () => { const i = subs.indexOf(sub); if (i >= 0) subs.splice(i, 1); };
    }),
    subscribeFilterWatched: vi.fn((filter: SubFilter, sink: (ev: FakeEvent) => void) => {
      const sub = { filter, sink };
      subs.push(sub);
      return () => { const i = subs.indexOf(sub); if (i >= 0) subs.splice(i, 1); };
    }),
    subscribeVoiceFilterWatched: vi.fn((filter: SubFilter, sink: (ev: FakeEvent) => void) => {
      const sub = { filter, sink };
      subs.push(sub);
      return () => { const i = subs.indexOf(sub); if (i >= 0) subs.splice(i, 1); };
    }),
  };

  return {
    impl,
    inject: (ev: FakeEvent) => {
      for (const s of subs) if (matches(s.filter, ev)) s.sink(ev);
    },
    setSelf: (pk: string) => { selfPubkey = pk; },
    reset: () => {
      subs.length = 0;
      selfPubkey = 'self-pk';
      impl.publishEvent.mockClear();
      impl.subscribeFilter.mockClear();
      impl.subscribeFilterWatched.mockClear();
      impl.subscribeVoiceFilterWatched.mockClear();
    },
  };
});

vi.mock('@/services/nostr-bridge/facade/client', () => ({
  getBridge: vi.fn(async () => bridgeFake.impl),
  getBridgeImpl: vi.fn(() => bridgeFake.impl),
}));

import {
  publishPresenceBeacon,
  subscribeRoster,
  transitiveParticipants,
} from '@/services/voice/transport';
import type { VoicePresence } from '@/types/voice/protocol';

beforeEach(() => {
  bridgeFake.reset();
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('publishPresenceBeacon with connectedTo and known peers', () => {
  it('emits one p-tag per connected pubkey', async () => {
    await publishPresenceBeacon('ch1', ['peerA', 'peerB']);
    const call = bridgeFake.impl.publishEvent.mock.calls[0][0] as { tags: string[][] };
    const pTags = call.tags.filter((t) => t[0] === 'p').map((t) => t[1]);
    expect(pTags.sort()).toEqual(['peerA', 'peerB']);
  });

  it('dedups repeated pubkeys', async () => {
    await publishPresenceBeacon('ch1', ['peerA', 'peerA', 'peerB']);
    const call = bridgeFake.impl.publishEvent.mock.calls[0][0] as { tags: string[][] };
    const pTags = call.tags.filter((t) => t[0] === 'p').map((t) => t[1]);
    expect(pTags.sort()).toEqual(['peerA', 'peerB']);
  });

  it('emits peer tags for known peers plus connected peers', async () => {
    await publishPresenceBeacon('ch1', ['peerA'], ['peerB', 'peerA', 'peerB']);
    const call = bridgeFake.impl.publishEvent.mock.calls[0][0] as { tags: string[][] };
    const peerTags = call.tags.filter((t) => t[0] === 'peer').map((t) => t[1]);
    expect(peerTags.sort()).toEqual(['peerA', 'peerB']);
  });

  it('omits p-tags entirely when there are no connections', async () => {
    await publishPresenceBeacon('ch1');
    const call = bridgeFake.impl.publishEvent.mock.calls[0][0] as { tags: string[][] };
    const pTags = call.tags.filter((t) => t[0] === 'p');
    expect(pTags).toEqual([]);
  });
});

describe('subscribeRoster captures connectedTo and knownPeers', () => {
  it('distinguishes a fresh departure of the selected host from stale, unrelated and expired beacons', async () => {
    const observer = vi.fn();
    const unsub = await subscribeRoster('hosted:ch1', observer, { browserHost: 'A' });
    const now = Math.floor(Date.now() / 1000);
    const send = (pubkey: string, created_at: number, ttl: number, left = false) => bridgeFake.inject({
      pubkey, kind: KIND_VOICE_PRESENCE, content: '', created_at,
      tags: [['e', 'hosted:ch1'], ['browser-host', 'A'], ['expiration', String(now + ttl)], ...(left ? [['status', 'left']] : [])],
    });
    send('A', now - 5, 1);
    send('B', now, 10, true);
    send('A', now - 8, 10, true);
    vi.advanceTimersByTime(10_000);
    expect(observer).toHaveBeenLastCalledWith([]);
    send('A', now + 10, 30);
    send('A', now + 10, 5, true);
    expect(observer.mock.calls.every(args => args.length === 1)).toBe(true);
    send('A', now + 11, 35);
    send('A', now + 12, 20, true);
    expect(observer).toHaveBeenLastCalledWith([], 'A');
    unsub();
  });

  it('exposes the publisher\'s p-tag list as connectedTo', async () => {
    let last: VoicePresence[] = [];
    const unsub = await subscribeRoster('ch1', (r) => { last = r; });
    const now = Math.floor(Date.now() / 1000);

    bridgeFake.inject({
      pubkey: 'A', kind: KIND_VOICE_PRESENCE, content: '',
      tags: [
        ['e', 'ch1'],
        ['expiration', String(now + 30)],
        ['p', 'B'],
        ['p', 'C'],
      ],
      created_at: now,
    });

    expect(last).toHaveLength(1);
    expect(last[0].pubkey).toBe('A');
    expect(last[0].connectedTo).toEqual(['B', 'C']);
    unsub();
  });

  it('exposes peer tags as knownPeers and backfills connected p-tags', async () => {
    let last: VoicePresence[] = [];
    const unsub = await subscribeRoster('ch1', (r) => { last = r; });
    const now = Math.floor(Date.now() / 1000);

    bridgeFake.inject({
      pubkey: 'A', kind: KIND_VOICE_PRESENCE, content: '',
      tags: [['e', 'ch1'], ['expiration', String(now + 45)], ['p', 'B'], ['peer', 'C'], ['peer', 'A']],
      created_at: now,
    });

    expect(last[0].connectedTo).toEqual(['B']);
    expect([...(last[0].knownPeers ?? [])].sort()).toEqual(['B', 'C']);
    unsub();
  });

  it('drops a self-referential p-tag', async () => {
    let last: VoicePresence[] = [];
    const unsub = await subscribeRoster('ch1', (r) => { last = r; });
    const now = Math.floor(Date.now() / 1000);

    bridgeFake.inject({
      pubkey: 'A', kind: KIND_VOICE_PRESENCE, content: '',
      tags: [['e', 'ch1'], ['expiration', String(now + 30)], ['p', 'A'], ['p', 'B']],
      created_at: now,
    });

    expect(last[0].connectedTo).toEqual(['B']);
    unsub();
  });
});

describe('transitiveParticipants', () => {
  it('unions publishers with their connectedTo lists, not their knownPeers', () => {
    const now = Math.floor(Date.now() / 1000);
    const result = transitiveParticipants([
      { pubkey: 'A', channelId: 'ch1', createdAt: now, expiresAt: now + 45, connectedTo: ['B', 'C'], knownPeers: ['F'], videoTracks: [], isSfu: false },
      { pubkey: 'D', channelId: 'ch1', createdAt: now, expiresAt: now + 45, connectedTo: ['E'], knownPeers: [], videoTracks: [], isSfu: false },
    ]);
    expect(result.sort()).toEqual(['A', 'B', 'C', 'D', 'E']);
  });

  it('does not resurrect a departed peer that live peers still gossip', () => {
    // G left; its beacon expired and nobody holds a PC to it. A and B
    // still list it in `peer` tags (older clients re-gossip each other's
    // lists). It must not count as present; that was the ghost loop.
    const now = Math.floor(Date.now() / 1000);
    const result = transitiveParticipants([
      { pubkey: 'A', channelId: 'ch1', createdAt: now, expiresAt: now + 45, connectedTo: ['B'], knownPeers: ['B', 'G'], videoTracks: [], isSfu: false },
      { pubkey: 'B', channelId: 'ch1', createdAt: now, expiresAt: now + 45, connectedTo: ['A'], knownPeers: ['A', 'G'], videoTracks: [], isSfu: false },
    ]);
    expect(result.sort()).toEqual(['A', 'B']);
  });

  it('survives a missing publisher beacon when another peer mentions them', () => {
    // Scenario: E's beacon is dropped by every relay we subscribe to, but A
    // confirmed a live connection to E and announces it. We must still see
    // E in the participant set so VoiceClient dials them.
    const now = Math.floor(Date.now() / 1000);
    const result = transitiveParticipants([
      { pubkey: 'A', channelId: 'ch1', createdAt: now, expiresAt: now + 30, connectedTo: ['E'], videoTracks: [], isSfu: false },
      { pubkey: 'B', channelId: 'ch1', createdAt: now, expiresAt: now + 30, connectedTo: [], videoTracks: [], isSfu: false },
      { pubkey: 'C', channelId: 'ch1', createdAt: now, expiresAt: now + 30, connectedTo: [], videoTracks: [], isSfu: false },
    ]);
    expect(result).toContain('E');
  });

  it('returns empty for an empty roster', () => {
    expect(transitiveParticipants([])).toEqual([]);
  });
});
