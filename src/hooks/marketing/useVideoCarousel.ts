import { useRef, useState, type TouchEvent } from 'react';
import { LANDING_VIDEOS } from '@/constants/marketing/videos';

export function useVideoCarousel() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [index, setIndex] = useState(0);
  const [started, setStarted] = useState(false);
  const start = useRef<{ x: number; y: number } | null>(null);
  const select = (target: number) => {
    if (target === index || target < 0 || target >= LANDING_VIDEOS.length) return;
    if (videoRef.current && !videoRef.current.paused) videoRef.current.pause();
    setStarted(false);
    setIndex(target);
  };
  const play = () => {
    const video = videoRef.current;
    if (!video) return;
    setStarted(true);
    void video.play().catch(() => { if (videoRef.current === video) setStarted(false); });
  };
  return {
    index, videoRef, select, started, play,
    previous: () => select(index - 1), next: () => select(index + 1),
    onTouchStart: (event: TouchEvent) => {
      const touch = event.touches[0];
      start.current = event.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null;
    },
    onTouchEnd: (event: TouchEvent) => {
      if (!start.current) return;
      const dx = event.changedTouches[0].clientX - start.current.x;
      const dy = event.changedTouches[0].clientY - start.current.y;
      start.current = null;
      if (Math.abs(dx) > Math.max(50, Math.abs(dy))) select(index + (dx < 0 ? 1 : -1));
    },
  };
}
