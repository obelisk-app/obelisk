/** Shared by quotes, parents, reposts and the thread they open. Keep the
 * complete event: opening a card must not depend on a second relay response. */
import type { Event as NostrEvent, Filter } from 'nostr-tools';
import { getEventHash, verifyEvent } from 'nostr-tools/pure';
import { registerRuntimeCache } from '@/services/local-data/runtime-caches';
import { FEED_CACHE_LIMIT, NOTE_PREVIEW_CACHE_LIMIT } from '@/constants/social/cache';
import { FEED_KINDS } from '@/constants/social/kinds';
import { KIND_FILE_METADATA, KIND_LONG_FORM } from '@/constants/nostr/nip-kinds';
import { isPublicReference } from '@/schemas/social/feed-cache';
import { isRepost, repostTarget, embeddedRepostEvent } from './repost';
import { renderModeFor } from './kinds';
import { parseImeta } from './imeta';
import { socialRelayKey } from '@/utils/social/relays';
import { replyExpiry } from '@/utils/social/thread-replies';
import { readFeedCache, writeFeedCache, type FeedCacheId } from './cache';
import { querySocial } from './pool';

export type NoteScope = { key: string; account: string | null; session: number; relays: readonly string[]; page: FeedCacheId | null };
export function noteScope(account: string | null, relays: readonly string[], session: number): NoteScope {
  return { key: JSON.stringify([account, session, socialRelayKey(relays)]), account, session, relays,
    page: account ? `feed:references:v1:${account}` : null };
}

type Lookup = { id: string; scope: NoteScope; promise: Promise<NostrEvent | null>; finish: (note: NostrEvent | null) => void };
const cache = new Map<string, { note: NostrEvent | null; expires: number }>();
const inflight = new Map<string, Lookup>();
const listeners = new Map<string, Set<() => void>>();
const queued = new Map<string, Lookup[]>();
const controllers = new Map<AbortController, Lookup[]>();
const retries = new Set<ReturnType<typeof setTimeout>>();
const ready: { jobs: Lookup[]; round: number }[] = [];
const keyOf = (scope: NoteScope, id: string) => `${scope.key}:${id}`;
const online = () => typeof navigator === 'undefined' || navigator.onLine !== false;
const current = (job: Lookup) => inflight.get(keyOf(job.scope, job.id)) === job;
const sizes = [40, 10, 4];
let disk: { key: string; events: Map<string, NostrEvent> } | undefined;
const opened = new Map<string, NostrEvent>();

const hex = /^[a-f0-9]{64}$/;
function coordinate(id: string) {
  const [kind, pubkey, ...parts] = id.split(':');
  const identifier = parts.join(':');
  if (kind !== String(KIND_LONG_FORM) || !hex.test(pubkey) || !parts.length || identifier.length > 256 || /\p{Cc}/u.test(identifier)) return null;
  return { pubkey, identifier };
}
export function validNoteTarget(id: string) { return hex.test(id) || !!coordinate(id); }
function addressOf(note: NostrEvent) {
  const d = note.kind === KIND_LONG_FORM ? note.tags.find(t => t[0] === 'd')?.[1] : undefined;
  return d === undefined ? null : `${KIND_LONG_FORM}:${note.pubkey}:${d}`;
}
function newest(notes: NostrEvent[]) {
  return notes.sort((a, b) => b.created_at - a.created_at || (a.id < b.id ? -1 : 1))[0];
}

export function __resetNotePreviewCache(): void {
  for (const timer of retries) clearTimeout(timer);
  retries.clear();
  for (const controller of controllers.keys()) controller.abort();
  for (const job of inflight.values()) job.finish(null);
  controllers.clear(); inflight.clear(); queued.clear(); cache.clear(); opened.clear(); disk = undefined; ready.length = 0;
  listeners.forEach(group => group.forEach(notify => notify()));
}

export function getCachedNotePreview(id: string, scope: NoteScope): NostrEvent | null | undefined {
  const key = keyOf(scope, id);
  const hit = cache.get(key);
  if (!hit || hit.expires <= Date.now()) return undefined;
  cache.delete(key); cache.set(key, hit);
  return hit.note;
}

function settle(id: string, scope: NoteScope, note: NostrEvent | null) {
  const key = keyOf(scope, id);
  if (note) opened.delete(key);
  const waiting = inflight.get(key);
  inflight.delete(key);
  waiting?.finish(note);
  if (cache.get(key)?.note && (!note || cache.get(key)?.note?.id === note.id)) return;
  cache.delete(key);
  cache.set(key, { note, expires: note ? Infinity : Date.now() + 30_000 });
  while (cache.size > NOTE_PREVIEW_CACHE_LIMIT) cache.delete(cache.keys().next().value!);
  listeners.get(key)?.forEach(notify => notify());
}

