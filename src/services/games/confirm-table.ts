import { verifyEvent, type Event } from 'nostr-tools';
import { KIND_GAME } from '@/constants/nostr/nip-kinds';
import { GAME_SUB_WATCHDOG_MS } from '@/constants/games/transport';
import { GAME_TAG, parseGameEvent, type ParsedGameEvent } from '@/lib/games/protocol/protocol';
import { replayLog } from '@/lib/games/session/session-replay';
import { getBridge } from '@/services/nostr-bridge';
import { currentRelayVisit } from '@/services/common/reset';
import { useGamesStore } from '@/store/games';
import { tablePlayers } from '@/utils/games/table/table-voice';
import { flushGameIngest } from './ingest';

// Cached cards omit checkpoints and signatures. Before a call can advertise a
// presence, confirm the exact table independently on its current relay. Read
// the root separately so it cannot fall off the end of the operations page.
export async function confirmTablePlayers(
  id: string, channel: string, start: string, players: readonly string[], me: string, relay: string, signal: AbortSignal,
): Promise<boolean> {
  const session = await readTable(id, channel, me, relay, signal);
  return !!session && session.startId === start && tablePlayers(session, me).join(',') === players.join(',');
}

/** Wait for the end of both result sets before allowing a real-time board
 * to start. A partial log can look like frame zero of a previous run. */
export async function readTable(id: string, channel: string, me: string, relay: string, signal: AbortSignal) {
  const visit = currentRelayVisit();
  const b = await getBridge();
  const current = () => !visit.aborted && !signal.aborted && b.getPublicKey() === me && b.currentRelayUrl.get() === relay;
  if (!current() || !/^[a-f0-9]{64}$/.test(id)) return null;
  const limit = 400;
  const maxPages = 12;
  const log = new Map<string, ParsedGameEvent>();
  const stops: Array<() => void> = [];
  let rootDone = false, historyDone = false, failed = false;
  let finish: (ok: boolean) => void = () => {};
  const read = new Promise<boolean>(resolve => { finish = resolve; });
  const cancel = () => { failed = true; finish(false); };
  const timer = setTimeout(cancel, 10000);
  signal.addEventListener('abort', cancel, { once: true });
  visit.addEventListener('abort', cancel, { once: true });
  try {
    const accept = (e: Event) => {
      if (failed || !current() || e.kind !== KIND_GAME || e.created_at > Date.now() / 1000 + 60) return;
      const existing = log.get(e.id);
      if (existing) return existing;
      try {
        if (e.tags.length > 16 || e.content.length > 65536 || !verifyEvent(e) || !e.tags.some(t => t[0] === 't' && t[1] === GAME_TAG)) return;
        if (['h', 'op', 't'].some(k => e.tags.filter(t => t[0] === k).length !== 1) ||
            e.tags.filter(t => t[0] === 'e').length !== (e.id === id ? 0 : 1)) return;
        const parsed = parseGameEvent(e);
        if (parsed?.channelId !== channel || parsed.gameId !== id) return;
        if (log.size >= limit * maxPages + 1) return cancel();
        log.set(e.id, parsed);
        return parsed;
      } catch { /* Ignore malformed relay input. */ }
    };
    const opts = { relays: [relay], relayMode: 'replace' as const, watchdogMs: GAME_SUB_WATCHDOG_MS, affectsRelayAccess: false };
    stops.push(b.subscribeFilterWatched({ ids: [id], kinds: [KIND_GAME] }, e => {
      if (e.id === id) accept(e);
    }, { ...opts, onEose: () => { rootDone = true; if (historyDone) finish(true); } }));

    // Keep the newest page live while reading backwards. The next page must
    // include the boundary event: using until = oldest - 1 loses other moves
    // signed in the same second. Reject missing overlap and stuck cursors.
    const page = (number: number, boundary?: ParsedGameEvent) => {
      if (!current() || failed || number >= maxPages) return cancel();
      let ended = false, overlap = !boundary, received = 0;
      let oldest: ParsedGameEvent | undefined, newest = 0;
      const filter = { kinds: [KIND_GAME], '#e': [id], '#h': [channel], limit, ...(boundary && { until: boundary.createdAt }) };
      stops.push(b.subscribeFilterWatched(filter, e => {
        if (ended && boundary) return;
        if (!ended && ++received > limit) return cancel();
        if (e.id === id) return;
        const item = accept(e);
        if (!item || ended) return;
        if (boundary && item.createdAt > boundary.createdAt) return cancel();
        if (item.id === boundary?.id) overlap = true;
        newest = Math.max(newest, item.createdAt);
        if (!oldest || item.createdAt < oldest.createdAt) oldest = item;
      }, {
        ...opts,
        onEose: () => {
          if (ended || failed) return;
          ended = true;
          if (!overlap) return cancel();
          if (received === limit) {
            if (!oldest || oldest.createdAt >= newest) return cancel();
            return page(number + 1, oldest);
          }
          historyDone = true;
          if (rootDone) finish(true);
        },
      }));
    };
    page(0);
    if (!await read || failed || !current() || !log.has(id)) return null;
    const events = [...log.values()];
    const session = replayLog(events);
    if (!session) return null;
    flushGameIngest();
    if (!current()) return null;
    const store = useGamesStore.getState();
    // Do not replace a later local move or a top-out with a stale snapshot.
    if (store.logs[id]?.some(e => e.channelId === channel && !log.has(e.id))) return null;
    store.confirm(id, events);
    return session;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', cancel);
    visit.removeEventListener('abort', cancel);
    for (const stop of stops) stop();
  }
}
