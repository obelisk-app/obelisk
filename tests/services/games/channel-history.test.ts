import '@tests/support/game-engines';
import { afterEach, expect, it, vi } from 'vitest';
import { finalizeEvent, generateSecretKey, getPublicKey, type Event, type Filter } from 'nostr-tools';
import { CHANNEL_GAME_LIMIT } from '@/constants/games/transport';
import { KIND_GAME } from '@/constants/nostr/nip-kinds';
import { buildCreate, buildGameOp, parseGameEvent } from '@/lib/games/protocol/protocol';
import { recoverChannelGames } from '@/services/games/channel-history';
import { flushGameIngest, resetGameIngest } from '@/services/games/ingest';
import { resetRelayClients } from '@/services/common/reset';
import { useGamesStore, selectSession } from '@/store/games';
import { gameMoments } from '@/utils/games/card/game-moments';
import { fakeBridge } from '@tests/support/fake-bridge';

const channel = 'plaza', relay = 'wss://one.invalid', now = Math.floor(Date.now() / 1000);
const key = generateSecretKey(), me = getPublicKey(key);
const root = finalizeEvent({ ...buildCreate(channel, { game: 'stacker', turnTimeoutS: 0 }), created_at: now - 501 }, key);
const start = finalizeEvent({ ...buildGameOp(channel, root.id, 'start', { seats: [me] }), created_at: now - 500 }, key);
const edge = finalizeEvent({ ...buildGameOp(channel, root.id, 'checkpoint', { frame: 1 }), created_at: now - 450 }, key);
const end = finalizeEvent({ ...buildGameOp(channel, root.id, 'topout', { seat: me }), created_at: now - 1 }, key);
const foreign = finalizeEvent({ ...buildGameOp('other', root.id, 'topout'), created_at: now - 480 }, key);
const parsed = parseGameEvent(edge)!;
const full = [parsed, ...Array.from({ length: CHANNEL_GAME_LIMIT - 2 }, (_, i) => ({ ...parsed, id: `test-${i}`, createdAt: now - 449 + i })), parseGameEvent(end)!];

function begin() {
  const pages: { filter: Filter; event: (e: Event) => void; eose: () => void; close: ReturnType<typeof vi.fn> }[] = [];
  const bridge = fakeBridge({ currentRelayUrl: relay, myPubkey: me }, {
    subscribeFilterWatched(filter, event, opts) {
      const close = vi.fn();
      expect(opts).toMatchObject({ relays: [relay], relayMode: 'replace', affectsRelayAccess: false });
      pages.push({ filter, event, eose: opts!.onEose!, close });
      return close;
    },
  });
  const stop = recoverChannelGames(bridge, channel, relay)!;
  return { pages, stop, bridge };
}
afterEach(() => { resetGameIngest(); useGamesStore.getState().reset(); vi.useRealTimers(); });

it('recovers the accepted start and result when the latest Stacker reports fill a channel', async () => {
  const { pages, stop } = begin();
  const store = useGamesStore.getState();
  store.seed(root.id, [parseGameEvent(root)!, parseGameEvent(start)!]);
  store.ingestMany(full.slice(1));
  expect(pages).toHaveLength(0);
  store.ingest(parsed);
  expect(pages).toHaveLength(1);
  const page = pages[0];
  expect(page.filter).toMatchObject({ kinds: [KIND_GAME], '#h': [channel], until: edge.created_at, limit: CHANNEL_GAME_LIMIT });
  expect(page.filter.since).toBeGreaterThanOrEqual(now - 86400);
  [start, foreign, edge, root, start].forEach(page.event);
  page.eose(); page.eose(); await Promise.resolve(); flushGameIngest();
  const state = useGamesStore.getState();
  expect(state.cached[root.id]).toBe(true);
  expect(state.observed[root.id]).toHaveLength(CHANNEL_GAME_LIMIT + 2);
  const session = selectSession({ logs: state.observed }, root.id)!;
  const rows = gameMoments(session, state.observed[root.id], channel, now, new Set());
  expect(rows.map(r => r.at)).toEqual([start.created_at, end.created_at]);
  stop(); expect(page.close).toHaveBeenCalledOnce();
});

it.each(['gap', 'invalid signature', 'restricted', 'reset', 'timeout'])('never restores a partial or stale table after %s', async reason => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  useGamesStore.getState().ingestMany(full);
  const { pages, stop } = begin();
  const page = pages[0];
  if (reason !== 'gap') page.event(edge);
  if (reason === 'restricted') stop();
  if (reason === 'reset') resetRelayClients();
  if (reason === 'timeout') vi.advanceTimersByTime(16000);
  page.event(start);
  page.event(reason === 'invalid signature' ? JSON.parse(JSON.stringify({ ...root, sig: '0'.repeat(128) })) : root);
  page.eose(); await Promise.resolve(); flushGameIngest();
  expect(selectSession(useGamesStore.getState(), root.id)).toBeNull();
  stop(); expect(page.close).toHaveBeenCalledOnce();
});

it('does not request extra pages when the table is already present', () => {
  useGamesStore.getState().ingestMany([parseGameEvent(root)!, parseGameEvent(start)!, ...full]);
  const { pages, stop } = begin();
  expect(pages).toEqual([]); stop();
});

it('still finds a buried start when an invitation already resolved the create', async () => {
  useGamesStore.getState().ingestMany([parseGameEvent(root)!, ...full]);
  const { pages, stop } = begin();
  pages[0].event(edge); pages[0].event(start); pages[0].eose();
  await Promise.resolve(); flushGameIngest();
  expect(selectSession(useGamesStore.getState(), root.id)?.finishedAt).toBe(end.created_at);
  stop();
});
