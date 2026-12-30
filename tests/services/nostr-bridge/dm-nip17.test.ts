/**
 * NIP-17 DM adoption tests: covers the parts of the
 * `docs/features/direct-messages.md` migration that
 * `bridge.test.ts` / `optimistic-send.test.ts` don't already exercise:
 *
 *   - NIP-17 is the default send protocol and routes to the recipient's
 *     published kind-10050 inbox relays, not just the relay(s) we're on.
 *   - A received kind-1059 gift wrap ingests into the same `dmsByPeer`
 *     store as NIP-04, stamped `protocol: 'nip17'`.
 *   - The `NostrSigner` adapter (`getDmSigner`, private to the bridge)
 *     dispatches correctly for all three login methods: exercised
 *     indirectly by sending a NIP-17 DM under each and confirming the
 *     wire event is well-formed and independently decryptable.
 *   - Relay routing as a *privacy* control: which relays each of the two
 *     wraps reaches, that neither carries a volunteered NIP-42 identity,
 *     and that a missing inbox stops delivery before publishing.
 *
 * Mirrors `bridge.test.ts`'s FakePool (must implement subscribe, publish,
 * close, ensureRelay; see AGENTS.md's testing conventions) plus a local
 * `nostr-tools/nip46` mock whose BunkerSigner performs *real* crypto against
 * a fixed in-memory keypair, so the bunker path is exercised end-to-end
 * rather than stubbed into meaninglessness.
 */
import { inboxList } from '@tests/services/nostr-bridge/support/dm-inbox';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { warmBridgeModules } from '@tests/support/warm-bridge-modules';
import { generateSecretKey, getPublicKey, finalizeEvent, nip04, type Event as NostrEvent } from 'nostr-tools';
import { v2 as nip44 } from 'nostr-tools/nip44';
import { unregisterBridge } from '@/services/nostr-bridge/facade/bridge-slot';

const fake = vi.hoisted(() => {
  const state = {
    published: [] as Array<NostrEvent & { relays?: string[]; authed?: boolean }>,
    subscriptions: [] as Array<{ filter: Record<string, unknown>; sink: (ev: NostrEvent) => void }>,
    /**
     * Every publish attempt, accepted or not, in order, one per relay,
     * including the `authed` flag: whether the socket the event went out on
     * had authenticated as the user (NIP-42). The relay-privacy tests assert
     * on this rather than on `published`, because a refused attempt still
     * tells the relay something.
     */
    publishAttempts: [] as Array<{ event: NostrEvent; relays: string[]; authed: boolean }>,
    /** One socket per relay, the way a real pool keeps them. */
    sockets: new Map<string, FakeSocket>(),
    /**
     * Per-event publish veto. Returning a string rejects that publish with it
     * as the relay's reason, so a test can fail exactly one of the two gift
     * wraps a NIP-17 send produces. The second argument carries the publish
     * options, so a test can reject specifically the *unauthenticated*
     * attempt the way an `auth-required` relay does.
     */
    rejectPublish: null as null | ((ev: NostrEvent, opts: { authed: boolean }) => string | null),
  };

  function matches(f: Record<string, unknown>, ev: { kind: number; pubkey: string; tags: string[][] }): boolean {
    if (Array.isArray(f.kinds) && !(f.kinds as number[]).includes(ev.kind)) return false;
    if (Array.isArray(f.authors) && !(f.authors as string[]).includes(ev.pubkey)) return false;
    for (const k of Object.keys(f)) {
      if (!k.startsWith('#')) continue;
      const tag = k.slice(1);
      const wanted = f[k] as string[];
      const present = ev.tags.some((t) => t[0] === tag && wanted.includes(t[1]));
      if (!present) return false;
    }
    return true;
  }

  /**
   * A relay socket at the level the hub drives it. A relay that refuses with
   * `auth-required:` sends its NIP-42 challenge too (real relays send it on
   * connect; this one only when it matters), and `auth()` with a challenge
   * signs it and marks the socket authenticated. Whether an attempt is
   * `authed` is read from here, so only a real AUTH on that socket counts.
   */
  interface FakeSocket {
    connected: boolean;
    onauth?: unknown;
    onclose?: () => void;
    challenge?: string;
    authed: boolean;
    auth(sign: (template: unknown) => Promise<unknown>): Promise<string>;
  }

  /** The hub normalizes `wss://host` to `wss://host/`; the tests name relays without the slash. */
  const clean = (url: string): string => url.replace(/\/$/, '');

  function socket(url: string): FakeSocket {
    const key = clean(url);
    let s = state.sockets.get(key);
    if (!s) {
      const created: FakeSocket = {
        connected: true,
        authed: false,
        async auth(sign) {
          if (!created.challenge) throw new Error("can't perform auth, no challenge was received");
          await sign({ kind: 22242, created_at: 0, content: '', tags: [['relay', key], ['challenge', created.challenge]] });
          created.authed = true;
          return 'ok';
        },
      };
      s = created;
      state.sockets.set(key, s);
    }
    return s;
  }

  class FakePool {
    subscribe(
      relays: string[],
      filter: Record<string, unknown>,
      opts: { onevent: (ev: NostrEvent) => void; oneose?: () => void; onclose?: (reasons: string[]) => void },
    ) {
      const sub = { filter, sink: opts.onevent };
      state.subscriptions.push(sub);
      for (const ev of state.published) if (matches(filter, ev)) opts.onevent(ev);
      queueMicrotask(() => opts.oneose?.());
      return { close: () => { state.subscriptions = state.subscriptions.filter((s) => s !== sub); } };
    }
    publish(relays: string[], event: NostrEvent): Promise<string>[] {
      return relays.map((url) => {
        const sock = socket(url);
        const relay = clean(url);
        const authed = sock.authed;
        state.publishAttempts.push({ event, relays: [relay], authed });
        const reason = state.rejectPublish?.(event, { authed });
        if (reason) {
          if (reason.startsWith('auth-required:')) sock.challenge ??= 'challenge-' + relay;
          return Promise.reject(new Error(reason));
        }
        // The hub publishes one relay per call; keep one record per event
        // with every relay that took it.
        const seen = state.published.find((e) => e.id === event.id);
        if (seen) {
          if (!seen.relays?.includes(relay)) seen.relays = [...(seen.relays ?? []), relay];
          return Promise.resolve('ok');
        }
        state.published.push({ ...event, relays: [relay], authed });
        queueMicrotask(() => {
          for (const sub of state.subscriptions) if (matches(sub.filter, event)) sub.sink(event);
        });
        return Promise.resolve('ok');
      });
    }
    close(_relays: string[]): void {
      state.subscriptions = [];
    }
    async ensureRelay(url: string): Promise<FakeSocket> {
      return socket(url);
    }
    async querySync(_relays: string[], filter: Record<string, unknown>): Promise<NostrEvent[]> {
      return state.published.filter((ev) => matches(filter, ev));
    }
  }

  return { state, FakePool, matches };
});

vi.mock('nostr-tools', async (orig) => {
  const actual = (await orig()) as object;
  return { ...actual, SimplePool: fake.FakePool };
});

// A bunker mock that performs real NIP-04/NIP-44/signing crypto against a
// fixed remote keypair, so `withBunkerSigner` round-trips authentically
// instead of returning canned output: the same bar `getDmSigner`'s other
// two branches (nsec, nip07) are held to in this file.
const bunkerFake = vi.hoisted(() => {
  return { remoteSk: null as Uint8Array | null };
});

