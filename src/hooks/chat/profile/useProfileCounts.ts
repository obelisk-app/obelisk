import { useEffect, useRef, useState } from 'react';
import { useFormat } from '@/hooks/common/useFormat';

type Counts = { following: number | null; followers: number | null };

/** Only the full profile owns this read. A mounted but offscreen mobile
 * tab or pane must not request a social graph just because it exists. */
export function useProfileCounts(pubkey: string) {
  const ref = useRef<HTMLDivElement>(null);
  const [counts, setCounts] = useState<Counts | null>(null);
  const { formatNumber } = useFormat();
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const controller = new AbortController();
    const { signal } = controller;
    const load = async () => {
      try {
        const response = await fetch(`/api/profile-counts?pubkey=${encodeURIComponent(pubkey)}`, {
          signal, credentials: 'omit', referrerPolicy: 'no-referrer', priority: 'low',
        });
        if (!response.ok) throw new Error('Counts unavailable');
        const data: Counts = await response.json();
        if (!signal.aborted) setCounts(data);
      } catch {
        if (!signal.aborted) setCounts({ followers: null, following: null });
      }
    };
    const observer = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer?.disconnect();
      void load();
    });
    if (observer) observer.observe(node);
    else void load();
    return () => { observer?.disconnect(); controller.abort(); };
  }, [pubkey]);
  const number = (value?: number | null) => value != null && Number.isSafeInteger(value) && value >= 0
    ? formatNumber(value) : '–';
  return { ref, loading: !counts, following: number(counts?.following), followers: number(counts?.followers) };
}
