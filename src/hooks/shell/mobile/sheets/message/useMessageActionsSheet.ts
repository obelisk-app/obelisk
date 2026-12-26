import { useMyPubkey } from '@/hooks/session/useSession';
import { useRecentReactions } from '@/hooks/chat/picker/useRecentReactions';
import { quickReactions } from '@/services/chat/picker/recent-emojis';
import { topReactors } from '@/utils/shell/panes/message/hover-cards';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useCurrentRelayUrl, useReactions, useUserMetadata } from '@/services/nostr-bridge';
import { displayNameFor } from '@/utils/identity/display-name';
import type { PickedCustomEmoji } from '@/types/chat/picker';
import { useMessageModeration, useMessageReactions } from '@/hooks/chat/message/useMessageActions';
import { moderationLabelsFrom } from '@/utils/chat/message/moderation-labels';
import {
  copyQuietly,
  emitMobileReaction,
  requestMobileReply,
} from '@/services/shell/mobile/message-actions';
import { MORE_REACTIONS } from '@/constants/shell/mobile';

export interface MobileActionMessage {
  id: string;
  pubkey: string;
  content: string;
  groupId?: string;
  canModerate?: boolean;
  canDeleteOwn?: boolean;
}

/**
 * The phone message-actions sheet: who wrote it, the emoji picker toggle,
 * and the actions. Each one that is done closes the sheet; deleting closes
 * it only once the confirmation went through.
 */
export function useMessageActionsSheet(msg: MobileActionMessage, close: () => void) {
  const t = useTranslations();
  const owner = useMyPubkey();
  const recent = useRecentReactions(owner, useCurrentRelayUrl());
  const reactions = useReactions(msg.groupId ?? null);
  const { grouped, myReactedEmojis, toggle } = useMessageReactions(msg, msg.groupId ?? '', reactions[msg.id] ?? [], owner);
  const meta = useUserMetadata(msg.pubkey);
  const [pickerOpen, setPickerOpen] = useState(false);
  const { canDelete, deleteMessage: confirmAndDelete } = useMessageModeration(
    msg, msg.groupId, !!msg.canModerate, !!msg.canDeleteOwn, moderationLabelsFrom(t),
  );
  const react = (emoji: string, custom?: PickedCustomEmoji) => {
    const mine = grouped.find(r => r.emoji === emoji && r.mine);
    if (mine) void toggle(emoji, mine.customEmojis, mine.myReactionId);
    else emitMobileReaction(msg, emoji, custom);
    close();
  };
  return {
    recent, myReactedEmojis,
    canZap: msg.pubkey !== owner,
    quickReactions: quickReactions(recent, 5),
    reactors: grouped.map(r => ({ emoji: r.emoji, ...topReactors(r.pubkeys) })),
    reactionTitle: (emoji: string) => myReactedEmojis.has(emoji) ? `${t('mobile.reactions.removeOwn')} ${emoji}`
      : t('shell.desktop.reactions.reactEmoji', { emoji }),
    name: displayNameFor(msg.pubkey, meta),
    pickerOpen,
    closePicker: () => setPickerOpen(false),
    canDelete,
    /** A tap on the quick row: `+` opens the picker, anything else reacts. */
    quickReact: (emoji: string) => {
      if (emoji === MORE_REACTIONS) setPickerOpen(true);
      else {
        const media = recent.find(e => e.char === emoji);
        react(emoji, media?.url ? { name: emoji.slice(1, -1), url: media.url } : undefined);
      }
    },
    pickReaction: react,
    reply: () => {
      requestMobileReply(msg.id);
      close();
    },
    copyText: () => {
      copyQuietly(msg.content);
      close();
    },
    copyId: () => {
      copyQuietly(msg.id);
      close();
    },
    deleteMessage: async () => {
      if (await confirmAndDelete()) close();
    },
  };
}
