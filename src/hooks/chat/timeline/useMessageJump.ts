'use client';

import { useLayoutEffect, useRef, type RefObject } from 'react';
import { useTranslations } from 'next-intl';
import { useBridge, type JsMessage } from '@/services/nostr-bridge';
import { landOnMessage } from '@/services/chat/timeline/message-flash';
import { useToastStore } from '@/store/feedback/toast';

/** One jump per destination. An old search hit may never appear in the
 * live window. Look it up by ID on the current channel's relay only, and
 * let normal scroll restoration resume if the message is unavailable. */
export function useMessageJump({ root, target, messages, relay, groupId, scrollKey, nearBottomPx, consume }: {
  root: RefObject<HTMLElement | null>;
  target: string | null;
  messages: readonly JsMessage[];
  relay: string;
  groupId: string;
  scrollKey: string | null;
  nearBottomPx: number;
  consume: (landed: boolean) => void;
}) {
  const bridge = useBridge();
  const t = useTranslations();
  const finish = useRef(consume);
  useLayoutEffect(() => { finish.current = consume; });
  const loaded = !!target && messages.some(m => m.id === target);
  useLayoutEffect(() => {
    if (!target || !scrollKey || !relay || (!loaded && !bridge) || (bridge && bridge.currentRelayUrl.get() !== relay)) return;
    let active = true;
    let observer: MutationObserver | undefined;
    const stop = () => {
      active = false;
      observer?.disconnect();
      window.clearTimeout(timer);
    };
    const unavailable = () => {
      if (!active || (bridge && bridge.currentRelayUrl.get() !== relay)) return;
      stop();
      useToastStore.getState().pushToast({ title: t('shell.search.unavailable'), body: '' });
      finish.current(false);
    };
    const land = () => {
      if (!active || (bridge && bridge.currentRelayUrl.get() !== relay)) return false;
      if (!landOnMessage(root.current, target, scrollKey, nearBottomPx)) return false;
      stop();
      finish.current(true);
      return true;
    };
    const timer = window.setTimeout(unavailable, 10_000);
    if (loaded) {
      if (land()) return;
      // The data can precede a lazy-mounted timeline. Only watch while a
      // resolved row is missing, and always query the owning scroller.
      observer = new MutationObserver(land);
      observer.observe(root.current ?? document.body, { childList: true, subtree: !root.current });
    } else if (bridge) {
      // A stream can satisfy the request first. Unrelated appends don't
      // restart the lookup, and changing destination cancels the callback.
      void bridge.ensureGroupMessage(groupId, target).then(found => {
        if (!found && !land()) unavailable();
      }, unavailable);
    }
    return stop;
  }, [bridge, groupId, loaded, nearBottomPx, relay, root, scrollKey, t, target]);
}
