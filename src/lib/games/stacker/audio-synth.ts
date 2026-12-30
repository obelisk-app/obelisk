import { graph } from './audio-graph';

// Stacker's existing generated accompaniment, shared with the offline tables.
// It never opens a URL, uses an audio element or needs a microphone.
const SCALE = [0, 3, 5, 7, 10];
const ROOTS = [110, 110, 98, 87.31, 98];
let timer: ReturnType<typeof setInterval> | null = null;

export function startSynthMusic(): void {
  if (!graph.ctx || !graph.musicGain || timer) return;
  let step = 0;
  timer = setInterval(() => {
    const { ctx, musicGain } = graph;
    if (!ctx || !musicGain) return;
    const t = ctx.currentTime;
    const root = ROOTS[Math.floor(step / 16) % ROOTS.length];
    function note(hz: number, bass: boolean) {
      if (!ctx || !musicGain) return;
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = bass ? 'triangle' : 'square';
      osc.frequency.value = hz;
      env.gain.setValueAtTime(0, t);
      env.gain.linearRampToValueAtTime(bass ? 0.5 : 0.12, t + (bass ? 0.01 : 0.008));
      env.gain.exponentialRampToValueAtTime(0.001, t + (bass ? 0.28 : 0.14));
      osc.connect(env);
      env.connect(musicGain);
      osc.start(t);
      osc.stop(t + (bass ? 0.3 : 0.16));
    }
    if (step % 4 === 0) note(root / 2, true);
    const degree = SCALE[(step * 3) % SCALE.length];
    note(root * (step % 8 < 4 ? 2 : 4) * Math.pow(2, degree / 12), false);
    step++;
  }, 150);
}

export function stopSynthMusic(): void {
  if (timer) clearInterval(timer);
  timer = null;
}
