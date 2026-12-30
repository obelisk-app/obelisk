import { POOL_META } from '../core/game-meta';
import type { GameDefinition } from '../core/types';
import { legalCue, rack, simulate, type Ball, type Shot } from './physics';

export interface PoolState {
  balls: Ball[];
  turn: number;
  solids: number | null;
  foul: 'scratch' | 'miss' | 'wrong' | 'rail' | null;
  last?: { before: Ball[]; shot: Shot; down: number[]; by: number };
}

export function targets(s: PoolState, seat: number) {
  const ids = s.balls.map((b) => b.id).filter((id) => id && id !== 8 &&
    (s.solids === null || (id < 8) === (seat === s.solids)));
  return ids.length ? ids : [8];
}

function place(balls: Ball[]) {
  for (let x = 250; x < 960; x += 40) for (let y = 250; y < 470; y += 40) {
    if (legalCue(balls, { x, y })) return { id: 0, x, y };
  }
  throw new Error('No cue position');
}

export function resolveShot(s: PoolState, shot: Shot, result: ReturnType<typeof simulate>) {
  const { down, hit, rail } = result;
  const group = targets(s, s.turn);
  const foul = down.includes(0) ? 'scratch' : !hit ? 'miss' : !group.includes(hit) ? 'wrong'
    : !down.length && !rail ? 'rail' : null;
  const first = down.find((id) => id && id !== 8);
  let solids = s.solids;
  if (solids === null && !foul && first) solids = first < 8 ? s.turn : 1 - s.turn;
  const keep = !foul && down.some((id) => group.includes(id));
  const turn = keep ? s.turn : 1 - s.turn;
  const balls = foul ? [place(result.balls), ...result.balls.filter((b) => b.id)] : result.balls;
  const state: PoolState = { balls, turn, solids, foul, last: { before: s.balls, shot, down, by: s.turn } };
  const winner = down.includes(8) ? (!foul && group.includes(8) ? s.turn : 1 - s.turn) : null;
  return { state, winner };
}

// Replaying the entire log for every received event should only simulate the
// new shot. Cache small settled positions, never animation frames or identities.
const settled = new Map<string, ReturnType<typeof simulate>>();
function resultFor(balls: Ball[], shot: Shot) {
  const key = JSON.stringify([balls, shot]);
  const prev = settled.get(key);
  if (prev) return prev;
  const next = simulate(balls, shot);
  if (settled.size >= 256) settled.delete(settled.keys().next().value!);
  settled.set(key, next);
  return next;
}

export const pool: GameDefinition<PoolState, Shot> = {
  ...POOL_META,
  initialState: () => ({ balls: rack(), turn: 0, solids: null, foul: null }),
  firstTurn: (players) => players[0],
  validateAction(s, a, actor, players) {
    if (!a || typeof a !== 'object' || players[s.turn] !== actor || ![a.dx, a.dy, a.power].every(Number.isInteger)) return { ok: false };
    return { ok: Math.abs(a.dx) <= 10000 && Math.abs(a.dy) <= 10000 && !!(a.dx || a.dy) &&
      a.power >= 1 && a.power <= 100 && (a.cue === undefined || (!!s.foul && !!a.cue && legalCue(s.balls, a.cue))) };
  },
  applyAction(s, a, _actor, players) {
    const shot: Shot = { dx: a.dx, dy: a.dy, power: a.power, ...(a.cue ? { cue: { x: a.cue.x, y: a.cue.y } } : {}) };
    const { state, winner } = resolveShot(s, shot, resultFor(s.balls, shot));
    return winner === null ? { state, nextTurn: players[state.turn] } : { state, nextTurn: null, winner: players[winner] };
  },
  onTimeout: (state, seat, players) => ({ state, nextTurn: null, winner: players[1 - players.indexOf(seat)], eliminated: [seat] }),
};
