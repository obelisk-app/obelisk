import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { finalizeEvent, generateSecretKey, getPublicKey, type Event } from 'nostr-tools/pure';
import { v2 as nip44 } from 'nostr-tools/nip44';
import { registerBridge, unregisterBridge } from '@/services/nostr-bridge/facade/bridge-slot';
import type { BridgeImpl } from '@/services/nostr-bridge/facade/client';
import { startGroupReads } from '@/services/read-state/group-sync';
import { ensureReadStateAccount } from '@/services/read-state/account-stores';
import { acknowledgeReadSlot, applyGroupReads, localGroupReads, reserveReadSlot } from '@/services/read-state/group-snapshot';
import { parseGroupReads, joinReads, pingReadIds, validReadEvent, type GroupReads } from '@/schemas/read-state/group-reads';
import { useGroupSync } from '@/store/read-state/group-sync';
import { useReadStateStore } from '@/store/read-state';
import { useNotificationsStore, getUnreadMentionCount } from '@/store/notifications';
import { channelAttention } from '@/services/read-state/selectors';
import { relayChannelKey } from '@/utils/chat/channel/relay-channel-key';
import { channelReadTest } from '@/utils/chat/channel/channel-reads';
import { READ_SLOT, READ_TAG } from '@/constants/read-state/group-reads';
import { relayReactions } from '@/schemas/read-state/reaction-history';
import { KIND_NIP78_APP_DATA } from '@/constants/nostr/nip-kinds';
import type { NipSigner } from '@/types/nostr/nip-signer';

const relay = 'wss://group.test';
const group = 'general';
const key = relayChannelKey(relay, group);
const a = 'a'.repeat(64), b = 'b'.repeat(64);
const base: GroupReads = { v: 2, relay, group, before: 120, marked: 100, seen: { [a]: 120 } };
const sk = generateSecretKey(), owner = getPublicKey(sk), secret = nip44.utils.getConversationKey(sk, owner);
const signer: NipSigner = {
  pubkey: owner,
  signEvent: async template => finalizeEvent(template, sk),
  nip44Encrypt: async (other, data) => { expect(other).toBe(owner); return nip44.encrypt(data, secret); },
  nip44Decrypt: async (other, data) => { expect(other).toBe(owner); return nip44.decrypt(data, secret); },
};
const publish = vi.fn(async (event: Event, relays: string[]) => { expect(relays).toEqual([relay]); return event; });
const subscribe = vi.fn((_filter: unknown, _receive: (event: Event) => void, _options: { onEose: () => void }) => vi.fn());
const start = (native = true) => { stop = startGroupReads(owner, relay + '/', native); };
type GroupListener = (groups: Array<{ id: string }>) => void;
const listeners = new Set<GroupListener>();
let groups: string[];
function discover(...ids: string[]) {
  groups = ids;
  for (const listener of listeners) listener(ids.map(id => ({ id })));
}
let stop: (() => void) | undefined;
let url = relay;
beforeEach(() => {
  // The V1 import also seeds bridgeCache. Its relay cursor must not carry
  // over to an unrelated login/approval scenario.
  localStorage.clear();
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  url = relay;
  groups = [group];
  ensureReadStateAccount(owner);
  useReadStateStore.getState().reset();
  useNotificationsStore.getState().reset();
  registerBridge({ currentRelayUrl: { get: () => url }, getNipSigner: () => signer,
    subscribeGroups(listener: GroupListener) {
      listeners.add(listener);listener(groups.map(id => ({ id })));
      return () => listeners.delete(listener);
    },
    subscribeFilterWatched: subscribe, publishSignedEvent: publish } as unknown as BridgeImpl);
});
afterEach(() => {
  stop?.(); unregisterBridge(); vi.restoreAllMocks(); vi.clearAllMocks(); vi.useRealTimers(); vi.unstubAllGlobals();
  expect(listeners.size).toBe(0);
});
async function reschedule() {
  await vi.advanceTimersByTimeAsync(3600);
  for (let n = 0; n < 15; n++) await new Promise<void>(resolve => setImmediate(resolve));
}
function fromPhone(value = base) {
  return finalizeEvent({ kind: KIND_NIP78_APP_DATA, tags: [['d', READ_SLOT + 'a'.repeat(32)], ['t', READ_TAG]],
    content: nip44.encrypt(JSON.stringify(value), secret), created_at: 122 }, sk);
}

