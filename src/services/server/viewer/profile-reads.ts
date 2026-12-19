import 'server-only';
import { SimplePool, matchFilter, type Event as NostrEvent, type Filter } from 'nostr-tools';
import { KIND_CONTACT_LIST, KIND_TEXT_NOTE } from '@/constants/nostr/nip-kinds';

// Only these public endpoints may share server connections. No relay hints,
// cookies, identities or signer state. Bound both sockets and cached data.
const endpoints = ['wss://relay.primal.net', 'wss://relay.damus.io', 'wss://nos.lol'];
const directory = [...endpoints, 'wss://purplepag.es'];
const cache = new Map<string, { expires: number; result: Promise<NostrEvent[]> }>();
let pool: SimplePool | undefined;
let idle: ReturnType<typeof setTimeout> | undefined;

/** Keep partial results at the deadline instead of racing a whole page
 * against []. Metadata, posts and sidebar lookups reuse warm connections. */
export function profileEvents(filter: Filter): Promise<NostrEvent[]> {
  const key = JSON.stringify(filter);
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.result;
  const shared = pool ??= new SimplePool();
  shared.maxWaitForConnection = 1800;
  clearTimeout(idle);
  idle = setTimeout(() => { shared.destroy(); pool = undefined; }, 30_000);
  idle.unref?.();
  const result = new Promise<NostrEvent[]>(resolve => {
    const events: NostrEvent[] = [];
    let deadline: ReturnType<typeof setTimeout> | undefined;
    let settle: ReturnType<typeof setTimeout> | undefined;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(deadline);
      clearTimeout(settle);
      // The pool can finish synchronously before returning its handle.
      queueMicrotask(() => subscription.close());
      resolve(events);
    };
    const posts = filter.kinds?.includes(KIND_TEXT_NOTE);
    const followers = filter.kinds?.includes(KIND_CONTACT_LIST) && !!filter['#p'];
    const missing = new Set(filter.authors);
    const subscription = shared.subscribe(posts || followers ? endpoints : directory, filter, {
      maxWait: 2200, oneose: finish, onclose: finish,
      onevent(event) {
        if (done || events.length >= 64 || !matchFilter(filter, event)) return;
        events.push(event);
        // A single fast profile must not cut a batch short for everyone else.
        missing.delete(event.pubkey);
        if (followers || missing.size) return;
        // Give competing replaceable events and a burst of posts time to
        // arrive. A silent relay should never hold an already useful page.
        settle ??= setTimeout(finish, 250);
      },
    });
    if (!done) deadline = setTimeout(finish, 2200);
  }).catch(() => [] as NostrEvent[]);
  if (cache.size >= 96) cache.delete(cache.keys().next().value!);
  cache.set(key, { expires: Date.now() + 45_000, result });
  void result.then(events => {
    if (cache.get(key)?.result !== result) return;
    // Inverse contact reads can contain very large tag sets. Only share
    // the in-flight read; never serialize or retain those lists in cache.
    if (filter['#p'] || !events.length || JSON.stringify(events).length > 160_000) cache.delete(key);
  });
  return result;
}

export async function profileContacts(pubkey: string): Promise<string[] | null> {
  const events = await profileEvents({ kinds: [KIND_CONTACT_LIST], authors: [pubkey], limit: 1 });
  const [latest] = [...events].sort((a, b) => b.created_at - a.created_at || a.id.localeCompare(b.id));
  if (!latest) return null;
  const keys = latest.tags.filter(([tag, pk]) => tag === 'p' && /^[0-9a-f]{64}$/i.test(pk ?? ''));
  return [...new Set(keys.map(([, pk]) => pk.toLowerCase()))];
}

/** COUNT is relay-local. The largest observed index is an estimate, never
 * a sum of overlapping graphs. Dispose sockets with unanswered COUNTs. */
async function followerEstimate(pubkey: string) {
  const counts: number[] = [];
  const reader = new SimplePool();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const requests = endpoints.slice(0, 2).map(async url => {
      const relay = await reader.ensureRelay(url, { connectionTimeout: 1800 });
      const value = await relay.count([{ kinds: [KIND_CONTACT_LIST], '#p': [pubkey] }], {});
      if (Number.isSafeInteger(value) && value >= 0) counts.push(value);
    });
    await Promise.race([Promise.allSettled(requests), new Promise<void>(resolve => { timer = setTimeout(resolve, 2800); })]);
    return counts.length ? Math.max(...counts) : null;
  } finally {
    clearTimeout(timer);
    reader.destroy();
  }
}

type Counts = { following: number | null; followers: number | null };
const pending = new Map<string, Promise<Counts>>();
const recent = new Map<string, { expires: number; counts: Counts }>();

export async function profileCounts(pubkey: string): Promise<Counts> {
  const hit = recent.get(pubkey);
  if (hit && hit.expires > Date.now()) return hit.counts;
  const active = pending.get(pubkey);
  if (active) return active;
  if (pending.size >= 12) return { following: null, followers: null };
  const request = Promise.all([profileContacts(pubkey), followerEstimate(pubkey)])
    .then(([contacts, followers]) => {
      const counts = { following: contacts?.length ?? null, followers };
      if (recent.size >= 512) recent.delete(recent.keys().next().value!);
      recent.set(pubkey, { counts, expires: Date.now() + (followers === null || !contacts ? 10_000 : 120_000) });
      return counts;
    }).finally(() => pending.delete(pubkey));
  pending.set(pubkey, request);
  return request;
}