vi.mock('nostr-tools/nip46', async () => {
  const real = await vi.importActual<typeof import('nostr-tools')>('nostr-tools');
  const { v2: realNip44 } = await vi.importActual<typeof import('nostr-tools/nip44')>('nostr-tools/nip44');
  class BunkerSigner {
    async connect(): Promise<void> {}
    async getPublicKey(): Promise<string> {
      return real.getPublicKey(bunkerFake.remoteSk!);
    }
    async signEvent(template: Parameters<typeof real.finalizeEvent>[0]) {
      return real.finalizeEvent(template, bunkerFake.remoteSk!);
    }
    async nip04Encrypt(recipientPubkey: string, plaintext: string): Promise<string> {
      return real.nip04.encrypt(bunkerFake.remoteSk!, recipientPubkey, plaintext);
    }
    async nip04Decrypt(senderPubkey: string, ciphertext: string): Promise<string> {
      return real.nip04.decrypt(bunkerFake.remoteSk!, senderPubkey, ciphertext);
    }
    async nip44Encrypt(recipientPubkey: string, plaintext: string): Promise<string> {
      const key = realNip44.utils.getConversationKey(bunkerFake.remoteSk!, recipientPubkey);
      return realNip44.encrypt(plaintext, key);
    }
    async nip44Decrypt(senderPubkey: string, ciphertext: string): Promise<string> {
      const key = realNip44.utils.getConversationKey(bunkerFake.remoteSk!, senderPubkey);
      return realNip44.decrypt(ciphertext, key);
    }
    close(): void {}
    static fromBunker(_secret: Uint8Array, _bp: unknown, _opts: unknown) {
      return new BunkerSigner();
    }
  }
  return {
    BunkerSigner,
    parseBunkerInput: async (input: string) => {
      const match = input.match(/^bunker:\/\/([0-9a-f]{64})(?:\?(.*))?$/);
      if (!match) return null;
      const qs = new URLSearchParams(match[2] ?? '');
      return { pubkey: match[1], relays: qs.getAll('relay'), secret: qs.get('secret') };
    },
    createNostrConnectURI: () => 'nostrconnect://test',
  };
});

function bytesToHex(b: Uint8Array): string {
  return Array.from(b).map((x) => x.toString(16).padStart(2, '0')).join('');
}

function makeKeypair() {
  const sk = generateSecretKey();
  const pk = getPublicKey(sk);
  return { sk, skHex: bytesToHex(sk), pkHex: pk };
}

async function flush(times = 20) {
  for (let i = 0; i < times; i++) await Promise.resolve();
}

/**
 * The send path awaits a variable number of async hops before it publishes
 * (the post-quantum send-plan check, then whichever signer the login method
 * uses), so counting microtasks is not a reliable way to wait for the wrap.
 */
async function waitForWrap(): Promise<NostrEvent & { relays?: string[] }> {
  return vi.waitFor(
    () => {
      const wrap = fake.state.published.find((e) => e.kind === 1059);
      if (!wrap) throw new Error('no gift wrap published yet');
      return wrap;
    },
    { timeout: 5000, interval: 5 },
  );
}

warmBridgeModules();

beforeEach(() => {
  fake.state.published = [];
  fake.state.publishAttempts = [];
  fake.state.sockets.clear();
  fake.state.subscriptions = [];
  fake.state.rejectPublish = null;
  bunkerFake.remoteSk = null;
  // A fresh bridge per test: its globalThis slot survives the module reset,
  // so it is emptied here. The reset stays for the page RelayHub singleton and
  // the module-level stores the bridge writes to.
  unregisterBridge();
  vi.resetModules();
  delete (window as unknown as { nostr?: unknown }).nostr;
  if (typeof window !== 'undefined') window.localStorage.clear();
});

afterEach(async () => {
  const { getBridgeImpl } = await import('@/services/nostr-bridge/facade/client');
  getBridgeImpl()?.dispose();
  fake.state.published = [];
  fake.state.publishAttempts = [];
  fake.state.subscriptions = [];
  fake.state.rejectPublish = null;
});

/** Wait until `n` gift wraps have landed on the fake relay. */
async function waitForWraps(n: number): Promise<Array<NostrEvent & { relays?: string[] }>> {
  return vi.waitFor(
    () => {
      const wraps = fake.state.published.filter((e) => e.kind === 1059);
      if (wraps.length < n) throw new Error(`only ${wraps.length} of ${n} gift wraps published`);
      return wraps;
    },
    { timeout: 5000, interval: 5 },
  );
}

describe('NIP-17 send/receive', () => {
  it('sends NIP-17 by default and routes to the recipient\'s published inbox relays', async () => {
    const { getBridge } = await import('@/services/nostr-bridge/facade/client');
    const { setPreference } = await import('@/services/preferences/preferences');
    const alice = makeKeypair();
    const bob = makeKeypair();
    const bobInboxRelay = 'wss://bob-inbox.example';

    // Bob has published a kind-10050 pointing somewhere other than the
    // relay alice happens to be connected to.
    fake.state.published.push(
      finalizeEvent(
        { kind: 10050, created_at: 1, content: '', tags: [['relay', bobInboxRelay]] },
        bob.sk,
      ),
    );

    const bridge = await getBridge();
    await bridge.loginWithNsec(alice.skHex, alice.pkHex);
    setPreference('directMessagesEnabled', true);
    await bridge.unlockDirectMessages();
    bridge.subscribeDirectMessages(() => {});

    await bridge.sendDirectMessage(bob.pkHex, 'meet me at the obelisk');
    await waitForWrap();
    await vi.waitFor(() => {
      if (fake.state.published.filter((e) => e.kind === 1059).length < 2) {
        throw new Error('self-copy not published yet');
      }
    }, { timeout: 5000, interval: 5 });

    const wraps = fake.state.published.filter((e) => e.kind === 1059);
    const toBob = wraps.find((w) => w.tags.some((t) => t[0] === 'p' && t[1] === bob.pkHex));
    expect(toBob).toBeDefined();
    // Routed to bob's advertised inbox, not just alice's own relay.
    expect(toBob!.relays).toContain(bobInboxRelay);
    // Wire content is opaque: no plaintext, no NIP-04 fallback.
    for (const w of wraps) expect(w.content).not.toContain('meet me');
    expect(fake.state.published.filter((e) => e.kind === 4)).toHaveLength(0);
  });

  it('ingests a received gift wrap with protocol: nip17', async () => {
    const { getBridge } = await import('@/services/nostr-bridge/facade/client');
    const { setPreference } = await import('@/services/preferences/preferences');
    const { PrivateKeySigner } = await import('@nostr-wot/signers');
    const { buildChatMessage, sealAndGiftWrap } = await import('@nostr-wot/dm');
    const alice = makeKeypair();
    const bob = makeKeypair();

    // Alice seals + gift-wraps a message to bob using the SDK directly,
    // simulating an inbound DM from a wholly separate NIP-17 client.
    const aliceSigner = new PrivateKeySigner(alice.sk);
    const inner = buildChatMessage(alice.pkHex, bob.pkHex, 'hello bob');
    const wrap = await sealAndGiftWrap(aliceSigner, bob.pkHex, inner);
    fake.state.published.push(wrap);

    const bridge = await getBridge();
    await bridge.loginWithNsec(bob.skHex, bob.pkHex);
    setPreference('directMessagesEnabled', true);
    await bridge.unlockDirectMessages();

    let last: Readonly<Record<string, ReadonlyArray<{ content: string; outgoing: boolean; protocol?: string; pq?: boolean }>>> = {};
    bridge.subscribeDirectMessages((byPeer) => {
      const out: typeof last = {};
      for (const [k, v] of Object.entries(byPeer)) {
        (out as Record<string, unknown>)[k] = v.map((m) => ({ content: m.content, outgoing: m.outgoing, protocol: m.protocol, pq: m.pq }));
      }
      last = out;
    });
    await flush();

    const thread = last[alice.pkHex] ?? [];
    expect(thread).toHaveLength(1);
    expect(thread[0]).toMatchObject({ content: 'hello bob', outgoing: false, protocol: 'nip17', pq: false });
  });

  it('rejects a gift wrap whose rumor pubkey does not match the seal signer (forged authorship)', async () => {
    const { getBridge } = await import('@/services/nostr-bridge/facade/client');
    const { setPreference } = await import('@/services/preferences/preferences');
    const { PrivateKeySigner } = await import('@nostr-wot/signers');
    const { buildChatMessage, sealAndGiftWrap } = await import('@nostr-wot/dm');
    const alice = makeKeypair();
    const mallory = makeKeypair();
    const bob = makeKeypair();

    // Mallory seals a rumor that CLAIMS to be from alice.
    const mallorySigner = new PrivateKeySigner(mallory.sk);
    const forgedInner = buildChatMessage(alice.pkHex, bob.pkHex, 'not really from alice');
    const wrap = await sealAndGiftWrap(mallorySigner, bob.pkHex, forgedInner);
    fake.state.published.push(wrap);

    const bridge = await getBridge();
    await bridge.loginWithNsec(bob.skHex, bob.pkHex);
    setPreference('directMessagesEnabled', true);
    await bridge.unlockDirectMessages();

    let last: Readonly<Record<string, ReadonlyArray<{ content: string }>>> = {};
    bridge.subscribeDirectMessages((byPeer) => { last = byPeer as typeof last; });
    await flush();

    expect(last[alice.pkHex]).toBeUndefined();
    expect(last[mallory.pkHex]).toBeUndefined();
  });
});

