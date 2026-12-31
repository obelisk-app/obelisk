import { H, W, R, pockets, type Ball } from '@/lib/games/pool/physics';
import { cueSpan } from './cue-drag';
import type { shotMotion } from './shot-motion';

const colors = ['#10111b', '#ffcb21', '#295df0', '#e63541', '#7533c7', '#ff721c', '#138d3b', '#98203c'];

/** Inverse of the felt transform. In portrait the break travels up the screen. */
export function feltPoint(box: Pick<DOMRect, 'width' | 'height' | 'left' | 'top'>, x: number, y: number, vertical: boolean) {
  const u = (x - box.left) / box.width, v = (y - box.top) / box.height;
  return { x: (vertical ? 1 - v : u) * (W + 80) - 40, y: (vertical ? u : v) * (H + 80) - 40 };
}

export function ballColor(id: number) { return colors[id % 8]; }

export function drawPool(ctx: CanvasRenderingContext2D, balls: Ball[], angle?: number, power = 0, placing = false, held = false, motion?: ReturnType<typeof shotMotion>) {
  const vertical = ctx.canvas.height > ctx.canvas.width;
  if (vertical) ctx.setTransform(0, -2, 2, 0, 80, 2 * (W + 40));
  else ctx.setTransform(2, 0, 0, 2, 80, 80);
  const disk = (x: number, y: number, r: number, color: string | CanvasGradient) => {
    ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI); ctx.fillStyle = color; ctx.fill();
  };
  const wood = ctx.createLinearGradient(0, -40, 160, H + 40);
  for (const [at, tone] of [[0,'#985333'],[.28,'#49221a'],[.52,'#703823'],[.78,'#a15d36'],[1,'#51261b']] as const) wood.addColorStop(at,tone);
  ctx.fillStyle = '#31190e'; ctx.fillRect(-40, -40, W + 80, H + 80);
  ctx.fillStyle = wood; ctx.fillRect(-37, -37, W + 74, H + 74);
  ctx.lineWidth = 1.4; ctx.strokeStyle = '#ffdd9c9e'; ctx.strokeRect(-35, -35, W + 70, H + 70);
  ctx.fillStyle = '#052f2e'; ctx.fillRect(-18, -18, W + 36, H + 36);
  const felt = ctx.createRadialGradient(480, 220, 30, 500, 250, 570);
  felt.addColorStop(0, '#1a9283'); felt.addColorStop(.65, '#117768'); felt.addColorStop(1, '#075950');
  ctx.fillStyle = felt; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#ffffff32'; ctx.fillRect(250, 0, 1.4, H);
  ctx.strokeStyle = '#ffffff32'; ctx.beginPath(); ctx.arc(250, 250, 87, Math.PI / 2, 1.5 * Math.PI); ctx.stroke();
  for (const x of [250, 694]) disk(x, 250, 3, '#fff9');
  function cushion(x: number, y: number, turn: number) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(turn);
    const rail = ctx.createLinearGradient(0, -16, 0, 12);
    rail.addColorStop(0, '#0f7163'); rail.addColorStop(.35, '#28a28d'); rail.addColorStop(.47, '#095047'); rail.addColorStop(.55, '#0c6355'); rail.addColorStop(1, '#00241f00');
    ctx.fillStyle = rail; ctx.beginPath(); ctx.moveTo(25, -16); ctx.lineTo(475, -16);
    ctx.lineTo(462, 12); ctx.lineTo(38, 12); ctx.closePath(); ctx.fill();
    for (const i of [125, 250, 375]) {
      ctx.save(); ctx.translate(i, -26); ctx.rotate(Math.PI / 4); ctx.fillStyle = '#faeaca';ctx.fillRect(-3, -3, 6, 6);ctx.restore();
    }
    ctx.restore();
  }
  cushion(0, 0, 0); cushion(500, 0, 0); cushion(W, 0, Math.PI / 2);
  cushion(W, H, Math.PI); cushion(500, H, Math.PI); cushion(0, H, -Math.PI / 2);
  for (const [x, y] of pockets) {
    disk(x, y, 36, '#281a18'); disk(x, y, 34, '#b48c54'); disk(x, y, 31, '#1c2125'); disk(x, y, 27, '#05060b');
    ctx.strokeStyle = '#717679'; ctx.beginPath();ctx.arc(x,y,29,.1,Math.PI-.1);ctx.stroke();
  }
  if (motion) {
    ctx.save();
    ctx.lineCap = 'round';
    for (const { from, to, speed } of motion.trails) {
      const x = 2 * from.x - to.x, y = 2 * from.y - to.y;
      const streak = ctx.createLinearGradient(x, y, to.x, to.y);
      streak.addColorStop(0, '#ffffff00'); streak.addColorStop(1, to.id ? ballColor(to.id) : '#faffff');
      ctx.globalAlpha = Math.min(.58, speed / 48); ctx.strokeStyle = streak; ctx.lineWidth = R;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(to.x, to.y); ctx.stroke();
    }
    ctx.restore();
  }
  for (const b of balls) {
    const { id } = b, x = 0, y = 0;
    ctx.save(); ctx.translate(b.x,b.y); if (vertical) ctx.rotate(Math.PI / 2);
    disk(2, 4, R + 1, '#001a1977');
    disk(x, y, R, id && id <= 8 ? ballColor(id) : '#fcfbef');
    if (id > 8) {
      ctx.save(); ctx.clip(); ctx.fillStyle = ballColor(id); ctx.fillRect(x - R, y - 8, R * 2, 16); ctx.restore();
    }
    if (id) {
      disk(x, y, 8.5, '#fffefa');
      ctx.textAlign = 'center'; ctx.font = 'bold 13px sans-serif'; ctx.fillStyle = '#11131d'; ctx.fillText(String(id), x, y + 4.5);
    }
    const gloss = ctx.createRadialGradient(x - 6, y - 7, 0, x, y, R);
    gloss.addColorStop(0, '#ffffffaa'); gloss.addColorStop(.35, '#ffffff00'); gloss.addColorStop(.75, '#00000000'); gloss.addColorStop(1, '#00000056');
    disk(x, y, R, gloss);
    disk(-5, -9, 2.3, '#ffffffdd'); disk(-1, -10, 1, '#ffffffaa');
    ctx.restore();
  }
  if (motion) {
    ctx.save();
    ctx.lineCap = 'round';
    for (const { x, y, age, pot } of motion.sparks) {
      const r = (pot ? 26 : 3) + Math.sqrt(age) * (pot ? 26 : 14);
      ctx.globalAlpha = 1 - age; ctx.strokeStyle = pot ? '#ffdf7d' : '#e7ffff'; ctx.lineWidth = pot ? 3.5 : 1.7;
      ctx.beginPath();
      if (pot) ctx.arc(x, y, r - 6, 0, Math.PI * 2);
      const count = pot ? 14 : 6;
      for (let i = 0; i < count; i++) {
        const a = 2 * Math.PI * i / count + .22;
        const d = r + (1 - age) * (i % 2 ? 10 : 5);
        ctx.moveTo(x + r * Math.cos(a), y + r * Math.sin(a)); ctx.lineTo(x + d * Math.cos(a), y + d * Math.sin(a));
      }
      ctx.stroke();
    }
    ctx.restore();
  }
  const cue = balls.find((b) => b.id === 0);
  if (!cue || angle === undefined) return;
  ctx.save(); ctx.translate(cue.x, cue.y); ctx.rotate(angle * Math.PI / 180);
  if (!placing) {
    const dx = Math.cos(angle * Math.PI / 180), dy = Math.sin(angle * Math.PI / 180);
    let distance = Math.min((dx > 0 ? W - R - cue.x : R - cue.x) / (dx || -1e-9), (dy > 0 ? H - R - cue.y : R - cue.y) / (dy || -1e-9));
    for (const b of balls) {
      const x = b.x - cue.x, y = b.y - cue.y, along = dx * x + dy * y, side = dx * y - dy * x;
      if (along > 0 && Math.abs(side) < 2 * R) distance = Math.min(distance, along - Math.sqrt(4 * R * R - side * side));
    }
    ctx.strokeStyle = '#ffffffb0'; ctx.lineWidth = 2.5; ctx.setLineDash([8, 7]); ctx.beginPath();
    ctx.moveTo(R, 0); ctx.lineTo(distance, 0); ctx.stroke(); ctx.setLineDash([]);
    disk(distance, 0, R, '#ffffff35'); ctx.stroke();
    const span = cueSpan(power), tip = -span.tip;
    if (held) {
      ctx.fillStyle = '#b4f95366'; ctx.fillRect(-span.butt - 2, -10, span.butt - span.tip + 4, 20);
    }
    const maple = ctx.createLinearGradient(0,-6,0,6);
    maple.addColorStop(0,'#87502e'); maple.addColorStop(.38,'#fff3cb'); maple.addColorStop(1,'#ba7944');
    ctx.fillStyle=maple;ctx.fillRect(-span.butt,-5,span.butt - span.tip,10);
    ctx.fillStyle='#15273e';ctx.fillRect(-span.butt,-6,204,12);
    ctx.fillStyle='#edbd78';for (const x of [136,144,180,184]) ctx.fillRect(tip-x,-6,3,12);
    ctx.fillStyle='#fcf7e8';ctx.fillRect(tip - 16,-5,14,10);ctx.fillStyle='#81cee6';ctx.fillRect(tip - 4,-5,4,10);
  } else {
    ctx.strokeStyle = '#bdff43'; ctx.lineWidth = 4; disk(0, 0, 24, '#ffffff18'); ctx.stroke();
  }
  ctx.restore();
}
