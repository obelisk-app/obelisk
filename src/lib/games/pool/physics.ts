// World coordinates are independent of pixels. A tick is 1/120 second.
// Quantize each tick so replay doesn't depend on the renderer or its cadence.
export const W = 1000, H = 500, R = 15;
export const pockets = [[0, 0], [500, 0], [1000, 0], [0, 500], [500, 500], [1000, 500]];
export interface Ball { id: number; x: number; y: number }
export interface Shot { dx: number; dy: number; power: number; cue?: { x: number; y: number } }
type Moving = Ball & { vx: number; vy: number; gone: boolean };
const snap = (x: number) => Math.round(x * 10000) / 10000;
const sunk = (x: number, y: number) => (y < 27 || y > H - 27) &&
  pockets.some(([px, py]) => (px - x) ** 2 + (py - y) ** 2 < 27 ** 2);

export function rack(): Ball[] {
  const balls = [{ id: 0, x: 250, y: 250 }];
  let k = 0;
  for (let row = 0; row < 5; row++) for (let i = 0; i <= row; i++) {
    const id = [1, 10, 2, 3, 8, 12, 13, 4, 14, 5, 6, 15, 7, 9, 11][k++];
    balls.push({ id, x: 694 + row * 26.1, y: 250 + (i - row / 2) * 30.1 });
  }
  return balls;
}

export function legalCue(balls: Ball[], { x, y }: NonNullable<Shot['cue']>) {
  return Number.isInteger(x) && Number.isInteger(y) && x >= R && x <= W - R && y >= R && y <= H - R &&
    !sunk(x, y) && balls.every((b) => !b.id || (x - b.x) ** 2 + (y - b.y) ** 2 >= 4 * R * R);
}

function collide(a: Moving, b: Moving) {
  const dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy;
  if (d2 >= 4 * R * R || d2 === 0) return false;
  const shift = (2 * R / Math.sqrt(d2) - 1) / 2;
  a.x -= shift * dx; a.y -= shift * dy;
  b.x += shift * dx; b.y += shift * dy;
  const impulse = ((a.vx - b.vx) * dx + (a.vy - b.vy) * dy) / d2 * .988;
  if (impulse <= 0) return false;
  a.vx -= impulse * dx; a.vy -= impulse * dy;
  b.vx += impulse * dx; b.vy += impulse * dy;
  return true;
}

export function simulate(balls: Ball[], shot: Shot, capture?: (frame: Ball[]) => void) {
  const v = (1 + shot.power * .105) / Math.sqrt(shot.dx ** 2 + shot.dy ** 2);
  const bodies: Moving[] = balls.map(({ id, x, y }) => ({
    id, x: id ? x : shot.cue?.x ?? x, y: id ? y : shot.cue?.y ?? y,
    vx: id ? 0 : v * shot.dx, vy: id ? 0 : v * shot.dy, gone: false,
  }));
  const positions = () => bodies.filter((b) => !b.gone).map(({ id, x, y }) => ({ id, x, y }));
  const down: number[] = [];
  let hit = 0, rail = false;
  capture?.(positions());
  for (let tick = 0; tick < 600; tick++) {
    let moving = false;
    for (const b of bodies) {
      if (b.gone) continue;
      b.x += b.vx; b.y += b.vy;
      if (sunk(b.x, b.y)) { b.gone = true; down.push(b.id); continue; }
      if (b.x < R || b.x > W - R) {
        rail ||= !!hit;
        b.vx = (b.x < R ? 1 : -1) * Math.abs(b.vx) * .86;
        b.x = Math.max(R, Math.min(W - R, b.x));
      }
      if (b.y < R || b.y > H - R) {
        rail ||= !!hit;
        b.vy = (b.y < R ? 1 : -1) * Math.abs(b.vy) * .86;
        b.y = Math.max(R, Math.min(H - R, b.y));
      }
    }
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      if (b.gone) continue;
      for (let j = i + 1; j < bodies.length; j++) {
        const c = bodies[j];
        if (!c.gone && collide(b, c) && !hit && (!b.id || !c.id)) hit = b.id || c.id;
      }
      const speed = Math.sqrt(b.vx ** 2 + b.vy ** 2);
      const drag = speed > .025 ? .994 - .012 / speed : 0;
      b.vx = snap(b.vx * drag); b.vy = snap(b.vy * drag);
      b.x = snap(b.x); b.y = snap(b.y);
      moving ||= !!(b.vx || b.vy);
    }
    if (tick % 2 === 1) capture?.(positions());
    if (!moving) break;
  }
  return { balls: positions(), down, hit, rail };
}