describe('DM subscription survives a relay switch', () => {
  it('reopens the kind-1059 REQ after switchRelay without a remount', async () => {
    const { getBridge } = await import('@/services/nostr-bridge/facade/client');
    const { setPreference } = await import('@/services/preferences/preferences');
    const me = makeKeypair();
    const bridge = await getBridge();
    await bridge.loginWithNsec(me.skHex, me.pkHex);
    setPreference('directMessagesEnabled', true);
    await bridge.unlockDirectMessages();
    bridge.subscribeDirectMessages(() => {});
    const wrapSubs = () => fake.state.subscriptions.filter((s) =>
      (s.filter.kinds as number[] | undefined)?.includes(1059)
      && (s.filter['#p'] as string[] | undefined)?.includes(me.pkHex));
    expect(wrapSubs().length).toBeGreaterThan(0);

    await bridge.switchRelay('wss://another.example');
    await vi.waitFor(() => { if (wrapSubs().length === 0) throw new Error('1059 REQ not reopened'); }, { timeout: 5000, interval: 5 });
  });
});

describe('NIP-17 history across a real page reload', () => {
  it('a message opened before the reload is still in the thread after it', { timeout: 15_000 }, async () => {
    const { PrivateKeySigner } = await import('@nostr-wot/signers');
    const { buildChatMessage, sealAndGiftWrap } = await import('@nostr-wot/dm');
    const alice = makeKeypair();
    const bob = makeKeypair();
    fake.state.published.push(await sealAndGiftWrap(new PrivateKeySigner(alice.sk), bob.pkHex, buildChatMessage(alice.pkHex, bob.pkHex, 'before the reload')));

    const load = async () => {
      const { getBridge } = await import('@/services/nostr-bridge/facade/client');
      const { setPreference } = await import('@/services/preferences/preferences');
      const bridge = await getBridge();
      await bridge.loginWithNsec(bob.skHex, bob.pkHex);
      setPreference('directMessagesEnabled', true);
      await bridge.unlockDirectMessages();
      let thread: ReadonlyArray<{ content: string }> = [];
      bridge.subscribeDirectMessages((byPeer) => { thread = byPeer[alice.pkHex] ?? []; });
      await vi.waitFor(() => { if (thread.length === 0) throw new Error('not ingested'); }, { timeout: 3000, interval: 5 });
      return thread;
    };
    // The wrap ledger persists on a debounce, so whether the first session's
    // record of this wrap reaches localStorage before the "reload" is a
    // question of time. Own the clock: the ledger arms its timer under fake
    // timers and we fire it explicitly, so the persist runs on every machine
    // rather than within whatever 1500 real ms happened to cover. `vi.waitFor`
    // advances fake timers between polls, so `load` still settles.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      expect((await load())[0].content).toBe('before the reload');
      const { __INTERNAL } = await import('@/services/nostr-bridge/cache/wrap-ledger');
      await vi.advanceTimersByTimeAsync(__INTERNAL.PERSIST_DEBOUNCE_MS);
      const { getBridgeImpl } = await import('@/services/nostr-bridge/facade/client');
      getBridgeImpl()?.dispose();
    } finally {
      vi.useRealTimers();
    }
    // A reload: fresh modules and a fresh bridge, same localStorage.
    unregisterBridge();
    vi.resetModules();
    expect((await load())[0].content).toBe('before the reload');
  });
});

describe('NIP-17 kind-15 file messages', () => {
  const file = {
    url: 'https://blossom.example/abc',
    mimeType: 'image/png',
    algorithm: 'aes-gcm',
    key: 'ab'.repeat(32),
    nonce: 'cd'.repeat(12),
    x: 'ef'.repeat(32),
    size: 42,
    name: 'cat.png',
  };

  it('sends a kind-15 rumor carrying the decryption tags, sealed and wrapped', async () => {
    const { getBridge } = await import('@/services/nostr-bridge/facade/client');
    const { setPreference } = await import('@/services/preferences/preferences');
    const { PrivateKeySigner } = await import('@nostr-wot/signers');
    const { unwrapGiftWrap } = await import('@nostr-wot/dm');
    const alice = makeKeypair();
    const bob = makeKeypair();
    const bridge = await getBridge();
    await bridge.loginWithNsec(alice.skHex, alice.pkHex);
    setPreference('directMessagesEnabled', true);
    await bridge.unlockDirectMessages();

    let thread: ReadonlyArray<{ file?: unknown; pending?: boolean; content: string }> = [];
    bridge.subscribeDirectMessages((byPeer) => { thread = byPeer[bob.pkHex] ?? []; });
    fake.state.published.push(inboxList(bob.sk));
    await bridge.sendDirectFile(bob.pkHex, file);
    expect(thread[0]).toMatchObject({ pending: true, content: file.url, file });

    const wraps = await waitForWraps(2);
    const toBob = wraps.find((w) => w.tags.some((t) => t[0] === 'p' && t[1] === bob.pkHex))!;
    // The key must never be on the wire in the clear.
    for (const w of wraps) expect(w.content).not.toContain(file.key);
    const { message } = await unwrapGiftWrap(new PrivateKeySigner(bob.sk), toBob);
    expect(message.kind).toBe(15);
    expect(message.content).toBe(file.url);
    const tag = (n: string) => message.tags.find((t) => t[0] === n)?.[1];
    expect(tag('p')).toBe(bob.pkHex);
    expect(tag('file-type')).toBe('image/png');
    expect(tag('encryption-algorithm')).toBe('aes-gcm');
    expect(tag('decryption-key')).toBe(file.key);
    expect(tag('decryption-nonce')).toBe(file.nonce);
    expect(tag('x')).toBe(file.x);

    await vi.waitFor(() => { if (thread[0]?.pending) throw new Error('still pending'); });
    expect(thread).toHaveLength(1);
    expect(thread[0].file).toEqual(file);
    // The raw layers for "View raw event": our rumor and the wrap bob got.
    const raw = (thread[0] as { raw?: { rumor?: { kind: number; id: string }; wire?: { id: string } } }).raw;
    expect(raw?.rumor?.kind).toBe(15);
    expect(raw?.wire?.id).toBe(toBob.id);
  });

  it('refuses to send a file on a thread pinned to NIP-04', async () => {
    const { getBridge } = await import('@/services/nostr-bridge/facade/client');
    const { setPreference } = await import('@/services/preferences/preferences');
    const { useDMStore } = await import('@/store/chat/dm');
    const alice = makeKeypair();
    const bob = makeKeypair();
    const bridge = await getBridge();
    await bridge.loginWithNsec(alice.skHex, alice.pkHex);
    setPreference('directMessagesEnabled', true);
    await bridge.unlockDirectMessages();
    useDMStore.getState().setProtocolOverride(bob.pkHex, 'nip04');
    await expect(bridge.sendDirectFile(bob.pkHex, file)).rejects.toThrow(/NIP-17/);
    expect(fake.state.published.filter((e) => e.kind === 4 || e.kind === 1059)).toHaveLength(0);
  });

  it('ingests a received kind-15 with its file metadata and a filename-only notification', async () => {
    const { getBridge } = await import('@/services/nostr-bridge/facade/client');
    const { setPreference } = await import('@/services/preferences/preferences');
    const { PrivateKeySigner } = await import('@nostr-wot/signers');
    const { buildChatMessage, sealAndGiftWrap } = await import('@nostr-wot/dm');
    const { buildDmFileTags } = await import('@/utils/attachments/dm-file');
    const { useNotificationsStore } = await import('@/store/notifications');
    const alice = makeKeypair();
    const bob = makeKeypair();
    const chat = buildChatMessage(alice.pkHex, bob.pkHex, file.url);
    const { url: _url, ...meta } = file;
    const inner = { ...chat, kind: 15, tags: [...chat.tags, ...buildDmFileTags(meta)] };
    fake.state.published.push(await sealAndGiftWrap(new PrivateKeySigner(alice.sk), bob.pkHex, inner));

    const bridge = await getBridge();
    await bridge.loginWithNsec(bob.skHex, bob.pkHex);
    setPreference('directMessagesEnabled', true);
    await bridge.unlockDirectMessages();
    let thread: ReadonlyArray<{ file?: unknown; content: string; outgoing: boolean }> = [];
    bridge.subscribeDirectMessages((byPeer) => { thread = byPeer[alice.pkHex] ?? []; });
    await vi.waitFor(() => { if (thread.length === 0) throw new Error('not ingested'); }, { timeout: 5000, interval: 5 });
    expect(thread[0]).toMatchObject({ outgoing: false, content: file.url, file });
    const raw = (thread[0] as { raw?: { rumor?: { kind: number }; wire?: { kind: number } } }).raw;
    expect(raw?.rumor?.kind).toBe(15);
    expect(raw?.wire?.kind).toBe(1059);
    const card = useNotificationsStore.getState().dmNotifications.find((n) => n.senderPubkey === alice.pkHex);
    expect(card?.preview).toBe('cat.png');
  });

  it('drops a kind-15 it could not decrypt', async () => {
    const { getBridge } = await import('@/services/nostr-bridge/facade/client');
    const { setPreference } = await import('@/services/preferences/preferences');
    const { PrivateKeySigner } = await import('@nostr-wot/signers');
    const { buildChatMessage, sealAndGiftWrap } = await import('@nostr-wot/dm');
    const alice = makeKeypair();
    const bob = makeKeypair();
    const chat = buildChatMessage(alice.pkHex, bob.pkHex, 'https://x.example/y');
    const inner = { ...chat, kind: 15, tags: [...chat.tags, ['encryption-algorithm', 'rot13']] };
    fake.state.published.push(await sealAndGiftWrap(new PrivateKeySigner(alice.sk), bob.pkHex, inner));
    const bridge = await getBridge();
    await bridge.loginWithNsec(bob.skHex, bob.pkHex);
    setPreference('directMessagesEnabled', true);
    await bridge.unlockDirectMessages();
    let thread: ReadonlyArray<unknown> = [];
    bridge.subscribeDirectMessages((byPeer) => { thread = byPeer[alice.pkHex] ?? []; });
    await flush(200);
    expect(thread).toHaveLength(0);
  });
});

