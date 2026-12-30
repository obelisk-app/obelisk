import { describe, expect, it } from 'vitest';
import { aimCue, cueSpan, grabCue } from '@/utils/games/pool/cue-drag';
import { feltPoint } from '@/utils/games/pool/draw-table';

const white = { x: 250, y: 250 };
const initial = { angle: 0, power: 50 };
const stick = grabCue(white, { x: 100, y: 250 }, initial, 12);

describe('aiming with the cue', () => {
  it('turns the shot away from the shaft and toward a point on the cloth', () => {
    const point = { x: 250, y: 100 };
    const felt = grabCue(white, point, initial, 12);
    expect(aimCue(white, point, stick)).toEqual({ angle: 90, power: 50 });
    expect(aimCue(white, point, felt)).toEqual({ angle: -90, power: 50 });
  });
  it('keeps a slightly off-center grip in place even when crossing the angle boundary', () => {
    const grip = { x: 410, y: 265 };
    const aim = { angle: 179.9, power: 30 };
    const grab = grabCue(white, grip, aim, 25);
    expect(grab.mode).toBe('shaft');
    expect(aimCue(white, grip, grab)).toEqual(aim);
    expect(aimCue(white, { x: 410, y: 267 }, grab)?.angle).toBe(-179.4);
  });
  it('ignores drift while rotating and bounds the power when pulled past the table', () => {
    expect(aimCue(white, { x: 98, y: 250 }, stick)).toEqual(initial);
    expect(aimCue(white, { x: -40, y: 250 }, stick)?.power).toBe(100);
    expect(aimCue(white, { x: 215, y: 250 }, stick)?.power).toBe(1);
    expect(aimCue(white, white, stick)).toBeNull();
  });
  it('can pull from the ball when the shaft is against a rail', () => {
    const grab = grabCue(white, white, initial, 12);
    expect(aimCue(white, { x: 250, y: 365 }, grab)).toEqual({ angle: -90, power: 50 });
  });
  it('limits grabbing to the painted length of the cue', () => {
    const end = white.x - cueSpan(50).butt;
    expect(grabCue(white, { x: end, y: 250 }, initial, 12).mode).toBe('shaft');
    expect(grabCue(white, { x: end - 14, y: 250 }, initial, 12).mode).toBe('felt');
  });
  it('maps both screen orientations into the same world coordinates', () => {
    const box = { left: 3, top: 6, width: 540, height: 290 };
    const a = feltPoint(box, 73, 151, false);
    const b = feltPoint({ ...box, width: 290, height: 540 }, 148, 476, true);
    for (const point of [a, b]) expect(grabCue(white, point, initial, 12).mode).toBe('shaft');
  });
});
