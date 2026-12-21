import type { Event as NostrEvent } from 'nostr-tools';
import { normalizePublicRelayUrl } from '@/utils/relay-url/public-relay';

import { ACTIVITY_KINDS } from '@/constants/social/activity';
import { KIND_RELAY_LIST, KIND_REACTION, KIND_EVENT_DELETION, KIND_ZAP_REQUEST, KIND_ZAP_RECEIPT, KIND_GENERIC_REPOST, KIND_REPOST, KIND_COMMENT } from '@/constants/nostr/nip-kinds';
import { validateEvent, verifyEvent } from 'nostr-tools/pure';
import { validateZapReceipt } from '@nostr-wot/wallet';
export type SocialActivity = {
  event: NostrEvent;
  target: string;
  reason: 'mention' | 'reply' | 'quote' | 'repost' | 'reaction' | 'comment';
};

/** Input is already moderated, deduplicated and newest first. Keep distinct
 * messages individually navigable, even if they refer to the same post. */
export function groupActivity(items: SocialActivity[], seen: readonly string[] = []) {
  const groups = new Map<string, SocialActivity[]>();
  for (const item of items) {
    const key = item.reason === 'reaction' ? JSON.stringify(['reaction', item.target, item.event.content])
      : item.reason === 'repost' ? `repost:${item.target}` : item.event.id;
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  const read = new Set(seen);
  return [...groups.values()].map(group => {
    const ids = group.map(item => item.event.id);
    return { ...group[0], ids, read: ids.every(id => read.has(id)), people: new Set(group.map(item => item.event.pubkey)).size };
  });
}

/** Only narrow the user's selected destinations. Never open arbitrary tag URLs. */
export function publicRoutes(owner: string, approved: readonly string[], lists: NostrEvent[], direction: 'read' | 'write'): string[] {
  const latest = lists.filter(e => e.kind === KIND_RELAY_LIST && e.pubkey === owner && !e.tags.some(t => t[0] === 'h'))
    .sort((a, b) => b.created_at - a.created_at || a.id.localeCompare(b.id))[0];
  const advertised = new Set(latest?.tags.filter(([t,, mode]) => t === 'r' && (!mode || mode === direction))
    .map(([, url]) => normalizePublicRelayUrl(url)).filter(Boolean));
  const matching = approved.filter(url => advertised.has(normalizePublicRelayUrl(url)));
  return matching.length ? matching : [...approved];
}

export type Interaction = { type: 'likes' | 'emoji' | 'zaps'; target: string; reaction: string; at: number };

// A public receipt can identify an interaction. It cannot prove settlement.
// The shared hub checks the outer event; only the nested signed request proves authorship.
function matchesRequest(receipt: NostrEvent, owner: string, target: string): boolean {
  const single = (event: NostrEvent, tag: string) => {
    const tags = event.tags.filter(t => t[0] === tag);
    return tags.length === 1 ? tags[0][1] : undefined;
  };
  const recipient = single(receipt, 'p');
  if (!recipient || !/^[a-f0-9]{64}$/.test(recipient) || single(receipt, 'P') !== owner || single(receipt, 'e') !== target
    || !/^lnbc/i.test(single(receipt, 'bolt11') ?? '')) return false;
  try {
    const request: NostrEvent = JSON.parse(single(receipt, 'description') ?? '');
    if (!validateEvent(request) || request.kind !== KIND_ZAP_REQUEST || request.pubkey !== owner
      || single(request, 'e') !== target || single(request, 'p') !== recipient
      || !/^[1-9]\d{0,17}$/.test(single(request, 'amount') ?? '')
      || [...request.tags, ...receipt.tags].some(([tag]) => tag === 'h' || tag === 'anon')) return false;
    return verifyEvent(request) && validateZapReceipt(receipt, recipient)?.senderPubkey === owner;
  } catch { return false; }
}

export function interactionsFor(owner: string, events: NostrEvent[]): Interaction[] {
  const removed = new Set(events.filter(e => e.kind === KIND_EVENT_DELETION && e.pubkey === owner && !e.tags.some(t => t[0] === 'h'))
    .flatMap(e => e.tags.filter(t => t[0] === 'e').map(t => t[1])));
  const result = new Map<string, Interaction>();
  for (const e of [...events].sort((a,b) => b.created_at - a.created_at)) {
    if (e.tags.some(t => t[0] === 'h')) continue;
    const target = e.tags.filter(t => t[0] === 'e').at(-1)?.[1];
    if (!target || !/^[a-f0-9]{64}$/.test(target)) continue;
    if (e.kind === KIND_REACTION && e.pubkey === owner && !removed.has(e.id)) {
      const type = !e.content || e.content === '+' ? 'likes' : 'emoji';
      const key = `${type}:${target}:${type === 'emoji' ? e.content.slice(0, 40) : ''}`;
      if (!result.has(key)) result.set(key, { type, target, reaction: type === 'emoji' ? e.content.slice(0, 40) : '', at: e.created_at });
    } else if (e.kind === KIND_ZAP_RECEIPT && !result.has(`zap:${target}`) && matchesRequest(e, owner, target)) {
      result.set(`zap:${target}`, { type: 'zaps', target, reaction: '', at: e.created_at });
    }
  }
  return [...result.values()];
}

/** The shared relay hub verifies signatures. Recheck the filter after query coalescing. */
export function activityFor(owner: string, events: NostrEvent[], hidden: Set<string>): SocialActivity[] {
  const byId = new Map<string, SocialActivity>();
  for (const event of events) {
    const { kind, tags, pubkey, id } = event;
    if (!ACTIVITY_KINDS.includes(kind) || pubkey === owner || hidden.has(pubkey) || byId.has(id)
      || tags.some(([t]) => t === 'h') || !tags.some(([t, value]) => t === 'p' && value === owner)) continue;
    const ref = tags.filter(([t]) => t === 'e').at(-1)?.[1];
    const repost = kind === KIND_REPOST || kind === KIND_GENERIC_REPOST;
    const target = repost || kind === KIND_REACTION ? ref : id;
    if (!target || !/^[0-9a-f]{64}$/.test(target)) continue;
    const reason = kind === KIND_REACTION ? 'reaction' : repost ? 'repost'
      : kind === KIND_COMMENT ? 'comment' : tags.some(([t]) => t === 'q') ? 'quote'
        : tags.some(([t,,, mark]) => t === 'e' && (!mark || mark === 'root' || mark === 'reply')) ? 'reply' : 'mention';
    byId.set(id, { event, reason, target });
  }
  return [...byId.values()].sort((a,b) => b.event.created_at - a.event.created_at || a.event.id.localeCompare(b.event.id)).slice(0, 100);
}
