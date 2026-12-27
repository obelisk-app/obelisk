import type { RelayHub } from '@nostr-wot/relay/hub';
import type { Event as NostrEvent, Filter } from 'nostr-tools';
import { normalizeURL } from 'nostr-tools/utils';
import { matchFilters } from 'nostr-tools/filter';
import { FEED_MAX_NOTES } from '@/constants/social/feed';

export interface FeedRead {
  signal: AbortSignal;
  account?: string | null;
  onBatch?: (notes: NostrEvent[]) => void;
  onPartial?: (missing: readonly string[], rejectedFilters: readonly string[]) => void;
}

/** The hub verifies events. Flush small bursts while slower relays catch up.
 * A silent socket is not evidence of an empty feed. Keep the hub's synthetic
 * EOSE behind our deadline, and detach even on synchronous CLOSED or abort. */
export function queryFeedPage(hub: Pick<RelayHub, 'subscribe'>, filters: Filter[], relays: readonly string[],
  { signal, onBatch, onPartial }: FeedRead, timeoutMs = 6000): Promise<NostrEvent[]> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const pending = new Map(relays.map(url => [normalizeURL(url), url]));
    const missing = new Set<string>();
    const rejected = new Set<string>();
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
      else {
        if (events.size < FEED_MAX_NOTES) pending.forEach(url => missing.add(url));
        if (missing.size) onPartial?.([...missing], [...rejected]);
        resolve([...events.values()]);
      }
    };
    const deadline = setTimeout(finish, timeoutMs);
    signal.addEventListener('abort', finish, { once: true });
    const settled = (relay: string, refusal?: string) => {
      const id = normalizeURL(relay);
      const url = pending.get(id);
      if (done || !url) return;
      pending.delete(id);
      if (refusal === undefined) answered = true;
      else {
        missing.add(url);
        if (/^invalid:.*(?:too many (?:authors|filters)|(?:authors?|filters?|request) (?:list )?(?:too (?:wide|broad|large|long)|exceeds? (?:the )?(?:max|limit)))/i.test(refusal.slice(0, 256))) rejected.add(url);
      }
      if (!pending.size) finish();
    };
    try {
      handle = hub.subscribe({
        filters, relays, label: 'social-page', priority: 'active', watchdogMs: timeoutMs, maxAttempts: 1,
        // nostr-tools can emit a synthetic EOSE immediately before CLOSED.
        onEose: url => queueMicrotask(() => settled(url)),
        onRelayClosed: (url, reason) => settled(url, reason ?? ''),
        onClosed: (url, reason) => settled(url, reason ?? ''),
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
