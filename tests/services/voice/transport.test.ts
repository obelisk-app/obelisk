/**
 * Tests for the Nostr-relay transport layer of voice channels.
 *
 * The bridge (`@/services/nostr-bridge/facade/client`) is mocked with a thin in-memory
 * implementation that captures `publishEvent` calls and replays them to
 * matching subscribers. This lets us drive presence + signal flows without
 * spinning up a real relay.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KIND_VOICE_PRESENCE, KIND_VOICE_SIGNAL } from '@/constants/nostr/nip-kinds';

interface FakeEvent {
  pubkey: string;
  kind: number;
  content: string;
  tags: string[][];
  created_at: number;
  id?: string;
  sig?: string;
}

interface SubFilter { kinds?: number[]; '#e'?: string[]; '#p'?: string[]; since?: number }

const bridgeFake = vi.hoisted(() => {
  const subs: { filter: SubFilter; sink: (ev: FakeEvent) => void }[] = [];
  let nextEventCreatedAt = Math.floor(Date.now() / 1000);
  let selfPubkey = 'self-pk';

  function matches(filter: SubFilter, ev: FakeEvent): boolean {
    if (filter.kinds && !filter.kinds.includes(ev.kind)) return false;
    if (filter['#e']) {
      const eTags = ev.tags.filter((t) => t[0] === 'e').map((t) => t[1]);
      if (!filter['#e'].some((c) => eTags.includes(c))) return false;
    }
    if (filter['#p']) {
      const pTags = ev.tags.filter((t) => t[0] === 'p').map((t) => t[1]);
      if (!filter['#p'].some((p) => pTags.includes(p))) return false;
    }
    return true;
  }

  const impl = {
    getPublicKey: () => selfPubkey,
    publishEvent: vi.fn(async (input: { kind: number; content: string; tags: string[][] }) => {
      const createdAt = nextEventCreatedAt++;
      const ev: FakeEvent = {
        pubkey: selfPubkey,
        kind: input.kind,
        content: input.content,
        tags: input.tags,
        created_at: createdAt,
        id: `fake-id-${createdAt}`,
      };
      // Synchronous fan-out, simpler to test than queueMicrotask.
      for (const s of subs) if (matches(s.filter, ev)) s.sink(ev);
    }),
    subscribeFilter: vi.fn((filter: SubFilter, sink: (ev: FakeEvent) => void) => {
      const sub = { filter, sink };
      subs.push(sub);
      return () => { const i = subs.indexOf(sub); if (i >= 0) subs.splice(i, 1); };
    }),
    // Same signature; in production this version wraps the sub with a
    // 5-second EVENT/EOSE watchdog and exponential-backoff retry.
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
    /** A relay that ignores tag filters on ephemeral kinds: kind match only. */
    injectIgnoringTags: (ev: FakeEvent) => {
      for (const s of subs) if (!s.filter.kinds || s.filter.kinds.includes(ev.kind)) s.sink(ev);
    },
    setSelf: (pk: string) => { selfPubkey = pk; },
    advanceClock: (s: number) => { nextEventCreatedAt += s; },
    setClock: (t: number) => { nextEventCreatedAt = t; },
    reset: () => {
      subs.length = 0;
      nextEventCreatedAt = Math.floor(Date.now() / 1000);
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
  publishLeavePresence,
  subscribeRoster,
  sendSignal,
  subscribeSignals,
  getSelfPubkey,
  createVoiceTransport,
} from '@/services/voice/transport';