it('shares the last free picks without adding a receipt, marking a ping or publishing an echo', async () => {
  useNotificationsStore.getState().pushMention({ id: a, createdAt: 120000, channelId: group, relay, senderPubkey: b, preview: '' });
  const phone = { ...base, before: 0, marked: 0, seen: {}, recent: { '⚡️': 118000, ':mate:': 121000 } };
  start();
  const [, receive, options] = subscribe.mock.calls[0];
  receive(fromPhone(phone)); options.onEose(); await reschedule();
  expect(useReadStateStore.getState().reactionHistory).toEqual({ [key]: { ':mate:': 121000, '⚡': 118000 } });
  expect(publish).not.toHaveBeenCalled();
  useReadStateStore.getState().applyRemoteState({ reactionHistory: {
    [key]: { '👍': 120000, '⚡': 119000 },
    [relayChannelKey('wss://other.test',group)]: { '💎': 122000 },
  } });
  await reschedule();
  expect(subscribe).toHaveBeenCalledOnce();
  expect(publish).toHaveBeenCalledOnce();
  const event = publish.mock.calls[0][0];
  expect(JSON.stringify(event)).not.toContain(':mate:');
  const data = JSON.parse(nip44.decrypt(event.content,secret));
  expect(data).toEqual({ ...phone, recent: { ':mate:': 121000, '👍': 120000, '⚡': 119000 } });
  receive(event); await reschedule();
  expect(publish).toHaveBeenCalledOnce();
  expect(getUnreadMentionCount(relay)).toBe(1);
  expect(relayReactions(useReadStateStore.getState().reactionHistory!,relay + '/')).toEqual([':mate:', '👍', '⚡']);
  expect(useReadStateStore.getState().channelReads).toEqual({});
});

it('joins Android V2 snapshots deterministically, discarding invalid picks independently of pings', () => {
  const parse = (recent?: unknown) => parseGroupReads(JSON.stringify({ ...base, pings: [0], recent }), relay, new Set([group]), 122)!;
  const web = parse({ '👍': 120000, '⚡️': 118000, ':mate:': 121000, '😎': 120000 });
  const phone = parse({ '❤️': 122000, '⚡': 119000, '👍': 110000 });
  const merged = joinReads(phone,web);
  expect(Object.keys(merged.recent!)).toEqual(['❤️', ':mate:', '👍', '😎', '⚡']);
  expect(merged).toEqual(joinReads(web,phone));
  expect(joinReads(merged,web)).toEqual(merged);
  expect(joinReads(merged,parse())).toEqual(merged);
  expect(parse({ ...web.recent, 'https://example.org': 120000, '⚡ 21': 1000, '💎': 9999999, '🤝': 'now' })).toEqual(web);
  const picks = (n: number, start = 1) => Object.fromEntries(Array.from({length:n},(_,i)=>[`:e${i+start}:`, i+start]));
  expect(parse(picks(25))).toEqual({ ...base, pings: [0] });
  expect(joinReads(parse(picks(24)),parse(picks(24,25))).recent).toEqual(picks(24,25));
  expect(parse({ '👨‍👩‍👧': 1000, '🇦🇷': 2000, '👍🏽': 3000 }).recent).toEqual({ '👍🏽': 3000, '🇦🇷': 2000, '👨‍👩‍👧': 1000 });
});

it('shows the first number after receipts are applied or half a second of silence', async () => {
  start();
  expect(useGroupSync.getState().awaitingInitialReads).toBe(true);
  const [, receive, opts] = subscribe.mock.calls[0];
  receive(fromPhone());opts.onEose();
  await vi.advanceTimersByTimeAsync(5);
  expect(useReadStateStore.getState().channelReads[key]).toEqual({ [a]: 120000 });
  expect(useGroupSync.getState().awaitingInitialReads).toBe(false);
  stop?.();start(false);
  await vi.advanceTimersByTimeAsync(500);
  expect(useGroupSync.getState().awaitingInitialReads).toBe(false);
  stop?.();start();
  useReadStateStore.getState().setGroupSync(relay, false);
  expect(useGroupSync.getState().awaitingInitialReads).toBe(false);
});

