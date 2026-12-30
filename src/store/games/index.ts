/**
 * Client state for relay-hosted games.
 *
 * The store holds the raw event log per table, never a derived board. The
 * board is recomputed from the log by `replayLog` on read, so an event that
 * arrives late (relay reconnect, a peer's re-publish, history backfill) can
 * never leave a client on a state some other client disagrees with.
 *
 * Deriving on every read used to mean *replaying on every read*, which is what
 * made a channel with a few game cards in it crawl: a fresh `logs` object per
 * ingested event, a whole-map subscription in `useGameSession`, and one full
 * sort-and-replay per card per event. The replay is still the only source of
 * truth: it is now cached by the identity of the log array it consumed, which
 * is exactly as strict and costs nothing.
 */
import { create } from 'zustand';
import type { ParsedGameEvent } from '@/lib/games/protocol/protocol';
import { replayLog, applyWaitingExpiry, pendingEngine, type GameSession } from '@/lib/games/session/session';
import { onGameDefLoaded, requestGameDef } from '@/lib/games/core/registry';

interface GamesStore {
  /** gameId → its log, unsorted. `replayLog` owns ordering. */
  logs: Record<string, ParsedGameEvent[]>;
  /** gameId → channelId, so the UI can find a table's home without a scan. */
  channelOf: Record<string, string>;
  /** Table currently open in the game modal. */
  openGameId: string | null;
  /**
   * Bumped each time a game's rules engine finishes loading. A table whose
   * engine was still downloading replayed to null; selecting this makes its
   * readers derive it again once the engine is here.
   */
  enginesLoaded: number;
  /** A disk seed may paint a card immediately, but cannot enable a board. */
  cached: Record<string, boolean>;
  /** For a disk-seeded table only: events actually received this visit. */
  observed: Record<string, ParsedGameEvent[]>;
  seed: (id: string, events: ParsedGameEvent[]) => void;
  confirm: (id: string, events: ParsedGameEvent[]) => void;

  ingest: (ev: ParsedGameEvent) => void;
  ingestMany: (evs: readonly ParsedGameEvent[]) => void;
  clearChannel: (channelId: string) => void;
  setOpenGame: (gameId: string | null) => void;
  /** Drop everything. Login/logout teardown, and the reset seam for tests. */
  reset: () => void;
}

/**
 * Event ids already in `logs`, so the dedupe on ingest is a hash lookup rather
 * than a scan of the table's log.
 *
 * Deliberately module state mutated in place, not a field on the store: it is
 * an index, never selected, never rendered. Copying it per batch would
 * reintroduce exactly the per-event O(n) work it exists to remove. It is kept
 * in lockstep with `logs` by every writer below: `reset` and `clearChannel`
 * included, or a channel you came back to could never re-ingest.
 */
const seen = new Set<string>();

export const useGamesStore = create<GamesStore>((set) => ({
  logs: {},
  channelOf: {},
  openGameId: null,
  enginesLoaded: 0,
  cached: {},
  observed: {},
  seed: (id, events) => set(s => s.logs[id] ? {} : {
    ...mergeEvents(s, events), cached: { ...s.cached, [id]: true },
  }),
  confirm: (id, events) => set(s => {
    for (const event of s.logs[id] ?? []) seen.delete(event.id);
    for (const event of events) seen.add(event.id);
    const cached = { ...s.cached };
    delete cached[id];
    const observed = { ...s.observed };
    delete observed[id];
    return { cached, observed, logs: { ...s.logs, [id]: events }, channelOf: { ...s.channelOf, [id]: events[0].channelId } };
  }),

  ingest: (ev) => set((s) => receiveEvents(s, [ev])),
  ingestMany: (evs) => set((s) => receiveEvents(s, evs)),

  clearChannel: (channelId) => set((s) => {
    const logs = { ...s.logs };
    const cached = { ...s.cached };
    const channelOf = { ...s.channelOf };
    const observed = { ...s.observed };
    for (const [gameId, ch] of Object.entries(s.channelOf)) {
      if (ch !== channelId) continue;
      for (const ev of logs[gameId] ?? []) seen.delete(ev.id);
      delete logs[gameId];
      delete cached[gameId];
      delete observed[gameId];
      delete channelOf[gameId];
    }
    return { logs, channelOf, cached, observed };
  }),

  setOpenGame: (gameId) => set({ openGameId: gameId }),

  reset: () => {
    seen.clear();
    set({ logs: {}, channelOf: {}, cached: {}, observed: {}, openGameId: null });
  },
}));

onGameDefLoaded(() => {
  useGamesStore.setState((s) => ({ enginesLoaded: s.enginesLoaded + 1 }));
});