beforeEach(() => {
  bridgeFake.reset();
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('publishPresenceBeacon', () => {
  it('refuses a pending beacon, subscription or goodbye after an account switch', async () => {
    const transport = createVoiceTransport({ owner: 'self-pk' });
    const beacon = transport.publishPresenceBeacon('ch');
    bridgeFake.setSelf('second');
    await expect(beacon).rejects.toThrow('Voice session ended');
    await expect(transport.subscribeRoster('ch', vi.fn())).rejects.toThrow('Voice session ended');
    await expect(transport.publishLeavePresence('ch')).rejects.toThrow('Voice session ended');
    expect(bridgeFake.impl.publishEvent).not.toHaveBeenCalled();
    expect(bridgeFake.impl.subscribeVoiceFilterWatched).not.toHaveBeenCalled();
  });

  it('keeps an in-flight beacon bound to its owner through the AUTH retry', async () => {
    const transport = createVoiceTransport({ owner: 'self-pk', browserHost: 'self-pk' });
    await transport.publishPresenceBeacon('ch');
    const opts = (bridgeFake.impl.publishEvent.mock.calls[0] as unknown[])[1] as { assertCurrent(): void };
    opts.assertCurrent();
    bridgeFake.setSelf('second');
    expect(opts.assertCurrent).toThrow('Voice session ended');
  });

  it('publishes a kind 20078 with channel tag and expiration', async () => {
    bridgeFake.setClock(1_000_000);
    await publishPresenceBeacon('ch1');
    expect(bridgeFake.impl.publishEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: KIND_VOICE_PRESENCE,
        tags: expect.arrayContaining([
          ['e', 'ch1'],
          ['t', 'obelisk-voice-presence'],
        ]),
      }),
      { authRetryOnRestricted: true },
    );
    const call = bridgeFake.impl.publishEvent.mock.calls[0][0] as { tags: string[][] };
    const exp = call.tags.find((t) => t[0] === 'expiration');
    expect(exp).toBeDefined();
    expect(parseInt(exp![1], 10)).toBeGreaterThan(0);
  });
});

describe('publishLeavePresence', () => {
  it('publishes a terminal kind 20078 leave beacon that a NIP-40 relay still delivers', async () => {
    await publishLeavePresence('ch1');

    expect(bridgeFake.impl.publishEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: KIND_VOICE_PRESENCE,
        content: '',
        tags: expect.arrayContaining([
          ['e', 'ch1'],
          ['t', 'obelisk-voice-presence'],
          ['status', 'left'],
        ]),
      }),
      { authRetryOnRestricted: true },
    );
    // Already-expired events are dropped by NIP-40 relays before delivery,
    // so the leave must expire shortly *after* now, well inside the TTL.
    const call = bridgeFake.impl.publishEvent.mock.calls[0][0] as { tags: string[][] };
    const exp = parseInt(call.tags.find((t) => t[0] === 'expiration')![1], 10);
    const now = Math.floor(Date.now() / 1000);
    expect(exp).toBeGreaterThan(now);
    expect(exp).toBeLessThanOrEqual(now + 15);
  });
});

