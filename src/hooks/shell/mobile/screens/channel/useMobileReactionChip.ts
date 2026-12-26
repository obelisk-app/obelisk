import { useTranslations } from 'next-intl';
import type { GroupedReaction } from '@/hooks/chat/message/useMessageActions';
import { resolveReactionEmoji } from '@/utils/message-text/emoji-shortcodes';

export function useMobileReactionChip(reaction: GroupedReaction) {
  const t = useTranslations();
  return {
    resolved: resolveReactionEmoji(reaction.emoji, reaction.customEmojis),
    title: t(reaction.mine ? 'mobile.reactions.removeOwn' : 'mobile.reactions.react'),
  };
}
