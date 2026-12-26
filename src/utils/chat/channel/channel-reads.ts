import { MENTION_READ_LIMIT, READ_LIMIT } from '@/constants/read-state/group-reads';

/** Local exceptions to the interoperable millisecond cursor. No message bodies. */
export type ChannelSeen = Readonly<Record<string, number>>;
export type ChannelReads = Readonly<Record<string, ChannelSeen>>;
export type ChannelPings = Readonly<Record<string, readonly string[]>>;

/** Keep the direct history window even in a busy room. Spare space goes to
 * the newest remaining rows. Only IDs already witnessed can be prioritized. */
export function retainReadRows(rows: ChannelSeen, pings: ReadonlySet<string>) {
  const sorted = Object.entries(rows).sort(([i, x], [j, y]) => y - x || (i < j ? -1 : 1));
  const protectedIds = new Set(sorted.filter(([id]) => pings.has(id)).slice(0, MENTION_READ_LIMIT).map(([id]) => id));
  const keep = new Set(protectedIds);
  for (const [id] of sorted) {
    if (keep.size === READ_LIMIT) break;
    keep.add(id);
  }
  const seen = Object.fromEntries(sorted.filter(([id]) => keep.has(id)));
  return { seen, pings: [...protectedIds] };
}

interface Receipts { channelReads?: ChannelReads; channelPings?: ChannelPings }

// Keep recent IDs even below the bottom cursor: a delayed mention card must
// distinguish a row we saw from a row we skipped when jumping to the end.
export function mergeChannelReads(previous: Receipts, incoming: Receipts) {
  let channelReads = previous.channelReads ?? {};
  let channelPings = previous.channelPings;
  for (const [key, added] of Object.entries(incoming.channelReads ?? {})) {
    const old = channelReads[key] ?? {};
    const prior = channelPings?.[key] ?? [];
    const pings = new Set([...prior, ...(incoming.channelPings?.[key] ?? [])]);
    const next = Object.entries(added).filter(([id, at]) => Number.isFinite(at) && at > (old[id] ?? 0));
    if (!next.length && pings.size === prior.length) continue;
    const kept = retainReadRows({ ...old, ...Object.fromEntries(next) }, pings);
    const entries = Object.entries(kept.seen);
    if (entries.length === Object.keys(old).length && entries.every(([id, at]) => old[id] === at)
      && kept.pings.length === prior.length && kept.pings.every((id, i) => id === prior[i])) continue;
    const retained = Object.entries(channelReads).filter(([id]) => id !== key).slice(-63);
    channelReads = { ...Object.fromEntries(retained), [key]: kept.seen };
    if (channelPings || kept.pings.length) {
      const keep = Object.entries(channelPings ?? {}).filter(([id]) => id !== key && Object.hasOwn(channelReads, id));
      channelPings = { ...Object.fromEntries(keep), ...(kept.pings.length && { [key]: kept.pings }) };
    }
  }
  return { channelReads, channelPings };
}

/** Old cursors are inclusive. At a new cursor's second only witnessed IDs are covered. */
export function channelReadTest(cursor: number, seen?: ChannelSeen) {
  const exact = seen && Object.values(seen).includes(cursor);
  return (message: { id: string; createdAt: number }) => {
    const at = message.createdAt * 1000;
    return at < cursor || (at === cursor && !exact) || seen?.[message.id] === at || seen?.[message.id] === 1;
  };
}
