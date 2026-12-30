import type { GameDefinition } from '../core/types';
import { TRUCO_META } from '../core/game-meta';
import { deal, envido, strength } from './cards';

type Envido = 'envido' | 'real' | 'falta';
export type Bid = Envido | 'raise' | 'accept' | 'refuse' | 'fold';
export type TrucoMove = { kind: Bid } | { kind: 'play'; card: number };
export interface TrucoState {
  hand: number;
  /** Seat number whose card is due, even while a bid is being answered. */
  play: number;
  hands: number[][];
  played: number[][];
  tricks: number[];
  previous?: number[][];
  score: number[];
  stake: number;
  raiseBy: number | null;
  canRaise: number | null;
  bidding: Envido[];
  settled: boolean;
  turn: number;
  last?: { seat: number; points: number; values?: number[] };
}

function round(hand: number, seed: string, score: number[]): TrucoState {
  return {
    hand, score, hands: deal(seed), turn: hand % 2, play: hand % 2,
    played: [[], []], tricks: [], stake: 1, canRaise: null, raiseBy: null, bidding: [], settled: false,
  };
}

export function legalBids(s: TrucoState): Bid[] {
  const bids: Bid[] = [];
  const bid = s.bidding.at(-1);
  if (!s.settled && (bid || !s.played[s.turn].length) && s.stake === 1) {
    if (!bid || (bid === 'envido' && s.bidding.length === 1)) bids.push('envido');
    if (!bid || bid === 'envido') bids.push('real');
    if (bid !== 'falta') bids.push('falta');
  }
  if (!bid && s.stake + Number(s.raiseBy !== null) < 4 &&
      (s.raiseBy !== null || s.canRaise === null || s.canRaise === s.turn)) bids.push('raise');
  return bid || s.raiseBy !== null ? ['accept', ...bids, 'refuse'] : [...bids, 'fold'];
}

export function bidValue(s: TrucoState, accept: boolean) {
  const bids = s.bidding;
  if (!bids.length) return s.stake + Number(accept && s.raiseBy !== null);
  if (accept && bids.at(-1) === 'falta') return 15 - Math.max(...s.score);
  return Math.max(1, (accept ? bids : bids.slice(0, -1)).reduce((sum, b) => sum + (b === 'real' ? 3 : 2), 0));
}

/** -1 denotes a tied trick. Ties favor the first won trick, then mano. */
export function handWinner(tricks: number[], mano: number): number | null {
  if (tricks.length < 2) return null;
  const [a, b, c] = tricks;
  if (a !== -1 && (b === a || b === -1)) return a;
  if (a === -1 && b !== -1) return b;
  if (c === undefined) return null;
  return c !== -1 ? c : a !== -1 ? a : mano;
}

export const truco: GameDefinition<TrucoState, TrucoMove> = {
  ...TRUCO_META,
  initialState: (players, _opts, id) => round(0, id ?? players.join(':'), [0, 0]),
  firstTurn: (players) => players[0],
  validateAction(s, a, actor, players) {
    if (!a || typeof a !== 'object' || players[s.turn] !== actor || Math.max(...s.score) >= 15) return { ok: false };
    return { ok: a.kind === 'play'
      ? !s.bidding.length && s.raiseBy === null && s.hands[s.turn].includes(a.card) && !s.played[s.turn].includes(a.card)
      : legalBids(s).includes(a.kind) };
  },
  applyAction(state, a, _actor, players, ctx) {
    let s = { ...state, score: [...state.score], played: state.played.map((h) => [...h]) };
    const me = s.turn, other = 1 - me;
    const award = (seat: number, points: number, values?: number[]) => {
      s.score[seat] = Math.min(15, s.score[seat] + points);
      s.last = { seat, points, values };
    };
    let over = false;
    switch (a.kind) {
      case 'envido': case 'real': case 'falta':
        s.bidding = [...s.bidding, a.kind];
        s.turn = other;
        break;
      case 'raise':
        if (s.raiseBy !== null) s.stake++;
        s.raiseBy = me;
        s.turn = other;
        break;
      case 'accept': case 'refuse': {
        const yes = a.kind === 'accept';
        if (s.bidding.length) {
          const values = s.hands.map(envido);
          const win = values[0] === values[1] ? s.hand % 2 : Number(values[1] > values[0]);
          award(yes ? win : other, bidValue(s, yes), yes ? values : undefined);
          s.bidding = [];
          s.settled = true;
          s.turn = s.raiseBy === null ? s.play : 1 - s.raiseBy;
        } else if (yes) {
          s.stake++;
          s.canRaise = me;
          s.raiseBy = null;
          s.turn = s.play;
        } else {
          award(other, s.stake);
          over = true;
        }
        break;
      }
      case 'fold':
        award(other, s.stake + Number(!s.settled && !s.played[me].length && s.stake === 1));
        over = true;
        break;
      case 'play': {
        s.played[me].push(a.card);
        s.turn = s.play = other;
        if (s.played[0].length !== s.played[1].length) break;
        const delta = strength(a.card) - strength(s.played[other][s.tricks.length]);
        const trick = delta === 0 ? -1 : delta > 0 ? me : other;
        s.tricks = [...s.tricks, trick];
        if (trick !== -1) s.turn = s.play = trick;
        const win = handWinner(s.tricks, s.hand % 2);
        if (win !== null) { award(win, s.stake); over = true; }
        break;
      }
    }
    const winner = s.score.indexOf(15);
    if (winner !== -1) return { state: s, nextTurn: null, winner: players[winner] };
    if (over) s = { ...round(s.hand + 1, `${ctx?.entropy}:${s.hand + 1}`, s.score), last: s.last, previous: s.played };
    return { state: s, nextTurn: players[s.turn] };
  },
  onTimeout: (state, seat, players) => ({ state, nextTurn: null, eliminated: [seat], winner: players[1 - players.indexOf(seat)] }),
};
