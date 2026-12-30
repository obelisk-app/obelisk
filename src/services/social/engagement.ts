/**
 * Engagement counts (replies / reposts / reactions / zaps) for feed notes.
 *
 * Only the action rows subscribe. The same post in a feed, profile and
 * thread shares one request and one heart within this account and relay set.
 */

import { createKeyedObservable, parseZapMsats, type Engagement } from '@nostr-wot/data';
import { KIND_COMMENT, KIND_GENERIC_REPOST, KIND_REACTION, KIND_REPOST, KIND_TEXT_NOTE, KIND_ZAP_RECEIPT } from '@/constants/nostr/nip-kinds';
import { replyExpiry, threadTarget } from '@/utils/social/thread-replies';
import { registerRuntimeCache } from '@/services/local-data/runtime-caches';
import type { NoteScope } from './note-preview';
import { querySocial } from './pool';
import { reactionTargetId } from './publish';

export type NoteCounts = Engagement & {
  replyCount: number;
  like?: 'pending' | 'sent';
  /** Undefined until we have a relay batch. Local taps alone cannot fill it. */
  includesLike?: boolean;
};

const ZERO_COUNTS: NoteCounts = {
  reactionCount: 0,
  repostCount: 0,
  zapTotalSats: 0,
  replyCount: 0,
};

const counts = createKeyedObservable<string, NoteCounts>({
  equal: (a, b) => a.like === b.like && a.includesLike === b.includesLike && a.reactionCount === b.reactionCount
    && a.repostCount === b.repostCount
    && a.zapTotalSats === b.zapTotalSats
    && a.replyCount === b.replyCount,
});

const inFlight = new Set<string>();
let generation = 0;

export function getCounts(noteId: string, scope: string): NoteCounts {
  return counts.get(`${scope}:${noteId}`).value ?? ZERO_COUNTS;
}

export function subscribeCounts(noteId: string, scope: string, notify: () => void): () => void {
  return counts.subscribe(`${scope}:${noteId}`, notify);
}

/** Keep the reader's heart separate from the batch used for ranking. It adds
 * one to the displayed total, including when a pre-tap read finishes late. */
export async function likeNote(noteId: string, scope: string, publish: () => Promise<unknown>): Promise<void> {
  const previous = getCounts(noteId, scope);
  if (previous.like || previous.includesLike) return;
  const key = `${scope}:${noteId}`;
  const token = generation;
  counts.set(key, { ...previous, like: 'pending' });
  try {
    await publish();
    if (token !== generation) return;
    counts.set(key, { ...getCounts(noteId, scope), like: 'sent' });
  } catch (error) {
    if (token !== generation) return;
    counts.set(key, { ...getCounts(noteId, scope), like: undefined });
    throw error;
  }
}

export function recordRepost(noteId: string, scope: string): void {
  const current = getCounts(noteId, scope);
  counts.set(`${scope}:${noteId}`, { ...current, repostCount: current.repostCount + 1 });
}

/** Read the same four filters together. The SDK's aggregate alone can't tell
 * whether a late batch already includes the reader's own reaction. The pool
 * deduplicates signed event IDs across the selected relays. */
async function readCounts(noteIds: string[], scope: NoteScope) {
  const tally = new Map<string, NoteCounts>(noteIds.map(id => [id, { ...ZERO_COUNTS, includesLike: false }]));
  const filters = [[KIND_REACTION], [KIND_REPOST, KIND_GENERIC_REPOST], [KIND_ZAP_RECEIPT], [KIND_TEXT_NOTE, KIND_COMMENT]]
    .map(kinds => ({ kinds, '#e': noteIds }));
  const events = await querySocial(filters, { relays: scope.relays });
  const now = Math.floor(Date.now() / 1000);
  for (const event of events) {
    if (event.tags.some(tag => tag[0] === 'h')) continue;
    if (event.kind === KIND_TEXT_NOTE || event.kind === KIND_COMMENT) {
      const id = threadTarget(event);
      const row = id && tally.get(id);
      if (row && replyExpiry(event) > now) row.replyCount++;
      continue;
    }
    const target = event.kind === KIND_REACTION ? reactionTargetId(event) : event.tags.find(t => t[0] === 'e')?.[1];
    const row = target && tally.get(target);
    if (!row) continue;
    if (event.kind === KIND_REACTION && event.content !== '-') {
      if (event.pubkey === scope.account && (event.content === '+' || event.content === '')) {
        if (row.includesLike) continue;
        row.includesLike = true;
      }
      row.reactionCount++;
    } else if (event.kind === KIND_REPOST || event.kind === KIND_GENERIC_REPOST) row.repostCount++;
    else if (event.kind === KIND_ZAP_RECEIPT) {
      row.zapTotalSats += Math.floor(parseZapMsats(event) / 1000);
    }
  }
  return tally;
}

/**
 * Fetch counts for any of `noteIds` not already loaded or in flight.
 * Safe to call on every render of a feed page.
 */
export async function ensureCounts(noteIds: readonly string[], scope: NoteScope): Promise<void> {
  const token = generation;
  const key = (id: string) => `${scope.key}:${id}`;
  const wanted = [...new Set(noteIds)].filter((id) => {
    if (inFlight.has(key(id))) return false;
    return counts.get(key(id)).value?.includesLike === undefined;
  });
  if (wanted.length === 0) return;
  wanted.forEach((id) => inFlight.add(key(id)));
  try {
    const engagement = await readCounts(wanted, scope);
    if (token !== generation) return;
    for (const id of wanted) {
      const base = engagement.get(id)!;
      const current = getCounts(id, scope.key);
      counts.set(key(id), {
        ...base,
        like: current.like,
        repostCount: Math.max(current.repostCount, base.repostCount),
      });
    }
  } catch {
    // Counts are decoration: a relay that won't answer should leave the
    // feed readable, not blank it. Clear the in-flight marks so a later
    // page or a refresh can retry.
  } finally {
    if (token === generation) wanted.forEach((id) => inFlight.delete(key(id)));
  }
}

export function _resetEngagement(): void {
  generation++;
  inFlight.clear();
  counts.clear();
}

registerRuntimeCache({
  id: 'social-engagement', category: 'channels', scope: 'account', sensitive: true,
  invalidate: _resetEngagement,
});
