import { expect, it } from 'vitest';
import { shotMotion } from '@/utils/games/pool/shot-motion';
import { rack, simulate, type Ball } from '@/lib/games/pool/physics';

it('tracks ball numbers through a pot, even when the renderer misses that frame', () => {
  const frames = [[{ id: 3, x: 24, y: 25 }, { id: 9, x: 214, y: 25 }], [{ id: 9, x: 223, y: 25 }], [{ id: 9, x: 229, y: 25 }]];
  expect(shotMotion(frames, .5).balls[1]).toEqual({ id: 9, x: 218.5, y: 25 });
  expect(shotMotion(frames, 1.5).balls).toEqual([{ id: 9, x: 226, y: 25 }]);
  expect(shotMotion(frames, 2).sparks).toContainEqual(expect.objectContaining({ x: 0, y: 0, pot: true }));
});

it('shows the impact of a break and leaves the simulation intact', () => {
  const frames: Ball[][] = [];
  const shot = { power: 100, dx: 10000, dy: 0 };
  const result = simulate(rack(), shot, frame => frames.push(frame));
  const original = JSON.stringify(frames);
  const motion = frames.map((_, i) => shotMotion(frames, i + .5));
  expect(motion.some(m => m.trails.length)).toBe(true);
  expect(motion.some(m => m.sparks.some(s => !s.pot))).toBe(true);
  expect(JSON.stringify(frames)).toEqual(original);
  expect(result).toEqual(simulate(rack(), shot));
});
