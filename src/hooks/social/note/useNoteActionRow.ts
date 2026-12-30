import { useContext } from 'react';
import type { Event as NostrEvent } from 'nostr-tools';
import { ViewerLoginContext } from '@/contexts/social/viewer-login';
import type { NoteEngagement } from '@/hooks/social/note/useNoteEngagement';

/**
 * Guests can read via the card or timestamp. Reply asks them to sign in.
 * For signed-in readers it opens the thread or falls back to the composer.
 */
export function useNoteActionRow({
  note,
  engagement,
  onOpenNote,
  onReply,
  onQuote,
  onZap,
}: {
  note: NostrEvent;
  engagement: NoteEngagement;
  onOpenNote?: (id: string) => void;
  onReply?: (note: NostrEvent) => void;
  onQuote?: (note: NostrEvent) => void;
  onZap?: (note: NostrEvent) => void;
}) {
  const requestLogin = useContext(ViewerLoginContext);
  return {
    canSignIn: !!requestLogin,
    reply: requestLogin ?? (() => (onOpenNote ? onOpenNote(note.id) : onReply?.(note))),
    repost: requestLogin ?? (() => void engagement.repost()),
    // Without a quote handler the repost button acts on the first tap.
    quote: !requestLogin && onQuote ? () => onQuote(note) : undefined,
    react: requestLogin ?? (() => void engagement.react()),
    zap: requestLogin ?? (onZap ? () => onZap(note) : engagement.zap),
    share: () => void engagement.share(),
  };
}