describe('DM call control messages', () => {
  const callId = 'c'.repeat(64);
  const eph = 'e'.repeat(64);

  it('gift-wraps an invite with an expiration and never renders it as a message', async () => {
    const { getBridge } = await import('@/services/nostr-bridge/facade/client');
    const { setPreference } = await import('@/services/preferences/preferences');
    const { PrivateKeySigner } = await import('@nostr-wot/signers');
    const { unwrapGiftWrap } = await import('@nostr-wot/dm');
    const alice = makeKeypair();
    const bob = makeKeypair();
    const bridge = await getBridge();
    await bridge.loginWithNsec(alice.skHex, alice.pkHex);
    setPreference('directMessagesEnabled', true);
    await bridge.unlockDirectMessages();
    let thread: ReadonlyArray<unknown> = [];
    bridge.subscribeDirectMessages((byPeer) => { thread = byPeer[bob.pkHex] ?? []; });

    fake.state.published.push(inboxList(bob.sk));
    await bridge.sendDmCallMessage(bob.pkHex, { type: 'invite', callId, eph, relays: ['wss://call.example'], video: true });
    const [wrap] = await waitForWraps(1);
    expect(wrap.tags.find((t) => t[0] === 'p')?.[1]).toBe(bob.pkHex);
    const exp = Number(wrap.tags.find((t) => t[0] === 'expiration')?.[1]);
    expect(exp).toBeGreaterThan(Date.now() / 1000);
    expect(exp).toBeLessThan(Date.now() / 1000 + 600);
    expect(wrap.content).not.toContain(callId);
    const { message, senderPubkey } = await unwrapGiftWrap(new PrivateKeySigner(bob.sk), wrap);
    expect(senderPubkey).toBe(alice.pkHex);
    expect(message.kind).toBe(25055);
    expect(JSON.parse(message.content)).toMatchObject({ type: 'invite', callId, eph, relays: ['wss://call.example'], video: true });
    // No self-copy for an invite, and nothing in the thread.
    await flush(50);
    expect(fake.state.published.filter((e) => e.kind === 1059)).toHaveLength(1);
    expect(thread).toHaveLength(0);
  });

  it('delivers a fresh inbound control message to call listeners, and drops stale ones', async () => {
    const { getBridge } = await import('@/services/nostr-bridge/facade/client');
    const { setPreference } = await import('@/services/preferences/preferences');
    const { PrivateKeySigner } = await import('@nostr-wot/signers');
    const { sealAndGiftWrap } = await import('@nostr-wot/dm');
    const alice = makeKeypair();
    const bob = makeKeypair();
    const signer = new PrivateKeySigner(alice.sk);
    const now = Math.floor(Date.now() / 1000);
    const rumor = (created_at: number, id: string) => ({
      pubkey: alice.pkHex, kind: 25055, created_at, tags: [['p', bob.pkHex]],
      content: JSON.stringify({ v: 1, type: 'invite', callId: id, eph, relays: ['wss://call.example'], video: false }),
    });
    fake.state.published.push(await sealAndGiftWrap(signer, bob.pkHex, rumor(now - 3600, 'd'.repeat(64))));
    fake.state.published.push(await sealAndGiftWrap(signer, bob.pkHex, rumor(now - 2, callId)));

    const bridge = await getBridge();
    await bridge.loginWithNsec(bob.skHex, bob.pkHex);
    setPreference('directMessagesEnabled', true);
    await bridge.unlockDirectMessages();
    const got: Array<{ type: string; callId: string; from: string; peer: string }> = [];
    bridge.subscribeDmCallMessages((m) => got.push(m));
    let thread: ReadonlyArray<unknown> = [];
    bridge.subscribeDirectMessages((byPeer) => { thread = byPeer[alice.pkHex] ?? []; });
    await vi.waitFor(() => { if (got.length === 0) throw new Error('no call message'); }, { timeout: 5000, interval: 5 });
    await flush(50);
    expect(got).toHaveLength(1);
    expect(got[0]).toMatchObject({ type: 'invite', callId, from: alice.pkHex, peer: alice.pkHex });
    expect(thread).toHaveLength(0);
  });

  it('wraps an accept to ourselves too, so other devices stop ringing', async () => {
    const { getBridge } = await import('@/services/nostr-bridge/facade/client');
    const { setPreference } = await import('@/services/preferences/preferences');
    const bob = makeKeypair();
    const alice = makeKeypair();
    const bridge = await getBridge();
    await bridge.loginWithNsec(bob.skHex, bob.pkHex);
    setPreference('directMessagesEnabled', true);
    await bridge.unlockDirectMessages();
    const got: Array<{ type: string; from: string; peer: string }> = [];
    bridge.subscribeDmCallMessages((m) => got.push(m));
    bridge.subscribeDirectMessages(() => {});
    fake.state.published.push(inboxList(alice.sk));
    await bridge.sendDmCallMessage(alice.pkHex, { type: 'accept', callId, eph }, { selfNotice: true });
    const wraps = await waitForWraps(2);
    expect(wraps.map((w) => w.tags.find((t) => t[0] === 'p')?.[1]).sort()).toEqual([alice.pkHex, bob.pkHex].sort());
    // Our own notice comes back through the 1059 REQ as "answered elsewhere".
    await vi.waitFor(() => { if (got.length === 0) throw new Error('self notice not ingested'); }, { timeout: 5000, interval: 5 });
    expect(got[0]).toMatchObject({ type: 'accept', from: bob.pkHex, peer: alice.pkHex });
  });
});