describe('pinned relay voice transport', () => {
  it('publishes beacons to the origin relay only', async () => {
    const transport = createVoiceTransport({ relayUrl: 'wss://origin.example' });
    await transport.publishPresenceBeacon('ch1');
    expect(bridgeFake.impl.publishEvent).toHaveBeenCalledWith(
      expect.objectContaining({ kind: KIND_VOICE_PRESENCE }),
      { extraRelays: ['wss://origin.example'], mode: 'replace', authRetryOnRestricted: true },
    );
  });

  it('pins roster and signal subscriptions to the origin relay', async () => {
    const transport = createVoiceTransport({ relayUrl: 'wss://origin.example' });
    const unsubRoster = await transport.subscribeRoster('ch1', () => {});
    const unsubSignals = await transport.subscribeSignals('ch1', 'me', () => {});

    expect(bridgeFake.impl.subscribeVoiceFilterWatched).toHaveBeenNthCalledWith(
      1,
      { kinds: [KIND_VOICE_PRESENCE], '#e': ['ch1'] },
      expect.any(Function),
      expect.objectContaining({
        relays: ['wss://origin.example'],
        relayMode: 'replace',
        affectsRelayAccess: false,
        answerAuth: true,
        onQuotaOrRateLimitClose: expect.any(Function),
      }),
    );
    expect(bridgeFake.impl.subscribeVoiceFilterWatched).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ kinds: [KIND_VOICE_SIGNAL], '#p': ['me'] }),
      expect.any(Function),
      expect.objectContaining({
        relays: ['wss://origin.example'],
        relayMode: 'replace',
        affectsRelayAccess: false,
        answerAuth: true,
        onQuotaOrRateLimitClose: expect.any(Function),
      }),
    );

    unsubRoster();
    unsubSignals();
  });

  it('publishes signals to the origin relay only', async () => {
    const transport = createVoiceTransport({ relayUrl: 'wss://origin.example' });
    await transport.sendSignal('ch1', 'recipient-pk', { type: 'bye', sessionId: 's1', seq: 1 });
    expect(bridgeFake.impl.publishEvent).toHaveBeenCalledWith(
      expect.objectContaining({ kind: KIND_VOICE_SIGNAL }),
      { extraRelays: ['wss://origin.example'], mode: 'replace', authRetryOnRestricted: true },
    );
  });

  it('lets negotiation signals wait at most 15 s for the signer, but not byes', async () => {
    const transport = createVoiceTransport({ relayUrl: 'wss://origin.example' });
    await transport.sendSignal('ch1', 'recipient-pk', { type: 'offer', sdp: 'v=0', sessionId: 's1', seq: 1 });
    await transport.sendSignal('ch1', 'recipient-pk', { type: 'bye', sessionId: 's1', seq: 2 });
    const [offerOpts, byeOpts] = bridgeFake.impl.publishEvent.mock.calls.map((c) => (c as unknown[])[1]);
    expect(offerOpts).toMatchObject({ signStartDeadlineMs: 15_000 });
    expect(byeOpts).not.toHaveProperty('signStartDeadlineMs');
  });

  it('publishes leave beacons to the origin relay only', async () => {
    const transport = createVoiceTransport({ relayUrl: 'wss://origin.example' });
    await transport.publishLeavePresence('ch1');
    expect(bridgeFake.impl.publishEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: KIND_VOICE_PRESENCE,
        tags: expect.arrayContaining([['status', 'left']]),
      }),
      { extraRelays: ['wss://origin.example'], mode: 'replace', authRetryOnRestricted: true },
    );
  });
});

describe('voice subs use the dedicated watched variant for relay-drop recovery', () => {
  it('subscribeRoster goes through subscribeVoiceFilterWatched, not the raw subscribeFilter', async () => {
    // The raw `subscribeFilter` runs once and dies silently when the relay's
    // WebSocket drops mid-call (network blip, server restart). The watched
    // variant has a 5s no-EVENT/EOSE watchdog with exponential-backoff retry,
    // so beacons resume flowing after the WS comes back. Regression guard
    // against the bug where one browser logs "WebSocket already in
    // CLOSING/CLOSED" while another never sees a new joiner.
    const unsub = await subscribeRoster('ch1', () => {});
    expect(bridgeFake.impl.subscribeVoiceFilterWatched).toHaveBeenCalled();
    expect(bridgeFake.impl.subscribeFilter).not.toHaveBeenCalled();
    unsub();
  });

  it('subscribeSignals goes through subscribeVoiceFilterWatched', async () => {
    const unsub = await subscribeSignals('ch1', 'me', () => {});
    expect(bridgeFake.impl.subscribeVoiceFilterWatched).toHaveBeenCalled();
    expect(bridgeFake.impl.subscribeFilter).not.toHaveBeenCalled();
    unsub();
  });
});

