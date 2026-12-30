import '@tests/support/game-engines';
import { act, fireEvent, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Event as RelayEvent } from 'nostr-tools';
import { KIND_GAME } from '@/constants/nostr/nip-kinds';
import { useChatPanel } from '@/hooks/shell/panes/channel/useChatPanel';
import { useChannelScreen } from '@/hooks/shell/mobile/screens/channel/useChannelScreen';
import { resetRelayClients } from '@/services/common/reset';
import { flushGameIngest } from '@/services/games/ingest';
import type { ParsedGameEvent } from '@/lib/games/protocol/protocol';
import { useGameMoments } from '@/hooks/games/channel/useGameMoments';
import { useGamesStore } from '@/store/games';
import { chatEntries, gameChatChannel, gameMoments, lastGameKey } from '@/utils/games/card/game-moments';
import { groupedAfter } from '@/utils/chat/timeline/channel-list-state';
import { replayLog } from '@/lib/games/session/session-replay';
import { ChannelMessageList } from '@/app/[locale]/app/panes/channel/ChannelMessageList';
import { ChannelTimeline } from '@/app/[locale]/app/mobile/screens/channel/ChannelTimeline';
import { buildTimeline } from '@/utils/chat/timeline/channel-timeline';
import { timeOfDay } from '@/utils/shell/mobile/labels';
import type { JsGroup, JsMessage } from '@/services/nostr-bridge';
import { fakeBridge } from '@tests/support/fake-bridge';
import { groupFixture, messageFixture } from '@tests/support/mocks/nostr-bridge';
import { bridgeWrapper, renderWithBridge } from '@tests/support/render-with-bridge';

vi.mock('@/hooks/relay/info/useRelayInfo', () => ({ useRelayInfo: () => ({ info: null }) }));

const id = 'a'.repeat(64), host = 'b'.repeat(64), other = 'c'.repeat(64), channel = 'plaza';
const now = Math.floor(Date.now() / 1000);
const base = { gameId: id, pubkey: host, channelId: channel, createdAt: now - 60 };
function log(game = 'truco'): ParsedGameEvent[] {
  return [
    { ...base, id, op: 'create', game, opts: {}, turnTimeoutS: 0 },
    { ...base, id: 'd'.repeat(64), op: 'join', pubkey: other },
    { ...base, id: 'e'.repeat(64), op: 'start', seats: [{ id: host, by: host, label: 'Luna' }, { id: other, by: other }] },
    { ...base, id: 'f'.repeat(64), createdAt: now, pubkey: other, seat: other, op: game === 'stacker' ? 'topout' : 'resign' },
  ];
}
function rows(events: ParsedGameEvent[], hidden: string[] = []) {
  return gameMoments(replayLog(events)!, events, channel, now, new Set(hidden));
}
afterEach(() => useGamesStore.getState().reset());

