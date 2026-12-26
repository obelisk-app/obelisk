import { describe, it, expect } from 'vitest';
import type { JsDirectMessage, JsMessage } from '@/services/nostr-bridge';
import {
  countDMUnread,
  countChannelUnread,
  channelHasMention,
  computeChannelHighlights,
  channelAttention,
} from '@/services/read-state/selectors';

const dm = (overrides: Partial<JsDirectMessage>): JsDirectMessage => ({
  id: 'id',
  counterparty: 'peer',
  outgoing: false,
  content: 'hi',
  createdAt: 0,
  ...overrides,
});

const msg = (overrides: Partial<JsMessage>): JsMessage => ({
  id: 'id',
  pubkey: 'pk',
  content: '',
  createdAt: 0,
  kind: 9,
  replyToId: null,
  mentions: [],
  ...overrides,
});

describe('channelAttention', () => {
  it('unions cards and loaded replies by ID, separates ordinary traffic and respects seen cards', () => {
    const rows = [msg({ id: 'mine', pubkey: 'me' }), msg({ id: 'both', replyToId: 'mine', mentions: ['me'], createdAt: 3 }),
      msg({ id: 'loaded', mentions: ['me'], createdAt: 4 }), msg({ id: 'normal', createdAt: 5 })];
    const card = { id: 'both', senderPubkey: 'pk', channelId: 'g', relay: 'r', createdAt: 3000, preview: '' };
    const cards = [card, { ...card, id: 'elsewhere', channelId: 'other' }, { ...card, id: 'unloaded' }];
    expect(channelAttention(rows, 'g', 'me', 1, {}, cards, 0)).toMatchObject({ unread: 1, mentionsOrReplies: 3, eventIds: ['both', 'loaded'] });
    expect(channelAttention(rows, 'g', 'me', 1, {}, [{ ...card, seen: true }], 0)).toMatchObject({ unread: 1, mentionsOrReplies: 1, eventIds: ['loaded'] });
    expect(channelAttention(rows, 'g', 'me', 5000, {}, cards, 0).eventIds).toEqual(['both', 'loaded']);
    expect(channelAttention(rows, 'g', 'me', 5000, { loaded: 4000 }, cards, 0).eventIds).toEqual(['both']);
  });
  it('keeps old cursors inclusive but does not swallow a new event in the same second', () => {
    const rows = [msg({ id: 'seen', createdAt: 4 }), msg({ id: 'late', createdAt: 4 })];
    expect(countChannelUnread(rows, 4000, 'me')).toBe(0);
    expect(countChannelUnread(rows, 4000, 'me', { seen: 4000 })).toBe(1);
  });
  it('keeps cleared mentions dismissed when the cards are gone and leaves ordinary traffic alone', () => {
    const old = msg({ id: 'old', mentions: ['me'], createdAt: 4 });
    const next = msg({ id: 'new', mentions: ['me'], createdAt: 7 });
    const normal = msg({ id: 'ordinary', createdAt: 4 });
    expect(channelAttention([old, normal, normal, next, next], 'g', 'me', 1, {}, [], 4000))
      .toEqual({ unread: 1, mentions: 1, replies: 0, mentionsOrReplies: 1, eventIds: ['new'] });
  });
});

describe('countDMUnread', () => {
  it('returns 0 for an empty list', () => {
    expect(countDMUnread([], 0)).toBe(0);
  });

  it('counts incoming messages newer than the cursor', () => {
    const list = [
      dm({ id: 'a', createdAt: 100, outgoing: false }),
      dm({ id: 'b', createdAt: 200, outgoing: false }),
      dm({ id: 'c', createdAt: 300, outgoing: false }),
    ];
    // cursor 150_000 ms == 150 sec → only 200 and 300 are unread
    expect(countDMUnread(list, 150_000)).toBe(2);
  });

  it('skips outgoing messages', () => {
    const list = [
      dm({ id: 'a', createdAt: 100, outgoing: false }),
      dm({ id: 'b', createdAt: 200, outgoing: true }),  // own → skip
      dm({ id: 'c', createdAt: 300, outgoing: false }),
    ];
    expect(countDMUnread(list, 0)).toBe(2);
  });

  it('returns 0 when cursor >= every message', () => {
    const list = [
      dm({ id: 'a', createdAt: 100 }),
      dm({ id: 'b', createdAt: 200 }),
    ];
    expect(countDMUnread(list, 999_999_000)).toBe(0);
  });

  it('treats createdAt == cursor (in ms) as already read', () => {
    const list = [dm({ id: 'a', createdAt: 100, outgoing: false })];
    // 100 sec * 1000 = 100_000 ms; cursor at 100_000 → already read
    expect(countDMUnread(list, 100_000)).toBe(0);
  });
});

describe('countChannelUnread', () => {
  it('counts messages newer than cursor, excluding own', () => {
    const list = [
      msg({ id: 'a', createdAt: 100, pubkey: 'someone' }),
      msg({ id: 'b', createdAt: 200, pubkey: 'me' }),       // own → skip
      msg({ id: 'c', createdAt: 300, pubkey: 'someone' }),
    ];
    expect(countChannelUnread(list, 50_000, 'me')).toBe(2);
  });

  it('counts everything when ownPubkey is null', () => {
    const list = [
      msg({ id: 'a', createdAt: 100, pubkey: 'me' }),
      msg({ id: 'b', createdAt: 200, pubkey: 'someone' }),
    ];
    expect(countChannelUnread(list, 0, null)).toBe(2);
  });

  it('returns 0 for empty list', () => {
    expect(countChannelUnread([], 0, 'me')).toBe(0);
  });
});