describe('NIP-17 signer adapter: all three login methods', () => {
  it('nsec: sends a well-formed, independently-decryptable gift wrap', async () => {
    const { getBridge } = await import('@/services/nostr-bridge/facade/client');
    const { setPreference } = await import('@/services/preferences/preferences');
    const { PrivateKeySigner } = await import('@nostr-wot/signers');
    const { unwrapGiftWrap } = await import('@nostr-wot/dm');
    const alice = makeKeypair();
    const bob = makeKeypair();

    const bridge = await getBridge();
    await bridge.loginWithNsec(alice.skHex, alice.pkHex);
    setPreference('directMessagesEnabled', true);
    await bridge.unlockDirectMessages();
    fake.state.published.push(inboxList(bob.sk));
    await bridge.sendDirectMessage(bob.pkHex, 'from nsec');
    const wrap = await waitForWrap();

    const bobSigner = new PrivateKeySigner(bob.sk);
    const { message, senderPubkey } = await unwrapGiftWrap(bobSigner, wrap);
    expect(senderPubkey).toBe(alice.pkHex);
    expect(message.content).toBe('from nsec');
  });

  it('nip07: sends a well-formed, independently-decryptable gift wrap', async () => {
    const { getBridge } = await import('@/services/nostr-bridge/facade/client');
    const { setPreference } = await import('@/services/preferences/preferences');
    const { PrivateKeySigner } = await import('@nostr-wot/signers');
    const { unwrapGiftWrap } = await import('@nostr-wot/dm');
    const alice = makeKeypair();
    const bob = makeKeypair();

    // A NIP-07 extension backed by real crypto against alice's key, so the
    // adapter's dispatch through `window.nostr` is exercised for real.
    Object.defineProperty(window, 'nostr', {
      configurable: true,
      value: {
        getPublicKey: vi.fn().mockResolvedValue(alice.pkHex),
        signEvent: vi.fn(async (template: Parameters<typeof finalizeEvent>[0]) => finalizeEvent(template, alice.sk)),
        nip04: {
          encrypt: vi.fn(async (pk: string, text: string) => nip04.encrypt(alice.sk, pk, text)),
          decrypt: vi.fn(async (pk: string, ct: string) => nip04.decrypt(alice.sk, pk, ct)),
        },
        nip44: {
          encrypt: vi.fn(async (pk: string, text: string) =>
            nip44.encrypt(text, nip44.utils.getConversationKey(alice.sk, pk))),
          decrypt: vi.fn(async (pk: string, ct: string) =>
            nip44.decrypt(ct, nip44.utils.getConversationKey(alice.sk, pk))),
        },
      },
    });

    const bridge = await getBridge();
    await bridge.loginWithNip07(alice.pkHex);
    setPreference('directMessagesEnabled', true);
    await bridge.unlockDirectMessages();
    fake.state.published.push(inboxList(bob.sk));
    await bridge.sendDirectMessage(bob.pkHex, 'from nip07');
    const wrap = await waitForWrap();

    const bobSigner = new PrivateKeySigner(bob.sk);
    const { message, senderPubkey } = await unwrapGiftWrap(bobSigner, wrap);
    expect(senderPubkey).toBe(alice.pkHex);
    expect(message.content).toBe('from nip07');
  });

  it('bunker: sends a well-formed, independently-decryptable gift wrap', async () => {
    const { getBridge } = await import('@/services/nostr-bridge/facade/client');
    const { setPreference } = await import('@/services/preferences/preferences');
    const { PrivateKeySigner } = await import('@nostr-wot/signers');
    const { unwrapGiftWrap } = await import('@nostr-wot/dm');
    const alice = makeKeypair();
    const bob = makeKeypair();
    bunkerFake.remoteSk = alice.sk;

    const bridge = await getBridge();
    await bridge.loginWithBunker(`bunker://${alice.pkHex}?relay=wss://relay.nsec.app`);
    setPreference('directMessagesEnabled', true);
    await bridge.unlockDirectMessages();
    fake.state.published.push(inboxList(bob.sk));
    await bridge.sendDirectMessage(bob.pkHex, 'from bunker');
    const wrap = await waitForWrap();

    const bobSigner = new PrivateKeySigner(bob.sk);
    const { message, senderPubkey } = await unwrapGiftWrap(bobSigner, wrap);
    expect(senderPubkey).toBe(alice.pkHex);
    expect(message.content).toBe('from bunker');
  });
});

/**
 * The sender-addressed second gift wrap.
 *
 * A kind-1059 is signed by a fresh ephemeral key, so no `authors: [me]`
 * filter can ever find our own sends. Without a wrap addressed to ourselves,
 * an outgoing NIP-17 message lives only in the session that sent it: reload
 * and it is gone, while the recipient keeps it permanently.
 */
