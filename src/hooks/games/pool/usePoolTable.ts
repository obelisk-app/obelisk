import { useEffect, useRef, useState, useSyncExternalStore, type PointerEvent } from 'react';
import { useTranslations } from 'next-intl';
import type { DuelProps } from '@/types/games/table/duel';
import { targets, type PoolState } from '@/lib/games/pool/definition';
import { H, W, legalCue, simulate, type Ball } from '@/lib/games/pool/physics';
import { drawPool, feltPoint } from '@/utils/games/pool/draw-table';
import { shotMotion } from '@/utils/games/pool/shot-motion';
import { aimCue, grabCue } from '@/utils/games/pool/cue-drag';

function watchSize(update: () => void) {
  window.addEventListener('resize', update);
  return () => window.removeEventListener('resize', update);
}

// Keyed by table and turn. A new authoritative shot replaces the aim draft.
export function usePoolTable({ session, mySeats, seatLabel, busy, onAction, onRevealChange }: DuelProps) {
  const s = session.state as PoolState;
  const t = useTranslations();
  const canvas = useRef<HTMLCanvasElement>(null);
  const vertical = useSyncExternalStore(watchSize, () => window.innerHeight > window.innerWidth, () => false);
  const [angle, setAngle] = useState(0);
  const [power, setPower] = useState(s.last ? 58 : 100);
  const [cue, setCue] = useState<{ x: number; y: number }>();
  const [placing, setPlacing] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const [playing, setPlaying] = useState(!!s.last);
  const drag = useRef<{ id: number; grab: ReturnType<typeof grabCue> } | null>(null);
  const [held, setHeld] = useState(false);
  const mine = !!session.currentTurn && mySeats.includes(session.currentTurn);
  const enabled = mine && !playing && !busy;
  const white = cue ?? s.balls.find((b) => !b.id)!;
  useEffect(() => {
    if (!playing || !s.last) return;
    const ctx = canvas.current?.getContext('2d');
    const frames: Ball[][] = [];
    if (ctx && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) simulate(s.last.before, s.last.shot, (f) => frames.push(f));
    const start = performance.now();
    onRevealChange?.(true);
    let id = requestAnimationFrame(function show(now) {
      const time = Math.max(0, (now - start) * .09);
      if (time >= frames.length || !ctx) { setPlaying(false); return; }
      const motion = shotMotion(frames, time);
      drawPool(ctx, motion.balls, undefined, 0, false, false, motion);
      id = requestAnimationFrame(show);
    });
    return () => { cancelAnimationFrame(id); onRevealChange?.(false); };
  }, [s.last, playing, onRevealChange]);
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (ctx && !playing) drawPool(ctx, s.balls.map((b) => !b.id && cue ? { id: 0, ...cue } : b), mine ? angle : undefined, power, placing, held);
  }, [s.balls, cue, playing, mine, angle, power, placing, vertical, held]);
  useEffect(() => {
    drag.current = null;
    setHeld(false);
  }, [enabled, placing, vertical, session.id, session.turnIndex]);
  const release = (ev: PointerEvent<HTMLCanvasElement>) => {
    if (drag.current?.id !== ev.pointerId) return;
    drag.current = null;
    setHeld(false);
  };
  const pick = (ev: PointerEvent<HTMLCanvasElement>) => {
    if (!enabled || !ev.isPrimary) return;
    const down = ev.type === 'pointerdown';
    if (down && (ev.button !== 0 || drag.current)) return;
    const box = ev.currentTarget.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const point = feltPoint(box, ev.clientX, ev.clientY, vertical);
    if (placing && down) {
      const x = Math.round(point.x), y = Math.round(point.y);
      if (!legalCue(s.balls, { x, y })) return setInvalid(true);
      setCue({ x, y }); setPlacing(false); setInvalid(false);
      return;
    }
    if (!drag.current && !placing) {
      const scale = (vertical ? H + 80 : W + 80) / box.width;
      const tolerance = Math.min(44, Math.max(10, scale * (ev.pointerType === 'touch' ? 22 : 12)));
      const grab = grabCue(white, point, { angle, power }, tolerance);
      ev.currentTarget.style.cursor = grab.mode === 'felt' ? 'crosshair' : 'grab';
      if (!down) return;
      ev.currentTarget.setPointerCapture?.(ev.pointerId);
      drag.current = { id: ev.pointerId, grab };
      setHeld(grab.mode !== 'felt');
    }
    if (drag.current?.id !== ev.pointerId) return;
    if (!down && !ev.buttons) return release(ev);
    const aim = aimCue(white, point, drag.current.grab);
    if (aim) { setAngle(aim.angle); setPower(aim.power); }
  };
  const shoot = () => {
    if (!enabled || placing || !session.currentTurn) return;
    const theta = angle * Math.PI / 180;
    void onAction({ dx: Math.round(10000 * Math.cos(theta)), dy: Math.round(10000 * Math.sin(theta)), power, ...(cue && { cue }) }, session.currentTurn);
  };
  return {
    canvas, angle, power, playing, enabled, placing, pick, release, held, shoot, mine, setAngle, setPower,
    width: 2 * ((vertical ? H : W) + 80), height: 2 * ((vertical ? W : H) + 80),
    vertical, nudge: (steps: number) => setAngle((a) => ((Math.round(a * 10) + steps + 5400) % 3600 - 1800) / 10),
    toggle: () => { setPlacing(!placing); setInvalid(false); },
    foul: s.foul, showPots: !!s.last?.down.length,
    hint: invalid ? t('games.pool.invalid') : placing ? t('games.pool.place') : s.foul ? t('games.pool.foul', { reason: t(`games.pool.${s.foul}`) })
      : s.last?.down.length ? t('games.pool.potted', { balls: s.last.down.join(', ') }) : t('games.pool.tip'),
    seats: session.participants.map((seat, i) => ({
      seat, name: seatLabel(seat), active: session.currentTurn === seat,
      group: s.solids === null ? t('games.pool.open') : targets(s, i)[0] === 8 ? t('games.pool.eight') : t(s.solids === i ? 'games.pool.solids' : 'games.pool.stripes'),
      striped: s.solids !== null && s.solids !== i,
      left: s.solids === null ? [] : targets(s, i).sort((a, b) => a - b),
    })),
  };
}