it.each([350, 1700])('waits for a known receipt at the signer, bounded at 1500 ms (delay %i)', async delay => {
  vi.spyOn(signer, 'nip44Decrypt').mockImplementationOnce(async (_peer, ciphertext) => {
    await new Promise(resolve => setTimeout(resolve, delay));
    return nip44.decrypt(ciphertext, secret);
  });
  start(false);
  subscribe.mock.calls[0][2].onEose();
  const [, receive, opts] = subscribe.mock.calls[1];
  await vi.advanceTimersByTimeAsync(390);
  receive(fromPhone()); opts.onEose();
  await vi.advanceTimersByTimeAsync(115);
  expect(useGroupSync.getState().awaitingInitialReads).toBe(true);
  await vi.advanceTimersByTimeAsync(Math.min(delay + 390, 1500) - 505);
  expect(useGroupSync.getState().awaitingInitialReads).toBe(false);
  await reschedule();
  expect(useReadStateStore.getState().channelReads[key]).toEqual({ [a]: 120000 });
  expect(publish).not.toHaveBeenCalled();
});

it('keeps the subscription and signer while discovering groups and applies only known channels', async () => {
  const decrypt = vi.spyOn(signer, 'nip44Decrypt');
  start(false);
  const [, legacy, legacyOpts] = subscribe.mock.calls[0];
  const [, receive, options] = subscribe.mock.calls[1];
  legacy(finalizeEvent({ kind: KIND_NIP78_APP_DATA, tags: [['d', 'obelisk:readstate:v1']], created_at: 220,
    content: nip44.encrypt(JSON.stringify({ v: 1, groups: { later: { lastReadAt: 120000 } }, follows: { later: 1 } }), secret) }, sk));
  receive(fromPhone({ ...base, group: 'later', pings: [0] }));
  receive(fromPhone({ ...base, group: 'missing' }));
  legacyOpts.onEose();options.onEose();await reschedule();
  expect(useReadStateStore.getState().channelReads).toEqual({});
  expect(useReadStateStore.getState().groupCursors).toEqual({});
  discover(group, 'other');discover('later', group, 'other');discover(group, 'later');
  const later = relayChannelKey(relay, 'later');
  expect(useReadStateStore.getState().channelPings).toEqual({ [later]: [a] });
  expect(useReadStateStore.getState().channelReads).toEqual({ [later]: { [a]: 120000 } });
  expect(useReadStateStore.getState().groupCursors).toEqual({ [later]: 119999 });
  discover(group);
  useReadStateStore.getState().setGroupCursor(later, 150000);
  await reschedule();
  expect(subscribe).toHaveBeenCalledTimes(2);expect(decrypt).toHaveBeenCalledTimes(3);
  expect(publish).not.toHaveBeenCalled();
});

it('sends a witnessed mention ahead of ordinary migration without bypassing the initial snapshot', async () => {
  groups = ['earlier', group];
  useReadStateStore.getState().setGroupCursor(relayChannelKey(relay, 'earlier'), 119000);
  start();
  useReadStateStore.getState().readChannelRows(key, { [a]: 120000 }, 0, [a]);
  await reschedule();expect(publish).not.toHaveBeenCalled();
  subscribe.mock.calls[0][2].onEose();
  await vi.advanceTimersByTimeAsync(450);
  for (let n = 0; n < 15; n++) await new Promise<void>(resolve => setImmediate(resolve));
  expect(publish).toHaveBeenCalledOnce();
  expect(JSON.parse(nip44.decrypt(publish.mock.calls[0][0].content, secret))).toMatchObject({ group, pings: [0] });
  await reschedule();expect(publish).toHaveBeenCalledTimes(2);
});

