import type { Event as NostrEvent } from 'nostr-tools';
import { KIND_COMMENT, KIND_LONG_FORM, KIND_TEXT_NOTE } from '@/constants/nostr/nip-kinds';

const hex = /^[a-f0-9]{64}$/;

/** Public participants inherited by a reply. Keep the parent first and
 * drop aliases and relay hints. Both composers show this same selection. */
export function replyParticipants(parent: Pick<NostrEvent, 'pubkey' | 'tags'>, hidden?: ReadonlySet<string>) {
  const people = new Set([parent.pubkey]);
  for (const [tag, value] of parent.tags) {
    if (tag !== 'p' || value?.length !== 64) continue;
    const key = value.toLowerCase();
    if (hex.test(key) && !hidden?.has(key)) people.add(key);
    if (people.size === 33) break;
  }
  return [...people];
}

export function replyExpiry(note: NostrEvent): number {
  let first = Infinity;
  for (const [name, value] of note.tags) {
    if (name === 'expiration' && /^\d+$/.test(value)) first = Math.min(first, Number(value));
  }
  return first;
}

/** Only an explicit, bounded d tag gives us an address to ask relays about. */
export function threadAddress(root: Pick<NostrEvent, 'kind' | 'pubkey' | 'tags'>): string | null {
  if (root.kind !== KIND_LONG_FORM || !hex.test(root.pubkey)) return null;
  const tags = root.tags.filter(tag => tag[0] === 'd');
  const d = tags[0]?.[1];
  return tags.length === 1 && d !== undefined && d.length <= 256 && !/\p{Cc}/u.test(d)
    ? `${KIND_LONG_FORM}:${root.pubkey}:${d}` : null;
}

/** NIP-22 uses lowercase tags for the immediate parent and uppercase for
 * the root. Slot 3 of its e tag is an author, never a NIP-10 marker. */
export function threadTarget(note: NostrEvent): string | null {
  if (note.tags.some(tag => tag[0] === 'h')) return null;
  if (note.kind === KIND_COMMENT) {
    const refs = note.tags.filter(([tag]) => tag === 'e' || tag === 'a' || tag === 'i');
    if (refs.length !== 1) return null;
    const [kind, value] = refs[0];
    if (kind === 'a' && value?.startsWith(`${KIND_LONG_FORM}:`)) return value;
    return kind === 'e' && hex.test(value) && value !== note.id ? value : null;
  }
  if (note.kind !== KIND_TEXT_NOTE) return null;
  const refs = note.tags.filter(tag => tag[0] === 'e');
  const reply = refs.filter(tag => tag[3] === 'reply');
  const root = refs.filter(tag => tag[3] === 'root');
  if (reply.length > 1 || root.length > 1) return null;
  const id = (reply[0] ?? root[0] ?? refs.filter(tag => !tag[3]).at(-1))?.[1];
  return id && hex.test(id) && id !== note.id ? id : null;
}

export function threadParent(root: NostrEvent, note: NostrEvent): string | null {
  if (note.id === root.id) return null;
  const target = threadTarget(note);
  if (!target) return null;
  if (note.kind === KIND_COMMENT && root.kind === KIND_LONG_FORM) {
    const address = threadAddress(root);
    const roots = note.tags.filter(tag => tag[0] === 'A');
    if (roots.length > 1 || (roots.length && roots[0][1] !== address)) return null;
    if (target === address) return root.id;
  }
  return hex.test(target) ? target : null;
}

export type ReplyOrder = 'recent' | 'oldest';
type Row = { note: NostrEvent; parent: string; depth: number; children: number; expanded: boolean };

/** Build edges before sorting so an early grandchild can wait for its
 * parent. Never promote an orphan, a removed branch or a quote to the root. */
export function threadRows(root: NostrEvent, events: Iterable<NostrEvent>, hidden: ReadonlySet<string>,
  expanded: ReadonlySet<string>, order: ReplyOrder, limit: number) {
  const groups = new Map<string, NostrEvent[]>();
  for (const event of events) {
    if (hidden.has(event.pubkey)) continue;
    const parent = threadParent(root, event);
    if (!parent) continue;
    const children = groups.get(parent) ?? [];
    children.push(event);
    groups.set(parent, children);
  }
  const newest = (a: NostrEvent, b: NostrEvent) => b.created_at - a.created_at || (a.id < b.id ? -1 : 1);
  const direct = (groups.get(root.id) ?? []).sort(newest);
  if (order === 'oldest') direct.reverse();
  const rows: Row[] = [];
  let more = false;
  function append(parent: string, list: NostrEvent[], depth: number) {
    for (const note of list) {
      if (rows.length >= limit) { more = true; break; }
      const children = groups.get(note.id) ?? [];
      const open = depth < 2 && expanded.has(note.id);
      rows.push({ note, depth, parent, children: children.length, expanded: open });
      if (open) append(note.id, children.sort(newest).reverse(), depth + 1);
    }
  }
  append(root.id, direct, 0);
  return { rows, replies: direct, more };
}
