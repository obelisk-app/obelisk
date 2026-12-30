import { describe, expect, it } from 'vitest';
import { legalCue, rack, simulate, type Ball } from '@/lib/games/pool/physics';
import { pool, resolveShot, targets } from '@/lib/games/pool/definition';

const seats = ['a', 'b'];
const opening = () => pool.initialState(seats);
const shot = { dx: 10000, dy: 0, power: 100 };
const resolve = (hit: number, down: number[], rail = false, s = opening()) =>
  resolveShot(s, shot, { hit, down, rail, balls: s.balls.filter((b) => !down.includes(b.id)) });

describe('pool', () => {
  it('settles identically with and without presentation frames and preserves the initial rack', () => {
    const balls = rack(), frames: Ball[][] = [];
    const result = simulate(balls, shot, (frame) => frames.push(frame));
    expect(result).toEqual(simulate(rack(), shot));
    expect(result.hit).toBe(1); expect(result.rail).toBe(true);
    expect(frames.length).toBeGreaterThan(40); expect(frames.length).toBeLessThanOrEqual(301);
    expect(frames[0]).toEqual(rack()); expect(balls).toEqual(rack());
    expect(new Set([...result.balls.map(b => b.id), ...result.down]).size).toBe(16);
  });
  it('pockets a straight shot in the center and detects a scratch', () => {
    const balls = [{ x: 500, y: 280, id: 0 }, { x: 500, y: 85, id: 1 }];
    expect(simulate(balls, { dx: 0, dy: -100, power: 75 }).down).toEqual([1]);
    expect(simulate(balls.slice(0, 1), { dx: 0, dy: -100, power: 75 }).down).toEqual([0]);
  });
  it('requires an integer direction, power and a legal spot after a foul', () => {
    const s = opening();
    for (const invalid of [{ dx: 0 }, { dx: NaN }, { dy: .3 }, { power: 0 }, { power: 101 }, { cue: { x: 60, y: 60 } }]) {
      expect(pool.validateAction(s, { ...shot, ...invalid }, 'a', seats).ok).toBe(false);
    }
    expect(pool.validateAction(s, shot, 'b', seats).ok).toBe(false);
    const next = resolve(0, []).state;
    for (const cue of [{ x: 15, y: 15 }, { x: 694, y: 250 }, { x: 500, y: 16 }, { x: 1001, y: 3 }]) {
      expect(legalCue(next.balls, cue)).toBe(false);
    }
    expect(pool.validateAction(next, { ...shot, cue: { x: 100, y: 100 } }, 'b', seats).ok).toBe(true);
  });
  it('assigns by first legal pot and keeps a scoring player on the table', () => {
    const s = resolve(11, [11, 2]).state;
    expect(s.solids).toBe(1); expect(s.turn).toBe(0);
    expect(targets(s, 0).sort((a, b) => a - b)).toEqual([9, 10, 12, 13, 14, 15]);
    expect(resolve(9, [3], true, s).state.turn).toBe(1);
    expect(resolve(1, [9], true, s).state.foul).toBe('wrong');
    expect(resolve(1, [1, 0]).state.solids).toBeNull();
  });
  it('awards ball in hand for every foul and never leaves two cue balls', () => {
    for (const [foul, result] of Object.entries({ scratch: resolve(1, [0]), miss: resolve(0, []), rail: resolve(1, []), wrong: resolve(8, []) })) {
      expect(result.state).toMatchObject({ turn: 1, foul });
      expect(result.state.balls.filter(b => b.id === 0)).toHaveLength(1);
    }
    expect(resolve(1, [], true).state.foul).toBeNull();
  });
  it('requires the eight on a separate legal shot after clearing the group', () => {
    const s = resolve(1, [1, 2, 3, 4, 5, 6, 7]).state;
    expect(targets(s, 0)).toEqual([8]);
    expect(resolve(8, [8], false, s).winner).toBe(0);
    expect(resolve(8, [8, 0], false, s).winner).toBe(1);
    expect(resolve(1, [1, 8]).winner).toBe(1);
    expect(pool.onTimeout(s, 'a', seats)).toMatchObject({ winner: 'b', nextTurn: null });
  });
});