it.each([true, false])('a fresh account view restores just the skipped mention after 300 later reads (cards first: %s)', async cardsFirst => {
  const incoming = () => {
    for (const id of [a, b]) useNotificationsStore.getState().pushMention({ id, createdAt: 120000, channelId: group, relay, senderPubkey: b, preview: '' });
  };
  incoming();
  useNotificationsStore.getState().markMentionSeen(relay, a);
  const newer = Object.fromEntries(Array.from({ length: 300 }, (_, i) => [i.toString(16).padStart(64,'0'), 121000 + i * 1000]));
  useReadStateStore.getState().readChannelRows(key, newer, 420000);
  expect(getUnreadMentionCount(relay)).toBe(1);
  const saved = localGroupReads(relay, group, 421)!;
  const event = fromPhone(saved);
  useReadStateStore.getState().reset();useNotificationsStore.getState().reset();
  start();
  const [, receive, opts] = subscribe.mock.calls[0];
  if (cardsFirst) incoming();
  receive(event);opts.onEose();await reschedule();
  if (!cardsFirst) incoming();
  expect(getUnreadMentionCount(relay)).toBe(1);
  const cards = useNotificationsStore.getState().mentionsByRelay[relay];
  expect(cards.filter(c => !c.seen).map(c => c.id)).toEqual([b]);
  const s = useReadStateStore.getState();
  expect(channelAttention([], group, owner, s.groupCursors[key], s.channelReads[key], cards, 0).mentionsOrReplies).toBe(1);
  expect(Object.keys(saved.seen)).toHaveLength(256);
  expect(saved.pings).toEqual([255]);
  expect(s.channelPings?.[key]).toEqual([a]);
  await reschedule();
  expect(publish).not.toHaveBeenCalled();
});

it('protects up to 200 witnessed pings and fills the other 56 positions by time then ID', () => {
  const ids = Array.from({ length: 500 }, (_, i) => (i + 1).toString(16).padStart(64, '0'));
  const seen = Object.fromEntries(ids.map((id, i) => [id, i + 1]));
  const value = joinReads(undefined, { ...base, seen }, [...ids.slice(0, 270), a]);
  expect(pingReadIds(value)).toEqual(ids.slice(70, 270));
  expect(Object.keys(value.seen).sort()).toEqual([...ids.slice(70, 270), ...ids.slice(-56)]);
  expect(parseGroupReads(JSON.stringify(value), relay, new Set([group]), 500)).toEqual(value);
  const tied = { ...base, seen: Object.fromEntries(ids.map(id => [id, 120])) };
  const reverse = { ...tied, seen: Object.fromEntries(Object.entries(tied.seen).reverse()) };
  expect(joinReads(undefined, tied, ids)).toEqual(joinReads(undefined, reverse, ids.toReversed()));
  expect(pingReadIds(joinReads(undefined, tied, ids))).toEqual(ids.slice(0, 200));
});

it('decodes sorted hints independently of JSON key order and rejects invalid references', () => {
  const parse = (pings: unknown) => parseGroupReads(JSON.stringify({ ...base, seen: { [b]: 120, [a]: 121 }, pings }), relay, new Set([group]), 122);
  expect(pingReadIds(parse([0])!)).toEqual([a]);
  expect(pingReadIds(parse([1])!)).toEqual([b]);
  expect(parse(undefined)?.pings).toBeUndefined();
  for (const bad of [null, '0', {}, [2], [-1], [1, 0], [0, 0], [0.25], ['1'], [true]]) expect(parse(bad)).toBeNull();
});

it('learns that a legacy receipt is a mention without asking the signer to reissue it', async () => {
  start();
  const [, receive, options] = subscribe.mock.calls[0];
  receive(fromPhone());options.onEose();await reschedule();
  useNotificationsStore.getState().pushMention({ id: a, createdAt: 120000, channelId: group, relay, senderPubkey: b, preview: '' });
  await reschedule();
  expect(localGroupReads(relay, group, 122)?.pings).toEqual([0]);
  expect(publish).not.toHaveBeenCalled();
});

