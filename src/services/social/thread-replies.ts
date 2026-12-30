import type { Event as NostrEvent, Filter } from 'nostr-tools';
import { verifyEvent } from 'nostr-tools/pure';
import { matchFilter } from 'nostr-tools/filter';
import { KIND_COMMENT, KIND_TEXT_NOTE } from '@/constants/nostr/nip-kinds';
import { isPublicReference } from '@/schemas/social/feed-cache';
import { replyExpiry, threadAddress, threadParent } from '@/utils/social/thread-replies';
import { querySocial } from './pool';

export type ReplyPage = { relay: string; filter: Filter; round: number };
const limit = 120;

/** Keep the cursors independent, including on a single relay. A direct
 * article comment may carry a but no e; a child can carry A and an e parent. */
export function firstReplyPages(root: NostrEvent, relays: readonly string[]): ReplyPage[] {
  if (!isPublicReference(root) || !/^[a-f0-9]{64}$/.test(root.id)) return [];
  const address = threadAddress(root);
  const filters: Filter[] = [{ kinds: [KIND_TEXT_NOTE, KIND_COMMENT], '#e': [root.id], limit }];
  if (address) filters.push({ kinds: [KIND_COMMENT], '#a': [address], limit }, { kinds: [KIND_COMMENT], '#A': [address], limit });
  else filters.push({ kinds: [KIND_COMMENT], '#E': [root.id], limit });
  return [...new Set(relays)].flatMap(relay => filters.map(filter => ({ relay, filter, round: 0 })));
}

function verifiedReply(event: NostrEvent, filter: Filter) {
  try {
    return isPublicReference(event) && event.created_at >= 0 && event.created_at <= 253402300799
      && (!filter['#E'] || event.tags.filter(([name]) => name === 'E').length === 1)
      && matchFilter(filter, event) && !!event.sig && verifyEvent(event);
  } catch { return false; }
}

/** Use the shared, abortable feed transport. Preserve valid results from a
 * partial response, but never advance a cursor past an unfinished page. */
export async function readReplyPages(root: NostrEvent, pages: ReplyPage[], signal: AbortSignal,
  receive: (notes: NostrEvent[]) => void) {
  const next: ReplyPage[] = [];
  const failed: ReplyPage[] = [];
  let limited = false;
  await Promise.all(pages.map(async page => {
    const { filter, relay, round } = page;
    let partial = false;
    const read = { signal, onPartial: () => { partial = true; } };
    let batch: NostrEvent[];
    try {
      batch = await querySocial([filter], { relays: [relay], read });
    } catch {
      if (!signal.aborted) failed.push(page);
      return;
    }
    if (signal.aborted) return;
    const matched = batch.filter(note => verifiedReply(note, filter)).slice(0, limit);
    const now = Math.floor(Date.now() / 1000);
    const replies = matched.filter(note => threadParent(root, note) && replyExpiry(note) > now);
    if (replies.length) receive(replies);
    if (partial) failed.push(page);
    else if (matched.length === limit) {
      const until = Math.min(...matched.map(note => note.created_at));
      if (round >= 8 || until === filter.until) limited = true;
      else next.push({ relay, filter: { ...filter, until }, round: round + 1 });
    }
  }));
  return { next, failed, limited };
}
