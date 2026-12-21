/**
 * Feed engine: the three ways to read kind-1 traffic, plus the merge rules
 * every feed shares.
 *
 * Kept deliberately free of React so the ordering/dedupe/pagination logic is
 * unit-testable without a DOM. The hooks live in `useFeed.ts`.
 */

import { registerRuntimeCache } from '@/services/local-data/runtime-caches';
import { socialRelayKey } from '@/utils/social/relays';
import { normalizePublicRelayUrl } from '@/utils/relay-url/public-relay';
import { chunkItems } from '@/utils/common/arrays';
import { findReplyParentId, findRootEventId, relaysForAuthor } from '@nostr-wot/data';
import type { Event as NostrEvent, Filter } from 'nostr-tools';
import { kindsForFilter, type ContentFilter } from './kinds';
import { querySocial } from './pool';
import { followingRoutes } from './following-routes';
import type { FeedRead } from './feed-query';
import { FEED_PAGE_SIZE, FEED_MAX_NOTES, AUTHORS_PER_FILTER } from '@/constants/social/feed';

export type FeedKind = 'following' | 'global';
interface PageOptions {
  until?: number;
  limit?: number;
  relays?: readonly string[];
  filter?: ContentFilter;
  read?: FeedRead;
  onOutboxes?: (authors: readonly string[], relays: readonly string[]) => void;
}

/**
 * Does this event actually belong in the feed that asked for it?
 *
 * This exists because the shared request coalescer fans every event out to
 * every consumer sharing a relay set: it merges filters into one
 * subscription and then calls `onEvent` on all active handles, without
 * checking which handle's filter actually matched. So a feed subscribed to
 * `authors: [...my follows]` still receives the kind-1 notes fetched by the
 * reply-count query, which are by whoever happened to reply to anything.
 *
 * That is what put strangers in the Following feed. Relays over-deliver too
 * (a filter is a hint, not a contract), so the guard is worth having on its
 * own merits: never trust the transport to have applied your filter.
 */
export function noteMatchesSource(
  note: Pick<NostrEvent, 'pubkey' | 'kind'> & Partial<Pick<NostrEvent, 'tags'>>,
  source: { kind: 'following'; authors: readonly string[] } | { kind: 'global' } | { kind: 'profile'; pubkey: string },
  allowedAuthors?: ReadonlySet<string>,
  filter: ContentFilter = 'all',
): boolean {
  if (!kindsForFilter(filter).includes(note.kind) || note.tags?.some(tag => tag[0] === 'h')) return false;
  if (source.kind === 'profile') return note.pubkey === source.pubkey;
  if (source.kind === 'following') {
    const allowed = allowedAuthors ?? new Set(source.authors);
    return allowed.has(note.pubkey);
  }
  return true;
}

/**
 * `noteMatchesSource` over a whole page.
 *
 * The author half of this guard was applied at the loaders and the kind half
 * only on the live tail, so a page fetched from the coalescer could carry
 * kinds nobody asked for. A follower's NIP-51 interests list (kind 10015)
 * reached the feed that way and rendered as "this client can't display this
 * note yet", about an event that was never a note.
 */
export function filterForSource(
  notes: readonly NostrEvent[],
  source: { kind: 'following'; authors: readonly string[] } | { kind: 'global' } | { kind: 'profile'; pubkey: string },
  allowedAuthors?: ReadonlySet<string>,
  filter: ContentFilter = 'all',
): NostrEvent[] {
  return notes.filter((note) => noteMatchesSource(note, source, allowedAuthors, filter));
}

/**
 * Merge newly arrived notes into an existing list: dedupe by id, newest
 * first, capped. Pure: the same input always yields the same output, which
 * is what makes the feed safe to re-derive from cache + live events.
 */
export function mergeNotes(
  current: readonly NostrEvent[],
  incoming: readonly NostrEvent[],
  cap = FEED_MAX_NOTES,
): NostrEvent[] {
  if (incoming.length === 0) return current.slice(0, cap) as NostrEvent[];
  const byId = new Map<string, NostrEvent>();
  for (const note of current) byId.set(note.id, note);
  for (const note of incoming) {
    // First write wins on id collision: an id is content-addressed, so a
    // second copy from another relay is byte-identical anyway.
    if (!byId.has(note.id) || (!byId.get(note.id)?.sig && note.sig)) byId.set(note.id, note);
  }
  return [...byId.values()]
    .sort((a, b) => (b.created_at - a.created_at) || (a.id < b.id ? -1 : 1))
    .slice(0, cap);
}

/** Oldest `created_at` in a page: the `until` cursor for "load more". */
export function oldestCreatedAt(notes: readonly NostrEvent[]): number | null {
  if (notes.length === 0) return null;
  let oldest = notes[0].created_at;
  for (const note of notes) if (note.created_at < oldest) oldest = note.created_at;
  return oldest;
}

