'use client';

import Button from '@/components/ui/buttons/Button';
import { useTranslations } from 'next-intl';
import { usePlainNoteCard } from '@/hooks/social/note/usePlainNoteCard';
import NoteHeader from './NoteHeader';
import ReplyLine from './ReplyLine';
import NoteBody from './NoteBody';
import NoteActionRow from './NoteActionRow';
import type { NoteCardProps } from '../../../utils/social/note-card';

/** A note that is not a repost wrapper: header, body (or content warning), actions. */
export default function PlainNoteCard({
  note,
  onOpenProfile,
  onOpenNote,
  onOpenReference,
  visibleParentId,
  onReply,
  onDeleted,
  onQuote,
  onZap,
  onOpenArticle,
  onOpenTag,
  variant = 'full',
  nested = false,
}: NoteCardProps) {
  const quoted = variant === 'quoted';
  const t = useTranslations();
  const vm = usePlainNoteCard({ note, quoted, nested, onOpenNote });

  return (
    <article
      className={
        quoted
          ? 'rounded-xl border border-lc-border bg-lc-dark p-3'
          : nested
            ? ''
            : `note-card px-5 py-4${vm.openThread ? ' note-card-open' : ''}`
      }
      onClick={vm.openThread}
      data-testid="note-card"
      data-kind={note.kind}
    >
      {vm.replyParent && vm.replyParent.id !== visibleParentId && !vm.hidden && (
        <ReplyLine
          parent={vm.replyParent}
          onOpenNote={onOpenReference ?? vm.openNote}
          onOpenProfile={onOpenProfile}
        />
      )}
      <NoteHeader
        note={note}
        meta={vm.meta}
        displayName={vm.displayName}
        mode={vm.mode}
        quoted={quoted}
        isFollowed={vm.isFollowed}
        isMine={vm.isMine}
        onDeleted={onDeleted}
        onOpenProfile={onOpenProfile}
        onOpenNote={vm.openNote}
      />

      {vm.hidden ? (
        <Button
          variant="bare"
          type="button"
          className="w-full rounded-xl border border-lc-border bg-lc-dark px-4 py-6 text-center text-xs text-lc-muted"
          onClick={vm.reveal}
          data-testid="note-content-warning"
        >
          {vm.warning.reason
            ? `${t('social.sensitive')} · ${vm.warning.reason}`
            : t('social.sensitive')}
        </Button>
      ) : (
        <NoteBody
          note={note}
          focused={variant === 'focus'}
          mode={vm.mode}
          imetaCount={vm.imetaCount}
          onOpenProfile={onOpenProfile}
          onOpenNote={onOpenReference ?? vm.openNote}
          onOpenArticle={onOpenArticle}
          onOpenTag={onOpenTag}
        />
      )}

      {!quoted && (
        <NoteActionRow
          note={note}
          scope={vm.scope}
          onOpenNote={vm.openNote}
          onReply={onReply}
          onQuote={onQuote}
          onZap={onZap}
        />
      )}
    </article>
  );
}
