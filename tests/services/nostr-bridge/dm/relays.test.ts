import { generateSecretKey, getPublicKey } from 'nostr-tools';
import { describe, expect, it, vi } from 'vitest';
import { DmRelaysModule, type DmRelaysContext } from '@/services/nostr-bridge/dm/relays';
import { inboxList } from '@tests/services/nostr-bridge/support/dm-inbox';

describe('NIP-17 inbox discovery', () => {
  it.each(['timeout', 'failure', 'unrelated'])('refuses a %s without searching for fallback routes or caching the miss', async failure => {
    const sk = generateSecretKey();
    const peer = getPublicKey(sk);
    const query = vi.fn<DmRelaysContext['queryRelaysWithConfidence']>();
    const routes = new DmRelaysModule({
      session: () => null,
      relays: () => ['wss://active.example'],
      queryRelaysWithConfidence: query,
    }, { dmSigner: () => null, publishSignedEvent: vi.fn() });
    if (failure === 'failure') query.mockRejectedValueOnce(new Error('query failed'));
    else if (failure === 'timeout') query.mockResolvedValueOnce({ events: [], complete: false });
    else query.mockResolvedValueOnce({
      events: [inboxList(generateSecretKey()), { ...inboxList(sk), kind: 10002 }],
      complete: true,
    });
    await expect(routes.resolveGiftWrapRelays(peer)).rejects.toMatchObject({ code: 'dm-inbox-unavailable' });
    expect(query).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[0][1]).toMatchObject({ kinds: [10050], authors: [peer] });

    const inbox = 'wss://inbox.example';
    query.mockResolvedValueOnce({ events: [inboxList(sk, [inbox, inbox, 'ws://localhost'])], complete: true });
    await expect(routes.resolveGiftWrapRelays(peer)).resolves.toEqual({ relays: [inbox] });
    await expect(routes.resolveGiftWrapRelays(peer)).resolves.toEqual({ relays: [inbox] });
    expect(query).toHaveBeenCalledTimes(2);
  });
});
