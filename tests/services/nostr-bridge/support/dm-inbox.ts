import { finalizeEvent } from 'nostr-tools';

/** A signed NIP-17 inbox announcement on the fake relay. */
export function inboxList(sk: Uint8Array, relays: string[] = ['wss://peer-inbox.example'], createdAt = 1000) {
  return finalizeEvent(
    { kind: 10050, created_at: createdAt, content: '', tags: relays.map(r => ['relay', r]) },
    sk,
  );
}
