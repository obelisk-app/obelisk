'use client';

import { Fragment } from 'react';
import type { JsGroup, JsMessage, JsReaction } from '@/services/nostr-bridge';
import type { MessageZapTotal } from '@/hooks/chat/zaps/useMessageZaps';
import { MessageRow } from '../message/MessageRow';
import { ChannelEmpty } from './ChannelEmpty';
import GameMomentCard from '@/components/games/card/GameMomentCard';
import { chatEntries, type GameMoment } from '@/utils/games/card/game-moments';
import { groupedAfter, type ChannelEmptyStage } from '@/utils/chat/timeline/channel-list-state';

/** Stable empty list so a message without reactions keeps the same prop identity. */
const EMPTY_REACTIONS: never[] = [];

type Props = {
  groupId: string;
  group: JsGroup | null | undefined;
  messages: ReadonlyArray<JsMessage>;
  games?: readonly GameMoment[];
  /** Reply parents resolved once per batch, so a row's `parent` prop is stable. */
  messagesById: ReadonlyMap<string, JsMessage>;
  reactions: Readonly<Record<string, ReadonlyArray<JsReaction>>>;
  zapTotals: ReadonlyMap<string, MessageZapTotal>;
  isAdmin: boolean;
  /** Must be stable (a state setter): every memoized row receives it. */
  onReply: (m: JsMessage) => void;
  emptyStage: ChannelEmptyStage;
};

/**
 * The messages, or the empty state that explains their absence.
 *
 * Every prop handed to `MessageRow` is identity-stable across a keystroke in
 * the composer, so typing does not re-render the visible rows.
 */
export function ChannelMessageList({
  groupId, group, messages, messagesById, reactions, zapTotals, isAdmin, onReply, emptyStage, games = [],
}: Props) {
  if (!messages.length && !games.length) return <ChannelEmpty groupId={groupId} group={group} stage={emptyStage} />;
  const entries = chatEntries(messages, games);
  return (
    <>
      {entries.map((entry, i) => (
        <Fragment key={entry.key}>
          {entry.type === 'game' ? <GameMomentCard row={entry} /> : (
            <MessageRow
              msg={entry.msg}
              parent={entry.msg.replyToId ? messagesById.get(entry.msg.replyToId) ?? null : null}
              reactions={reactions[entry.key] ?? EMPTY_REACTIONS}
              zapTotal={zapTotals.get(entry.key) ?? null}
              groupId={groupId}
              grouped={groupedAfter(entries[i - 1], entry.msg)}
              isAdmin={isAdmin}
              onReply={onReply}
            />
          )}
        </Fragment>
      ))}
    </>
  );
}
