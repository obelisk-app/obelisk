'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import {
  getChannelScrollPosition,
  rememberChannelScrollPosition,
  restoreChannelScrollPosition,
} from '@/utils/chat/timeline/channel-scroll-position';
import { CHANNEL_SCROLL_NEAR_BOTTOM_PX } from '@/constants/chat/timeline';

interface UseChannelScrollPositionOptions {
  readonly scrollKey: string | null;
  readonly scrollRef: RefObject<HTMLElement | null>;
  readonly itemCount: number;
  readonly disabled?: boolean;
  readonly initialAnchorKey?: string | null;
  readonly getInitialAnchorElement?: () => HTMLElement | null;
  readonly ignoreSavedOnInitialRestore?: boolean;
  readonly nearBottomPx?: number;
  readonly onNearBottomChange?: (nearBottom: boolean) => void;
}

export function useChannelScrollPosition({
  scrollKey,
  scrollRef,
  itemCount,
  disabled = false,
  initialAnchorKey = null,
  getInitialAnchorElement,
  ignoreSavedOnInitialRestore = false,
  nearBottomPx = CHANNEL_SCROLL_NEAR_BOTTOM_PX,
  onNearBottomChange,
}: UseChannelScrollPositionOptions) {
  const restoreRef = useRef<(() => void) | null>(null);
  const hasItems = itemCount > 0;
  const restoredKeyRef = useRef<string | null>(null);
  const skippedEntry = useRef(false);
  const onNearBottomChangeRef = useRef(onNearBottomChange);
  const getInitialAnchorElementRef = useRef(getInitialAnchorElement);
  // Written at commit, before the restore layout effect below reads it;
  // callers pass inline arrows, so the ref keeps their identity out of the
  // restore effect's dependencies.
  useLayoutEffect(() => {
    getInitialAnchorElementRef.current = getInitialAnchorElement;
  });

  useEffect(() => {
    onNearBottomChangeRef.current = onNearBottomChange;
  }, [onNearBottomChange]);

  useLayoutEffect(() => {
    if (!scrollKey) return;
    // The element that scrolled under this key, captured when the key became
    // active: both hosts render the scroller themselves without a channel
    // key, so it is the same node at cleanup, but a remount would otherwise
    // hand the cleanup `null`.
    const el = scrollRef.current;
    return () => {
      if (el) rememberChannelScrollPosition(scrollKey, el, nearBottomPx);
    };
  }, [nearBottomPx, scrollKey, scrollRef]);

  useLayoutEffect(() => {
    restoreRef.current = null;
    if (!scrollKey) {
      restoredKeyRef.current = null;
      return;
    }

    if (disabled) {
      if (restoredKeyRef.current !== scrollKey) skippedEntry.current = true;
      restoredKeyRef.current = scrollKey;
      return;
    }

    skippedEntry.current = false;
    if (itemCount <= 0) return;

    const applyRestore = () => {
      const el = scrollRef.current;
      if (!el) return;
      const result = restoreChannelScrollPosition(scrollKey, el, nearBottomPx, {
        initialAnchorElement: getInitialAnchorElementRef.current?.() ?? null,
        ignoreSaved: ignoreSavedOnInitialRestore,
      });
      onNearBottomChangeRef.current?.(result.nearBottom);
      if (result.complete) restoredKeyRef.current = scrollKey;
    };

    restoreRef.current = applyRestore;

    let frame: number | null = null;
    if (restoredKeyRef.current !== scrollKey) {
      applyRestore();
      frame = requestAnimationFrame(applyRestore);
    }

    return () => {
      if (frame !== null) cancelAnimationFrame(frame);
    };
  }, [disabled, ignoreSavedOnInitialRestore, initialAnchorKey, itemCount, nearBottomPx, scrollKey, scrollRef]);

  // Keep one resize subscription per conversation. Re-observing every row on
  // every append made a growing history do quadratic observer setup work.
  // Child-list mutations attach only new rows; nested media still resizes its
  // observed row, so images and expanded previews keep bottom lock intact.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el || !scrollKey || disabled || !hasItems || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      const saved = getChannelScrollPosition(scrollKey);
      // ResizeObserver reports an initial observation when a jump ends. A
      // nearby result should stay centered until content actually resizes.
      if (!saved || (saved.nearBottom && (saved.scrollHeight !== el.scrollHeight || saved.clientHeight !== el.clientHeight))) {
        restoreRef.current?.();
      }
    });
    observer.observe(el);
    for (const child of el.children) observer.observe(child);
    const mutations = new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.removedNodes) {
          if (node instanceof Element) observer.unobserve(node);
        }
      }
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node instanceof Element && node.parentElement === el) observer.observe(node);
        }
      }
    });
    mutations.observe(el, { childList: true });
    return () => {
      mutations.disconnect();
      observer.disconnect();
    };
  }, [disabled, hasItems, scrollKey, scrollRef]);

  useEffect(() => {
    if (!scrollKey) return;
    const el = scrollRef.current;
    if (!el) return;

    const onScroll = () => {
      const snapshot = rememberChannelScrollPosition(scrollKey, el, nearBottomPx);
      if (snapshot) onNearBottomChangeRef.current?.(snapshot.nearBottom);
    };

    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, [nearBottomPx, scrollKey, scrollRef]);

  // A missed jump on entry still needs the initial anchor. In an open chat
  // leave the reader where they were when they clicked the missing reply.
  return useCallback(() => { if (skippedEntry.current) restoredKeyRef.current = null; }, []);
}
