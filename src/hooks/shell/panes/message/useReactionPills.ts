'use client';

import type { MessageZapTotal } from '@/hooks/chat/zaps/useMessageZaps';
import type { MessageRowActions } from '@/hooks/shell/panes/message/useMessageRowActions';
import { hasReactionRow, reactionPills, zapPillTotal, type ReactionPill } from '@/utils/shell/panes/message/reaction-pills';

/**
 * The row under a desktop message: the zap pill and one pill per reaction
 * emoji. A click on a pill toggles only the viewer's reaction.
 */
export function useReactionPills(actions: MessageRowActions, zapTotal: MessageZapTotal | null) {
  return {
    visible: hasReactionRow(actions.counts, zapTotal),
    zap: zapPillTotal(zapTotal),
    pills: reactionPills(actions.counts, actions.myReactedEmojis),
    toggle: (p: ReactionPill) => actions.onReactionClick(p.emoji, p.customEmojis, p.myReactionId),
  };
}
