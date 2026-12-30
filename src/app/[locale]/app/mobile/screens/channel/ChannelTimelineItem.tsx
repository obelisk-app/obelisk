'use client';

import type { MessageZapTotal } from '@/hooks/chat/zaps/useMessageZaps';
import type { JsMessage, JsReaction } from '@/services/nostr-bridge';
import type { TimelineItem } from '@/utils/chat/timeline/channel-timeline';
import { reactionsFor, replyParentOf } from '@/utils/shell/mobile/channel-timeline';
import { ChannelMessage } from './ChannelMessage';
import GameMomentCard from '@/components/games/card/GameMomentCard';

/** Day dividers and game cards have no message actions, reactions or replies. */
export function ChannelTimelineItem({
  item, messagesById, reactions, zapTotals, myPubkey, isAdmin, groupId, onLongPress, onAvatar,
}: {
  item: TimelineItem;
  messagesById: ReadonlyMap<string, JsMessage>;
  reactions: Readonly<Record<string, ReadonlyArray<JsReaction>>>;
  zapTotals?: ReadonlyMap<string, MessageZapTotal>;
  myPubkey: string | null;
  isAdmin: boolean;
  groupId: string;
  onLongPress: (m: JsMessage) => void;
  onAvatar: (pubkey: string) => void;
}) {
  if (item.type === 'divider') return <div className="day-divider">{item.label}</div>;
  if (item.type === 'game') return <GameMomentCard row={item} phone />;
  return (
    <ChannelMessage
      msg={item.msg}
      zapTotal={zapTotals?.get(item.msg.id) ?? null}
      parent={replyParentOf(item.msg, messagesById)}
      myPubkey={myPubkey}
      isAdmin={isAdmin}
      groupId={groupId}
      reactions={reactionsFor(reactions, item.msg.id)}
      onLongPress={onLongPress}
      onAvatar={onAvatar}
    />
  );
}
