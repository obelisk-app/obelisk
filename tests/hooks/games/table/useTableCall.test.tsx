import '@tests/support/game-engines';
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useTableCall } from '@/hooks/games/table/useTableCall';
import { tablePlayers } from '@/utils/games/table/table-voice';
import { initialMatch } from '@/lib/games/stacker/match';
import { replayLog } from '@/lib/games/session/session-replay';
import { fakeBridge } from '@tests/support/fake-bridge';
import { groupFixture } from '@tests/support/mocks/nostr-bridge';
import { bridgeWrapper } from '@tests/support/render-with-bridge';
import { useDmCallStore } from '@/store/call/dm-call-store';
import { useModerationStore } from '@/store/moderation';
import type { CallState } from '@/services/games/table-call';

const voice = vi.hoisted(() => ({ join: vi.fn(), close: vi.fn() }));
vi.mock('@/services/games/table-call', () => ({ TableCall: class {
  constructor(private update: (state: CallState) => void) {}
  join(...args: unknown[]) {
    voice.join(...args);
    this.update({ phase: 'joined', mic: false, connected: 1 });
  }
  close = voice.close;
} }));

vi.mock('@/hooks/relay/info/useRelayInfo', () => ({ useRelayInfo: () => ({ info: { pubkey: 'relay', publicEditors: [] } }) }));

