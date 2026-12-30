import '@tests/support/game-engines';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { finalizeEvent, generateSecretKey, getPublicKey, type Event } from 'nostr-tools';
import { buildCreate, buildGameOp } from '@/lib/games/protocol/protocol';
import { parseGameEvent } from '@/lib/games/protocol/protocol';
import { resetRelayClients } from '@/services/common/reset';
import { confirmTablePlayers } from '@/services/games/confirm-table';
import { TableCall } from '@/services/games/table-call';
import { useGamesStore } from '@/store/games';
import { resetGameIngest } from '@/services/games/ingest';
import { fakeBridge } from '@tests/support/fake-bridge';
import { renderWithBridge } from '@tests/support/render-with-bridge';

const a = generateSecretKey(), b = generateSecretKey();
const me = getPublicKey(a), other = getPublicKey(b), players = [me, other].sort();
const relay = 'wss://relay.invalid', channel = 'plaza';
const at = Math.floor(Date.now() / 1000) - 5;
const create = finalizeEvent({ ...buildCreate(channel, { game: 'truco', turnTimeoutS: 0 }), created_at: at }, a);
const join = finalizeEvent({ ...buildGameOp(channel, create.id, 'join'), created_at: at }, b);
const start = finalizeEvent({ ...buildGameOp(channel, create.id, 'start', { seats: [me, other] }), created_at: at }, a);
const end = finalizeEvent({ ...buildGameOp(channel, create.id, 'resign', { seat: me }), created_at: at + 1 }, a);
const snapshot = (events: Event[], respond = true, older?: Event[]) => {
  const release = vi.fn();
  const subscriptions = vi.fn();
  const publish = vi.fn();
  const bridge = fakeBridge({ myPubkey: me, currentRelayUrl: relay }, {
    publishEvent: publish,
    subscribeFilterWatched(filter, cb, opts) {
      subscriptions(filter, opts);
      for (const event of filter.until === undefined ? events : older ?? []) if (!!filter.ids === (event.id === create.id)) cb(event);
      if (respond) opts?.onEose?.();
      return release;
    },
  });
  renderWithBridge(<div />, bridge);
  const controller = new AbortController();
  const check = () => confirmTablePlayers(create.id, channel, start.id, players, me, relay, controller.signal);
  return { bridge, check, subscriptions, release, controller, publish };
};

