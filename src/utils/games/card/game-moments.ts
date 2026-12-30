import type { GameSession } from '@/lib/games/session/session';
import type { ParsedGameEvent } from '@/lib/games/protocol/protocol';
import { GAME_LOG_WINDOW_SECONDS } from '@/lib/games/protocol/protocol';
import type { JsGroup, JsMessage, RelayAccessState } from '@/services/nostr-bridge';

export function gameChatChannel(
  group: JsGroup | null | undefined, account: string | null, access: RelayAccessState,
  visitor: boolean, banned: readonly string[],
): string | null {
  if (!account || visitor || banned.includes(account) || access !== 'ok') return null;
  return group?.kind === 'text' && group.isPublic && !group.isHidden && !group.isRestricted ? group.id : null;
}

/** Only public milestones. Never put a board, hand or signed message in a row. */
export interface GameMoment {
  type: 'game';
  key: string;
  id: string;
  game: string;
  at: number;
  count: number;
  result: boolean;
  winner?: string;
  label?: string;
}

export function gameMoments(
  session: GameSession, log: readonly ParsedGameEvent[], channel: string, now: number, hidden: ReadonlySet<string>,
): GameMoment[] {
  if (session.channelId !== channel || !session.startId || hidden.has(session.createdBy)
    || session.seats.some(seat => hidden.has(seat.by))
    || (session.status !== 'in_progress' && session.status !== 'finished')) return [];
  const start = log.find(e => e.id === session.startId && e.op === 'start' && e.channelId === channel
    && e.pubkey === session.createdBy && e.gameId === session.id);
  if (!start || session.createdAt < now - GAME_LOG_WINDOW_SECONDS || start.createdAt > now + 60) return [];
  const base: GameMoment = { type: 'game', id: session.id, game: session.game, count: session.seats.length,
    key: `game:${session.id}:start`, at: start.createdAt, result: false };
  const rows = [base];
  if (session.status === 'finished' && session.finishedAt !== null && session.finishedAt <= now + 60) {
    const seat = session.seats.find(s => s.id === session.winner);
    rows.push({ ...base, result: true, key: `game:${session.id}:result`, at: session.finishedAt,
      winner: seat?.by, label: seat?.label });
  }
  return rows;
}

export type ChatEntry = GameMoment | { type: 'msg'; key: string; msg: JsMessage };

/** A late card inserted above the latest message should not pull a reader down. */
export function lastGameKey(messages: readonly JsMessage[], games: readonly GameMoment[]) {
  const game = games.at(-1);
  return game && game.at >= (messages.at(-1)?.createdAt ?? 0) ? game.key : undefined;
}

/** Keep the bridge's exact message order and the original object identities. */
export function chatEntries(messages: readonly JsMessage[], games: readonly GameMoment[]): ChatEntry[] {
  const rows: ChatEntry[] = [];
  let next = 0;
  for (const msg of messages) {
    while (next < games.length && games[next].at < msg.createdAt) rows.push(games[next++]);
    rows.push({ type: 'msg', key: msg.id, msg });
  }
  return rows.concat(games.slice(next));
}
