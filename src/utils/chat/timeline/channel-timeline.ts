import { dayKey, dayLabel } from '@/utils/format/day-label';
import type { JsMessage } from '@/services/nostr-bridge';
import { chatEntries, type ChatEntry, type GameMoment } from '@/utils/games/card/game-moments';

export type TimelineItem =
  | { type: 'divider'; key: string; label: string }
  | ChatEntry;

/** Messages in order with a day divider before the first message of each day. */
export function buildTimeline(
  messages: ReadonlyArray<JsMessage>,
  t: Parameters<typeof dayLabel>[1],
  locale: Parameters<typeof dayLabel>[2],
  games: readonly GameMoment[] = [],
): TimelineItem[] {
  const out: TimelineItem[] = [];
  let lastDay: string | null = null;
  for (const row of chatEntries(messages, games)) {
    const time = row.type === 'game' ? row.at : row.msg.createdAt;
    const k = dayKey(time);
    if (k !== lastDay) {
      out.push({ type: 'divider', key: `d-${k}`, label: dayLabel(time, t, locale) });
      lastDay = k;
    }
    out.push(row);
  }
  return out;
}
