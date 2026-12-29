'use client';

import Button from '@/components/ui/buttons/Button';
import { useTranslations } from 'next-intl';
import type { NostrRef } from '@/services/social/nip27';
import { useEventRefChip } from '@/hooks/social/note/useEventRefChip';
import Skeleton from '@/components/ui/animations/Skeleton';
import UserAvatar from '@/components/ui/media/UserAvatar';

/**
 * A referenced note. Missing references offer an inline retry only.
 *
 * The author often arrives free: an `nevent` carries the pubkey, so the name
 * can render while the body is still in flight.
 */
export default function EventRefChip({
  refValue,
  onOpenNote,
}: {
  refValue: Exclude<NostrRef, { type: 'pubkey' }>;
  onOpenNote?: (id: string) => void;
}) {
  const t = useTranslations();
  const { authorPubkey, picture, name, snippet, sensitive, loading, retry, id, open } = useEventRefChip(refValue);

  return (
    <Button
      variant="bare"
      type="button"
      className="mt-2 mb-1 flex w-full min-w-0 flex-col gap-1.5 rounded-2xl border border-lc-white/15 bg-lc-dark/40 px-3 py-2.5 text-left text-sm leading-5 transition-colors enabled:hover:border-lc-green/40 disabled:cursor-default"
      onClick={id && onOpenNote ? () => open(onOpenNote) : retry}
      disabled={id ? !onOpenNote : !retry}
      data-no-thread="true"
      data-testid="note-ref"
      title={id ? t('social.openNote') : undefined}
    >
      <span className="flex min-h-7 w-full min-w-0 items-center gap-2 text-lc-muted">
        {loading ? <Skeleton as="span" className="size-7 shrink-0 rounded-full" /> : authorPubkey && name ? (
          <UserAvatar pubkey={authorPubkey} picture={picture} name={name} size={7} />
        ) : null}
        {name ? <span className="truncate font-semibold text-lc-white">{name}</span>
          : loading ? <Skeleton as="span" className="h-3 w-24 rounded" /> : t('social.postUnavailable')}
        {retry && <span className="ml-auto font-semibold text-lc-green">{t('common.retry')}</span>}
      </span>
      {loading ? (
        <Skeleton as="span" className="my-1 h-3 w-2/3 rounded" aria-hidden="true" />
      ) : id ? (
        <span className="line-clamp-3 min-w-0 text-lc-white/90">{sensitive ? t('social.sensitivePreview') : snippet || t('social.openNote')}</span>
      ) : null}
    </Button>
  );
}
