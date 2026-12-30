import { localSeatId, type ParsedGameEvent } from '../protocol/protocol';
import { replayLog, type GameSession } from './session';

/** An unsigned, in-memory log. The picker owns it, outside the channel store. */
export interface Practice {
  session: GameSession;
  log: ParsedGameEvent[];
}

function id() {
  return Array.from(crypto.getRandomValues(new Uint32Array(8)), n => n.toString(16).padStart(8, '0')).join('');
}

export function newPractice(game: string, opts: Record<string, unknown>, labels: string[], pubkey = 'local', channelId = 'local'): Practice {
  const base = { gameId: id(), channelId, pubkey };
  const seats = labels.map((label, i) => ({ id: localSeatId(pubkey, i), by: pubkey, label }));
  const log: ParsedGameEvent[] = [
    { ...base, op: 'create', id: base.gameId, game, opts, turnTimeoutS: 0, createdAt: 1 },
    { ...base, op: 'start', id: id(), seats, createdAt: 2 },
  ];
  const session = replayLog(log);
  if (session?.status !== 'in_progress' || session.participants.length !== labels.length) throw new Error('practice');
  return { log, session };
}

/** Use the same turn validation and entropy as the channel game. Stacker
 * only needs the final score: a solo run has no remote opponents to update. */
export function advancePractice(previous: Practice, seat: string, play:
  | { op: 'move'; action: unknown }
  | { op: 'topout'; frame: number; stackHeight: number; linesCleared: number; attacksSent: number },
): Practice {
  const { session: s } = previous;
  if (s.status !== 'in_progress' || !s.participants.includes(seat) || !!s.match !== (play.op === 'topout')) return previous;
  const log = previous.log.slice();
  const base = { gameId: s.id, channelId: s.channelId, pubkey: s.createdBy, seat };
  if (play.op === 'move') {
    log.push({ ...base, ...play, id: id(), n: s.turnIndex, createdAt: log.length + 1 });
  } else {
    log.push({ ...base, ...play, op: 'checkpoint', id: id(), createdAt: log.length + 1 });
    log.push({ ...base, op: 'topout', id: id(), createdAt: log.length + 1 });
  }
  const session = replayLog(log);
  if (!session || (session.status !== 'finished' && session.turnIndex === s.turnIndex)) return previous;
  return { log, session };
}
