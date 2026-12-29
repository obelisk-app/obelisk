'use client';

/**
 * A note with its context: the parent chain above it and the replies below.
 *
 * The old "Replies" tab showed a user's replies with no sign of what they
 * were replying to, which made half the feed unreadable. The thread retains
 * the same original the reader just saw while it loads context.
 */

import { useTranslations } from 'next-intl';
import { useNoteThread } from '@/hooks/social/note/useNoteThread';
import NoteCard from './NoteCard';
import ArticleReader from '../article/ArticleReader';
import TextButton from '@/components/ui/buttons/TextButton';
import { KIND_LONG_FORM } from '@/constants/nostr/nip-kinds';
import NoteComposer from '../composer/NoteComposer';
import { useMyPubkey } from '@/hooks/session/useSession';
import EmptyState from '@/components/ui/feedback/EmptyState';
import Text from '@/components/ui/layout/Text';
import Skeleton from '@/components/ui/animations/Skeleton';

export default function NoteThread({
  noteId,
  onOpenProfile,
  onOpenNote,
}: {
  noteId: string;
  onOpenProfile?: (pubkey: string) => void;
  onOpenNote?: (id: string) => void;
}) {
  const t = useTranslations();
  const myPubkey = useMyPubkey();
  const { root, ancestors, replies, loading, retry, addReply } = useNoteThread(noteId);

  if (loading) {
    return (
      <div className="space-y-3 p-4" data-testid="thread-loading">
        {[0, 1].map((item) => <Skeleton key={item} className="h-24 rounded-xl" />)}
      </div>
    );
  }

  if (!root) {
    return (
      <div className="p-6 text-center">
        <EmptyState as="p" padding="none" data-testid="thread-error">{t('social.noteNotFound')}</EmptyState>
        {retry && <TextButton className="min-h-11" onClick={retry}>{t('common.retry')}</TextButton>}
      </div>
    );
  }

  return (
    /*
      No `max-h`/`overflow` of its own any more: every host that renders a
      thread (the inline reader, the desktop pane, the phone screen)
      already scrolls, so this capped the conversation at 70% of the
      viewport inside a container that had the whole thing.
    */
    <div data-testid="note-thread">
      {ancestors.length > 0 && (
        <div className="divide-y divide-lc-border border-b border-lc-border opacity-80">
          {ancestors.map((note, index) => (
            <NoteCard key={note.id} note={note} visibleParentId={ancestors[index - 1]?.id} onOpenProfile={onOpenProfile} onOpenNote={onOpenNote} />
          ))}
        </div>
      )}

      <div className="border-b border-lc-border bg-lc-dark/40" data-testid="thread-focus">
        {root.kind === KIND_LONG_FORM
          ? <ArticleReader note={root} onOpenProfile={onOpenProfile} />
          : <NoteCard note={root} visibleParentId={ancestors.at(-1)?.id} onOpenProfile={onOpenProfile} onOpenReference={onOpenNote} />}
      </div>

      {/*
        The composer is here, not behind a toggle. You opened a thread: the
        two things you came for are reading the replies and adding one, and
        a button that reveals a box is a step in front of the second.
        `autoFocus` stays off: landing here should show you the
        conversation, not the keyboard.
      */}
      {myPubkey && (
        <div className="border-b border-lc-border p-3" data-testid="thread-reply-composer">
          <NoteComposer
            mode={{ kind: 'reply', parent: root }}
            onPublished={addReply}
          />
        </div>
      )}

      {replies.length > 0 ? (
        <div className="divide-y divide-lc-border">
          {replies.map((note) => (
            <NoteCard key={note.id} note={note} visibleParentId={root.id} onOpenProfile={onOpenProfile} onOpenNote={onOpenNote} />
          ))}
        </div>
      ) : (
        <Text as="p" variant="caption" className="p-6 text-center">{t('social.noReplies')}</Text>
      )}
    </div>
  );
}
