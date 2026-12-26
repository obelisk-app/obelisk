/** Local exceptions to the interoperable millisecond cursor. No message bodies. */
export type ChannelSeen = Readonly<Record<string, number>>;
export type ChannelReads = Readonly<Record<string, ChannelSeen>>;

// Keep recent IDs even below the bottom cursor: a delayed mention card must
// distinguish a row we saw from a row we skipped when jumping to the end.
export function mergeChannelReads(previous: ChannelReads, incoming: ChannelReads): ChannelReads {
  let result = previous;
  for (const [key, added] of Object.entries(incoming)) {
    const old = previous[key] ?? {};
    const next = Object.entries(added).filter(([id, at]) => Number.isFinite(at) && at > (old[id] ?? 0));
    if (!next.length) continue;
    const entries = Object.entries({ ...old, ...Object.fromEntries(next) })
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 256);
    if (entries.length === Object.keys(old).length && entries.every(([id, at]) => old[id] === at)) continue;
    const retained = Object.entries(result).filter(([id]) => id !== key).slice(-63);
    result = { ...Object.fromEntries(retained), [key]: Object.fromEntries(entries) };
  }
  return result;
}

/** Old cursors are inclusive. At a new cursor's second only witnessed IDs are covered. */
export function channelReadTest(cursor: number, seen?: ChannelSeen) {
  const exact = seen && Object.values(seen).includes(cursor);
  return (message: { id: string; createdAt: number }) => {
    const at = message.createdAt * 1000;
    return at < cursor || (at === cursor && !exact) || seen?.[message.id] === at || seen?.[message.id] === 1;
  };
}