describe('channelHasMention', () => {
  // Reads the precomputed `mentions` field that bridge ingest stamps from
  // `extractMentionPubkeysFromMessage(content, tags)`. Tests provide it
  // directly here to stay independent of the bridge.
  const ME = 'a'.repeat(64);

  it('returns false when ownPubkey is null', () => {
    const list = [msg({ mentions: [ME], createdAt: 100 })];
    expect(channelHasMention(list, 0, null)).toBe(false);
  });

  it('finds a mention in an unread message', () => {
    const list = [
      msg({ id: 'a', createdAt: 100, pubkey: 'someone', mentions: [] }),
      msg({ id: 'b', createdAt: 200, pubkey: 'someone', mentions: [ME] }),
    ];
    expect(channelHasMention(list, 0, ME)).toBe(true);
  });

  it('ignores mentions older than the cursor', () => {
    const list = [
      msg({ id: 'a', createdAt: 100, pubkey: 'someone', mentions: [ME] }),
    ];
    expect(channelHasMention(list, 200_000, ME)).toBe(false);
  });

  it('skips own messages even if they "mention" me', () => {
    const list = [
      msg({ id: 'a', createdAt: 100, pubkey: ME, mentions: [ME] }),
    ];
    expect(channelHasMention(list, 0, ME)).toBe(false);
  });
});

describe('computeChannelHighlights', () => {
  const ME = 'a'.repeat(64);
  const SOMEONE = 'b'.repeat(64);

  it('returns zeros for an empty list', () => {
    expect(computeChannelHighlights([], 0, ME)).toEqual({
      unread: 0,
      mentions: 0,
      replies: 0,
      eventIds: [],
    });
  });

  it('counts unread messages excluding own', () => {
    const list = [
      msg({ id: 'a', createdAt: 100, pubkey: SOMEONE }),
      msg({ id: 'b', createdAt: 200, pubkey: ME }),       // own → skip
      msg({ id: 'c', createdAt: 300, pubkey: SOMEONE }),
    ];
    const h = computeChannelHighlights(list, 0, ME);
    expect(h.unread).toBe(2);
    expect(h.mentions).toBe(0);
    expect(h.replies).toBe(0);
    expect(h.eventIds).toEqual([]);
  });

  it('counts mentions and includes them in eventIds (oldest first)', () => {
    const list = [
      msg({ id: 'm1', createdAt: 100, pubkey: SOMEONE, mentions: [ME] }),
      msg({ id: 'normal', createdAt: 150, pubkey: SOMEONE }),
      msg({ id: 'm2', createdAt: 200, pubkey: SOMEONE, mentions: [ME] }),
    ];
    const h = computeChannelHighlights(list, 0, ME);
    expect(h.unread).toBe(3);
    expect(h.mentions).toBe(2);
    expect(h.replies).toBe(0);
    expect(h.eventIds).toEqual(['m1', 'm2']);
  });

  it('counts replies-to-me only when parent author matches', () => {
    const list = [
      msg({ id: 'mine', createdAt: 50, pubkey: ME }),
      msg({ id: 'theirs', createdAt: 100, pubkey: SOMEONE }),
      msg({ id: 'r1', createdAt: 200, pubkey: SOMEONE, replyToId: 'mine' }),
      msg({ id: 'r2', createdAt: 300, pubkey: SOMEONE, replyToId: 'theirs' }),
    ];
    const h = computeChannelHighlights(list, 99_000, ME);
    // 'mine' is own (skip); 'theirs' just predates the cursor or counts as
    // unread depending on cursor; cursor 99_000 ms == 99 s, so 'theirs' (100) is unread.
    // r1 is reply-to-me, r2 is reply-to-someone.
    expect(h.replies).toBe(1);
    expect(h.eventIds).toEqual(['r1']);
  });

  it('mention + reply on same message counts both flags but appears once in eventIds', () => {
    const list = [
      msg({ id: 'mine', createdAt: 50, pubkey: ME }),
      msg({ id: 'r', createdAt: 200, pubkey: SOMEONE, replyToId: 'mine', mentions: [ME] }),
    ];
    const h = computeChannelHighlights(list, 0, ME);
    expect(h.mentions).toBe(1);
    expect(h.replies).toBe(1);
    expect(h.eventIds).toEqual(['r']);
  });

  it('messages older than cursor do not contribute', () => {
    const list = [
      msg({ id: 'old', createdAt: 100, pubkey: SOMEONE, mentions: [ME] }),
      msg({ id: 'new', createdAt: 300, pubkey: SOMEONE, mentions: [ME] }),
    ];
    const h = computeChannelHighlights(list, 200_000, ME);
    expect(h.eventIds).toEqual(['new']);
    expect(h.mentions).toBe(1);
  });

  it('returns zero highlights when ownPubkey is null but still counts unread', () => {
    const list = [
      msg({ id: 'a', createdAt: 100, pubkey: SOMEONE, mentions: ['x'] }),
    ];
    const h = computeChannelHighlights(list, 0, null);
    expect(h.unread).toBe(1);
    expect(h.mentions).toBe(0);
    expect(h.replies).toBe(0);
  });
});
