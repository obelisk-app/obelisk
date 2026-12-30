import { describe, expect, it } from 'vitest';
import { deal, envido, face, strength } from '@/lib/games/truco/cards';
import { bidValue, handWinner, legalBids, truco, type TrucoMove, type TrucoState } from '@/lib/games/truco/definition';

const players = ['a', 'b'];
const initial = () => truco.initialState(players, {}, 'opening');
function play(s: TrucoState, move: TrucoMove) {
  const actor = players[s.turn];
  expect(truco.validateAction(s, move, actor, players).ok).toBe(true);
  const before = structuredClone(s);
  const result = truco.applyAction(s, move, actor, players, { entropy: 'turn' });
  expect(s).toEqual(before);
  return result;
}

describe('Truco argentino: two seats, first to 15', () => {
  it('deals six distinct Spanish cards and ranks all 14 levels', () => {
    const seen = new Set<number>();
    for (let i = 0; i < 100; i++) {
      const hands = deal(String(i));
      expect(hands).toEqual(deal(String(i)));
      expect(new Set(hands.flat())).toHaveLength(6);
      for (const card of hands.flat()) seen.add(card);
    }
    expect(seen.size).toBe(40);
    expect([3, 4, 5, 16, 7, 8, 9, 20, 1, 2, 26, 6, 10, 0].map(strength)).toEqual(Array.from({ length: 14 }, (_, i) => i));
    expect([7, 8, 9].map(face)).toEqual([10, 11, 12]);
  });
  it('counts the two strongest pips, including same-suit faces and no flor', () => {
    expect(envido([5, 6, 3])).toBe(33);
    expect(envido([7, 9, 26])).toBe(20);
    expect(envido([7, 19, 26])).toBe(7);
  });
  it.each<[number[], number | null]>([
    [[0], null], [[-1, -1], null], [[0, 1], null], [[0, 0], 0], [[0, -1], 0], [[-1, 1], 1],
    [[1, 0, -1], 1], [[0, 1, 1], 1], [[-1, -1, 0], 0], [[-1, -1, -1], 1],
  ])('resolves pardas: %j', (tricks, win) => expect(handWinner(tricks, 1)).toBe(win));
  it('interrupts truco for the envido and returns to the right responder', () => {
    let s = { ...initial(), hands: [[0, 1, 32], [10, 11, 22]] };
    for (const kind of ['raise', 'envido', 'envido', 'real'] as const) s = play(s, { kind }).state;
    expect(legalBids(s)).toEqual(['accept', 'falta', 'refuse']);
    expect(bidValue(s, false)).toBe(4);
    s = play(s, { kind: 'accept' }).state;
    expect(s.score).toEqual([7, 0]);
    expect(s.turn).toBe(1);
    expect(legalBids(s)).toEqual(['accept', 'raise', 'refuse']);
    s = play(s, { kind: 'accept' }).state;
    expect(s.stake).toBe(2); expect(s.turn).toBe(0);
    expect(legalBids(s)).toEqual(['fold']);
  });
  it('caps the third raise and pays the previous stake when declined', () => {
    let s = initial();
    for (let n = 0; n < 3; n++) s = play(s, { kind: 'raise' }).state;
    expect(legalBids(s)).toEqual(['accept', 'refuse']);
    expect(play(s, { kind: 'accept' }).state.stake).toBe(4);
    const next = play(s, { kind: 'refuse' }).state;
    expect(next.score).toEqual([3, 0]); expect(next.turn).toBe(1);
    expect(next.hands).not.toEqual(s.hands);
  });
  it('wins immediately by falta; a refusal pays only the prior bid', () => {
    const s = { ...initial(), score: [12, 7], hands: [[5, 6, 9], [10, 20, 30]] };
    const raised = play(play(s, { kind: 'real' }).state, { kind: 'falta' }).state;
    expect(play(raised, { kind: 'accept' })).toMatchObject({ winner: 'a', nextTurn: null, state: { score: [15, 7] } });
    expect(play(raised, { kind: 'refuse' }).state.score).toEqual([12, 10]);
  });
  it('refuses the other hand, repeat cards, out-of-turn bids and cards during a bid', () => {
    const s = { ...initial(), hands: [[0, 10, 6], [3, 4, 5]] };
    expect(truco.validateAction(s, { kind: 'play', card: 3 }, 'a', players).ok).toBe(false);
    expect(truco.validateAction(s, { kind: 'real' }, 'b', players).ok).toBe(false);
    const waiting = play(s, { kind: 'raise' }).state;
    expect(truco.validateAction(waiting, { kind: 'play', card: 3 }, 'b', players).ok).toBe(false);
    const next = play(play(s, { kind: 'play', card: 0 }).state, { kind: 'play', card: 3 }).state;
    expect(next.turn).toBe(0);
    expect(truco.validateAction(next, { kind: 'play', card: 0 }, 'a', players).ok).toBe(false);
    expect(legalBids(next)).not.toContain('envido');
    expect(play(play(next, { kind: 'play', card: 10 }).state, { kind: 'play', card: 4 }).state.score).toEqual([1, 0]);
    expect(play(s, { kind: 'fold' }).state.score).toEqual([0, 2]);
  });
});
