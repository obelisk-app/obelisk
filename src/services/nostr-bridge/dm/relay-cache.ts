/**
 * Per-pubkey relay lists the DM path looks up before a send: a recipient's
 * NIP-65 read relays (kind 10002) and a partner's NIP-17 inbox (kind 10050).
 * Design §5, relay lists: FIFO, 1,000 entries, 6 h positive, 15 min
 * negative. Only NIP-65 caches empty answers. Inbox discovery caches
 * positive answers only so a manual retry can see a newly published list.
 */
import { BoundedMap } from '@nostr-wot/relay/hub';
import {
  RELAY_LIST_CACHE_MAX,
  RELAY_LIST_TTL_MS,
  RELAY_LIST_NEGATIVE_TTL_MS,
} from '@/constants/nostr-bridge/dm';

export class RelayListCache {
  private readonly map: BoundedMap<string, readonly string[]>;

  constructor(opts: { now?: () => number } = {}) {
    this.map = new BoundedMap<string, readonly string[]>({
      maxEntries: RELAY_LIST_CACHE_MAX,
      policy: 'fifo',
      ttlMs: RELAY_LIST_TTL_MS,
      now: opts.now,
    });
  }

  get size(): number {
    return this.map.size;
  }

  /** The cached list, or undefined when unknown or expired. An empty list is a cached "none". */
  get(pubkey: string): readonly string[] | undefined {
    return this.map.peek(pubkey);
  }

  set(pubkey: string, relays: readonly string[]): void {
    this.map.set(pubkey, relays, { ttlMs: relays.length > 0 ? RELAY_LIST_TTL_MS : RELAY_LIST_NEGATIVE_TTL_MS });
  }

  clear(): void {
    this.map.clear();
  }
}
