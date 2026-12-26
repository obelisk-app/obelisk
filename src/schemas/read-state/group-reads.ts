import { MENTION_READ_LIMIT, READ_LIMIT, READ_SLOT, READ_TAG } from '@/constants/read-state/group-reads';
import { retainReadRows } from '@/utils/chat/channel/channel-reads';
import { KIND_NIP78_APP_DATA } from '@/constants/nostr/nip-kinds';
import { verifyEvent, type Event } from 'nostr-tools/pure';
import { joinReactionTimes, parseReactionTimes, type ReactionTimes } from './reaction-history';

/** Seconds, exclusive. Zero in seen is an exact legacy Android ID without a timestamp. */
export interface GroupReads {
  v: 2;
  relay: string;
  group: string;
  before: number;
  marked: number;
  seen: Record<string, number>;
  /** Optional retention hints: zero-based positions in lexicographically sorted seen IDs. */
  pings?: number[];
  /** Optional, independent from cursors: the latest use of each free reaction. */
  recent?: ReactionTimes;
}

export function validReadEvent(event: Event, owner: string, now: number): boolean {
  try {
    const [slot, topic] = event.tags;
    return event.pubkey === owner && event.kind === KIND_NIP78_APP_DATA && event.tags.length === 2
      && slot.length === 2 && slot[0] === 'd' && slot[1].startsWith(READ_SLOT)
      && /^[0-9a-f]{32}$/.test(slot[1].slice(READ_SLOT.length))
      && topic.length === 2 && topic[0] === 't' && topic[1] === READ_TAG
      && Number.isSafeInteger(event.created_at) && event.created_at > 0 && event.created_at <= now + 60
      && isReadCiphertext(event.content) && verifyEvent(event);
  } catch { return false; }
}

export function isReadCiphertext(value: string): boolean {
  return value.length >= 132 && value.length <= 45000 && /^A[g-v][A-Za-z0-9+/]+={0,2}$/.test(value);
}

export function parseGroupReads(text: string, relay: string, groups: ReadonlySet<string>, now: number): GroupReads | null {
  const value = parseRelayReads(text, relay, now);
  return value && groups.has(value.group) ? value : null;
}

/** A self-signed snapshot can precede its metadata. The caller must confirm
 * the channel on this relay before applying or publishing its state. */
export function parseRelayReads(text: string, relay: string, now: number): GroupReads | null {
  if (text.length > 30000) return null;
  try {
    const data = JSON.parse(text) as GroupReads;
    const time = (n: number) => Number.isSafeInteger(n) && n >= 0 && n <= now + 61;
    if (data.v !== 2 || data.relay !== relay || typeof data.group !== 'string' || !data.group || data.group.length > 512
      || !time(data.before) || !time(data.marked) || data.marked > data.before
      || !data.seen || typeof data.seen !== 'object' || Array.isArray(data.seen)) return null;
    const entries = Object.entries(data.seen);
    if (entries.length > READ_LIMIT || entries.some(([id, at]) => !/^[a-f0-9]{64}$/.test(id) || !time(at))) return null;
    const { pings } = data;
    if (pings !== undefined && (!Array.isArray(pings) || pings.length > MENTION_READ_LIMIT ||
      pings.some((i, n) => !Number.isInteger(i) || i < 0 || i >= entries.length || (n > 0 && i <= pings[n - 1])))) return null;
    const recent = parseReactionTimes(data.recent, now);
    return { v: 2, relay, group: data.group, before: data.before, marked: data.marked, seen: data.seen,
      ...(pings?.length && { pings }), ...(recent && { recent }) };
  } catch { return null; }
}

export function pingReadIds(value?: GroupReads): string[] {
  if (!value?.pings?.length) return [];
  const sorted = Object.keys(value.seen).sort();
  return value.pings.map(i => sorted[i]);
}

/** Deterministic top-K union, including ties within a Nostr second. */
export function joinReads(a: GroupReads | undefined, b: GroupReads, localPings: readonly string[] = []): GroupReads {
  if (a && (a.group !== b.group || a.relay !== b.relay)) throw new RangeError('Read scope');
  const seen = { ...a?.seen };
  for (const [id, time] of Object.entries(b.seen)) seen[id] = Math.max(seen[id] ?? 0, time);
  const kept = retainReadRows(seen, new Set([...pingReadIds(a), ...pingReadIds(b), ...localPings]));
  const priority = new Set(kept.pings);
  const pings = priority.size ? Object.keys(kept.seen).sort().flatMap((id, i) => priority.has(id) ? [i] : []) : [];
  const recent = joinReactionTimes(a?.recent, b.recent);
  return { v: 2, relay: b.relay, group: b.group,
    before: Math.max(a?.before ?? 0, b.before), marked: Math.max(a?.marked ?? 0, b.marked),
    seen: kept.seen, ...(pings.length && { pings }), ...(recent && { recent }) };
}