describe('channel game cards from the table log alone', () => {
  it('shows the milestones only on the active, accessible public text chat', () => {
    const group = { id: channel, kind: 'text', isPublic: true, isHidden: false, isRestricted: false } as JsGroup;
    expect(gameChatChannel(group, host, 'ok', false, [])).toBe(channel);
    expect(gameChatChannel(group, host, 'ok', false, [host])).toBeNull();
    expect(gameChatChannel(group, null, 'ok', false, [])).toBeNull();
    expect(gameChatChannel(group, host, 'ok', true, [])).toBeNull();
    expect(gameChatChannel(group, host, 'restricted', false, [])).toBeNull();
    expect(gameChatChannel(group, host, 'unknown', false, [])).toBeNull();
    for (const change of [{ isPublic: false }, { isHidden: true }, { isRestricted: true }, { kind: 'voice' as const }]) {
      expect(gameChatChannel({ ...group, ...change }, host, 'ok', false, [])).toBeNull();
    }
  });
  it.each(['truco', 'pool', 'chain-reaction', 'stacker', 'vesta'])('uses the accepted %s start and the actual end only', game => {
    const events = log(game).reverse();
    const cards = rows(events);
    expect(cards[0]).toMatchObject({ id, at: now - 60, count: 2, result: false, game });
    if (game === 'vesta') expect(cards).toHaveLength(1); // resignation advances the turn
    else expect(cards[1]).toMatchObject({ winner: host, label: 'Luna', at: now, result: true });
    expect(rows(events, [other])).toEqual([]);
  });
  it('ignores waiting, cancelled, cross-room and unauthorized starts and forged finishes', () => {
    const [create, join, start, end] = log();
    expect(rows([create, join])).toEqual([]);
    expect(rows([create, { ...base, id: 'cancel', op: 'cancel' }])).toEqual([]);
    expect(rows([create, join, { ...start, pubkey: other }])).toEqual([]);
    expect(rows([create, join, { ...start, channelId: 'elsewhere' }])).toEqual([]);
    expect(rows([create, join, start, { ...end, pubkey: 'x' }])).toHaveLength(1);
    expect(rows([create, join, start, { ...end, createdAt: start.createdAt }]).map(r => r.result)).toEqual([false, true]);
  });
  it('separates a cached preview, live duplicates, late events, switching channels and teardown', () => {
    const store = useGamesStore.getState();
    const events = log();
    store.seed(id, events);
    const { result, rerender } = renderHook(room => useGameMoments(room), { initialProps: channel, wrapper: bridgeWrapper(fakeBridge()) });
    expect(result.current).toEqual([]);
    act(() => store.ingestMany(events.slice(0, 3)));
    expect(result.current).toHaveLength(1);
    act(() => store.ingestMany(events.concat(events)));
    expect(result.current).toEqual(rows(events));
    rerender('other');expect(result.current).toEqual([]);
    rerender(channel);expect(result.current).toHaveLength(2);
    act(() => store.reset());expect(result.current).toEqual([]);
  });
  it.each(['desktop', 'phone'])('feeds the %s channel from the bridge and drops old callbacks upon leaving the relay', async layout => {
    const group = groupFixture({ id: channel });
    const message = messageFixture({ id: 'mid', createdAt: now - 10, pubkey: other });
    const publishEvent = vi.fn(), signEventTemplate = vi.fn(), stopped = vi.fn();
    let emit: ((e: RelayEvent) => void) | undefined;
    const bridge = fakeBridge({ groups: [group], messagesByGroup: { [channel]: [message] } }, {
      publishEvent, signEventTemplate, fetchGroupMetadata: vi.fn().mockResolvedValue(undefined),
      subscribeFilterWatched(filter, onEvent) {
        if (filter.kinds?.includes(KIND_GAME) && filter['#h']?.[0] === channel) {
          emit = onEvent;
          return stopped;
        }
        return () => {};
      },
    });
    const wrapper = bridgeWrapper(bridge);
    const useDesktop = () => useChatPanel({ groupId: channel, showMembers: false, pendingMessageId: null, onConsumePendingMessageId: vi.fn() });
    const usePhone = () => useChannelScreen({ groupId: channel, openMsgActions: vi.fn(), openProfile: vi.fn() });
    const { result, unmount } = renderHook<ReturnType<typeof useDesktop> | ReturnType<typeof usePhone>, void>(layout === 'phone' ? usePhone : useDesktop, { wrapper });
    const visible = () => 'games' in result.current ? result.current.games : result.current.timeline.filter(row => row.type === 'game');
    await waitFor(() => expect(emit).toBeDefined());
    const events = log().map(e => ({
      id: e.id, pubkey: e.pubkey, created_at: e.createdAt, kind: KIND_GAME, sig: '0'.repeat(128),
      tags: [['h', channel], ['t', 'obelisk-game'], ['op', e.op], e.op === 'create' ? ['game', e.game] : ['e', id, '', 'root']],
      content: JSON.stringify(e),
    }));
    act(() => { events.slice(0, 3).reverse().forEach(e => emit!(e)); flushGameIngest(); });
    expect(visible().map(g => g.result)).toEqual([false]);
    act(() => { events.forEach(e => emit!(e)); flushGameIngest(); });
    expect(visible().map(g => g.result)).toEqual([false, true]);
    expect(result.current.messages).toEqual([message]);
    expect([...result.current.messagesById.keys()]).toEqual(['mid']);
    if ('timeline' in result.current) expect(result.current.timeline.filter(i => i.type !== 'divider').map(i => i.type)).toEqual(['game', 'msg', 'game']);
    act(() => bridge.stores.groups.set([{ ...group, isRestricted: true }]));
    expect(visible()).toEqual([]);
    act(() => { bridge.stores.groups.set([group]); resetRelayClients(); events.forEach(e => emit!(e)); flushGameIngest(); });
    expect(visible()).toEqual([]);
    expect(stopped).toHaveBeenCalledOnce();
    expect(publishEvent).not.toHaveBeenCalled();expect(signEventTemplate).not.toHaveBeenCalled();
    unmount();
  });
  it('orders the two cards around real messages, breaking author grouping without adding fake messages', () => {
    const messages = [now - 61, now - 59].map((createdAt, i) => ({ createdAt, id: String(i), pubkey: other }) as JsMessage);
    const entries = chatEntries(messages, rows(log()));
    expect(entries.map(e => e.type)).toEqual(['msg', 'game', 'msg', 'game']);
    expect(groupedAfter(entries[1], messages[1])).toBe(false);
    expect(lastGameKey(messages, rows(log().slice(0, 3)))).toBeUndefined();
    expect(lastGameKey(messages, rows(log()))).toBe(entries.at(-1)?.key);
    expect(messages).toHaveLength(2);
  });
  it('keeps Stacker proofs on the board and ignores them in the chat, including a solo finish', () => {
    const [root, , start] = log('stacker');
    const proof = { ...base, id: 'proof', op: 'checkpoint' as const, seat: host, stackHeight: 1, frame: 1, attacksSent: 0, linesCleared: 0, inputs: '1l' };
    if (start.op !== 'start') throw new Error('invalid fixture');
    const store = useGamesStore.getState();
    store.ingestMany([root, { ...start, seats: start.seats.slice(0, 1) }]);
    const { result } = renderHook(() => useGameMoments(channel), { wrapper: bridgeWrapper(fakeBridge()) });
    const before = result.current;
    expect(before).toHaveLength(1);
    act(() => store.ingest(proof));
    expect(result.current).toBe(before);
    expect(useGamesStore.getState().logs[id]).toContain(proof);
    act(() => store.ingest({ ...base, id: 'end', op: 'topout', seat: host, createdAt: now }));
    expect(result.current[1]).toMatchObject({ result: true, count: 1, winner: undefined });
  });
  it('caps the recent rows, honors the original channel, and discards old tables', () => {
    const events = log();
    expect(rows(events.map(e => ({ ...e, createdAt: e.createdAt - 86401 })))).toEqual([]);
    const store = useGamesStore.getState();
    for (let i = 0; i < 43; i++) {
      const table = `table-${i}`;
      store.ingestMany(events.map(e => ({ ...e, id: e.op === 'create' ? table : e.id + table, gameId: table, createdAt: e.createdAt - (43 - i) * 65 })));
    }
    store.ingest({ ...events[1], gameId: 'table-42', channelId: 'elsewhere', id: 'misdirected' });
    const { result } = renderHook(() => useGameMoments(channel), { wrapper: bridgeWrapper(fakeBridge()) });
    expect(result.current).toHaveLength(80);
    expect(result.current[0].id).toBe('table-3');
    expect(result.current.at(-1)?.id).toBe('table-42');
    act(() => store.clearChannel(channel));
    expect(result.current).toEqual([]);
  });
  it.each(['desktop', 'phone'])('renders both cards in an otherwise empty %s channel and opens the table', layout => {
    const games = rows(log());
    const common = { groupId: channel, messagesById: new Map(), zapTotals: new Map(), reactions: {}, isAdmin: false };
    const view = renderWithBridge(layout === 'desktop' ? <ChannelMessageList {...common} games={games} messages={[]}
      group={null} onReply={() => {}} emptyStage="welcome" /> : <ChannelTimeline {...common} myPubkey={host}
      items={buildTimeline([], (() => '') as Parameters<typeof buildTimeline>[1], 'es', games)} messagesStatus="empty-confirmed"
      onLongPress={() => {}} onAvatar={() => {}} />, fakeBridge(), { locale: 'es' });
    expect(view.getByTestId('game-start').textContent).toContain('Empezó la partida');
    expect(view.getByTestId('game-result').textContent).toContain('Ganó Luna');
    if (layout === 'phone') expect(view.getByTestId('game-result')).toHaveTextContent(timeOfDay(now, 'es'));
    expect(view.container.querySelector('[data-msg-id]')).toBeNull();
    fireEvent.click(view.getByTestId('game-result'));
    expect(useGamesStore.getState().openGameId).toBe(id);
  });
});