describe('NIP-17 self-copy', () => {
  async function loginAlice(alice: ReturnType<typeof makeKeypair>) {
    const { getBridge } = await import('@/services/nostr-bridge/facade/client');
    const { setPreference } = await import('@/services/preferences/preferences');
    const bridge = await getBridge();
    await bridge.loginWithNsec(alice.skHex, alice.pkHex);
    setPreference('directMessagesEnabled', true);
    await bridge.unlockDirectMessages();
    return bridge;
  }

  it('publishes two wraps: different ephemeral keys, different recipients, one shared rumor', async () => {
    const { PrivateKeySigner } = await import('@nostr-wot/signers');
    const { unwrapGiftWrap } = await import('@nostr-wot/dm');
    const alice = makeKeypair();
    const bob = makeKeypair();

    const bridge = await loginAlice(alice);
    bridge.subscribeDirectMessages(() => {});
    fake.state.published.push(inboxList(bob.sk));
    await bridge.sendDirectMessage(bob.pkHex, 'two copies, one message');
    const wraps = await waitForWraps(2);

    expect(wraps).toHaveLength(2);
    const pTags = wraps.map((w) => w.tags.find((t) => t[0] === 'p')?.[1]).sort();
    expect(pTags).toEqual([alice.pkHex, bob.pkHex].sort());

    // Each wrap gets its own ephemeral key. Sharing one would let any relay
    // link the sender's copy to the recipient's, which is exactly the
    // metadata protection NIP-17 exists to provide.
    expect(wraps[0].pubkey).not.toBe(wraps[1].pubkey);
    expect(wraps.map((w) => w.pubkey)).not.toContain(alice.pkHex);
    expect(wraps.map((w) => w.pubkey)).not.toContain(bob.pkHex);

    // Same rumor in both, byte for byte: same id, same author, same content.
    // That shared id is what deduplicates the copies on ingest.
    const toBob = wraps.find((w) => w.tags.some((t) => t[0] === 'p' && t[1] === bob.pkHex))!;
    const toSelf = wraps.find((w) => w.tags.some((t) => t[0] === 'p' && t[1] === alice.pkHex))!;
    const bobsView = await unwrapGiftWrap(new PrivateKeySigner(bob.sk), toBob);
    const ourView = await unwrapGiftWrap(new PrivateKeySigner(alice.sk), toSelf);
    expect(ourView.message.id).toBe(bobsView.message.id);
    expect(ourView.message.content).toBe('two copies, one message');
    expect(ourView.senderPubkey).toBe(alice.pkHex);
    // The self-copy still names bob as the chat partner, which is how
    // `ingestIncomingGiftWrap` recovers the counterparty for an outgoing wrap.
    expect(ourView.message.tags).toContainEqual(['p', bob.pkHex]);
  });

  it('renders the ingested self-copy once, not twice, alongside the local copy', async () => {
    const alice = makeKeypair();
    const bob = makeKeypair();

    const bridge = await loginAlice(alice);
    let last: Readonly<Record<string, ReadonlyArray<{ id: string; content: string; outgoing: boolean; pending?: boolean; protocol?: string }>>> = {};
    bridge.subscribeDirectMessages((byPeer) => {
      const out: Record<string, ReadonlyArray<{ id: string; content: string; outgoing: boolean; pending?: boolean; protocol?: string }>> = {};
      for (const [k, v] of Object.entries(byPeer)) {
        out[k] = v.map((m) => ({ id: m.id, content: m.content, outgoing: m.outgoing, pending: m.pending, protocol: m.protocol }));
      }
      last = out;
    });

    fake.state.published.push(inboxList(bob.sk));
    await bridge.sendDirectMessage(bob.pkHex, 'exactly once');
    await waitForWraps(2);
    await flush(40);

    const thread = last[bob.pkHex] ?? [];
    expect(thread).toHaveLength(1);
    expect(thread[0]).toMatchObject({ content: 'exactly once', outgoing: true, protocol: 'nip17' });
    expect(thread[0].pending).toBeFalsy();
    // Keyed on the rumor id, not on either gift wrap's ephemeral id: that
    // is what lets the two copies collapse into one message.
    const wraps = fake.state.published.filter((e) => e.kind === 1059);
    expect(wraps.map((w) => w.id)).not.toContain(thread[0].id);
    // Nothing leaked into a thread keyed on our own pubkey.
    expect(last[alice.pkHex]).toBeUndefined();
  });

  it('restores the sent message after a reload', async () => {
    // The actual bug: everything the sender sees is in-memory today, so a
    // reload drops their own history. Log out (which clears every DM store)
    // and log back in against the same relay: the message must come back,
    // outgoing, in bob's thread.
    const alice = makeKeypair();
    const bob = makeKeypair();

    const bridge = await loginAlice(alice);
    bridge.subscribeDirectMessages(() => {});
    fake.state.published.push(inboxList(bob.sk));
    await bridge.sendDirectMessage(bob.pkHex, 'survives a reload');
    await waitForWraps(2);
    await flush(40);

    await bridge.logout();

    const { setPreference } = await import('@/services/preferences/preferences');
    await bridge.loginWithNsec(alice.skHex, alice.pkHex);
    setPreference('directMessagesEnabled', true);
    await bridge.unlockDirectMessages();
    let last: Readonly<Record<string, ReadonlyArray<{ content: string; outgoing: boolean; protocol?: string }>>> = {};
    bridge.subscribeDirectMessages((byPeer) => {
      const out: Record<string, ReadonlyArray<{ content: string; outgoing: boolean; protocol?: string }>> = {};
      for (const [k, v] of Object.entries(byPeer)) {
        out[k] = v.map((m) => ({ content: m.content, outgoing: m.outgoing, protocol: m.protocol }));
      }
      last = out;
    });

    await vi.waitFor(
      () => {
        if ((last[bob.pkHex] ?? []).length === 0) throw new Error('history not restored yet');
      },
      { timeout: 5000, interval: 5 },
    );

    expect(last[bob.pkHex]).toEqual([
      { content: 'survives a reload', outgoing: true, protocol: 'nip17' },
    ]);
  });

  it('still succeeds the send when the self-copy publish fails', async () => {
    const alice = makeKeypair();
    const bob = makeKeypair();

    const bridge = await loginAlice(alice);
    let last: Readonly<Record<string, ReadonlyArray<{ content: string; pending?: boolean; failed?: boolean }>>> = {};
    bridge.subscribeDirectMessages((byPeer) => {
      const out: Record<string, ReadonlyArray<{ content: string; pending?: boolean; failed?: boolean }>> = {};
      for (const [k, v] of Object.entries(byPeer)) {
        out[k] = v.map((m) => ({ content: m.content, pending: m.pending, failed: m.failed }));
      }
      last = out;
    });

    // Reject only the wrap addressed to ourselves. The recipient's copy is
    // the message; losing ours degrades history, it does not lose the send.
    fake.state.rejectPublish = (ev) =>
      ev.kind === 1059 && ev.tags.some((t) => t[0] === 'p' && t[1] === alice.pkHex)
        ? 'blocked: not accepting self-addressed wraps'
        : null;

    fake.state.published.push(inboxList(bob.sk));
    await bridge.sendDirectMessage(bob.pkHex, 'delivered anyway');
    await waitForWraps(1);
    await flush(40);

    const thread = last[bob.pkHex] ?? [];
    expect(thread).toHaveLength(1);
    expect(thread[0].content).toBe('delivered anyway');
    expect(thread[0].failed).toBeFalsy();
    expect(thread[0].pending).toBeFalsy();
    // Only the recipient's copy made it to the relay.
    expect(fake.state.published.filter((e) => e.kind === 1059)).toHaveLength(1);
  });

  it('does not publish a self-copy for a NIP-04 thread', async () => {
    const { useDMStore } = await import('@/store/chat/dm');
    const alice = makeKeypair();
    const bob = makeKeypair();

    const bridge = await loginAlice(alice);
    bridge.subscribeDirectMessages(() => {});
    useDMStore.setState({ protocolOverrides: { [bob.pkHex]: 'nip04' } });

    await bridge.sendDirectMessage(bob.pkHex, 'legacy thread');
    await vi.waitFor(
      () => {
        if (!fake.state.published.some((e) => e.kind === 4)) throw new Error('no kind 4 yet');
      },
      { timeout: 5000, interval: 5 },
    );
    await flush(40);

    // NIP-04 needs no self-copy: it is authored by us, so the `authors: [me]`
    // subscription already finds it.
    expect(fake.state.published.filter((e) => e.kind === 1059)).toHaveLength(0);
    useDMStore.setState({ protocolOverrides: {} });
  });
});

describe('kind-10050 inbox-list publish on login', () => {
  it('publishes an inbox list on login when DMs are enabled and none exists yet', async () => {
    const { getBridge } = await import('@/services/nostr-bridge/facade/client');
    const { setPreference } = await import('@/services/preferences/preferences');
    setPreference('directMessagesEnabled', true);
    const alice = makeKeypair();

    const bridge = await getBridge();
    await bridge.loginWithNsec(alice.skHex, alice.pkHex);
    await bridge.unlockDirectMessages();
    await flush();

    const inboxEvents = fake.state.published.filter((e) => e.kind === 10050 && e.pubkey === alice.pkHex);
    expect(inboxEvents).toHaveLength(1);
    expect(inboxEvents[0].tags).toContainEqual(['relay', 'wss://public.obelisk.ar']);
  });

  it('does not publish an inbox list on login when DMs are disabled (the default)', async () => {
    const { getBridge } = await import('@/services/nostr-bridge/facade/client');
    const alice = makeKeypair();

    const bridge = await getBridge();
    await bridge.loginWithNsec(alice.skHex, alice.pkHex);
    await bridge.unlockDirectMessages();
    await flush();

    expect(fake.state.published.some((e) => e.kind === 10050)).toBe(false);
  });
});

/**
 * Relay routing is a privacy control, not a delivery detail.
 *
 * A kind-1059 is signed by a throwaway key precisely so a relay cannot tell
 * who sent it. Obelisk used to union the recipient's inbox relays with
 * `this.relays` (the relay the user is browsing, whose socket is
 * NIP-42-authenticated as the real sender), so that relay received both
 * wraps of every DM, over an authenticated connection, with true timestamps.
 * Only a published recipient inbox authorizes delivery of a wrap.
 */
