import type { RelayHub } from '@nostr-wot/relay/hub';
import type { Event as NostrEvent, Filter } from 'nostr-tools';
import { normalizeURL } from 'nostr-tools/utils';
import { matchFilters } from 'nostr-tools/filter';
import { FEED_MAX_NOTES } from '@/constants/social/feed';

export interface FeedRead {
  signal: AbortSignal;
  onBatch?: (notes: NostrEvent[]) => void;
}

/** The hub verifies events. Flush small bursts while slower relays catch up.
 * A silent socket is not evidence of an empty feed. Keep the hub's synthetic
 * EOSE behind our deadline, and detach even on synchronous CLOSED or abort. */
export function queryFeedPage(hub: Pick<RelayHub, 'subscribe'>, filters: Filter[], relays: readonly string[],
  { signal, onBatch }: FeedRead, timeoutMs = 6000): Promise<NostrEvent[]> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const waiting = new Set(relays.map(normalizeURL));
    const events = new Map<string, NostrEvent>();
    let batch: NostrEvent[] = [];
    let flushTimer: ReturnType<typeof setTimeout> | undefined;
    let handle: { release(): void } | undefined;
    let answered = false;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(deadline);
      clearTimeout(flushTimer);
      signal.removeEventListener('abort', finish);
      handle?.release();
      if (signal.aborted) reject(signal.reason);
      else if (!answered && !events.size) reject(new Error('No feed relay answered'));
      else resolve([...events.values()]);
    };
    const deadline = setTimeout(finish, timeoutMs);
    signal.addEventListener('abort', finish, { once: true });
    const settled = (relay: string) => {
      waiting.delete(normalizeURL(relay));
      if (!waiting.size) finish();
    };
    try {
      handle = hub.subscribe({
        filters, relays, label: 'social-page', priority: 'active', watchdogMs: timeoutMs, maxAttempts: 1,
        onEose: (url) => { answered = true; settled(url); },
        onClosed: settled,
        onEvent: (note) => {
          if (done || events.has(note.id) || !matchFilters(filters, note)) return;
          events.set(note.id, note);
          if (events.size >= FEED_MAX_NOTES) { finish(); return; }
          if (!onBatch) return;
          batch.push(note);
          flushTimer ??= setTimeout(() => {
            flushTimer = undefined;
            onBatch(batch);
            batch = [];
          }, 60);
        },
      });
      if (done) handle.release();
    } catch { finish(); }
  });
}