/**
 * `until` is inclusive on the relay side, so paging with the oldest
 * timestamp re-delivers the boundary note (and every note sharing that
 * second). Stepping back one second would risk skipping them instead; we
 * keep the overlap and let `mergeNotes` dedupe, which is the safe direction.
 */
export function nextCursor(notes: readonly NostrEvent[]): number | undefined {
  const oldest = oldestCreatedAt(notes);
  return oldest === null ? undefined : oldest;
}

function baseFilter(limit: number, until?: number, filter: ContentFilter = 'all'): Filter {
  // Narrow the REQ itself, not just the rendering: asking for 50 mixed
  // events and showing the three articles among them is how an "Articles"
  // view ends up looking empty.
  return { kinds: kindsForFilter(filter), limit, ...(until !== undefined ? { until } : {}) };
}

/** Global firehose. */
export async function loadGlobalFeed(
  opts: PageOptions = {},
): Promise<NostrEvent[]> {
  const events = await querySocial([baseFilter(opts.limit ?? FEED_PAGE_SIZE, opts.until, opts.filter)], {
    relays: opts.relays, read: opts.read,
  });
  // Global has no author to filter on, so the kind guard is the only thing
  // standing between the coalescer's other consumers and the reader's feed.
  return mergeNotes([], filterForSource(events, { kind: 'global' }, undefined, opts.filter), opts.limit);
}

/**
 * Notes from the people you follow.
 *
 * Resolve outboxes in batches within the approved set. A failed relay must
 * not discard another relay's results or turn a total outage into an empty page.
 */
export async function loadFollowingFeed(
  authors: readonly string[],
  opts: PageOptions = {},
): Promise<NostrEvent[]> {
  if (authors.length === 0) return [];
  const limit = opts.limit ?? FEED_PAGE_SIZE;
  const plan = opts.relays?.length && opts.read ? await followingRoutes(authors, opts.relays, opts.read.signal)
    : [{ authors: [...authors], relays: opts.relays }];
  opts.read?.signal.throwIfAborted();
  const replies = await Promise.allSettled(plan.map(async group => {
    if (group.relays?.length) opts.onOutboxes?.(group.authors, group.relays);
    const filters = chunkItems(group.authors, AUTHORS_PER_FILTER).map(chunk => ({ ...baseFilter(limit, opts.until, opts.filter), authors: chunk }));
    const allowed = new Set(group.authors);
    const matches = (events: NostrEvent[]) => filterForSource(events, { kind: 'following', authors: group.authors }, allowed, opts.filter);
    const onBatch = opts.read?.onBatch;
    const read = opts.read && onBatch ? { ...opts.read, onBatch: (events: NostrEvent[]) => onBatch(matches(events)) } : opts.read;
    const batch = matches(await querySocial(filters, { relays: group.relays, read }));
    opts.read?.signal.throwIfAborted();
    if (plan.length > 1 && batch.length) opts.read?.onBatch?.(batch);
    return batch;
  }));
  opts.read?.signal.throwIfAborted();
  if (replies.length && replies.every(reply => reply.status === 'rejected')) throw replies[0].reason;
  const events = replies.flatMap(reply => reply.status === 'fulfilled' ? reply.value : []);
  // Filter by author AND kind on the way in: see `noteMatchesSource`.
  const allowed = new Set(authors);
  return mergeNotes(
    [],
    filterForSource(events, { kind: 'following', authors }, allowed, opts.filter),
    opts.limit,
  );
}

/**
 * Where a specific author's notes actually live (outbox model).
 *
 * Cached per pubkey and fallback relay set for the account: a profile feed pages, and re-resolving
 * NIP-65 on every page would cost a round trip per scroll.
 */
const authorRelayCache = new Map<string, Promise<string[]>>();
const AUTHOR_RELAY_CACHE_LIMIT = 500;

export function authorOutboxRelays(
  pubkey: string,
  fallback: readonly string[],
): Promise<string[]> {
  const key = `${pubkey}|${socialRelayKey(fallback)}`;
  const cached = authorRelayCache.get(key);
  if (cached) return cached;
  // `relaysForAuthor` unions the author's kind-10002 *write* relays with the
  // defaults it's given, and falls back to them when there's no relay list.
  const promise = relaysForAuthor(pubkey, [...fallback]).then(urls => {
    // A published relay list can include the author's local development ports.
    const publicUrls = urls.map(normalizePublicRelayUrl).filter((url): url is string => !!url);
    return [...new Set([...publicUrls, ...fallback])];
  }).catch(() => [...fallback]);
  if (authorRelayCache.size >= AUTHOR_RELAY_CACHE_LIMIT) authorRelayCache.delete(authorRelayCache.keys().next().value!);
  authorRelayCache.set(key, promise);
  return promise;
}

