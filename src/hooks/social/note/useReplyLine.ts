import type { MouseEvent } from 'react';
import { useTranslations } from 'next-intl';
import { useEventRefChip } from './useEventRefChip';
import type { ReplyParent } from '@/services/social/feed';

/**
 * The "Replying to" line's view model: who the parent's author is (from the
 * `e` tag when the publisher named them, else from the fetched parent), the
 * name to show, and the two links. Both links stop the click there, so the
 * card behind them doesn't also open its own thread.
 */
export function useReplyLine({
  parent,
  onOpenNote,
  onOpenProfile,
}: {
  parent: ReplyParent;
  onOpenNote?: (id: string) => void;
  onOpenProfile?: (pubkey: string) => void;
}) {
  const t = useTranslations();
  const { id, authorPubkey, name, picture, snippet, sensitive, loading, retry, open } = useEventRefChip({
    id: parent.author && !onOpenNote ? null : parent.id, author: parent.author,
  });

  return {
    loading, retry, authorPubkey, picture,
    canOpenParent: !!id && !!onOpenNote,
    name: name ?? t('social.replyingToUnknown'),
    preview: sensitive ? t('social.sensitivePreview') : snippet || t('social.openNote'),
    canOpenAuthor: !!authorPubkey && !!onOpenProfile && !loading,
    openAuthor: (event: MouseEvent) => {
      event.stopPropagation();
      if (authorPubkey) onOpenProfile?.(authorPubkey);
    },
    openParent: (event: MouseEvent) => {
      event.stopPropagation();
      if (id && onOpenNote) open(onOpenNote);
      else retry?.();
    },
  };
}
