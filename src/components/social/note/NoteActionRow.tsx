'use client';

import type { Event as NostrEvent } from 'nostr-tools';
import type { NoteScope } from '@/services/social/note-preview';
import { useTranslations } from 'next-intl';
import { useNoteEngagement } from '@/hooks/social/note/useNoteEngagement';
import { useNoteActionRow } from '@/hooks/social/note/useNoteActionRow';
import ActionButton from './ActionButton';
import RepostButton from './RepostButton';
import { ZapIcon, HeartIcon, ChatIcon, ShareIcon } from '@/assets/icons';

/**
 * Reply, repost, like, zap, share: the row under a full card.
 *
 * Equal columns keep all five touch targets separate in nested replies.
 * The available card width determines where the counts go, including in
 * a narrow reader on a wide screen.
 */
export default function NoteActionRow({
  note,
  scope,
  onOpenNote,
  onReply,
  onQuote,
  onZap,
}: {
  note: NostrEvent;
  scope: NoteScope;
  onOpenNote?: (id: string) => void;
  onReply?: (note: NostrEvent) => void;
  onQuote?: (note: NostrEvent) => void;
  onZap?: (note: NostrEvent) => void;
}) {
  const t = useTranslations();
  // Count and signer updates stay below the card body and its media.
  const engagement = useNoteEngagement(note, scope);
  const { counts, reposting, reacted, reposted } = engagement;
  const act = useNoteActionRow({ note, engagement, onOpenNote, onReply, onQuote, onZap });
  const unavailable = !scope.account && !act.canSignIn;

  return (
    <div data-no-thread="" className="@container mt-2 grid max-w-md grid-cols-5 items-center text-xs">
      <ActionButton
        kind="reply"
        label={t('social.replyAction')}
        icon={<ChatIcon size={18} />}
        count={counts.replyCount}
        testId="note-reply"
        disabled={unavailable && !onOpenNote}
        onClick={act.reply}
      />
      <RepostButton
        count={counts.repostCount}
        active={reposted}
        disabled={unavailable || reposting}
        onRepost={act.repost}
        onQuote={act.quote}
      />
      <ActionButton
        kind="like"
        label={t('social.react')}
        icon={<HeartIcon size={18} fill={reacted ? 'currentColor' : 'none'} />}
        count={counts.reactionCount}
        testId="note-react"
        active={reacted}
        busy={counts.like === 'pending'}
        disabled={unavailable || reacted}
        onClick={act.react}
      />
      <ActionButton
        kind="zap"
        label={t('social.zap')}
        icon={<ZapIcon size={18} fill={counts.zapTotalSats > 0 ? 'currentColor' : 'none'} />}
        count={counts.zapTotalSats}
        testId="note-zap"
        disabled={unavailable}
        onClick={act.zap}
      />
      {/*
        Sharing was buried in the ⋯ menu, two taps deep, even though it's
        the thing a public note is for.
      */}
      <ActionButton
        kind="share"
        label={t('social.share')}
        icon={<ShareIcon size={18} />}
        testId="note-share"
        onClick={act.share}
      />
    </div>
  );
}
