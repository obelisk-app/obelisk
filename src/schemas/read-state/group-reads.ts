import { READ_LIMIT, READ_SLOT, READ_TAG } from '@/constants/read-state/group-reads';
import { KIND_NIP78_APP_DATA } from '@/constants/nostr/nip-kinds';
import { verifyEvent, type Event } from 'nostr-tools/pure';

/** Seconds, exclusive. Zero in seen is an exact legacy Android ID without a timestamp. */
export interface GroupReads {
  v: 2;
  relay: string;
  group: string;
  before: number;
  marked: number;
  seen: Record<string, number>;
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
  if (text.length > 30000) return null;
  try {
    const data = JSON.parse(text) as GroupReads;
    const time = (n: number) => Number.isSafeInteger(n) && n >= 0 && n <= now + 61;
    if (data.v !== 2 || data.relay !== relay || !groups.has(data.group) || !data.group || data.group.length > 512
      || !time(data.before) || !time(data.marked) || data.marked > data.before
      || !data.seen || typeof data.seen !== 'object' || Array.isArray(data.seen)) return null;
    const entries = Object.entries(data.seen);
    if (entries.length > READ_LIMIT || entries.some(([id, at]) => !/^[a-f0-9]{64}$/.test(id) || !time(at))) return null;
    return { v: 2, relay, group: data.group, before: data.before, marked: data.marked, seen: data.seen };
  } catch { return null; }
}

/** Deterministic top-K union, including ties within a Nostr second. */
export function joinReads(a: GroupReads | undefined, b: GroupReads): GroupReads {
  if (a && (a.group !== b.group || a.relay !== b.relay)) throw new RangeError('Read scope');
  const seen = { ...a?.seen };
  for (const [id, time] of Object.entries(b.seen)) seen[id] = Math.max(seen[id] ?? 0, time);
  return { v: 2, relay: b.relay, group: b.group,
    before: Math.max(a?.before ?? 0, b.before), marked: Math.max(a?.marked ?? 0, b.marked),
    seen: Object.fromEntries(Object.entries(seen).sort(([i, x], [j, y]) => y - x || (i < j ? -1 : 1)).slice(0, READ_LIMIT)) };
}
