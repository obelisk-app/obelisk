import { afterEach, expect, it, vi } from 'vitest';
import { finalizeEvent, getPublicKey, verifyEvent } from 'nostr-tools/pure';
import type { BridgeContext } from '@/services/nostr-bridge/facade/context';
import { PublishModule, type PublishDeps } from '@/services/nostr-bridge/publish/publish';
import type { SignableTemplate } from '@/services/nostr-bridge/publish/publish-sign';
import type { RemoteSigner } from '@/services/nostr-bridge/session/bunker';
import { resetSignerQueue } from '@/services/nostr-bridge/session/signer-queue';

const key = new Uint8Array(32).fill(9);
const pubkey = getPublicKey(key);
const relays = ['wss://feed.example'];
const options = { mode: 'replace' as const, extraRelays: relays, quiet: true };
const like = () => ({ kind: 7, content: '+', tags: [['e', 'a'.repeat(64)], ['p', 'b'.repeat(64)], ['k', '1']], created_at: 1 });

function setup(method: 'nip07' | 'bunker', signEvent: (event: SignableTemplate) => Promise<unknown>) {
  const session = { pubKeyHex: pubkey, loginMethod: method, relayUrl: 'wss://group.example' };
  const signer = { getPublicKey: async () => pubkey, signEvent };
  if (method === 'nip07') vi.stubGlobal('nostr', signer);
  const withBunkerSigner = vi.fn(async (request: (signer: RemoteSigner) => Promise<unknown>) => request(signer as RemoteSigner));
  const publisher = new PublishModule({ session: () => session } as BridgeContext, { withBunkerSigner } as unknown as PublishDeps);
  const publish = vi.spyOn(publisher, 'publishSignedEvent').mockImplementation(async event => event);
  return { publisher, publish, withBunkerSigner };
}

afterEach(() => { vi.unstubAllGlobals(); resetSignerQueue(); });

it.each(['nip07', 'bunker'] as const)('sends a valid %s like once to the selected feed relays', async method => {
  const { publisher, publish, withBunkerSigner } = setup(method, async event => finalizeEvent(event, key));
  const signed = await publisher.publishEvent(like(), options);
  expect(verifyEvent(signed)).toBe(true);
  expect(signed).toMatchObject(like());
  expect(publish).toHaveBeenCalledExactlyOnceWith(signed, relays, expect.objectContaining({ quiet: true }));
  if (method === 'bunker') expect(withBunkerSigner).toHaveBeenCalledWith(expect.any(Function), expect.objectContaining({ lane: 'interactive' }));
});

it.each(['target', 'signature'])('drops the response when the signer changes the %s', async change => {
  const { publisher, publish } = setup('nip07', async event => {
    if (change === 'target') event.tags[0][1] = 'c'.repeat(64);
    const signed = finalizeEvent(event, key);
    return change === 'signature' ? { ...signed, sig: '0'.repeat(128) } : signed;
  });
  await expect(publisher.publishEvent(like(), options)).rejects.toThrow(/Invalid signature/);
  expect(publish).not.toHaveBeenCalled();
});

it('does not open a queued signer after the selection changes', async () => {
  const sign = vi.fn();
  const { publisher, publish } = setup('nip07', sign);
  let current = true;
  const pending = publisher.publishEvent(like(), { ...options, assertCurrent: () => {
    if (!current) throw new DOMException('Relays changed', 'AbortError');
  } });
  current = false;
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  expect(sign).not.toHaveBeenCalled();
  expect(publish).not.toHaveBeenCalled();
});

it.each(['nip07', 'bunker'] as const)('preserves the reviewed participants and repost body across %s signing', async method => {
  const target = 'a'.repeat(64), author = 'b'.repeat(64);
  let change = '';
  const { publisher, publish } = setup(method, async event => {
    if (change === 'p') event.tags[1][1] = 'c'.repeat(64);
    if (change === 'body') event.content = 'Another post';
    return finalizeEvent(event, key);
  });
  for (const kind of [1, 6, 16]) {
    const request = { kind, content: 'Taller', created_at: 123, tags: [['e', target], ['p', author]] };
    if (kind === 16) request.tags.push(['k', '30023']);
    for (change of ['p', 'body']) {
      await expect(publisher.publishEvent(request, options)).rejects.toThrow(/Invalid signature/);
      expect(request.tags[1]).toEqual(['p', author]);
      expect(request.content).toBe('Taller');
      expect(publish).not.toHaveBeenCalled();
    }
    change = '';
    const signed = await publisher.publishEvent(request, options);
    expect(verifyEvent(signed)).toBe(true);
    expect(publish).toHaveBeenCalledExactlyOnceWith(signed, relays, expect.anything());
    publish.mockClear();
  }
});
