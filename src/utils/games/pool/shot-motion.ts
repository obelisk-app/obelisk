import { pockets, R, type Ball } from '@/lib/games/pool/physics';

/** World-space replay only. Match by number since a pot shifts every later index. */
export function shotMotion(frames: Ball[][], time: number) {
  const index = Math.floor(time), part = time - index;
  const current = frames[index];
  const next = frames[index + 1] ?? current;
  const balls = current.map(a => {
    const b = next.find(n => n.id === a.id);
    return b ? { id: a.id, x: a.x + part * (b.x - a.x), y: a.y + part * (b.y - a.y) } : a;
  });
  const trails: { from: Ball; to: Ball; speed: number }[] = [];
  const sparks: { x: number; y: number; age: number; pot: boolean }[] = [];
  const before = frames[index - 1] ?? current;
  for (const b of balls) {
    const from = before.find(n => n.id === b.id);
    if (!from) continue;
    const speed = Math.hypot(b.x - from.x, b.y - from.y);
    if (speed > 5) trails.push({ from, to: b, speed });
  }
  // Derive effects from the last 200 ms, including skipped display frames.
  for (let i = index; i > Math.max(0, index - 18); i--) {
    const prev = frames[i - 1], frame = frames[i];
    for (const a of prev) {
      const b = frame.find(n => n.id === a.id);
      if (!b) {
        const pocket = pockets.find(([x, y]) => Math.hypot(a.x - x, a.y - y) <= 52);
        if (pocket) sparks.push({ x: pocket[0], y: pocket[1], age: (time - i) / 18, pot: true });
        continue;
      }
      if (time - i >= 9 || sparks.length >= 8) continue;
      const prior = frames[i - 2]?.find(n => n.id === a.id);
      if (!prior || Math.hypot(prior.x + b.x - 2 * a.x, prior.y + b.y - 2 * a.y) < 5) continue;
      const near = frame.find(n => n.id !== b.id && (n.x - b.x) ** 2 + (n.y - b.y) ** 2 < (2 * R + 5) ** 2);
      if (!near) continue;
      const x = (near.x + b.x) / 2, y = (near.y + b.y) / 2;
      if (!sparks.some(s => Math.hypot(s.x - x, s.y - y) < R)) sparks.push({ x, y, age: (time - i) / 9, pot: false });
    }
  }
  return { balls, trails, sparks };
}