describe('NIP-17 gift-wrap relay routing', () => {
  const ACTIVE_RELAY = 'wss://public.obelisk.ar';

  async function loginAlice(alice: ReturnType<typeof makeKeypair>) {
    const { getBridge } = await import('@/services/nostr-bridge/facade/client');
    const { setPreference } = await import('@/services/preferences/preferences');
    setPreference('directMessagesEnabled', true);
    const bridge = await getBridge();
    await bridge.loginWithNsec(alice.skHex, alice.pkHex);
    await bridge.unlockDirectMessages();
    return bridge;
  }

  function nip65List(sk: Uint8Array, read: string[], write: string[] = [], createdAt = 1000) {
    return finalizeEvent(
      {
        kind: 10002,
        created_at: createdAt,
        content: '',
        tags: [
          ...read.map((r) => ['r', r, 'read']),
          ...write.map((r) => ['r', r, 'write']),
        ],
      },
      sk,
    );
  }

  /** The wrap addressed to `pubkey`, once it exists. */
  async function waitForWrapTo(pubkey: string) {
    return vi.waitFor(
      () => {
        const w = fake.state.published.find(
          (e) => e.kind === 1059 && e.tags.some((t) => t[0] === 'p' && t[1] === pubkey),
        );
        if (!w) throw new Error(`no wrap addressed to ${pubkey.slice(0, 8)} yet`);
        return w;
      },
      { timeout: 5000, interval: 5 },
    );
  }

  it('routes to the partner inbox ONLY: the active relay never sees the wrap', async () => {
    const alice = makeKeypair();
    const bob = makeKeypair();
    const bobInbox = ['wss://bob-inbox.example', 'wss://bob-inbox-2.example'];
    fake.state.published.push(inboxList(bob.sk, bobInbox));

    const bridge = await loginAlice(alice);
    await bridge.sendDirectMessage(bob.pkHex, 'inbox only');
    const toBob = await waitForWrapTo(bob.pkHex);

    expect(toBob.relays).toEqual(expect.arrayContaining(bobInbox));
    // The union is the bug: nothing of ours may ride along.
    expect(toBob.relays).not.toContain(ACTIVE_RELAY);
    expect(toBob.relays).toHaveLength(bobInbox.length);
  });

  it.each(['absent', 'NIP-65 only', 'unusable', 'withdrawn'])('blocks delivery with inbox state %s and retries after discovery', async (state) => {
    const alice = makeKeypair();
    const bob = makeKeypair();
    if (state === 'NIP-65 only') fake.state.published.push(nip65List(bob.sk, ['wss://read.example']));
    if (state === 'unusable') fake.state.published.push(inboxList(bob.sk, ['ws://localhost', 'bad']));
    if (state === 'withdrawn') fake.state.published.push(inboxList(bob.sk), inboxList(bob.sk, [], 1001));

    const bridge = await loginAlice(alice);
    let thread: readonly { clientTag?: string; failed?: boolean; failureCode?: string; pending?: boolean }[] = [];
    bridge.subscribeDirectMessages(byPeer => { thread = byPeer[bob.pkHex] ?? []; });
    await bridge.sendDirectMessage(bob.pkHex, 'keep this private');
    await vi.waitFor(() => expect(thread[0]).toMatchObject({
      failed: true, pending: false, failureCode: 'dm-inbox-unavailable',
    }));
    expect(fake.state.publishAttempts.filter(a => [4, 1059].includes(a.event.kind))).toHaveLength(0);

    const inbox = ['wss://new-inbox.example'];
    fake.state.published.push(inboxList(bob.sk, inbox, 1002));
    await bridge.retryDirectMessage(bob.pkHex, thread[0].clientTag!);
    expect((await waitForWrapTo(bob.pkHex)).relays).toEqual(inbox);
    await vi.waitFor(() => expect(thread[0].pending).toBeFalsy());
    expect(thread).toHaveLength(1);
    expect(thread[0].failed).toBeFalsy();
    expect(thread[0].failureCode).toBeUndefined();
  });

  it('rejects a call without publishing either wrap when the peer has no inbox', async () => {
    const bridge = await loginAlice(makeKeypair());
    const bob = makeKeypair();
    await expect(bridge.sendDmCallMessage(bob.pkHex, {
      type: 'accept', callId: 'c'.repeat(64), eph: 'e'.repeat(64),
    }, { selfNotice: true })).rejects.toMatchObject({ code: 'dm-inbox-unavailable' });
    expect(fake.state.publishAttempts.filter(a => a.event.kind === 1059)).toHaveLength(0);
  });

  it('keeps NIP-65 read relays available to account data when there is no DM inbox', async () => {
    const alice = makeKeypair();
    fake.state.published.push(nip65List(alice.sk, ['wss://account.example']));
    const { getBridge } = await import('@/services/nostr-bridge/facade/client');
    const bridge = await getBridge();
    await bridge.loginWithNsec(alice.skHex, alice.pkHex);
    expect(await bridge.resolveAccountDataRelays()).toEqual(['wss://account.example']);
  });

  it('keeps the two copies off any shared relay when both parties have inbox lists', async () => {
    const alice = makeKeypair();
    const bob = makeKeypair();
    fake.state.published.push(inboxList(bob.sk, ['wss://bob-inbox.example']));
    fake.state.published.push(inboxList(alice.sk, ['wss://alice-inbox.example']));

    const bridge = await loginAlice(alice);
    await bridge.sendDirectMessage(bob.pkHex, 'unlinkable');
    const toBob = await waitForWrapTo(bob.pkHex);
    const toSelf = await waitForWrapTo(alice.pkHex);

    expect(toBob.relays).toEqual(['wss://bob-inbox.example']);
    // Our copy stays on relays we own: the active relay we advertise as our
    // own kind-10050, plus whatever `subscribeIncomingDMs` widened onto, and
    // never touches bob's infrastructure.
    expect(toSelf.relays!.length).toBeGreaterThan(0);
    for (const r of toSelf.relays!) {
      expect([ACTIVE_RELAY, 'wss://alice-inbox.example']).toContain(r);
    }
    // No relay is in a position to pair the two same-sized wraps.
    const shared = (toBob.relays ?? []).filter((r) => (toSelf.relays ?? []).includes(r));
    expect(shared).toEqual([]);
  });

  it('publishes gift wraps without volunteering a NIP-42 identity', async () => {
    const alice = makeKeypair();
    const bob = makeKeypair();
    fake.state.published.push(inboxList(bob.sk, ['wss://bob-inbox.example']));

    const bridge = await loginAlice(alice);
    await bridge.sendDirectMessage(bob.pkHex, 'anonymous publish');
    await waitForWrapTo(bob.pkHex);
    await flush(40);

    const wrapAttempts = fake.state.publishAttempts.filter((a) => a.event.kind === 1059);
    expect(wrapAttempts.length).toBeGreaterThan(0);
    // AUTH would staple alice's real pubkey to an envelope built not to
    // carry it. Nothing here may offer one up front.
    for (const attempt of wrapAttempts) expect(attempt.authed).toBe(false);
  });

  it('escalates to an authenticated retry rather than dropping the message', async () => {
    const alice = makeKeypair();
    const bob = makeKeypair();
    fake.state.published.push(inboxList(bob.sk, ['wss://bob-inbox.example']));

    const bridge = await loginAlice(alice);
    let last: Readonly<Record<string, ReadonlyArray<{ content: string; failed?: boolean }>>> = {};
    bridge.subscribeDirectMessages((byPeer) => {
      const out: Record<string, ReadonlyArray<{ content: string; failed?: boolean }>> = {};
      for (const [k, v] of Object.entries(byPeer)) out[k] = v.map((m) => ({ content: m.content, failed: m.failed }));
      last = out;
    });

    // Bob's inbox relay is one of the ones that will not take a gift wrap
    // from a stranger. Retry on that same advertised inbox only.
    fake.state.rejectPublish = (ev, opts) =>
      ev.kind === 1059 && !opts.authed ? 'auth-required: we only accept events from authenticated clients' : null;

    await bridge.sendDirectMessage(bob.pkHex, 'delivered the hard way');
    const toBob = await waitForWrapTo(bob.pkHex);
    await flush(40);

    expect(toBob.relays).toEqual(['wss://bob-inbox.example']);
    const wrapAttempts = fake.state.publishAttempts.filter(
      (a) => a.event.kind === 1059 && a.event.tags.some((t) => t[0] === 'p' && t[1] === bob.pkHex),
    );
    // Anonymous first, authenticated only after the relay refused.
    expect(wrapAttempts[0].authed).toBe(false);
    expect(wrapAttempts.some((a) => a.authed)).toBe(true);
    const thread = last[bob.pkHex] ?? [];
    expect(thread).toHaveLength(1);
    expect(thread[0].failed).toBeFalsy();
  });
});

