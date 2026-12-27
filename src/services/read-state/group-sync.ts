import type { Event } from 'nostr-tools/pure';
import { READ_PAGE, READ_TAG } from '@/constants/read-state/group-reads';
import { KIND_NIP78_APP_DATA } from '@/constants/nostr/nip-kinds';
import { getBridgeImpl, memoizeDecrypt } from '@/services/nostr-bridge';
import { useReadStateStore } from '@/store/read-state';
import { useGroupSync, type GroupSyncStatus } from '@/store/read-state/group-sync';
import { useNotificationsStore } from '@/store/notifications';
import { normalizeRelayUrl } from '@/utils/relay-url/normalize';
import { joinReads, parseRelayReads, validReadEvent, isReadCiphertext, type GroupReads } from '@/schemas/read-state/group-reads';
import { relayChannelKey } from '@/utils/chat/channel/relay-channel-key';
import { acknowledgeReadSlot, applyGroupReads, nextReadSnapshot, reserveReadSlot, withReadLock } from './group-snapshot';
import { startGroupsRelaySync } from './relay-sync';

/** A single live subscription plus short, overlapping recovery pages. Never
 * sign on teardown, in another account, or for a relay that is no longer active. */
export function startGroupReads(owner: string, url: string, native: boolean): () => void {
  const impl = getBridgeImpl();
  const relay = normalizeRelayUrl(url);
  const assertSession = impl?.captureSessionGuard?.();
  const now = () => Math.floor(Date.now() / 1000);
  let stopped = false;
  let generation = 0;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let failures = 0;
  let firstLoad = true;
  // A reconnect replaces the subscription, but the extension can still be
  // showing the previous approval. Serialize across that boundary.
  let signerQueue: Promise<unknown> = Promise.resolve();
  let consent = 0;
  const cleanups: Array<() => void> = [];
  const preference = () => useReadStateStore.getState().groupSync?.[relay];
  const paused = () => !native && preference() === 'paused';
  const enabled = () => preference() !== 0 && !paused();
  let waitingForVisibility = false;
  const current = () => {
    try {
      assertSession?.();
      return !stopped && !!impl && getBridgeImpl() === impl && impl.getNipSigner('background')?.pubkey === owner
        && normalizeRelayUrl(impl.currentRelayUrl.get()) === relay
        && useReadStateStore.persist.getOptions().name === `obelisk-read-state:${owner}`;
    } catch { return false; }
  };
  const cancel = () => {
    generation++;
    waitingForVisibility = false;
    clearTimeout(retry);
    for (const stop of cleanups.splice(0)) stop();
  };
  const status = (status: GroupSyncStatus) => {
    if (useGroupSync.getState().run === run && useGroupSync.getState().status !== status) useGroupSync.setState({ status });
  };
  function run() {
    if (!current() || preference() === 0) return;
    if (paused()) useReadStateStore.getState().setGroupSync(relay, true);
    else start();
  }
  function start() {
    if (!impl || !current() || !enabled()) return;
    cancel();
    const defer = () => { cancel(); waitingForVisibility = true; status('pending'); };
    if (!native && document.visibilityState === 'hidden') return defer();
    const epoch = generation;
    const subscribedAt = Date.now();
    const locks = new AbortController();
    cleanups.push(() => locks.abort());
    const active = () => epoch === generation && current() && enabled();
    if (!active()) return;
    const signer = impl.getNipSigner('background');
    if (!signer || signer.pubkey !== owner) return;
    status('syncing');
    // Keep the @ visible while the first receipts catch up with the tags.
    // A slow relay or a signer prompt must not hide local counts indefinitely.
    const showCounts = () => {
      const state = useGroupSync.getState();
      if (state.run === run && state.awaitingInitialReads) useGroupSync.setState({ awaitingInitialReads: false });
    };
    let openingReceipts = 0;
    if (firstLoad) {
      firstLoad = false;
      useGroupSync.setState({ awaitingInitialReads: true });
      // If a valid receipt is already at the signer, give it one more
      // second. An idle relay still falls back to local counts at 500 ms.
      const fallback = () => {
        if (openingReceipts) initial = setTimeout(showCounts, 1000);
        else showCounts();
      };
      // Let the initial render and the hub's queued REQ run first. A busy
      // hydration pass can consume most of the relay's 500 ms window.
      let initial = setTimeout(() => { initial = setTimeout(fallback, 500); }, 0);
      cleanups.push(() => { clearTimeout(initial); showCounts(); });
    }
    const remote = new Map<string, GroupReads>();
    let ids = new Set<string>();
    const priority = new Set<string>();
    const heads = new Map<string, number>();
    const processed = new Set<string>();
    let loading = true;
    let busy = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let operation: ReturnType<typeof setTimeout> | undefined;
    let queue = Promise.resolve();
    let awaitingSigner = false;
    const fail = () => {
      if (!active()) return;
      cancel();
      status('pending');
      if (enabled()) retry = setTimeout(start, Math.min(300000, 10000 * 2 ** Math.min(5, failures++)));
    };
    const signerFailed = () => {
      if (!active()) return;
      if (native) fail();
      else useReadStateStore.getState().setGroupSync(relay, 'paused');
    };
    // V1 import, V2 decryptions and outgoing requests share one queue. Check
    // consent again before dispatch so a refusal also cancels queued prompts.
    const grant = consent;
    const request = <T>(op: () => Promise<T>, check?: () => void): Promise<T> => {
      const result = signerQueue.then(async () => {
        if (active() && !native && document.visibilityState === 'hidden') defer();
        if (!active()) throw new DOMException('Inactive read sync', 'AbortError');
        check?.();
        awaitingSigner = true;
        let value: T;
        try { value = await op(); }
        catch (error) {
          if (!native && grant === consent && current() && enabled()) useReadStateStore.getState().setGroupSync(relay, 'paused');
          else if (native) fail();
          throw error;
        }
        finally { awaitingSigner = false; }
        if (!active()) throw new DOMException('Inactive read sync', 'AbortError');
        return value;
      });
      signerQueue = result.catch(() => {});
      return result;
    };
    const decrypt = (content: string) => request(() => memoizeDecrypt('nip44', owner, content, () => signer.nip44Decrypt(owner, content)));
    const timeout = () => awaitingSigner ? signerFailed() : fail();
    const watchdog = setTimeout(timeout, native ? 60000 : 180000);
    cleanups.push(() => { clearTimeout(watchdog); clearTimeout(timer); clearTimeout(operation); });
    const accept = (value: GroupReads) => {
      const merged = joinReads(remote.get(value.group), value);
      remote.set(value.group, merged);
      if (ids.has(value.group)) applyGroupReads(merged);
    };
    // The author/topic filter is independent of channel discovery. Keep the
    // same REQ and signer queue, even if metadata arrives one channel at a time.
    cleanups.push(impl.subscribeGroups(groups => {
      if (!active()) return;
      const previous = ids;
      ids = new Set(groups.map(g => g.id).filter(id => id.length > 0 && id.length <= 512));
      for (const group of ids) {
        if (previous.has(group)) continue;
        const value = remote.get(group);
        if (value) applyGroupReads(value);
        schedule();
      }
    }));
    if (!ids.size) return cancel();
    const publish = async () => {
      if (!active() || busy || loading) return;
      if (document.visibilityState === 'hidden') { status('pending'); return; }
      const value = nextReadSnapshot(relay, ids, priority, remote, now());
      if (!value) {
        failures = 0;
        status('synced');
        return;
      }
      busy = true;
      operation = setTimeout(timeout, native ? 60000 : 180000);
      try {
        const slot = await reserveReadSlot(owner, value, heads, subscribedAt);
        const assertGroup = () => {
          if (!active() || !ids.has(value.group)) throw new DOMException('Inactive channel', 'AbortError');
        };
        assertGroup();
        const accepted = () => {
          if (!active()) return;
          accept(slot.value);
          clearTimeout(operation);
          busy = false;
          schedule(1000);
        };
        if (slot.acknowledgedAt) return accepted();
        const plaintext = JSON.stringify(slot.value);
        const content = await request(() => signer.nip44Encrypt(owner, plaintext), assertGroup);
        assertGroup();
        if (!isReadCiphertext(content)) return signerFailed();
        const tags = [['d', slot.d], ['t', READ_TAG]];
        const event = await request(() => signer.signEvent({ kind: KIND_NIP78_APP_DATA, tags, created_at: slot.created, content }), assertGroup);
        assertGroup();
        if (event?.content !== content || event.created_at !== slot.created || event.tags?.[0]?.[1] !== slot.d
          || !validReadEvent(event, owner, now())) return signerFailed();
        await memoizeDecrypt('nip44', owner, content, async () => plaintext);
        assertGroup();
        await impl.publishSignedEvent(event, [relay], { quiet: true, assertCurrent: assertGroup });
        if (!active()) return;
        await acknowledgeReadSlot(owner, slot).catch(() => {});
        accepted();
      } catch { fail(); }
    };
    const flush = async () => {
      timer = undefined;
      if (!active() || busy || loading) return;
      await withReadLock(owner, relay, locks.signal, publish, () => schedule(1000));
    };
    function schedule(delay = 3500) {
      if (!active() || busy || loading || timer) return;
      status('syncing');
      timer = setTimeout(() => { void flush().catch(fail); }, priority.size ? Math.min(delay, 400) : delay);
    }
    function prioritize(group: string) {
      if (!ids.has(group) || priority.has(group)) return;
      priority.add(group);
      if (priority.size === 1) { clearTimeout(timer); timer = undefined; schedule(); }
    }
    const resume = () => { if (document.visibilityState === 'visible') schedule(200); };
    document.addEventListener('visibilitychange', resume);
    cleanups.push(() => document.removeEventListener('visibilitychange', resume),
      useReadStateStore.subscribe((s, p) => {
        if (s.channelPings !== p.channelPings) {
          for (const group of ids) {
            const key = relayChannelKey(relay, group);
            const next = s.channelPings?.[key];
            if (next !== p.channelPings?.[key] && next?.some(id => !p.channelReads[key]?.[id] && remote.get(group)?.seen[id] === undefined)) prioritize(group);
          }
        }
        if (s.channelReads !== p.channelReads || s.channelMarkedAt !== p.channelMarkedAt || s.groupCursors !== p.groupCursors
          || s.reactionHistory !== p.reactionHistory) schedule();
      }), useNotificationsStore.subscribe((s, p) => {
        if (s.mentionsByRelay[relay] !== p.mentionsByRelay[relay]) {
          const prior = p.mentionsByRelay[relay] ?? [];
          for (const card of s.mentionsByRelay[relay] ?? []) {
            if (card.seen && remote.get(card.channelId)?.seen[card.id] === undefined && prior.some(c => c.id === card.id && !c.seen)) prioritize(card.channelId);
          }
        }
        if (s.mentionsByRelay[relay] !== p.mentionsByRelay[relay] || s.mentionCursorByRelay[relay] !== p.mentionCursorByRelay[relay]) schedule();
      }));
    let legacyReady = native;
    let pagesReady = false;
    const ready = () => {
      if (!active() || !pagesReady || !legacyReady || !loading) return;
      loading = false;
      showCounts();
      clearTimeout(watchdog);
      schedule(3000);
    };
    if (!native) cleanups.push(startGroupsRelaySync(relay, undefined, { decrypt, ready: () => { legacyReady = true; ready(); } }));
    function page(depth: number, until?: number) {
      if (!impl || !active()) return;
      let count = 0;
      let oldest = Infinity;
      let done = false;
      const ingest = (event: Event) => {
        if (!active() || !validReadEvent(event, owner, now())) return;
        if (!done) { count++; oldest = Math.min(oldest, event.created_at); }
        if (processed.has(event.id)) return;
        if (processed.size >= 2048) return fail();
        processed.add(event.id);
        const d = event.tags[0][1];
        heads.set(d, Math.max(heads.get(d) ?? 0, event.created_at));
        openingReceipts++;
        queue = queue.then(async () => {
          if (!active()) return;
          const text = await decrypt(event.content);
          const value = parseRelayReads(text, relay, now());
          if (active() && value) accept(value);
        }).finally(() => { openingReceipts--; }).catch(fail);
      };
      const stop = impl.subscribeFilterWatched({ kinds: [KIND_NIP78_APP_DATA], authors: [owner], '#t': [READ_TAG],
        limit: READ_PAGE, ...(until !== undefined && { until }) }, ingest, {
        relays: [relay], relayMode: 'replace', priority: 'active', affectsRelayAccess: false, watchdogMs: 45000,
        onEose: () => {
          if (done || !active()) return;
          done = true;
          void queue.then(() => {
            if (!active()) return;
            if (depth) stop();
            if (count >= READ_PAGE) {
              if (depth >= 15 || oldest === until) return fail();
              return page(depth + 1, oldest);
            }
            pagesReady = true;
            ready();
          }).catch(fail);
        },
      });
      cleanups.push(stop);
    }
    page(0);
  }
  useGroupSync.setState({ owner, relay, run, status: 'local', awaitingInitialReads: false });
  const configure = () => {
    consent++; signerQueue = Promise.resolve();
    cancel(); status(paused() ? 'paused' : 'local'); if (enabled()) start();
  };
  const unwatch = useReadStateStore.subscribe((s, p) => { if (s.groupSync?.[relay] !== p.groupSync?.[relay]) configure(); });
  const reconnect = () => { if (enabled()) start(); };
  const visible = () => { if (waitingForVisibility && document.visibilityState === 'visible') start(); };
  document.addEventListener('visibilitychange', visible);
  window.addEventListener('online', reconnect);
  configure();
  return () => {
    stopped = true;
    document.removeEventListener('visibilitychange', visible);
    window.removeEventListener('online', reconnect);
    unwatch();
    cancel();
    if (useGroupSync.getState().run === run) useGroupSync.setState({ owner: undefined, relay: undefined, run: undefined, status: 'local' });
  };
}