afterEach(() => { resetGameIngest(); useGamesStore.getState().reset(); });
describe('table call consent', () => {
  it('checks a fresh signed replay on one relay before the first presence', async () => {
    const { check, subscriptions, release, publish } = snapshot([start, create, join, join]);
    await expect(check()).resolves.toBe(true);
    expect(subscriptions.mock.calls[0][0].ids).toEqual([create.id]);
    expect(subscriptions.mock.calls[1][0]).toMatchObject({ '#h': [channel], '#e': [create.id] });
    for (const [, opts] of subscriptions.mock.calls) expect(opts).toMatchObject({ relays: [relay], relayMode: 'replace' });
    expect(release).toHaveBeenCalledTimes(2);
    expect(publish).not.toHaveBeenCalled();
  });

  it.each([
    ['no root', [start, join]], ['no join', [start, create]], ['finished', [create, join, start, end]],
    ['invalid start', [create, join, JSON.parse(JSON.stringify({ ...start, sig: '0'.repeat(128) }))]],
  ] as const)('refuses a cached seat with %s', async (_, events) => {
    const { publish } = snapshot([...events]);
    const update = vi.fn();
    await new TableCall(update).join(me, start.id, players, relay, 'nsec', create.id, channel);
    expect(publish).not.toHaveBeenCalled();
    expect(update).toHaveBeenLastCalledWith(expect.objectContaining({ phase: 'idle', mic: false, error: 'network' }));
  });

  it('unsubscribes both reads on exit and never promotes an incomplete answer', async () => {
    const { check, subscriptions, release, controller } = snapshot([create, start, join], false);
    const waiting = check();
    await vi.waitFor(() => expect(subscriptions).toHaveBeenCalledTimes(2));
    subscriptions.mock.calls[0][1].onEose();
    subscriptions.mock.calls[0][1].onEose();
    controller.abort();
    await expect(waiting).resolves.toBe(false);
    expect(release).toHaveBeenCalledTimes(2);
  });

  it('does no relay work for a spectator, duplicates, malformed ids or a table above capacity', async () => {
    const { subscriptions } = snapshot([]);
    for (const seats of [[me], [other, 'c'.repeat(64)], [me, other, me], [me, 'bad'], [...players, ...['1', '2', '3'].map(x => x.repeat(64))]]) {
      const update = vi.fn();
      const call = new TableCall(update);
      await call.join(me, start.id, seats, relay, 'nsec', create.id, channel);
      call.close();
      expect(update).toHaveBeenCalledOnce();
      expect(update.mock.calls[0][0].error).toBe(seats.length > 4 ? 'limit' : 'failed');
    }
    expect(subscriptions).not.toHaveBeenCalled();
  });

  it('rejects an older relay replay when a local resignation is already known', async () => {
    const { check } = snapshot([create, join, start]);
    useGamesStore.getState().ingest(parseGameEvent(end)!);
    await expect(check()).resolves.toBe(false);
  });

  it('does not approve the most recent page if the operations query reaches its limit before deduplication', async () => {
    const { check, release } = snapshot([create, join, start, ...Array<Event>(398).fill(join)]);
    await expect(check()).resolves.toBe(false);
    expect(release).toHaveBeenCalledTimes(2);
    expect(useGamesStore.getState().logs[create.id]).toBeUndefined();
  });

  it('reads through a full page and keeps operations on both sides of a same-second boundary', async () => {
    const repeated = finalizeEvent({ ...buildGameOp(channel, create.id, 'join'), created_at: at + 2 }, b);
    const { check, release, subscriptions } = snapshot([create, ...Array<Event>(399).fill(repeated), start], true, [start, join]);
    await expect(check()).resolves.toBe(true);
    expect(subscriptions.mock.calls[2][0]).toMatchObject({ '#e': [create.id], '#h': [channel], until: at });
    expect(useGamesStore.getState().logs[create.id]).toHaveLength(4);
    expect(release).toHaveBeenCalledTimes(3);
  });

  it('stops when an earlier page omits the overlap instead of reviving a missing seat', async () => {
    const repeated = finalizeEvent({ ...buildGameOp(channel, create.id, 'join'), created_at: at + 2 }, b);
    const { check, release } = snapshot([create, ...Array<Event>(399).fill(repeated), start], true, [join]);
    await expect(check()).resolves.toBe(false);
    expect(release).toHaveBeenCalledTimes(3);
    expect(useGamesStore.getState().logs[create.id]).toBeUndefined();
  });

  it('replaces a disk preview with fresh signed operations, including a changed payload under a known id', async () => {
    const { check } = snapshot([create, join, start]);
    const fake = { ...parseGameEvent(create)!, pubkey: other };
    useGamesStore.getState().seed(create.id, [fake]);
    await expect(check()).resolves.toBe(true);
    expect(useGamesStore.getState().cached[create.id]).toBeUndefined();
    expect(useGamesStore.getState().logs[create.id].find(e => e.id === create.id)?.pubkey).toBe(me);
  });

  it('cancels pending confirmation across a relay round trip', async () => {
    const { check, subscriptions, release } = snapshot([create, join, start], false);
    const pending = check();
    await vi.waitFor(() => expect(subscriptions).toHaveBeenCalledTimes(2));
    resetRelayClients();
    for (const [, opts] of subscriptions.mock.calls) opts.onEose();
    await expect(pending).resolves.toBe(false);
    expect(release).toHaveBeenCalledTimes(2);
  });
});
