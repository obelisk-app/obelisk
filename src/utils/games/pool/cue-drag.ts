import { R } from '@/lib/games/pool/physics';

type Point = { x: number; y: number };
type Aim = { angle: number; power: number };
type Drag = Aim & { mode: 'shaft' | 'ball' | 'felt'; offset: number; radius: number };

export function cueSpan(power: number) {
  const tip = R + 5 + power * .26;
  return { tip, butt: tip + 335 };
}

// The player can pick up the stick slightly off centre. Keep that offset through
// the whole drag, including across ±180 degrees and outside the canvas.
export function grabCue(white: Point, point: Point, aim: Aim, tolerance: number): Drag {
  const dx = white.x - point.x, dy = white.y - point.y;
  const theta = aim.angle * Math.PI / 180;
  const along = dx * Math.cos(theta) + dy * Math.sin(theta);
  const across = dy * Math.cos(theta) - dx * Math.sin(theta);
  const radius = Math.hypot(dx, dy);
  const { tip, butt } = cueSpan(aim.power);
  const near = Math.hypot(across, Math.max(tip - along, along - butt, 0)) <= tolerance;
  const mode = radius <= R ? 'ball' : near && along > R ? 'shaft' : 'felt';
  const offset = mode === 'shaft' ? Math.atan2(across, along) : 0;
  return { ...aim, mode, offset, radius };
}

export function aimCue(white: Point, point: Point, drag: Drag): Aim | null {
  const dx = point.x - white.x, dy = point.y - white.y;
  const radius = Math.hypot(dx, dy);
  if (radius <= R) return null;
  const direct = drag.mode === 'felt';
  const radians = direct ? Math.atan2(dy, dx) : Math.atan2(-dy, -dx) - drag.offset;
  const angle = ((Math.round(radians * 1800 / Math.PI) + 5400) % 3600 - 1800) / 10;
  const delta = radius - drag.radius;
  // Ignore small radial drift while rotating the cue. Pulling back from the
  // ball also works when the shaft runs off the edge of the table.
  const pull = Math.sign(delta) * Math.max(0, Math.abs(delta) - 9);
  const power = drag.mode === 'ball' ? (radius - R) / 2 : direct ? drag.power : drag.power + pull / 2;
  return { angle, power: Math.max(1, Math.min(100, Math.round(power))) };
}
