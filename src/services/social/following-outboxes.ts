import { verifyEvent, type Event as NostrEvent, type Filter } from 'nostr-tools';
import { KIND_RELAY_LIST } from '@/constants/nostr/nip-kinds';
import { registerRuntimeCache } from '@/services/local-data/runtime-caches';
import { chunkItems } from '@/utils/common/arrays';
import { normalizePublicRelayUrl } from '@/utils/relay-url/public-relay';
import { querySocial } from './pool';
import type { FeedRead } from './feed-query';

// The normal page already asks every selected relay. Extra work only helps
// when a relay specifically rejects a broad filter. Never expand the set of
// destinations, query an inbox, or retry quota and authentication refusals.
type Hint = { expires: number; writes: string[] };
const authorsLimit = 2000;
let scope = '';
let hints = new Map<string, Hint>();
registerRuntimeCache({
  id: 'following-outboxes', category: 'profiles', scope: 'account', sensitive: true,
  inspect: () => ({ entries: hints.size }),
  invalidate: () => { scope = ''; hints = new Map(); },
});

function writeTargets(event: NostrEvent, approved: Set<string>) {
  const writes = new Set<string>();
  for (const [type, url, mode] of event.tags) {
    if (type !== 'r' || (mode && mode !== 'write')) continue;
    const key = normalizePublicRelayUrl(url);
    if (key && approved.has(key)) writes.add(key);
  }
  return [...writes];
}

async function discover(keys: string[], sources: string[], approved: Set<string>, signal: AbortSignal, cache: Map<string, Hint>) {
  const rows = await querySocial([{ kinds: [KIND_RELAY_LIST], authors: keys, limit: keys.length }], {
    relays: sources, read: { signal }, timeoutMs: 1800,
  }).catch(() => null);
  signal.throwIfAborted();
  if (cache !== hints || !rows) return;
  const latest = new Map<string, NostrEvent>();
  const wanted = new Set(keys);
  for (const event of rows) {
    if (event.kind !== KIND_RELAY_LIST || !wanted.has(event.pubkey) || event.tags.some(tag => tag[0] === 'h')
      || !event.sig || !verifyEvent(event)) continue;
    const old = latest.get(event.pubkey);
    if (!old || event.created_at > old.created_at || (event.created_at === old.created_at && event.id < old.id)) {
      latest.set(event.pubkey, event);
    }
  }
  for (const pubkey of keys) {
    const event = latest.get(pubkey);
    cache.delete(pubkey);
    cache.set(pubkey, { expires: Date.now() + (event ? 900_000 : 60_000), writes: event ? writeTargets(event, approved) : [] });
    if (cache.size > authorsLimit) cache.delete(cache.keys().next().value!);
  }
}

export async function queryFollowing(filters: Filter[], relays: readonly string[], read: FeedRead): Promise<NostrEvent[]> {
  const { signal, account } = read;
  let missing: readonly string[] = [];
  let rejected: readonly string[] = [];
  const first = await querySocial(filters, { relays, read: { ...read, onPartial: (unavailable, narrow) => {
    missing = unavailable;
    rejected = narrow;
    read.onPartial?.(unavailable, narrow);
  } } });
  signal.throwIfAborted();
  if (!account || !rejected.length) return first;
  if (first.length) read.onBatch?.(first);
  const sources = relays.filter(url => !missing.includes(url)).slice(0, 2);
  if (!sources.length) return first;
  const key = JSON.stringify([account, relays]);
  if (key !== scope) { scope = key; hints = new Map(); }
  const cache = hints;
  const authors = [...new Set(filters.flatMap(filter => filter.authors ?? []))].slice(0, authorsLimit);
  const needed = authors.filter(pk => (cache.get(pk)?.expires ?? 0) <= Date.now());
  const approved = new Set(relays);
  await Promise.all(chunkItems(needed, 250).map(keys => discover(keys, sources, approved, signal, cache)));
  signal.throwIfAborted();
  if (cache !== hints) return first;
  const groups = relays.filter(url => rejected.includes(url)).slice(0, 4).flatMap(url => {
    const keys = authors.filter(pk => {
      const hint = cache.get(pk);
      return hint && hint.expires > Date.now() && hint.writes.includes(url);
    }).slice(0, 100);
    return chunkItems(keys, 50).filter(chunk => chunk.length < authors.length).map(chunk => ({ url, chunk }));
  });
  const extra = await Promise.all(groups.map(({ url, chunk }) => querySocial([{ ...filters[0], authors: chunk }], {
    relays: [url], read: { signal, onBatch: read.onBatch }, timeoutMs: 1800,
  }).catch(() => [])));
  signal.throwIfAborted();
  return first.concat(...extra);
}