describe('subscribeRoster', () => {
  it('emits live roster on each beacon', async () => {
    const events: ReturnType<Parameters<typeof subscribeRoster>[1]> extends void ? unknown[] : never[] = [];
    let lastRoster: { pubkey: string }[] = [];
    const unsub = await subscribeRoster('ch1', (r) => { lastRoster = r; events.push(r); });

    bridgeFake.inject({
      pubkey: 'p1', kind: KIND_VOICE_PRESENCE, content: '',
      tags: [['e', 'ch1'], ['expiration', String(Math.floor(Date.now() / 1000) + 30)]],
      created_at: Math.floor(Date.now() / 1000),
    });

    expect(lastRoster.map((p) => p.pubkey)).toEqual(['p1']);
    unsub();
  });

  it('recognizes only the exact interactive signer marker on that participant', async () => {
    let roster: { pubkey: string; interactiveSigner?: boolean }[] = [];
    const unsub = await subscribeRoster('ch1', r => { roster = r; });
    const now = Math.floor(Date.now() / 1000);
    for (const [key, marker] of [['mobile', 'interactive'], ['ordinary', 'local'], ['unbounded', '999999999']]) {
      bridgeFake.inject({ pubkey: key, kind: KIND_VOICE_PRESENCE, content: '', created_at: now, tags: [['e', 'ch1'], ['expiration', String(now + 180)], ['signer', marker]] });
    }
    expect(roster.map(p => [p.pubkey, p.interactiveSigner])).toEqual([['mobile', true], ['ordinary', false], ['unbounded', false]]);
    unsub();
  });

  it('parses marked mesh test peer beacons', async () => {
    let lastRoster: { pubkey: string; isMeshTestPeer?: boolean }[] = [];
    const unsub = await subscribeRoster('ch1', (r) => { lastRoster = r; });
    const now = Math.floor(Date.now() / 1000);

    bridgeFake.inject({
      pubkey: 'p-test', kind: KIND_VOICE_PRESENCE, content: '',
      tags: [
        ['e', 'ch1'],
        ['client', 'obelisk-mesh-test-peer'],
        ['test-peer', 'mesh'],
        ['expiration', String(now + 30)],
      ],
      created_at: now,
    });

    expect(lastRoster).toHaveLength(1);
    expect(lastRoster[0].isMeshTestPeer).toBe(true);
    unsub();
  });

  it('ignores beacons for other channels after broad kind-only delivery', async () => {
    let lastRoster: { pubkey: string }[] = [];
    const unsub = await subscribeRoster('ch1', (r) => { lastRoster = r; });
    const now = Math.floor(Date.now() / 1000);

    bridgeFake.injectIgnoringTags({
      pubkey: 'p-other', kind: KIND_VOICE_PRESENCE, content: '',
      tags: [['e', 'other-channel'], ['expiration', String(now + 30)]],
      created_at: now,
    });

    expect(lastRoster).toEqual([]);
    unsub();
  });

  it('drops expired beacons', async () => {
    let lastRoster: { pubkey: string }[] = [];
    const unsub = await subscribeRoster('ch1', (r) => { lastRoster = r; });

    const now = Math.floor(Date.now() / 1000);
    bridgeFake.inject({
      pubkey: 'p1', kind: KIND_VOICE_PRESENCE, content: '',
      tags: [['e', 'ch1'], ['expiration', String(now - 1)]],
      created_at: now - 60,
    });

    expect(lastRoster).toEqual([]);
    unsub();
  });

  it('lets terminal leave beacons remove a same-second active beacon', async () => {
    let lastRoster: { pubkey: string }[] = [];
    const unsub = await subscribeRoster('ch1', (r) => { lastRoster = r; });
    const now = Math.floor(Date.now() / 1000);

    bridgeFake.inject({
      pubkey: 'p1', kind: KIND_VOICE_PRESENCE, content: '',
      tags: [['e', 'ch1'], ['t', 'obelisk-voice-presence'], ['expiration', String(now + 30)]],
      created_at: now,
    });
    expect(lastRoster.map((p) => p.pubkey)).toEqual(['p1']);

    bridgeFake.inject({
      pubkey: 'p1', kind: KIND_VOICE_PRESENCE, content: '',
      tags: [['e', 'ch1'], ['t', 'obelisk-voice-presence'], ['status', 'left'], ['expiration', String(now + 10)]],
      created_at: now,
    });
    expect(lastRoster).toEqual([]);

    bridgeFake.inject({
      pubkey: 'p1', kind: KIND_VOICE_PRESENCE, content: '',
      tags: [['e', 'ch1'], ['t', 'obelisk-voice-presence'], ['expiration', String(now + 30)]],
      created_at: now,
    });
    expect(lastRoster).toEqual([]);
    unsub();
  });

  it('keeps only the newest beacon per pubkey', async () => {
    let lastRoster: { pubkey: string; createdAt: number }[] = [];
    const unsub = await subscribeRoster('ch1', (r) => { lastRoster = r; });
    const now = Math.floor(Date.now() / 1000);

    bridgeFake.inject({ pubkey: 'p1', kind: KIND_VOICE_PRESENCE, content: '',
      tags: [['e', 'ch1'], ['expiration', String(now + 30)]], created_at: now - 5 });
    bridgeFake.inject({ pubkey: 'p1', kind: KIND_VOICE_PRESENCE, content: '',
      tags: [['e', 'ch1'], ['expiration', String(now + 30)]], created_at: now });

    expect(lastRoster).toHaveLength(1);
    expect(lastRoster[0].createdAt).toBe(now);
    unsub();
  });

  it('ignores out-of-order older beacons', async () => {
    let lastRoster: { pubkey: string; createdAt: number }[] = [];
    const unsub = await subscribeRoster('ch1', (r) => { lastRoster = r; });
    const now = Math.floor(Date.now() / 1000);

    bridgeFake.inject({ pubkey: 'p1', kind: KIND_VOICE_PRESENCE, content: '',
      tags: [['e', 'ch1'], ['expiration', String(now + 30)]], created_at: now });
    bridgeFake.inject({ pubkey: 'p1', kind: KIND_VOICE_PRESENCE, content: '',
      tags: [['e', 'ch1'], ['expiration', String(now + 30)]], created_at: now - 10 });

    expect(lastRoster[0].createdAt).toBe(now); // newer wins
    unsub();
  });
});

