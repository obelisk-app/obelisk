import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { finalizeEvent, getPublicKey, verifyEvent, type Event as NostrEvent } from 'nostr-tools';
import { registerBridge, unregisterBridge } from '@/services/nostr-bridge/facade/bridge-slot';
import { getPreferences, setPreference } from '@/services/preferences/preferences';
import { __resetNotePreviewCache, noteScope } from '@/services/social/note-preview';
import { querySocial } from '@/services/social/pool';
import { useMessageZapStore, type ZapTarget } from '@/store/chat/message-zap';
import { checkZap, sendZap } from '@/services/wallet/send-zap';
import { fakeBridge } from '@tests/support/fake-bridge';
import { userMetadataFixture } from '@tests/support/mocks/nostr-bridge';
import { ZAP_INVOICE } from '@tests/support/zap-invoice';

vi.mock('@/services/social/pool', () => ({ querySocial: vi.fn() }));
const author = new Uint8Array(32).fill(32);
const payer = new Uint8Array(32).fill(33);
const pubkey = getPublicKey(payer);
const post = (kind = 1, tags: string[][] = []) => finalizeEvent({ kind, tags, content: 'Taller', created_at: 14 }, author);
const relays = ['wss://one.example.org', 'wss://two.example.org'];
const original = getPreferences().socialRelays;
const currentRelay = 'wss://community.example.org';
const lud16 = 'milo@example.org';
const mockWallet = vi.fn(async () => ({ preimage: 'synthetic' }));
const enable = vi.fn(async () => {});
const publishEvent = vi.fn();
const signEvent = vi.fn(async (template: Parameters<typeof finalizeEvent>[0]) => finalizeEvent(template, payer));
let request: NostrEvent;
let beforeResponse: () => void;
const makeBridge = () => fakeBridge({ myPubkey: pubkey, myLoginMethod: 'nip07', currentRelayUrl: currentRelay }, {
  publishEvent, refreshUserMetadata: async () => userMetadataFixture({ pubkey: getPublicKey(author), lud16 }),
});
let bridge: ReturnType<typeof makeBridge>;

beforeEach(() => {
  vi.clearAllMocks();
  setPreference('socialRelays', relays);
  bridge = makeBridge();
  registerBridge(bridge);
  window.webln = { enable, sendPayment: mockWallet };
  beforeResponse = () => {};
  vi.stubGlobal('fetch', vi.fn<typeof fetch>(async input => {
    const url = new URL(String(input));
    if (url.href === 'https://example.org/.well-known/lnurlp/milo') {
      return Response.json({ callback: 'https://pay.example.org/receive', allowsNostr: true, minSendable: 1000, maxSendable: 1000000 });
    }
    expect(url.origin + url.pathname).toBe('https://pay.example.org/receive');
    request = JSON.parse(url.searchParams.get('nostr')!);
    beforeResponse();
    return Response.json({ pr: ZAP_INVOICE });
  }));
});

afterEach(() => {
  __resetNotePreviewCache();
  useMessageZapStore.getState().close();
  unregisterBridge();
  setPreference('socialRelays', original);
  delete window.webln;
  vi.unstubAllGlobals();
  expect(publishEvent).not.toHaveBeenCalled();
});

function review(note: NostrEvent, patch: Partial<Pick<ZapTarget, 'recipientPubkey'>> = {}) {
  const recipient: ZapTarget = { displayName: 'Milo', recipientPubkey: note.pubkey, messageId: note.id,
    post: { note, scope: noteScope(pubkey, relays, 0) }, ...patch };
  useMessageZapStore.getState().open(recipient);
  const checked = checkZap({ recipient, signer: { pubkey, signEvent }, currentRelay, comment: 'Gracias', amountSats: 21, lud16 });
  if (!checked.ok) throw new Error(checked.reason);
  return checked.zap;
}

describe('public NIP-57 receipts with an isolated signer, LNURL and wallet', () => {
  it.each([1, 1111, 30023])('binds kind %i to its exact event and only the reviewed feed relays', async kind => {
    const note = post(kind, [['d', 'revision'], ['e', 'f'.repeat(64), 'wss://hint.example.org']]);
    const zap = review(note);
    expect(enable).not.toHaveBeenCalled();
    expect(signEvent).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
    const pending = sendZap(zap);
    await expect(sendZap(zap)).rejects.toMatchObject({ code: 'pending' });
    await expect(pending).resolves.toEqual({ markerError: null });
    expect(verifyEvent(request)).toBe(true);
    expect(request).toMatchObject({ pubkey, kind: 9734, content: 'Gracias' });
    expect(request.tags).toEqual(expect.arrayContaining([['p', note.pubkey], ['e', note.id], ['relays', ...relays], ['amount', '21000']]));
    expect(request.tags.some(t => t[0] === 'h')).toBe(false);
    expect(JSON.stringify(request)).not.toContain(currentRelay);
    expect(mockWallet).toHaveBeenCalledExactlyOnceWith(ZAP_INVOICE);
  });

  it('recovers a display copy only from a signed exact match on selected relays', async () => {
    const note = post();
    vi.mocked(querySocial).mockResolvedValueOnce([note]);
    await sendZap(review({ ...note, sig: '' }));
    expect(querySocial).toHaveBeenCalledWith([expect.objectContaining({ ids: [note.id] })], expect.objectContaining({ relays }));
    expect(mockWallet).toHaveBeenCalledOnce();
  });

  it.each(['group', 'expired', 'mutated', 'signature', 'author', 'dismissed', 'other review'])('refuses %s before contacting the wallet', async reason => {
    const note = post(1, reason === 'group' ? [['h', 'room']] : reason === 'expired' ? [['expiration', '2']] : []);
    const copy = reason === 'mutated' ? { ...note, content: 'changed' } : reason === 'signature' ? { ...note, sig: '0'.repeat(128) } : note;
    const zap = review(copy, reason === 'author' ? { recipientPubkey: 'a'.repeat(64) } : {});
    if (reason === 'dismissed') useMessageZapStore.getState().close();
    if (reason === 'other review') review(note);
    await expect(sendZap(zap)).rejects.toMatchObject({ code: 'postChanged' });
    expect(enable).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
    expect(signEvent).not.toHaveBeenCalled();
  });

  it.each(['relays', 'close', 'mute', 'login'])('stops on a change of %s before handing the invoice to the wallet', async reason => {
    const note = post();
    beforeResponse = () => {
      if (reason === 'relays') {
        setPreference('socialRelays', ['wss://other.example.org']);
        setPreference('socialRelays', relays);
      } else if (reason === 'close') useMessageZapStore.getState().close();
      else if (reason === 'mute') bridge.stores.myMutes.set([note.pubkey]);
      else bridge.stores.myPubkey.set('b'.repeat(64));
    };
    await expect(sendZap(review(note))).rejects.toMatchObject(reason === 'login' ? { name: 'AbortError' } : { code: 'postChanged' });
    expect(signEvent).toHaveBeenCalledOnce();
    expect(mockWallet).not.toHaveBeenCalled();
  });

  it('locks an uncertain result even when the post is opened from a different card', async () => {
    mockWallet.mockResolvedValueOnce({ preimage: '' });
    await expect(sendZap(review(post()))).rejects.toMatchObject({ code: 'unconfirmed' });
    await expect(sendZap(review(post()))).rejects.toMatchObject({ code: 'unconfirmed' });
    expect(mockWallet).toHaveBeenCalledOnce();
  });
});
