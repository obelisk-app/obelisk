import { verifyEvent } from 'nostr-tools';
import { KIND_GAME } from '@/constants/nostr/nip-kinds';
import { CHANNEL_GAME_LIMIT, GAME_SUB_WATCHDOG_MS } from '@/constants/games/transport';
import { GAME_LOG_WINDOW_SECONDS, GAME_TAG, parseGameEvent, type ParsedGameEvent } from '@/lib/games/protocol/protocol';
import type { BridgeImpl } from '@/services/nostr-bridge';
import { currentRelayVisit } from '@/services/common/reset';
import { useGamesStore } from '@/store/games';
import { ingestGameEvents } from './ingest';

/** The live REQ returns the newest 400 events. A group of Stacker players can
 * fill the entire page with progress reports. Only look further when we have
 * a full page and a table is missing its create or the start of active play. */
export function recoverChannelGames(bridge: BridgeImpl, channel: string, relay: string) {
  const visit = currentRelayVisit();
  const owner = bridge.getPublicKey();
  if (!owner || !relay || visit.aborted) return;
  const since = Math.floor(Date.now() / 1000) - GAME_LOG_WINDOW_SECONDS;
  const limit = CHANNEL_GAME_LIMIT;
  const missing = new Set<string>();
  const roots = new Set<string>(), starts = new Set<string>(), active = new Set<string>();
  function note(e: ParsedGameEvent) {
    if (e.op === 'create') roots.add(e.gameId);
    else if (e.op === 'start') starts.add(e.gameId);
    else if (e.op !== 'join' && e.op !== 'cancel') active.add(e.gameId);
  }
  const complete = (id: string) => roots.has(id) && (!active.has(id) || starts.has(id));
  let ended = false, release: (() => void) | undefined, timer: ReturnType<typeof setTimeout> | undefined;
  const current = () => !ended && !visit.aborted && owner === bridge.getPublicKey() && relay === bridge.currentRelayUrl.get();
  function stop() {
    if (ended) return;
    ended = true;
    visit.removeEventListener('abort', stop);
    clearTimeout(timer);
    release?.();
  }

  // As for the board, `until` is inclusive: require the previous boundary
  // event, including when several turns were signed in the same second.
  function page(boundary: ParsedGameEvent, number: number) {
    if (!current() || number > 12 || !missing.size) return stop();
    const until = boundary.createdAt;
    const events = new Map<string, ParsedGameEvent>();
    let done = false;
    const finish = () => {
      if (done || !current()) return;
      done = true;
      release?.(); release = undefined;
      if (!events.has(boundary.id)) return stop();
      const items = Array.from(events.values());
      const found = items.filter(e => missing.has(e.gameId));
      ingestGameEvents(found);
      for (const e of found) note(e);
      for (const id of missing) if (complete(id)) missing.delete(id);
      const oldest = items.reduce((a, b) => a.createdAt <= b.createdAt ? a : b);
      if (events.size < limit || oldest.createdAt >= until) return stop();
      page(oldest, number + 1);
    };
    try {
      release = bridge.subscribeFilterWatched({ kinds: [KIND_GAME], '#h': [channel], since, until, limit }, e => {
        if (done || !current() || events.has(e.id) || e.kind !== KIND_GAME || e.created_at < since || e.created_at > until) return;
        if (events.size >= limit) return stop();
        try {
          if (e.tags.length > 16 || e.content.length > 65536 || !e.tags.some(t => t[0] === 't' && t[1] === GAME_TAG) || !verifyEvent(e)) return;
          const parsed = parseGameEvent(e);
          if (parsed?.channelId === channel) events.set(parsed.id, parsed);
        } catch { /* Malformed relay input. */ }
      }, {
        relays: [relay], relayMode: 'replace', affectsRelayAccess: false, watchdogMs: GAME_SUB_WATCHDOG_MS,
        // A shared subscription can synchronously report EOSE before returning its release function.
        onEose: () => queueMicrotask(finish),
      });
    } catch { stop(); }
  }

  function check() {
    if (!current()) return stop();
    const state = useGamesStore.getState();
    const recent: ParsedGameEvent[] = [];
    for (const [id, room] of Object.entries(state.channelOf)) {
      if (room !== channel) continue;
      const log = state.cached[id] ? state.observed[id] : state.logs[id];
      for (const e of log ?? []) {
        if (e.channelId !== channel || e.createdAt < since) continue;
        recent.push(e);
      }
    }
    if (recent.length < limit) return;
    release?.(); release = undefined;
    for (const e of recent) note(e);
    const first = recent.sort((a, b) => b.createdAt - a.createdAt).slice(0, limit);
    for (const e of first) if (!complete(e.gameId)) missing.add(e.gameId);
    if (!missing.size || first[0].createdAt === first[limit - 1].createdAt) return stop();
    timer = setTimeout(stop, 15000);
    page(first[limit - 1], 2);
  }
  visit.addEventListener('abort', stop, { once: true });
  release = useGamesStore.subscribe(check);
  check();
  return stop;
}
