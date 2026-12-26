import { normalizeRelayUrl } from '@/utils/relay-url/normalize';

/** Last successful use in Unix milliseconds. No URLs, messages, invoices or recipients. */
export type ReactionTimes = Record<string, number>;
export type ReactionHistory = Record<string, ReactionTimes>;

const LIMIT = 24;
const SHORTCODE = /^:[a-z0-9_]{1,64}:$/i;
const EMOJI = /^(?:\p{Regional_Indicator}{2}|[0-9#*]\uFE0F?\u20E3|\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?(?:\u200D\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?)*)$/u;

export function reactionChar(value: string): string {
  if (value === '+' || !value) return '👍';
  if (value === '⚡️') return '⚡';
  if (value === '❤') return '❤️';
  return value;
}

/** Use UTF-16 order for ties, matching Kotlin even across browser locales. */
function latest([a, x]: [string, number], [b, y]: [string, number]) {
  return y - x || (a < b ? -1 : a > b ? 1 : 0);
}

export function joinReactionTimes(...sources: (ReactionTimes | undefined)[]): ReactionTimes | undefined {
  const entries = new Map<string, number>();
  for (const source of sources) {
    if (!source) continue;
    for (const [key, at] of Object.entries(source)) entries.set(key, Math.max(entries.get(key) ?? 0, at));
  }
  if (entries.size) return Object.fromEntries([...entries].sort(latest).slice(0, LIMIT));
}

/** Ignore a malformed optional extension without losing valid channel receipts. */
export function parseReactionTimes(raw: unknown, now: number): ReactionTimes | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return;
  const entries = Object.entries(raw);
  if (entries.length > LIMIT) return;
  const safe: ReactionTimes = {};
  for (const [key, at] of entries) {
    const char = reactionChar(key);
    if (!key || !Number.isSafeInteger(at) || at <= 0 || at > (now + 61) * 1000
      || !(SHORTCODE.test(char) || (char.length <= 32 && EMOJI.test(char)))) continue;
    safe[char] = Math.max(safe[char] ?? 0, at);
  }
  return joinReactionTimes(safe);
}

/** Scope matches channel reads, but eviction here cannot evict a read or a ping. */
export function mergeReactionHistory(previous: ReactionHistory | undefined, raw: unknown, now: number): ReactionHistory | undefined {
  if (!raw || raw === previous || typeof raw !== 'object' || Array.isArray(raw)) return previous;
  const next = { ...previous };
  let changed = false;
  for (const [key, data] of Object.entries(raw)) {
    if (!key.startsWith('["') || key.length > 4096) continue;
    const times = parseReactionTimes(data, now);
    if (!times) continue;
    const merged = joinReactionTimes(previous?.[key], times);
    if (!merged || JSON.stringify(merged) === JSON.stringify(previous?.[key])) continue;
    next[key] = merged;
    changed = true;
  }
  if (!changed) return previous;
  const keys = Object.entries(next).map(([key, times]): [string, number] => [key, Object.values(times)[0]]);
  const kept = keys.sort(latest).slice(0, 64);
  if (previous && kept.length === Object.keys(previous).length && kept.every(([key]) => previous[key] === next[key])) return previous;
  return Object.fromEntries(kept.map(([key]) => [key, next[key]]));
}

/** The quick row spans channels on the same server. Only the originating
 * group's own picks travel in its encrypted snapshot. */
export function relayReactions(history: ReactionHistory, relay: string): string[] {
  const prefix = `[${JSON.stringify(normalizeRelayUrl(relay))},`;
  const times = Object.entries(history).filter(([key]) => key.startsWith(prefix)).map(([, entries]) => entries);
  return Object.keys(joinReactionTimes(...times) ?? {});
}