describe('kind-10050 inbox-list publish scope', () => {
  const ACTIVE_RELAY = 'wss://public.obelisk.ar';
  const PROFILE_RELAY = 'wss://purplepag.es';

  async function loginAlice(alice: ReturnType<typeof makeKeypair>) {
    const { getBridge } = await import('@/services/nostr-bridge/facade/client');
    const { setPreference } = await import('@/services/preferences/preferences');
    setPreference('directMessagesEnabled', true);
    const bridge = await getBridge();
    await bridge.loginWithNsec(alice.skHex, alice.pkHex);
    await bridge.unlockDirectMessages();
    await flush(40);
    return bridge;
  }

  async function waitForInboxList(pubkey: string) {
    return vi.waitFor(
      () => {
        const ev = fake.state.published.find((e) => e.kind === 10050 && e.pubkey === pubkey);
        if (!ev) throw new Error('no inbox list published yet');
        return ev;
      },
      { timeout: 5000, interval: 5 },
    );
  }

  it('targets the NIP-65 read+write union, not a hardcoded profile-relay set', async () => {
    const alice = makeKeypair();
    fake.state.published.push(
      finalizeEvent(
        {
          kind: 10002,
          created_at: 1000,
          content: '',
          tags: [
            ['r', 'wss://alice-read.example', 'read'],
            ['r', 'wss://alice-write.example', 'write'],
          ],
        },
        alice.sk,
      ),
    );

    await loginAlice(alice);
    const ev = await waitForInboxList(alice.pkHex);

    expect(ev.relays).toEqual(
      expect.arrayContaining([ACTIVE_RELAY, 'wss://alice-read.example', 'wss://alice-write.example']),
    );
    expect(ev.relays).not.toContain(PROFILE_RELAY);
  });

  it('never authenticates the user to publish a list that is public by design', async () => {
    const alice = makeKeypair();
    await loginAlice(alice);
    await waitForInboxList(alice.pkHex);

    const attempts = fake.state.publishAttempts.filter((a) => a.event.kind === 10050);
    expect(attempts.length).toBeGreaterThan(0);
    for (const attempt of attempts) expect(attempt.authed).toBe(false);
  });

  it('re-widens to the profile relays only when the user has no NIP-65 list to narrow to', async () => {
    const alice = makeKeypair();
    await loginAlice(alice);
    const ev = await waitForInboxList(alice.pkHex);

    // Nothing to narrow to: an inbox list nobody can find is worse than a
    // broad publish, and with `authMode: 'never'` the breadth costs nothing.
    expect(ev.relays).toContain(ACTIVE_RELAY);
    expect(ev.relays).toContain(PROFILE_RELAY);
  });
});

/**
 * Signer-load regression tests.
 *
 * The bug these exist to prevent: three independent consumers of the
 * kind-1059 stream (the DM path plus both read-state scopes) each opened
 * every wrap, and every one of those decrypts was fired unbounded straight
 * from `onevent`. On a NIP-07 extension (a single serialized request
 * channel) a user's own signature landed behind the whole backlog and took
 * seconds.
 *
 * Two properties are asserted here, and both are load-bearing:
 *   1. A wrap costs ~2 signer round-trips, not ~6 (`decrypt-cache.ts`).
 *   2. A signature requested during a backlog does not wait for it
 *      (`signer-queue.ts`).
 */
describe('signer load under an inbound gift-wrap backlog', () => {
  const ACTIVE_RELAY = 'wss://public.obelisk.ar';

  /** A real-crypto NIP-07 extension for `keys`, with counting spies. */
  function installExtension(keys: { sk: Uint8Array; pkHex: string }) {
    const decrypt = vi.fn(async (pk: string, ct: string) =>
      nip44.decrypt(ct, nip44.utils.getConversationKey(keys.sk, pk)));
    const signEvent = vi.fn(async (t: Parameters<typeof finalizeEvent>[0]) => finalizeEvent(t, keys.sk));
    Object.defineProperty(window, 'nostr', {
      configurable: true,
      value: {
        getPublicKey: vi.fn().mockResolvedValue(keys.pkHex),
        signEvent,
        nip04: {
          encrypt: vi.fn(async (pk: string, text: string) => nip04.encrypt(keys.sk, pk, text)),
          decrypt: vi.fn(async (pk: string, ct: string) => nip04.decrypt(keys.sk, pk, ct)),
        },
        nip44: {
          encrypt: vi.fn(async (pk: string, text: string) =>
            nip44.encrypt(text, nip44.utils.getConversationKey(keys.sk, pk))),
          decrypt,
        },
      },
    });
    return { decrypt, signEvent };
  }

  /** Seed `n` inbound wraps from `from` to `to` onto the fake relay. */
  async function seedWraps(
    from: { sk: Uint8Array; pkHex: string },
    to: { pkHex: string },
    n: number,
  ): Promise<void> {
    const { PrivateKeySigner } = await import('@nostr-wot/signers');
    const { buildChatMessage, sealAndGiftWrap } = await import('@nostr-wot/dm');
    const signer = new PrivateKeySigner(from.sk);
    for (let i = 0; i < n; i++) {
      fake.state.published.push(
        await sealAndGiftWrap(signer, to.pkHex, buildChatMessage(from.pkHex, to.pkHex, `msg ${i}`)),
      );
    }
  }

  it('opens each wrap ~twice even with all three kind-1059 consumers mounted', async () => {
    const { getBridge } = await import('@/services/nostr-bridge/facade/client');
    const { setPreference } = await import('@/services/preferences/preferences');
    const { startGroupsRelaySync, startDMRelaySync } = await import('@/services/read-state/relay-sync');

    const alice = makeKeypair();
    const bob = makeKeypair();
    const N = 5;
    await seedWraps(alice, bob, N);

    const { decrypt } = installExtension(bob);
    setPreference('directMessagesEnabled', true);
    const bridge = await getBridge();
    await bridge.loginWithNip07(bob.pkHex);
    await bridge.unlockDirectMessages();

    let byPeer: Record<string, ReadonlyArray<unknown>> = {};
    bridge.subscribeDirectMessages((m) => { byPeer = m as typeof byPeer; });

    // Mount the other two consumers of the same `#p`-only kind-1059 filter.
    // Without the decrypt memo these triple the round-trip count; with it
    // they resolve from the DM path's already-cached plaintext.
    const stopGroups = startGroupsRelaySync(ACTIVE_RELAY, []);
    const stopDms = startDMRelaySync([ACTIVE_RELAY]);

    try {
      await vi.waitFor(() => {
        const thread = byPeer[alice.pkHex] ?? [];
        if (thread.length < N) throw new Error(`only ${thread.length} of ${N} ingested`);
      }, { timeout: 5000, interval: 5 });

      // Two layers per wrap (wrap → seal, seal → rumor). The pre-fix cost was
      // 2 per consumer; the ceiling below would fail at ~6N.
      expect(decrypt.mock.calls.length).toBeLessThanOrEqual(2 * N + 2);
      expect(decrypt.mock.calls.length).toBeGreaterThanOrEqual(2 * N);
    } finally {
      stopGroups();
      stopDms();
    }
  });

  it('lets a signature jump a queued decrypt backlog', async () => {
    const { getBridge } = await import('@/services/nostr-bridge/facade/client');
    const { setPreference } = await import('@/services/preferences/preferences');
    const { signerQueueStats } = await import('@/services/nostr-bridge/session/signer-queue');

    const alice = makeKeypair();
    const bob = makeKeypair();
    const N = 8;
    await seedWraps(alice, bob, N);

    const { decrypt } = installExtension(bob);
    setPreference('directMessagesEnabled', true);
    const bridge = await getBridge();
    await bridge.loginWithNip07(bob.pkHex);
    await bridge.unlockDirectMessages();
    bridge.subscribeDirectMessages(() => {});

    // Let the inbound ingests enqueue their decrypts, then confirm there is
    // genuinely a backlog to jump, otherwise this test proves nothing.
    await flush(6);
    expect(signerQueueStats().background).toBeGreaterThan(1);

    await bridge.signEventTemplate({ kind: 1, content: 'urgent', tags: [] });

    // The signature resolved without waiting for the backlog to drain.
    expect(decrypt.mock.calls.length).toBeLessThan(2 * N);
  });
});