it('starts by default, waits for decryption and EOSE and sends a single encrypted per-group union', async () => {
  useReadStateStore.getState().readChannelRows(key, { [b]: 120000 }, 120000);
  start();
  expect(useReadStateStore.getState().groupSync).toBeUndefined();
  expect(subscribe).toHaveBeenCalledOnce();
  const [filter, receive, opts] = subscribe.mock.calls[0];
  expect(filter).toMatchObject({ authors: [owner], '#t': [READ_TAG] });
  await reschedule();expect(publish).not.toHaveBeenCalled();
  receive(fromPhone());opts.onEose();await reschedule();
  expect(publish).toHaveBeenCalledTimes(1);
  const [event] = publish.mock.calls[0];
  expect(validReadEvent(event, owner, event.created_at)).toBe(true);
  expect(JSON.stringify(event)).not.toContain(group);
  expect(JSON.parse(nip44.decrypt(event.content, secret))).toEqual({ ...base, seen: { [a]: 120, [b]: 120 } });
  receive(event);await reschedule();expect(publish).toHaveBeenCalledTimes(1);
  expect(useGroupSync.getState().status).toBe('synced');
  useReadStateStore.getState().setGroupSync(relay, false);
  useReadStateStore.getState().markAllAsRead([], [key], false);
  await reschedule();expect(publish).toHaveBeenCalledTimes(1);
});

it('migrates a delayed notification and a legacy Android ID without clearing adjacent pings or DMs', () => {
  const n = useNotificationsStore.getState();
  const push = (id: string, at: number) => n.pushMention({ id, createdAt: at, channelId: group, relay, senderPubkey: b, preview: '' });
  push(a, 120000);push('old', 98000);push('skipped', 101000);
  applyGroupReads({ ...base, seen: { [a]: 120, [b]: 0 } });
  expect(push(b, 120000)).toBe(false);
  expect(getUnreadMentionCount(relay)).toBe(1);
  const s = useReadStateStore.getState();
  expect(channelReadTest(s.groupCursors[key], s.channelReads[key])({ id: 'late', createdAt: 120 })).toBe(false);
  expect(s.dmCursors).toEqual({});expect(s.inboxLastReadAt).toBe(0);
  expect(localGroupReads(relay, group, 122)?.before).toBe(120);
  expect(localGroupReads('wss://another.test', group, 122)).toBeNull();
});

it('does not sign remote-only progress or apply a late decryption after a relay switch', async () => {
  useReadStateStore.getState().setGroupSync(relay, true);start();
  const [, receive, opts] = subscribe.mock.calls[0];
  receive(fromPhone());opts.onEose();await reschedule();
  expect(publish).not.toHaveBeenCalled();
  expect(useReadStateStore.getState().groupCursors[key]).toBe(119999);
  receive(fromPhone({ ...base, before: 500 }));url = 'wss://other.test';await reschedule();
  expect(useReadStateStore.getState().groupCursors[key]).toBe(119999);
});

it('retries unacknowledged reads on restart with the same slot and a newer event', async () => {
  publish.mockRejectedValueOnce(new Error('offline'));
  useReadStateStore.getState().setGroupSync(relay,true);start();
  useReadStateStore.getState().readChannelRows(key, { [a]: 120000 }, 120000);
  subscribe.mock.calls[0][2].onEose();await reschedule();
  expect(useGroupSync.getState().status).toBe('pending');
  stop?.();start();subscribe.mock.calls[1][2].onEose();await reschedule();
  const [first, second] = publish.mock.calls.map(call => call[0]);
  expect(first.tags).toEqual(second.tags);expect(second.created_at).toBeGreaterThan(first.created_at);
});

it.each([true, false])('rechecks after a competing tab publishes, with relay echo=%s', async echo => {
  let available = false;
  const request = vi.fn(async (_name: string, options: LockOptions, run: LockGrantedCallback<void>) => {
    expect(options.ifAvailable).toBe(true);
    await run(available ? {} as Lock : null);
  });
  vi.stubGlobal('navigator', { locks: { request } });
  start();
  const [, receive, opts] = subscribe.mock.calls[0];
  useReadStateStore.getState().readChannelRows(key, { [a]: 120000 }, 120000, [a]);
  opts.onEose();
  await vi.advanceTimersByTimeAsync(410);
  expect(request).toHaveBeenCalledOnce();
  expect(publish).not.toHaveBeenCalled();
  expect(useGroupSync.getState().status).not.toBe('synced');
  if (echo) receive(fromPhone());
  available = true;
  await reschedule();
  expect(publish).toHaveBeenCalledTimes(echo ? 0 : 1);
});