/** Feed pages omit signatures. A display copy may reopen its own thread only
 * if the content still hashes to its id. It never becomes a saved original. */
export function rememberVisibleNote(note: NostrEvent, scope: NoteScope, opening = false) {
  if (!isPublicOriginal(note)) return;
  try {
    if (getCachedNotePreview(note.id, scope)) return;
    if (note.sig && verifyEvent(note)) settle(note.id, scope, note);
    else if (opening && !note.sig && getEventHash(note) === note.id) {
      const key = keyOf(scope, note.id);
      opened.delete(key);
      opened.set(key, note);
      while (opened.size > 24) opened.delete(opened.keys().next().value!);
    }
  } catch { /* Ignore a damaged presentation snapshot. */ }
}

export function openedSnapshot(id: string, scope: NoteScope) {
  return opened.get(keyOf(scope, id)) ?? null;
}

export function isPublicOriginal(note: NostrEvent): boolean {
  if (!isPublicReference(note) || isRepost(note)) return false;
  if (note.content.trim()) return true;
  const mode = renderModeFor(note.kind);
  if (mode === 'picture' || mode === 'video') return parseImeta(note).size > 0;
  if (mode === 'file') return note.tags.some(t => t[0] === 'url' && /^https?:\/\//.test(t[1]));
  return (mode === 'note' || mode === 'comment') && note.tags.some(t => t[0] === 'q' && t[1] && validNoteTarget(t[1]));
}

/** A cached display copy omits the signature. Recover the exact revision and
 * return only the signed fields. A relay can attach unrelated fields and a
 * previously verified object may carry a memoized verification result. */
export async function verifiedActionTarget(note: NostrEvent, scope: NoteScope): Promise<NostrEvent | null> {
  try {
    if (!isPublicOriginal(note) || getEventHash(note) !== note.id || replyExpiry(note) <= Date.now() / 1000) return null;
    const signed = note.sig ? note : await loadNotePreview(note.id, scope);
    if (!signed || signed.id !== note.id || !signed.sig) return null;
    const { id, pubkey, created_at, kind, content, tags } = note;
    const original = { id, pubkey, created_at, kind, content, tags: tags.map(tag => [...tag]), sig: signed.sig };
    return verifyEvent(original) && replyExpiry(original) > Date.now() / 1000 ? original : null;
  } catch { return null; }
}

function verified(note: NostrEvent) {
  try {
    return isPublicReference(note) && !!note.sig && verifyEvent(note) && (isPublicOriginal(note) ||
      (isRepost(note) && (!!repostTarget(note) || !!embeddedRepostEvent(note))));
  } catch { return false; }
}

function saved(scope: NoteScope) {
  if (disk?.key !== scope.key) {
    const rows = scope.page ? readFeedCache(scope.relays, scope.page) : [];
    disk = { key: scope.key, events: new Map(rows.map(event => [event.id, event])) };
  }
  return disk.events;
}

function saveReferences(scope: NoteScope, fresh: NostrEvent[]) {
  if (!scope.page || !fresh.length) return;
  const updated = new Set(fresh.map(n => n.id));
  const page = [...fresh, ...[...saved(scope).values()].filter(n => !updated.has(n.id))].slice(0, FEED_CACHE_LIMIT);
  disk = { key: scope.key, events: new Map(page.map(n => [n.id, n])) };
  writeFeedCache(scope.relays, scope.page, page);
}

/** A visible signed post can fulfil another card's reference before that
 * request reaches the network. Save it just like a direct relay response. */
export function rememberReference(note: NostrEvent, scope: NoteScope) {
  rememberVisibleNote(note, scope);
  if (scope.page && note.sig && getCachedNotePreview(note.id, scope) === note && saved(scope).get(note.id) !== note) {
    saveReferences(scope, [note]);
  }
}

function ingest(batch: Lookup[], rows: NostrEvent[], address?: string) {
  const { scope } = batch[0];
  const ids = new Map(batch.map(job => [job.id, job]));
  const fresh: NostrEvent[] = [];
  for (const note of rows) {
    const job = ids.get(address ?? note.id);
    if (!job || !current(job) || !verified(note)) continue;
    settle(note.id, scope, note);
    if (address) settle(address, scope, note);
    if (scope.page && note.sig) fresh.push(note);
  }
  saveReferences(scope, fresh);
}

function enqueue(job: Lookup, round: number) {
  if (!current(job)) return;
  const key = `${job.scope.key}:${round}`;
  const group = queued.get(key);
  if (group) { group.push(job); return; }
  const jobs = [job];
  queued.set(key, jobs);
  queueMicrotask(() => {
    if (queued.get(key) !== jobs) return;
    queued.delete(key);
    const pending = jobs.filter(current);
    const ids = pending.filter(job => hex.test(job.id));
    for (let i = 0; i < ids.length; i += sizes[round]) ready.push({ jobs: ids.slice(i, i + sizes[round]), round });
    for (const job of pending) if (!hex.test(job.id)) ready.push({ jobs: [job], round });
    drain();
  });
}

function drain() {
  while (controllers.size < 6 && ready.length) {
    const { jobs, round } = ready.shift()!;
    const batch = jobs.filter(current);
    if (batch.length) void read(batch, round).finally(drain);
  }
}

async function read(batch: Lookup[], round: number) {
  const { relays } = batch[0].scope;
  const controller = new AbortController();
  controllers.set(controller, batch);
  const article = coordinate(batch[0].id);
  const filter: Filter = article
    ? { kinds: [KIND_LONG_FORM], authors: [article.pubkey], '#d': [article.identifier], limit: 1 }
    : { kinds: [...FEED_KINDS, KIND_FILE_METADATA], ids: batch.map(job => job.id), limit: batch.length };
  try {
    if (online() && relays.length) {
      const rows = await querySocial([filter], { relays, timeoutMs: 3600,
        read: { signal: controller.signal, onBatch: article ? undefined : rows => ingest(batch, rows) } });
      if (article) {
        const latest = newest(rows.filter(row => addressOf(row) === batch[0].id && verified(row)));
        if (latest) ingest(batch, [latest], batch[0].id);
      } else ingest(batch, rows);
    }
  } catch { /* An empty response and a failed request both merit another try. */ }
  finally { controllers.delete(controller); }
  const missing = batch.filter(current);
  if (!missing.length) return;
  if (round + 1 < sizes.length && online() && relays.length) {
    const timer = setTimeout(() => {
      retries.delete(timer);
      missing.forEach(job => enqueue(job, round + 1));
    }, round ? 1400 : 450);
    retries.add(timer);
  } else {
    for (const job of missing) settle(job.id, job.scope, null);
  }
}

/** Lookup only on the account's social relays. A hint in an untrusted post
 * cannot enable a relay, including when all of the configured ones miss. */
export function loadNotePreview(id: string, scope: NoteScope, retry = false): Promise<NostrEvent | null> {
  if (!validNoteTarget(id)) return Promise.resolve(null);
  const key = keyOf(scope, id);
  const existing = inflight.get(key);
  if (existing) return existing.promise;
  const hit = getCachedNotePreview(id, scope);
  if (hit || (hit === null && !retry)) return Promise.resolve(hit);
  const events = saved(scope);
  const stored = hex.test(id) ? events.get(id) : newest([...events.values()].filter(n => addressOf(n) === id && verified(n)));
  if (stored) {
    if (verified(stored)) {
      if (stored.id !== id) settle(stored.id, scope, stored);
      settle(id, scope, stored);
      return Promise.resolve(stored);
    }
    events.delete(id);
  }
  if (!online()) return Promise.resolve(null);
  let finish!: Lookup['finish'];
  const promise = new Promise<NostrEvent | null>(resolve => { finish = resolve; });
  const job = { id, scope, promise, finish };
  inflight.set(key, job);
  cache.delete(key);
  listeners.get(key)?.forEach(notify => notify());
  enqueue(job, 0);
  return promise;
}

export function watchNotePreview(id: string, scope: NoteScope, notify: () => void) {
  const key = keyOf(scope, id);
  const group = listeners.get(key) ?? new Set();
  group.add(notify); listeners.set(key, group);
  return () => {
    if (!group.delete(notify)) return;
    if (!group.size) listeners.delete(key);
    queueMicrotask(() => {
      if (listeners.has(key)) return;
      inflight.get(key)?.finish(null);
      inflight.delete(key);
      for (const [controller, batch] of controllers) if (!batch.some(current)) controller.abort();
    });
  };
}

registerRuntimeCache({
  id: 'social-note-previews', category: 'channels', scope: 'account', sensitive: true,
  inspect: () => ({ entries: cache.size + opened.size, pending: inflight.size }),
  invalidate: __resetNotePreviewCache,
});
