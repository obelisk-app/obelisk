import { useCallback, useEffect, useRef, type MouseEvent } from 'react';
import { useTranslations } from 'next-intl';
import type { JsMessage } from '@/services/nostr-bridge';
import { useMessageAuthor } from '@/hooks/chat/message/useMessageAuthor';
import { displayNameFor } from '@/utils/identity/display-name';
import {
  useMessageModeration,
  useMessageReactions,
  type GroupedReaction,
  type MessageReactionInput,
} from '@/hooks/chat/message/useMessageActions';
import { moderationLabelsFrom } from '@/utils/chat/message/moderation-labels';
import { flashMobileMessage } from '@/services/shell/mobile/message-flash';
import { useChatStore } from '@/store/chat';

/** A touch held this long opens the message's action sheet. */
const LONG_PRESS_MS = 500;

// Chrome can retarget the synthetic click to a button in the new sheet.
// A native, non-passive listener can cancel it on the original touch target.
function consumeRelease(e: TouchEvent) {
  if (e.cancelable) e.preventDefault();
}

/**
 * One phone message tile: its author, the reactions and their toggles, the
 * 500ms long-press (and right-click) for the action sheet, the jump to the
 * quoted message, and retry / dismiss for a failed send.
 */
export function useChannelMessage({
  msg, parent, groupId, reactions, myPubkey, isAdmin, onLongPress,
}: {
  msg: JsMessage;
  parent?: JsMessage | null;
  groupId: string;
  reactions: ReadonlyArray<MessageReactionInput>;
  myPubkey: string | null;
  isAdmin: boolean;
  onLongPress: (message: JsMessage) => void;
}) {
  const t = useTranslations();
  const meta = useMessageAuthor(msg.pubkey);
  const { grouped, toggle } = useMessageReactions(msg, groupId, reactions, myPubkey);
  const { retry, dismissFailed } = useMessageModeration(msg, groupId, isAdmin, msg.pubkey === myPubkey, moderationLabelsFrom(t));

  const press = useRef<{ node: HTMLElement; timer: number; opened: boolean } | null>(null);
  const cancelPress = useCallback(() => {
    const held = press.current;
    if (!held) return;
    window.clearTimeout(held.timer);
    held.node.removeEventListener('touchend', consumeRelease);
    press.current = null;
  }, []);
  useEffect(() => cancelPress, [cancelPress, groupId, msg.id, myPubkey]);
  const showActions = () => {
    const held = press.current;
    if (held?.opened) return;
    if (held) {
      window.clearTimeout(held.timer);
      held.opened = true;
      held.node.addEventListener('touchend', consumeRelease, { once: true, passive: false });
    }
    onLongPress(msg);
  };

  return {
    meta,
    name: displayNameFor(msg.pubkey, meta),
    grouped,
    /** A tap adds or takes back only the viewer's own reaction. */
    toggleReaction: (r: GroupedReaction) =>
      void toggle(r.emoji, r.customEmojis, r.myReactionId),
    startPress: ({ currentTarget, touches }: React.TouchEvent<HTMLDivElement>) => {
      cancelPress();
      if (touches.length !== 1) return;
      press.current = { node: currentTarget, timer: window.setTimeout(showActions, LONG_PRESS_MS), opened: false };
    },
    movePress: () => { if (!press.current?.opened) cancelPress(); },
    cancelPress,
    onContextMenu: (e: MouseEvent) => {
      e.preventDefault();
      showActions();
    },
    /** The reply quote's tap: scroll to the quoted message, without the tap reaching the tile. */
    jumpToParent: (e: MouseEvent) => {
      e.stopPropagation();
      if (parent) flashMobileMessage(e.currentTarget, parent.id);
      else if (msg.replyToId) useChatStore.getState().requestJump(groupId, msg.replyToId);
    },
    retry,
    dismissFailed,
  };
}
