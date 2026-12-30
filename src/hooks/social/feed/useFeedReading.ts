import { useLayoutEffect, useRef, type RefObject } from 'react';
import { trackFeedReading, type ReadingPage } from '@/services/social/feed-reading';

export function useFeedReading(scroll: RefObject<HTMLElement | null> | undefined, key: string | null,
  view: string, page: ReadingPage) {
  const latest = useRef(page);
  const tracker = useRef<ReturnType<typeof trackFeedReading> | null>(null);
  useLayoutEffect(() => { latest.current = page; }, [page]);
  useLayoutEffect(() => {
    const node = scroll?.current;
    if (!node || !key) return;
    const active = trackFeedReading(node, key, view, () => latest.current);
    tracker.current = active;
    return () => { tracker.current = null; active.stop(); };
  }, [key, view, scroll]);
  useLayoutEffect(() => { tracker.current?.update(); }, [page]);
}
