import type { Event } from 'nostr-tools/pure';
import { READ_PAGE, READ_TAG } from '@/constants/read-state/group-reads';
import { KIND_NIP78_APP_DATA } from '@/constants/nostr/nip-kinds';
import { getBridgeImpl, memoizeDecrypt } from '@/services/nostr-bridge';
import { useReadStateStore } from '@/store/read-state';
import { useGroupSync, type GroupSyncStatus } from '@/store/read-state/group-sync';
import { useNotificationsStore } from '@/store/notifications';
import { normalizeRelayUrl } from '@/utils/relay-url/normalize';
import { joinReads, parseGroupReads, validReadEvent, isReadCiphertext, type GroupReads } from '@/schemas/read-state/group-reads';
import { applyGroupReads, localGroupReads, reserveReadSlot } from './group-snapshot';
import { startGroupsRelaySync } from './relay-sync';

/** A single live subscription plus short, overlapping recovery pages. Never
 * sign on teardown, in another account, or for a relay that is no longer active. */
export function startGroupReads(owner: string, url: string, groups: readonly string[], native: boolean): () => void {
  const impl = getBridgeImpl();
  const relay = normalizeRelayUrl(url);
  const ids = new Set(groups.filter(id => id.length > 0 && id.length <= 512));
  const assertSession = impl?.captureSessionGuard?.();
  const now = () => Math.floor(Date.now() / 1000);
  let stopped = false;
  let generation = 0;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let failures = 0;
  const cleanups: Array<() => void> = [];
  const enabled = () => native && useReadStateStore.getState().groupSync?.[relay] === 1;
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
    clearTimeout(retry);
    for (const stop of cleanups.splice(0)) stop();
  };
  const status = (status: GroupSyncStatus) => {
    if (useGroupSync.getState().run === run && useGroupSync.getState().status !== status) useGroupSync.setState({ status });
  };
  function run() {
    if (!impl || !current() || !ids.size) return;
    cancel();
    const epoch = generation;
    const active = () => epoch === generation && current() && (!native || enabled());
    if (!active()) return;
    const signer = impl.getNipSigner(native ? 'background' : 'interactive');
    if (!signer || signer.pubkey !== owner) return;
    status('syncing');
    const remote = new Map<string, GroupReads>();
    const heads = new Map<string, number>();
    const processed = new Set<string>();
    let loading = true;
    let busy = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let operation: ReturnType<typeof setTimeout> | undefined;
    let queue = Promise.resolve();
    const fail = () => {
      if (!active()) return;
      cancel();
      status('pending');
      if (enabled()) retry = setTimeout(run, Math.min(300000, 10000 * 2 ** Math.min(5, failures++)));
    };
    const watchdog = setTimeout(fail, native ? 60000 : 180000);
    cleanups.push(() => { clearTimeout(watchdog); clearTimeout(timer); clearTimeout(operation); });
    const accept = (value: GroupReads) => {
      const merged = joinReads(remote.get(value.group), value);
      remote.set(value.group, merged);
      applyGroupReads(merged);
    };
    const dirty = () => {
      for (const group of ids) {
        const local = localGroupReads(relay, group, now());
        if (!local) continue;
        const known = remote.get(group);
        const merged = joinReads(known, local);
        if (JSON.stringify(merged) !== JSON.stringify(known)) return merged;
      }
    };
    const flush = async () => {
      timer = undefined;
      if (!active() || busy || loading) return;
      if (native && document.visibilityState === 'hidden') { status('pending'); return; }
      const value = dirty();
      if (!value) {
        failures = 0;
        status('synced');
        if (!native) cancel();
        return;
      }
      busy = true;
      operation = setTimeout(fail, native ? 60000 : 180000);
      try {
        const slot = await reserveReadSlot(owner, value, heads);
        if (!active()) return;
        const plaintext = JSON.stringify(slot.value);
        const content = await signer.nip44Encrypt(owner, plaintext);
        if (!active()) return;
        if (!isReadCiphertext(content)) return fail();
        const tags = [['d', slot.d], ['t', READ_TAG]];
        const event = await signer.signEvent({ kind: KIND_NIP78_APP_DATA, tags, created_at: slot.created, content });
        if (!active()) return;
        if (event.content !== content || event.created_at !== slot.created || event.tags[0]?.[1] !== slot.d
          || !validReadEvent(event, owner, now())) return fail();
        await memoizeDecrypt('nip44', owner, content, async () => plaintext);
        if (!active()) return;
        await impl.publishSignedEvent(event, [relay], { quiet: true });
        if (!active()) return;
        accept(slot.value);
        clearTimeout(operation);
        busy = false;
        schedule(1000);
      } catch { fail(); }
    };
    function schedule(delay = 3500) {
      if (!active() || busy || loading || timer) return;
      status('syncing');
      timer = setTimeout(() => { void flush().catch(fail); }, delay);
    }
    if (native) {
      const resume = () => { if (document.visibilityState === 'visible') schedule(200); };
      document.addEventListener('visibilitychange', resume);
      cleanups.push(() => document.removeEventListener('visibilitychange', resume),
        useReadStateStore.subscribe((s, p) => {
          if (s.channelReads !== p.channelReads || s.channelMarkedAt !== p.channelMarkedAt || s.groupCursors !== p.groupCursors) schedule();
        }), useNotificationsStore.subscribe((s, p) => {
          if (s.mentionsByRelay[relay] !== p.mentionsByRelay[relay] || s.mentionCursorByRelay[relay] !== p.mentionCursorByRelay[relay]) schedule();
        }));
    }
    let legacyReady = native;
    let pagesReady = false;
    const ready = () => {
      if (!active() || !pagesReady || !legacyReady || !loading) return;
      loading = false;
      clearTimeout(watchdog);
      schedule(native ? 3000 : 0);
    };
    if (!native) cleanups.push(startGroupsRelaySync(relay, groups, () => { legacyReady = true; ready(); }));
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
        queue = queue.then(async () => {
          if (!active() || !signer) return;
          const text = await memoizeDecrypt('nip44', owner, event.content, () => signer.nip44Decrypt(owner, event.content));
          const value = parseGroupReads(text, relay, ids, now());
          if (active() && value) accept(value);
        }).catch(fail);
      };
      const stop = impl.subscribeFilterWatched({ kinds: [KIND_NIP78_APP_DATA], authors: [owner], '#t': [READ_TAG],
        limit: READ_PAGE, ...(until !== undefined && { until }) }, ingest, {
        relays: [relay], relayMode: 'replace', affectsRelayAccess: false, watchdogMs: 45000,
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
  useGroupSync.setState({ owner, relay, run, status: 'local' });
  const configure = () => { cancel(); status('local'); if (enabled()) run(); };
  const unwatch = useReadStateStore.subscribe((s, p) => { if (s.groupSync?.[relay] !== p.groupSync?.[relay]) configure(); });
  const reconnect = () => { if (enabled()) run(); };
  window.addEventListener('online', reconnect);
  configure();
  return () => {
    stopped = true;
    window.removeEventListener('online', reconnect);
    unwatch();
    cancel();
    if (useGroupSync.getState().run === run) useGroupSync.setState({ owner: undefined, relay: undefined, run: undefined, status: 'local' });
  };
}