it('uses a concurrent tab’s OK without relay echo but still signs new progress', async () => {
  start();
  const other = await reserveReadSlot(owner, base, new Map());
  await acknowledgeReadSlot(owner, other);
  useReadStateStore.getState().readChannelRows(key, { [a]: 120000 }, 120000, [a]);
  subscribe.mock.calls[0][2].onEose();
  await reschedule();
  expect(publish).not.toHaveBeenCalled();
  useReadStateStore.getState().readChannelRows(key, { [b]: 120000 }, 120000, [b]);
  await reschedule();
  expect(publish).toHaveBeenCalledOnce();
  const event = publish.mock.calls[0][0];
  expect(JSON.parse(nip44.decrypt(event.content, secret)).seen).toEqual({ [a]: 120, [b]: 120 });
});

it('ignores late OK for an older reservation and does not reuse OK across fresh subscriptions', async () => {
  const pending = await reserveReadSlot(owner, base, new Map());
  const newer = await reserveReadSlot(owner, base, new Map());
  await acknowledgeReadSlot(owner, pending);
  const retry = await reserveReadSlot(owner, base, new Map(), 0);
  expect(retry.created).toBeGreaterThan(newer.created);
  expect(retry.acknowledgedAt).toBeUndefined();
  await acknowledgeReadSlot(owner, retry);
  const fresh = await reserveReadSlot(owner, base, new Map(), Date.now() + 1);
  expect(fresh.acknowledgedAt).toBeUndefined();
});

it('releases the browser lock when a pending signer is abandoned and discards the late result', async () => {
  const released = vi.fn();
  const request = vi.fn(async (_name: string, _options: LockOptions, run: LockGrantedCallback<void>) => {
    try { await run({} as Lock); } finally { released(); }
  });
  vi.stubGlobal('navigator', { locks: { request } });
  let resolve!: (content: string) => void;
  const pending = new Promise<string>(done => { resolve = done; });
  const encrypt = vi.spyOn(signer, 'nip44Encrypt').mockReturnValueOnce(pending);
  start();
  useReadStateStore.getState().readChannelRows(key, { [a]: 120000 }, 120000, [a]);
  subscribe.mock.calls[0][2].onEose();
  await reschedule();
  expect(encrypt).toHaveBeenCalledOnce();
  expect(released).not.toHaveBeenCalled();
  useReadStateStore.getState().setGroupSync(relay, false);
  await reschedule();
  expect(released).toHaveBeenCalledOnce();
  resolve(nip44.encrypt(JSON.stringify(base), secret));
  await reschedule();
  expect(publish).not.toHaveBeenCalled();
});

it('serializes concurrent tabs, isolates accounts and uses deterministic tie breaking', async () => {
  const other = { ...base, seen: { [b]: 120 }, marked: 0 };
  const slots = await Promise.all([base, other].map(v => reserveReadSlot(owner, v, new Map())));
  expect(slots[0].d).toBe(slots[1].d);
  expect(slots.sort((x,y) => y.created - x.created)[0].value).toEqual(joinReads(other,base));
  expect((await reserveReadSlot(b,base,new Map())).d).not.toBe(slots[0].d);
  const big = { ...base, seen: Object.fromEntries(Array.from({ length: 300 }, (_,i) => [i.toString(16).padStart(64,'0'), 60])) };
  expect(joinReads(base,big)).toEqual(joinReads(big,base));
  expect(Object.keys(joinReads(base,big).seen)).toHaveLength(256);
});

it('rejects foreign, malformed, oversize and future data before applying', async () => {
  expect(validReadEvent(fromPhone(), b, 123)).toBe(false);
  expect(validReadEvent({ ...fromPhone(), tags: [['d', 'general']] }, owner, 123)).toBe(false);
  for (const edits of [{ v: 3 }, { relay: 'wss://other' }, { group: 'other' }, { marked: 121 }, { before: 222 }, { seen: { x: 0 } }, { seen: { [a]: -1 } }]) {
    expect(parseGroupReads(JSON.stringify({ ...base, ...edits }), relay, new Set([group]), 122)).toBeNull();
  }
  expect(parseGroupReads(' '.repeat(30001),relay,new Set([group]),122)).toBeNull();
});