// A seed already populated `seen`. Keep the verified subset separately until a
// complete table confirmation replaces the preview, even for duplicate echoes.
function receiveEvents(s: GamesStore, evs: readonly ParsedGameEvent[]): Partial<GamesStore> {
  const next = mergeEvents(s, evs);
  const additions = new Map<string, Map<string, ParsedGameEvent>>();
  for (const ev of evs) {
    if (!s.cached[ev.gameId]) continue;
    let log = additions.get(ev.gameId);
    if (!log) {
      log = new Map(s.observed[ev.gameId]?.map(e => [e.id, e]));
      additions.set(ev.gameId, log);
    }
    log.set(ev.id, ev);
  }
  for (const [id, log] of additions) {
    if (s.observed[id]?.length === log.size) continue;
    next.observed ??= { ...s.observed };
    next.observed[id] = Array.from(log.values());
  }
  return next;
}

function mergeEvents(
  s: { logs: Record<string, ParsedGameEvent[]>; channelOf: Record<string, string> },
  evs: readonly ParsedGameEvent[],
): Partial<GamesStore> {
  // Group first, then copy once per touched table. Copying per event turned a
  // 500-event backfill into 500 array copies and 500 store notifications.
  let fresh: Map<string, ParsedGameEvent[]> | null = null;
  let channelOf: Record<string, string> | null = null;

  for (const ev of evs) {
    if (seen.has(ev.id)) continue;
    seen.add(ev.id);
    fresh = fresh ?? new Map();
    const bucket = fresh.get(ev.gameId);
    if (bucket) bucket.push(ev);
    else fresh.set(ev.gameId, [ev]);
    // Until the root arrives operations may suggest a channel, but they
    // cannot relocate a signed create by referring to it from another room.
    if (ev.op === 'create' || !(channelOf ?? s.channelOf)[ev.gameId]) {
      channelOf = channelOf ?? { ...s.channelOf };
      channelOf[ev.gameId] = ev.channelId;
    }
  }

  // Nothing new: return the same state objects, so every memo keyed on a log
  // array (and every component subscribed to one) stays valid.
  if (!fresh) return {};

  const logs = { ...s.logs };
  for (const [gameId, added] of fresh) {
    logs[gameId] = [...(s.logs[gameId] ?? []), ...added];
  }
  return channelOf ? { logs, channelOf } : { logs };
}

/**
 * Replays, keyed by the identity of the log array.
 *
 * A `WeakMap` rather than an LRU because the key IS the log: `mergeEvents` is
 * copy-on-write, so an event produces a new array, the old key becomes
 * unreachable, and the entry is collected. There is no eviction policy to tune
 * and no staleness window to get wrong: a stale log is a different object, so
 * it is a different cache entry. It is impossible for this cache to hand back a
 * session derived from a log that has since grown.
 *
 * `EXPIRED` holds the cancelled clone a stale waiting table derives to, so its
 * identity is stable across clock ticks instead of churning a new object every
 * 30 seconds forever.
 */
const BASE = new WeakMap<readonly ParsedGameEvent[], GameSession | null>();
const EXPIRED = new WeakMap<readonly ParsedGameEvent[], GameSession>();

/**
 * Rebuild one table. Returns `null` until its `create` event has arrived and
 * its game's engine has loaded, and for a game this client does not know.
 */
export function selectSession(
  state: { logs: Record<string, ParsedGameEvent[]> },
  gameId: string,
  now?: number,
): GameSession | null {
  const log = state.logs[gameId];
  if (!log || log.length === 0) return null;

  let base = BASE.get(log);
  if (base === undefined) {
    // The engine for this table is still downloading: say "not yet" without
    // caching it, and make sure the download is on its way. Reading a table
    // is what fetches its game's rules (registry.ts); `enginesLoaded` brings
    // the reader back when they land.
    const waiting = pendingEngine(log);
    if (waiting) {
      requestGameDef(waiting);
      return null;
    }
    base = replayLog(log);
    // Sessions are now shared between renders and between cards, so a consumer
    // mutating one would corrupt everybody's view without changing the object
    // identity React compares. Nothing does today; freeze in dev so the day
    // something starts, it throws instead of going quietly wrong. Shallow on
    // purpose: `state` and `match` are engine-owned.
    if (base && process.env.NODE_ENV !== 'production') Object.freeze(base);
    BASE.set(log, base);
  }
  if (!base) return null;

  const resolvedNow = now ?? Math.floor(Date.now() / 1000);
  const withExpiry = applyWaitingExpiry(base, resolvedNow);
  if (withExpiry === base) return base;

  const cached = EXPIRED.get(log);
  if (cached) return cached;
  if (process.env.NODE_ENV !== 'production') Object.freeze(withExpiry);
  EXPIRED.set(log, withExpiry);
  return withExpiry;
}

/** Every table in a channel, newest first. */
export function selectChannelSessions(
  state: { logs: Record<string, ParsedGameEvent[]>; channelOf: Record<string, string> },
  channelId: string,
  now?: number,
): GameSession[] {
  const out: GameSession[] = [];
  for (const [gameId, ch] of Object.entries(state.channelOf)) {
    if (ch !== channelId) continue;
    const session = selectSession(state, gameId, now);
    if (session) out.push(session);
  }
  return out.sort((a, b) => b.createdAt - a.createdAt);
}
