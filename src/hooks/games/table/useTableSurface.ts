import { useEffect, useRef, useState } from 'react';
import { ensureAudio, graph } from '@/lib/games/stacker/audio-graph';
import { startSynthMusic, stopSynthMusic } from '@/lib/games/stacker/audio-synth';

export function useTableSurface(game: string, onClose: () => void) {
  const [panel, setPanel] = useState<'help' | 'settings' | null>(null);
  const [target, setTarget] = useState<HTMLDivElement | null>(null);
  const [music, setMusic] = useState(false);
  const previous = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!panel) return;
    previous.current = document.activeElement as HTMLElement | null;
    document.querySelector<HTMLElement>('.game-panel header button')?.focus();
    return () => previous.current?.focus();
  }, [panel]);

  // Voice consent and keyboard bindings are separate dialogs above the table.
  const nested = () => document.querySelector('.game-voice-dialog, .game-keys-dialog');
  const closePanel = () => { if (!nested()) setPanel(null); };
  const close = () => { if (!nested() && !panel) onClose(); };

  useEffect(() => {
    if (game === 'stacker') return;
    const stop = () => { stopSynthMusic(); setMusic(false); };
    const hide = () => { if (document.hidden) stop(); };
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('pagehide', stop);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('pagehide', stop);
      stopSynthMusic();
    };
  }, [game]);
  const toggleMusic = () => {
    if (music) stopSynthMusic();
    else {
      if (!ensureAudio()) return;
      // The previous Stacker run may have muted its master gain.
      if (graph.master) graph.master.gain.value = 0.5;
      startSynthMusic();
    }
    setMusic(!music);
  };
  return { panel, setPanel, close, closePanel, target, setTarget, music, toggleMusic };
}
