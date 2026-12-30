import { useEffect, useMemo } from 'react';
import { shallow } from 'zustand/shallow';
import { selectSession, useGamesStore } from '@/store/games';
import { useHiddenAuthors } from '@/hooks/social/profile/useHiddenAuthors';
import { useNowSeconds } from '@/lib/games/core/clock';
import { SESSION_CLOCK_MS } from '@/constants/games/channel';
import { gameMoments, type GameMoment } from '@/utils/games/card/game-moments';
import type { ParsedGameEvent } from '@/lib/games/protocol/protocol';
import { useBridge, useCurrentRelayUrl } from '@/services/nostr-bridge';
import { useSessionGeneration } from '@/hooks/session/useSession';
import { recoverChannelGames } from '@/services/games/channel-history';

// Only top-outs and resignations change who is still in a Stacker match.
// The chat must not replay every player's input proof on the UI thread.
const chatLogs = new WeakMap<ParsedGameEvent[], ParsedGameEvent[]>();
function withoutBoards(events: ParsedGameEvent[]) {
  const cached = chatLogs.get(events);
  if (cached) return cached;
  const keep = (event: ParsedGameEvent) => event.op !== 'checkpoint' && event.op !== 'attack';
  const log = events.every(keep) ? events : events.filter(keep);
  chatLogs.set(events, log);
  return log;
}

/** Do not repaint a whole channel for every move or Stacker checkpoint. */
export function useGameMoments(channel: string | null) {
  const bridge = useBridge();
  const relay = useCurrentRelayUrl();
  const generation = useSessionGeneration();
  useEffect(() => {
    if (bridge && channel) return recoverChannelGames(bridge, channel, relay);
  }, [bridge, channel, relay, generation]);
  const hidden = useHiddenAuthors();
  const now = useNowSeconds(SESSION_CLOCK_MS);
  const select = useMemo(() => momentSelector(channel, new Set(hidden), now), [channel, hidden, now]);
  return useGamesStore(select);
}

function momentSelector(channel: string | null, skip: Set<string>, now: number) {
  let previous: GameMoment[] = [];
  return (state: ReturnType<typeof useGamesStore.getState>) => {
    if (!channel) return previous;
    const rows: GameMoment[] = [];
    for (const [id, room] of Object.entries(state.channelOf)) {
      if (room !== channel) continue;
      const events = state.cached[id] ? state.observed[id] : state.logs[id];
      if (!events) continue;
      const log = withoutBoards(events);
      if (!log.some(e => e.op === 'start')) continue;
      const session = selectSession({ logs: { [id]: log } }, id, now);
      if (session) rows.push(...gameMoments(session, log, channel, now, skip));
    }
    rows.sort((a, b) => a.at - b.at || Number(a.result) - Number(b.result) || a.id.localeCompare(b.id));
    const recent = rows.slice(-80);
    if (recent.length !== previous.length || recent.some((r, i) => !shallow(r, previous[i]))) previous = recent;
    return previous;
  };
}