it('imports V1 automatically with an external signer and keeps syncing new reads', async () => {
  start(false);
  const open = vi.spyOn(signer, 'nip44Decrypt');
  expect(subscribe).toHaveBeenCalledTimes(2);
  const [, legacy, options] = subscribe.mock.calls[0];
  const template = { kind: KIND_NIP78_APP_DATA, tags: [['d', 'obelisk:readstate:v1']], created_at: 220,
    content: nip44.encrypt(JSON.stringify({ v: 1, groups: { general: { lastReadAt: 120000 } } }), secret) };
  legacy(finalizeEvent({ ...template }, generateSecretKey()));
  expect(open).not.toHaveBeenCalled();
  legacy(finalizeEvent({ ...template }, sk));
  subscribe.mock.calls[1][2].onEose();await reschedule();expect(publish).not.toHaveBeenCalled();
  options.onEose();await reschedule();
  expect(publish).toHaveBeenCalledTimes(1);
  expect(JSON.parse(nip44.decrypt(publish.mock.calls[0][0].content, secret))).toEqual({ ...base, marked: 0, seen: {} });
  await reschedule();expect(useGroupSync.getState().status).toBe('synced');
  useReadStateStore.getState().readChannelRows(key, { [a]: 120000 }, 120000);
  await reschedule();expect(publish).toHaveBeenCalledTimes(2);
});

it.each([true, false])('respects a saved opt-out on remount, online and manual calls (native=%s)', async native => {
  useReadStateStore.getState().setGroupSync(relay, false);
  ensureReadStateAccount(b); expect(useReadStateStore.getState().groupSync).toBeUndefined();
  ensureReadStateAccount(owner);
  start(native);window.dispatchEvent(new Event('online'));useGroupSync.getState().run?.();
  useReadStateStore.getState().readChannelRows(key, { [a]: 120000 }, 120000);
  await reschedule();expect(subscribe).not.toHaveBeenCalled();expect(publish).not.toHaveBeenCalled();
  useReadStateStore.getState().setGroupSync(relay,true);
  expect(subscribe).toHaveBeenCalledTimes(native ? 1 : 2);
});

it('pauses queued prompts on external rejection across remounts until an explicit retry', async () => {
  const open = vi.spyOn(signer, 'nip44Decrypt').mockRejectedValueOnce(new Error('denied'));
  start(false);
  const [, receive, opts] = subscribe.mock.calls[1];
  receive(fromPhone());receive(fromPhone({ ...base, before: 200 }));opts.onEose();
  subscribe.mock.calls[0][2].onEose();await reschedule();
  expect(useGroupSync.getState().status).toBe('paused');
  stop?.();ensureReadStateAccount(b);ensureReadStateAccount(owner);start(false);
  window.dispatchEvent(new Event('online'));
  await vi.advanceTimersByTimeAsync(300000);
  expect(open).toHaveBeenCalledOnce();expect(subscribe).toHaveBeenCalledTimes(2);
  useGroupSync.getState().run?.();
  expect(subscribe).toHaveBeenCalledTimes(4);
  subscribe.mock.calls[2][2].onEose();subscribe.mock.calls[3][1](fromPhone());subscribe.mock.calls[3][2].onEose();
  await reschedule();expect(open).toHaveBeenCalledTimes(2);
  expect(useGroupSync.getState().status).toBe('synced');
});

it.each(['denied', 'allowed', 'disabled'])('respects pending NIP-07 approval through an online event: %s', async outcome => {
  let finish!: () => void;
  const open = vi.spyOn(signer, 'nip44Decrypt').mockImplementationOnce((_peer, content) => new Promise((resolve, reject) => {
    finish = () => outcome === 'allowed' ? resolve(nip44.decrypt(content, secret)) : reject(new Error('denied'));
  }));
  start(false);
  subscribe.mock.calls[0][2].onEose();
  subscribe.mock.calls[1][1](fromPhone()); subscribe.mock.calls[1][2].onEose();
  await vi.advanceTimersByTimeAsync(10);
  window.dispatchEvent(new Event('online'));
  subscribe.mock.calls[2][2].onEose();
  subscribe.mock.calls[3][1](fromPhone({ ...base, before: 175 })); subscribe.mock.calls[3][2].onEose();
  if (outcome === 'disabled') useReadStateStore.getState().setGroupSync(relay, false);
  await vi.advanceTimersByTimeAsync(100);
  expect(open).toHaveBeenCalledOnce();
  finish(); await reschedule();
  expect(open).toHaveBeenCalledTimes(outcome === 'allowed' ? 2 : 1);
  expect(useGroupSync.getState().status).toBe(outcome === 'allowed' ? 'synced' : outcome === 'denied' ? 'paused' : 'local');
  expect(useReadStateStore.getState().groupCursors[key]).toBe(outcome === 'allowed' ? 174999 : undefined);
  expect(publish).not.toHaveBeenCalled();
});