const [me, other, third, guest] = ['a', 'b', 'c', 'd'].map(k => k.repeat(64));
const channelId = 'plaza', gameId = '1'.repeat(64);
const base = { pubkey: me, channelId, gameId, createdAt: 100 };
const session = replayLog([
  { ...base, id: gameId, op: 'create', game: 'chain-reaction', opts: {}, turnTimeoutS: 0 },
  { ...base, id: '2'.repeat(64), op: 'join', pubkey: other },
  { ...base, id: '3'.repeat(64), op: 'join', pubkey: third },
  { ...base, id: '4'.repeat(64), op: 'join', pubkey: guest },
  { ...base, id: '5'.repeat(64), op: 'start', seats: [{ id: 's1', by: me }, { id: 's2', by: me },
    { id: 's3', by: other }, { id: 's4', by: third }] },
])!;
const group = groupFixture({ id: channelId });
function mount() {
  const bridge = fakeBridge({ groups: [group], myPubkey: me });
  return { ...renderHook(useTableCall, { initialProps: session, wrapper: bridgeWrapper(bridge) }), bridge };
}
afterEach(() => useDmCallStore.setState({ status: 'idle' }));
describe('table voice actions', () => {
  it('keeps live audio across turns and hangs up once when a controller loses the last seat', async () => {
    const { bridge, result, rerender, unmount } = mount();
    act(() => result.current.open());
    await act(async () => result.current.join());
    expect(voice.join).toHaveBeenCalledWith(me, session.startId, [me, other, third], bridge.stores.currentRelayUrl.get(), 'nsec', gameId, channelId);
    rerender({ ...session, currentTurn: 's2', turnIndex: 1 });
    rerender({ ...session, currentTurn: 's3', turnIndex: 2, eliminated: ['s1'] });
    expect(result.current.state).toMatchObject({ phase: 'joined', connected: 1, mic: false });
    expect(voice.close).not.toHaveBeenCalled();
    rerender({ ...session, currentTurn: 's4', turnIndex: 3, eliminated: ['s1', 's3'] });
    expect(result.current.state.phase).toBe('idle');
    unmount();
    expect(voice.join).toHaveBeenCalledOnce();
    expect(voice.close).toHaveBeenCalledOnce();
  });
  it('removes a Vesta resignation from audio without changing the historical building and turn rules', () => {
    const s = replayLog([
      { ...base, id: gameId, op: 'create', game: 'vesta', opts: { seed: 42 }, turnTimeoutS: 0 },
      { ...base, id: '2'.repeat(64), op: 'join', pubkey: other },
      { ...base, id: '3'.repeat(64), op: 'start', seats: [{ id: me, by: me }, { id: other, by: other }] },
      { ...base, id: '4'.repeat(64), op: 'resign', pubkey: other, seat: other },
    ])!;
    expect(s.status).toBe('in_progress');
    expect(s.resigned).toEqual([other]);
    expect(tablePlayers(s, me)).toEqual([]);
    expect(tablePlayers(s, other)).toEqual([]);
  });
  it('requires a signed start, a live seat and another controller', () => {
    expect(tablePlayers(session, me)).toEqual([me, other, third]);
    expect(tablePlayers(session, guest)).toEqual([]);
    expect(tablePlayers({ ...session, eliminated: ['s1', 's3'] }, me)).toEqual([me, third]);
    expect(tablePlayers({ ...session, eliminated: ['s1', 's2'] }, me)).toEqual([]);
    expect(tablePlayers({ ...session, eliminated: ['s3', 's4'] }, me)).toEqual([]);
    expect(tablePlayers({ ...session, startId: undefined }, me)).toEqual([]);
    expect(tablePlayers({ ...session, status: 'finished' }, me)).toEqual([]);
    const match = initialMatch(1, session.participants);
    expect(tablePlayers({ ...session, match: { ...match, alive: ['s2', 's3'] } }, me)).toEqual([me, other]);
  });
  it('keeps the review through moves, discards it on elimination or account switch', () => {
    const { bridge, result, rerender } = mount();
    act(() => result.current.open());
    rerender({ ...session, turnIndex: 7 });
    expect(result.current.review).toBe(true);
    rerender({ ...session, eliminated: ['s3'] });
    expect(result.current.review).toBe(false);
    act(() => result.current.open());
    act(() => bridge.stores.myPubkey.set(guest));
    expect(result.current.allowed).toBe(false);
    expect(result.current.review).toBe(false);
  });
  it('withdraws consent on a service-signed ban of either player and ignores unrelated lists', () => {
    const { bridge, result } = mount();
    const ban = (author: string, ...banned: string[]) => act(() => {
      bridge.stores.moderationByGroup.set({ [channelId]: { author, banned, editors: [] } });
    });
    act(() => result.current.open());
    ban(other, me); ban('relay', guest);
    expect(result.current.review).toBe(true);
    for (const player of [other, me]) {
      ban('relay', player);
      expect(result.current.allowed).toBe(false);
      ban('relay');
      expect(result.current.allowed).toBe(true);
      expect(result.current.review).toBe(false);
    }
  });
  it('observes moderation, connection and incompatible voice sessions', () => {
    const { bridge, result } = mount();
    expect(result.current.allowed).toBe(true);
    act(() => bridge.stores.myMutes.set([other]));
    expect(result.current.allowed).toBe(false);
    act(() => bridge.stores.myMutes.set([]));
    for (const edit of [{ isRestricted: true }, { isHidden: true }, { isPublic: false }]) {
      act(() => bridge.stores.groups.set([{ ...group, ...edit }]));
      expect(result.current.allowed).toBe(false);
    }
    act(() => bridge.stores.groups.set([group]));
    act(() => useDmCallStore.setState({ status: 'active' }));
    expect(result.current.unavailable).toBe('otherCall');
    act(() => bridge.stores.connectionState.set('Disconnected'));
    expect(result.current.unavailable).toBe('network');
  });
  it.each(['toggleBlock', 'toggleMute'] as const)('revokes the review for a local %s of a controller only', action => {
    const { result } = mount();
    const toggle = (pk: string) => act(() => { useModerationStore.getState()[action](pk); });
    act(() => result.current.open());
    toggle(guest);
    expect(result.current.review).toBe(true);
    toggle(other);
    expect(result.current.allowed).toBe(false);
    expect(result.current.review).toBe(false);
    toggle(other);
    toggle(guest);
    expect(result.current.allowed).toBe(true);
    expect(result.current.review).toBe(false);
  });
});
