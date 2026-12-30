import { useLayoutEffect, useState } from 'react';

/** Measure the actual grid slot, after safe insets, controls and player names have laid out. */
export function useBoardSpace() {
  const [slot, ref] = useState<HTMLDivElement | null>(null);
  const [box, setBox] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    if (!slot) return;
    const measure = () => {
      const width = slot.clientWidth, height = slot.clientHeight;
      setBox(old => old.width === width && old.height === height ? old : { width, height });
    };
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(slot);
    return () => observer.disconnect();
  }, [slot]);
  return { ...box, ref };
}