/** Retire memoized routing when the account changes. */
export function _resetAuthorRelayCache(): void {
  authorRelayCache.clear();
}

registerRuntimeCache({
  id: 'social-author-relays', category: 'profiles', scope: 'account', sensitive: true,
  inspect: () => ({ entries: authorRelayCache.size }),
  invalidate: _resetAuthorRelayCache,
});

/**
 * One author's notes, read from where that author publishes.
 *
 * This used to call the SDK's `fetchNotesByAuthor` with our own relay list,
 * and that helper takes `options.relays ?? relaysForAuthor(pubkey)`, so
 * passing ours meant the outbox lookup never ran. A profile feed asked the
 * *reader's* four relays and then said "that's everything these relays
 * have", which for anyone who publishes elsewhere was true and useless.
 *
 * Start the reader's relays immediately. Discovery adds only missing write
 * relays. Neither leg can discard good results from the other.
 *
 * It also no longer goes through `fetchNotesByAuthor` at all, because that
 * helper is `kinds: [1]` only: a profile's articles, pictures and videos
 * were invisible, which is why the Media and Articles tabs looked empty for
 * people who post plenty of both.
 */
export async function loadProfileFeed(
  pubkey: string,
  opts: PageOptions = {},
): Promise<NostrEvent[]> {
  const limit = opts.limit ?? FEED_PAGE_SIZE;
  const fallback = opts.relays ?? [];
  const filters = [{ ...baseFilter(limit, opts.until, opts.filter), authors: [pubkey] }];
  const read = async (relays: readonly string[]) => {
    opts.read?.signal.throwIfAborted();
    if (!relays.length) return null;
    const events = await querySocial(filters, { relays, read: opts.read });
    // Fast EOSE may arrive before the transport's batch timer fires.
    if (events.length) opts.read?.onBatch?.(events);
    return events;
  };
  const parts = await Promise.allSettled([
    read(fallback),
    authorOutboxRelays(pubkey, fallback).then(urls => read(urls.filter(url => !fallback.includes(url)))),
  ]);
  opts.read?.signal.throwIfAborted();
  const events = parts.flatMap(part => part.status === 'fulfilled' && part.value ? part.value : []);
  const failure = parts.find(part => part.status === 'rejected');
  if (failure && !events.length) throw failure.reason;
  return mergeNotes([], filterForSource(events, { kind: 'profile', pubkey }, undefined, opts.filter), limit);
}

/**
 * True when a note is a genuine NIP-10 reply.
 *
 * Replaces `profile-feed.ts`'s `isReply`, which counted ANY `e` tag, so a
 * note that merely quoted or mentioned another event was filed under
 * "Replies". The SDK's helper honours the `root`/`reply` markers.
 */
export function isReplyNote(note: Pick<NostrEvent, 'tags'>): boolean {
  return findReplyParentId(note.tags) !== null;
}

export function rootIdOf(note: Pick<NostrEvent, 'tags'>): string | null {
  return findRootEventId(note.tags);
}

export function parentIdOf(note: Pick<NostrEvent, 'tags'>): string | null {
  return findReplyParentId(note.tags);
}

/**
 * The note this one answers, with whatever the tag already tells us about it.
 *
 * A NIP-10 `e` tag is `['e', id, relayHint, marker, author]`, and the last
 * two slots are the useful ones: the author lets "Replying to <name>" render
 * immediately, and the relay hint is often the only place the parent can
 * still be found; a reply travels further than the thing it replies to.
 *
 * Both are optional in the wild, so treat them as a head start rather than a
 * source of truth; a caller that needs certainty still has to fetch.
 */
export interface ReplyParent {
  id: string;
  /** Author pubkey from the tag's 5th slot, when the publisher included it. */
  author: string | null;
  /** Relay hint from the tag's 3rd slot, when the publisher included it. */
  relay: string | null;
}

export function replyParentOf(note: Pick<NostrEvent, 'tags'>): ReplyParent | null {
  const id = findReplyParentId(note.tags);
  if (!id) return null;
  const tag = note.tags.find((entry) => entry[0] === 'e' && entry[1] === id);
  const relay = tag?.[2]?.trim();
  const author = tag?.[4]?.trim();
  return {
    id,
    author: author && /^[0-9a-f]{64}$/i.test(author) ? author.toLowerCase() : null,
    relay: relay && relay.startsWith('wss://') ? relay : null,
  };
}

/** Hide notes from muted/blocked authors without refetching the feed. */
export function applyModeration(
  notes: readonly NostrEvent[],
  hidden: (pubkey: string) => boolean,
): NostrEvent[] {
  return notes.filter((note) => !hidden(note.pubkey));
}