it('keeps the external signer idle in a hidden tab, then pauses if legacy decryption is declined', async () => {
  const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
  const open = vi.spyOn(signer, 'nip44Decrypt').mockRejectedValueOnce(new Error('denied'));
  start(false);expect(subscribe).not.toHaveBeenCalled();
  visibility.mockReturnValue('visible');document.dispatchEvent(new Event('visibilitychange'));
  const [, legacy, options] = subscribe.mock.calls[0];
  legacy(finalizeEvent({ kind: KIND_NIP78_APP_DATA, tags: [['d', 'obelisk:readstate:v1']], created_at: 220,
    content: nip44.encrypt(JSON.stringify({ v: 1, groups: {} }), secret) }, sk));
  subscribe.mock.calls[1][1](fromPhone());options.onEose();subscribe.mock.calls[1][2].onEose();
  await reschedule();expect(open).toHaveBeenCalledOnce();expect(useGroupSync.getState().status).toBe('paused');
  expect(publish).not.toHaveBeenCalled();
});

it('keeps local reads after a declined signature and does not retry on scroll', async () => {
  const sign = vi.spyOn(signer,'signEvent').mockRejectedValueOnce(new Error('declined'));
  start(false);useReadStateStore.getState().setGroupCursor(key, 120000);
  for (const [, , options] of subscribe.mock.calls) options.onEose();
  await reschedule();expect(useGroupSync.getState().status).toBe('paused');
  useReadStateStore.getState().readChannelRows(key, { [a]: 121000 }, 121000);
  await vi.advanceTimersByTimeAsync(300000);
  expect(sign).toHaveBeenCalledOnce();expect(publish).not.toHaveBeenCalled();
  expect(useReadStateStore.getState().groupCursors[key]).toBe(121000);
});

it('drops the result of a signer operation if the account is retired during approval', async () => {
  const original = signer.signEvent;
  const sign = vi.spyOn(signer, 'signEvent').mockImplementationOnce(async template => {
    ensureReadStateAccount(b);
    return original(template);
  });
  useReadStateStore.getState().setGroupSync(relay, true);start();
  useReadStateStore.getState().setGroupCursor(key, 120000);
  subscribe.mock.calls[0][2].onEose();await reschedule();
  expect(sign).toHaveBeenCalledOnce();expect(publish).not.toHaveBeenCalled();
  expect(useReadStateStore.getState().groupCursors[key]).toBeUndefined();
  expect(useReadStateStore.getState().groupSync?.[relay]).toBeUndefined();
});

it('waits for overlapping history pages, deduplicates the boundary and keeps the live stream', async () => {
  useReadStateStore.getState().setGroupSync(relay, true);start();
  const [, receive, first] = subscribe.mock.calls[0];
  const event = fromPhone();
  const decrypt = vi.spyOn(signer, 'nip44Decrypt');
  for (let i = 0; i < 128; i++) receive(event);
  first.onEose();await reschedule();
  const [filter, more, last] = subscribe.mock.calls[1];
  expect(filter).toMatchObject({ until: event.created_at });
  more(event);last.onEose();await reschedule();
  expect(decrypt).toHaveBeenCalledOnce();expect(publish).not.toHaveBeenCalled();
  receive(fromPhone({ ...base, before: 140 }));await reschedule();
  expect(useReadStateStore.getState().groupCursors[key]).toBe(139999);
  expect(subscribe.mock.results[1].value).toHaveBeenCalled();
  expect(subscribe.mock.results[0].value).not.toHaveBeenCalled();
});
