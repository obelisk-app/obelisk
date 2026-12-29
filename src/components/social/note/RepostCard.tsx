'use client';

/**
 * A kind 6 / kind 16 row: "Alice, Bob and 6 others reposted" over the note
 * they reposted.
 *
 * The embedded note is only rendered after `embeddedRepostEvent` has checked
 * its signature and its id against the wrapper's `e` tag. Otherwise we
 * resolve the original in place before enabling the thread.
 */

import TextButton from '@/components/ui/buttons/TextButton';
import Skeleton from '@/components/ui/animations/Skeleton';
import { useTranslations } from 'next-intl';
import { useRepostCard } from '@/hooks/social/note/useRepostCard';
import PlainNoteCard from './PlainNoteCard';
import RepostersLine from './RepostersLine';
import type { NoteCardProps } from '../../../utils/social/note-card';
import { RepostIcon } from '@/assets/icons';

export default function RepostCard(props: NoteCardProps) {
  const t = useTranslations();
  const { inner, everyone, openReposted, loading, retry } = useRepostCard(props);

  return (
    <article
      className={`note-card px-5 py-4${openReposted ? ' note-card-open' : ''}`}
      onClick={openReposted}
      data-testid="repost-card"
    >
      {/*
        The attribution was 11px muted text with a `⇄` glyph: small enough to
        miss, and the glyph rendered at a different weight than the SVG icons
        beside it. It's the first thing you need to understand the row, so it
        reads as a line of text now, with the names emphasised.
      */}
      <div
        className="mb-2 flex items-center gap-2 text-[13px] text-lc-muted"
        data-testid="repost-attribution"
      >
        <span className="flex h-4 w-4 shrink-0 items-center justify-center text-lc-green">
          <RepostIcon size={18} />
        </span>
        <span className="min-w-0 truncate">
          <RepostersLine pubkeys={everyone} onOpenProfile={props.onOpenProfile} />
          {' '}
          {t('social.reposted')}
        </span>
      </div>
      {inner ? (
        // `nested` (not `quoted`): the original keeps its full action row, so
        // replying or liking from a repost targets the note that was
        // reposted, which is what the reader means by those buttons.
        <PlainNoteCard {...props} note={inner} nested />
      ) : loading ? (
        <div className="space-y-2 py-2" data-testid="repost-loading" aria-busy="true">
          <Skeleton className="h-4 w-1/3 rounded" />
          <Skeleton className="h-4 w-4/5 rounded" />
        </div>
      ) : (
        <div data-testid="repost-unavailable" className="flex min-h-11 items-center justify-between gap-3 text-sm text-lc-muted">
          {t('social.postUnavailable')}
          {retry && <TextButton className="min-h-11" onClick={retry}>{t('common.retry')}</TextButton>}
        </div>
      )}
    </article>
  );
}