describe('signal addressing', () => {
  it('requires one hosted room and one signal recipient even on broad relay delivery', async () => {
    const receive = vi.fn(), roster = vi.fn();
    const transport = createVoiceTransport({ owner: 'self-pk', browserHost: 'A' });
    const stopSignals = await transport.subscribeSignals('ch', 'self-pk', receive);
    const stopRoster = await transport.subscribeRoster('ch', roster);
    roster.mockClear();
    const tags = [['e', 'hosted:ch'], ['browser-host', 'A']];
    const send = (kind: number, extra: string[][]) => bridgeFake.injectIgnoringTags({
      pubkey: 'A', kind, tags: [...tags, ...extra], created_at: Math.floor(Date.now() / 1000),
      content: JSON.stringify({ type: 'bye', byeReason: 'local-leave', sessionId: 'old', seq: 1 }),
    });
    const me = ['p', 'self-pk'];
    for (const tag of [['e', 'hosted:other'], ['browser-host', 'B']]) {
      send(KIND_VOICE_PRESENCE, [tag]);
      send(KIND_VOICE_SIGNAL, [me, tag]);
    }
    send(KIND_VOICE_SIGNAL, []);
    send(KIND_VOICE_SIGNAL, [me, ['p', 'someone-else']]);
    expect(receive).not.toHaveBeenCalled();
    expect(roster).not.toHaveBeenCalled();
    send(KIND_VOICE_SIGNAL, [me]);
    send(KIND_VOICE_PRESENCE, [me, ['p', 'someone-else']]);
    expect(roster).toHaveBeenCalledTimes(1);
    expect(receive).toHaveBeenCalledTimes(1);
    bridgeFake.setSelf('second');
    send(KIND_VOICE_SIGNAL, [me]);
    expect(receive).toHaveBeenCalledTimes(1);
    stopSignals();
    stopRoster();
  });

  it('sendSignal publishes a kind 25050 directed to the recipient', async () => {
    await sendSignal('ch1', 'recipient-pk', { type: 'offer', sdp: 'v=0', sessionId: 's1', seq: 1 });
    expect(bridgeFake.impl.publishEvent).toHaveBeenCalled();
    const call = bridgeFake.impl.publishEvent.mock.calls[0][0] as { kind: number; tags: string[][]; content: string };
    expect(call.kind).toBe(KIND_VOICE_SIGNAL);
    expect(call.tags).toEqual(expect.arrayContaining([
      ['p', 'recipient-pk'],
      ['e', 'ch1'],
    ]));
    expect(JSON.parse(call.content)).toMatchObject({ type: 'offer', sdp: 'v=0' });
  });

  it('subscribeSignals filters by p-tag and ignores self-published events', async () => {
    bridgeFake.setSelf('me');
    const got: { from: string; payload: { type: string } }[] = [];
    const unsub = await subscribeSignals('ch1', 'me', (from, p) => { got.push({ from, payload: p as { type: string } }); });

    // Event addressed to us: should pass.
    bridgeFake.inject({
      pubkey: 'peer1', kind: KIND_VOICE_SIGNAL,
      content: JSON.stringify({ type: 'offer', sdp: 'v=0', sessionId: 's', seq: 1 }),
      tags: [['e', 'ch1'], ['p', 'me']],
      created_at: Math.floor(Date.now() / 1000),
    });
    // Event for another channel: should be dropped even from a relay
    // that ignores the REQ's tag filter on ephemeral kinds.
    bridgeFake.injectIgnoringTags({
      pubkey: 'peer1', kind: KIND_VOICE_SIGNAL,
      content: JSON.stringify({ type: 'offer', sdp: 'v=0', sessionId: 's', seq: 4 }),
      tags: [['e', 'other-channel'], ['p', 'me']],
      created_at: Math.floor(Date.now() / 1000),
    });
    // Event addressed to someone else: should be dropped, same reason.
    bridgeFake.injectIgnoringTags({
      pubkey: 'peer1', kind: KIND_VOICE_SIGNAL,
      content: JSON.stringify({ type: 'offer', sdp: 'v=0', sessionId: 's', seq: 2 }),
      tags: [['e', 'ch1'], ['p', 'someone-else']],
      created_at: Math.floor(Date.now() / 1000),
    });
    // Self-published: should be dropped.
    bridgeFake.inject({
      pubkey: 'me', kind: KIND_VOICE_SIGNAL,
      content: JSON.stringify({ type: 'offer', sdp: 'v=0', sessionId: 's', seq: 3 }),
      tags: [['e', 'ch1'], ['p', 'me']],
      created_at: Math.floor(Date.now() / 1000),
    });

    expect(got).toHaveLength(1);
    expect(got[0].from).toBe('peer1');
    unsub();
  });

  it('subscribeSignals tolerates malformed JSON', async () => {
    const got: unknown[] = [];
    const unsub = await subscribeSignals('ch1', 'me', (_from, p) => { got.push(p); });
    bridgeFake.inject({
      pubkey: 'peer1', kind: KIND_VOICE_SIGNAL,
      content: '{not-valid-json',
      tags: [['e', 'ch1'], ['p', 'me']],
      created_at: Math.floor(Date.now() / 1000),
    });
    expect(got).toHaveLength(0);
    unsub();
  });

  it('subscribeSignals drops duplicate relay deliveries with the same event id', async () => {
    const got: unknown[] = [];
    const unsub = await subscribeSignals('ch1', 'me', (_from, p) => { got.push(p); });
    const ev = {
      id: 'same-event-id',
      pubkey: 'peer1',
      kind: KIND_VOICE_SIGNAL,
      content: JSON.stringify({ type: 'ice', candidates: [{ candidate: 'fake', sdpMid: '0' }], sessionId: 's', seq: 1 }),
      tags: [['e', 'ch1'], ['p', 'me']],
      created_at: Math.floor(Date.now() / 1000),
    };
    bridgeFake.inject(ev);
    bridgeFake.inject(ev);
    expect(got).toHaveLength(1);
    unsub();
  });
});

describe('getSelfPubkey', () => {
  it('returns the bridge identity', () => {
    bridgeFake.setSelf('hex-self');
    expect(getSelfPubkey()).toBe('hex-self');
  });
});
