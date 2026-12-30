import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { finalizeEvent, getPublicKey, verifyEvent, type Event as NostrEvent } from 'nostr-tools';
import { fakeBridge } from '@tests/support/fake-bridge';
import { registerBridge, unregisterBridge } from '@/services/nostr-bridge/facade/bridge-slot';
import { getPreferences, setPreference } from '@/services/preferences/preferences';
import { publishQuote, publishReply, publishRepost } from '@/services/social/publish';
import { embeddedRepostEvent, repostInnerKind, repostTarget } from '@/services/social/repost';
import { __resetNotePreviewCache, noteScope } from '@/services/social/note-preview';
import { querySocial } from '@/services/social/pool';
import { threadTarget } from '@/utils/social/thread-replies';
import { useModerationStore } from '@/store/moderation';

vi.mock('@/services/social/pool', () => ({ querySocial: vi.fn() }));

const reader = new Uint8Array(32).fill(37);
const author = new Uint8Array(32).fill(38);
const account = getPublicKey(reader);
const relays = ['wss://selected.example.org'];
const original = getPreferences().socialRelays;
const scope = noteScope(account, relays, 0);
const sign = (kind: number, tags: string[][] = []) => finalizeEvent({ kind, tags, content: 'Taller', created_at: 9 }, author);
const article = sign(30023, [['d', 'buenos:aires']]);
function checkOriginal(wrapper: NostrEvent, expected: NostrEvent) {
  const decoded = embeddedRepostEvent(wrapper);
  // Compare all seven public fields on the wire. Each nostr-tools entry
  // point can add its own private verification symbol to an object.
  const wire = JSON.parse(JSON.stringify(decoded));
  expect(wire).toStrictEqual(JSON.parse(JSON.stringify(expected)));
  expect(verifyEvent(wire)).toBe(true);
}
const publishEvent = vi.fn(async (template: Pick<NostrEvent, 'kind' | 'content' | 'tags'>, opts?: { assertCurrent?: () => void }) => {
  opts?.assertCurrent?.();
  return finalizeEvent({ ...template, created_at: 10 }, reader);
});
const fake = () => fakeBridge({ myPubkey: account, currentRelayUrl: 'wss://room.example.org' }, { publishEvent });
let bridge: ReturnType<typeof fake>;

beforeEach(() => {
  vi.clearAllMocks();
  setPreference('socialRelays', relays);
  bridge = fake();
  registerBridge(bridge);
});
afterEach(() => {
  unregisterBridge();
  setPreference('socialRelays', original);
  __resetNotePreviewCache();
});

describe('public actions from a reader or saved display copy', () => {
  it.each([1, 1111, 20, 30023])('round-trips a signed kind %i through the same NIP-18 reader', async kind => {
    const note = kind === 30023 ? article : sign(kind);
    const withExtras = { ...note, relayInfo: 'only for this page' };
    const result = await publishRepost(withExtras, { scope });
    expect(querySocial).not.toHaveBeenCalled();
    expect(verifyEvent(result)).toBe(true);
    expect(result.kind).toBe(kind === 1 ? 6 : 16);
    expect(repostInnerKind(result)).toBe(kind);
    expect(repostTarget(result)).toEqual({ id: note.id, author: note.pubkey, relayHint: null });
    checkOriginal(result, note);
    expect(JSON.parse(result.content)).not.toHaveProperty('relayInfo');
    expect(result.tags).toContainEqual(['p', note.pubkey]);
    if (kind === 30023) expect(result.tags).toContainEqual(['a', `30023:${note.pubkey}:buenos:aires`, '']);
    expect(publishEvent).toHaveBeenCalledWith(expect.anything(), { mode: 'replace', extraRelays: relays, assertCurrent: expect.any(Function) });
  });

  it('recovers a signed article for repost, reply and quote without changing the display copy', async () => {
    const copy = { ...article, sig: '' };
    vi.mocked(querySocial).mockResolvedValueOnce([sign(30023, [['d', 'another']]), article]);
    const repost = await publishRepost(copy, { scope });
    checkOriginal(repost, article);
    const reply = await publishReply(copy, 'Gracias', { scope });
    expect(threadTarget(reply)).toBe(article.id);
    const quote = await publishQuote(copy, 'Mirá', { scope });
    expect(quote.tags).toContainEqual(['q', article.id, '', article.pubkey]);
    expect(copy.sig).toBe('');
    expect(querySocial).toHaveBeenCalledOnce();
    expect(querySocial).toHaveBeenCalledWith([expect.objectContaining({ ids: [article.id] })], expect.objectContaining({ relays }));
    expect(publishEvent).toHaveBeenCalledTimes(3);
    setPreference('socialRelays', ['wss://different.example.org']);
    for (const [, opts] of publishEvent.mock.calls) expect(opts?.assertCurrent).toThrow(/context changed/);
  });

  it.each(['repost', 'reply', 'quote'])('rejects invalid targets and a changed reader before signing a %s', async kind => {
    const submit = (target: NostrEvent) => kind === 'repost' ? publishRepost(target, { scope })
      : kind === 'reply' ? publishReply(target, 'Gracias', { scope }) : publishQuote(target, 'Mirá', { scope });
    for (const note of [sign(1, [['h', 'room']]), sign(4), sign(1, [['expiration', '10']]),
      { ...article, content: 'changed' }, { ...article, sig: '0'.repeat(128) }]) {
      await expect(submit(note)).rejects.toThrow(/Unverified/);
    }
    const pending = submit(article);
    bridge.stores.myPubkey.set('d'.repeat(64));
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(publishEvent).not.toHaveBeenCalled();
    expect(querySocial).not.toHaveBeenCalled();
  });

  it('rechecks the reviewed participants and the active bridge before handing a signed reply to the relays', async () => {
    const other = 'b'.repeat(64);
    const parent = sign(1, [['p', other]]);
    await publishReply(parent, 'Hola', { scope });
    const check = publishEvent.mock.calls[0][1]!.assertCurrent!;
    bridge.stores.myMutes.set(['d'.repeat(64)]);
    expect(check).not.toThrow();
    bridge.stores.myMutes.set([other]);
    expect(check).toThrow(/context changed/);
    bridge.stores.myMutes.set([]);
    useModerationStore.getState().toggleBlock(parent.pubkey);
    try {
      expect(check).toThrow(/context changed/);
      await expect(publishRepost(parent, { scope })).rejects.toMatchObject({ name: 'AbortError' });
      expect(publishEvent).toHaveBeenCalledOnce();
    } finally { useModerationStore.getState().toggleBlock(parent.pubkey); }
    expect(check).not.toThrow();
    registerBridge(fake());
    expect(check).toThrow(/context changed/);
  });

  it('stops a pending quote when its public target expires', async () => {
    vi.useFakeTimers();
    try {
      const now = Math.floor(Date.now() / 1000);
      await publishQuote(sign(1, [['expiration', String(now + 3)]]), 'Mirá', { scope });
      vi.setSystemTime((now + 3) * 1000);
      expect(publishEvent.mock.calls[0][1]?.assertCurrent).toThrow(/context changed/);
    } finally { vi.useRealTimers(); }
  });
});
