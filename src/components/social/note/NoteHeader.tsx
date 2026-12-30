'use client';

import Text from '@/components/ui/layout/Text';

import Button from '@/components/ui/buttons/Button';
import type { ReactNode } from 'react';
import type { Event as NostrEvent } from 'nostr-tools';
import type { AuthorIdentity } from '@/hooks/social/profile/useAuthor';
import { useLocale, useTranslations } from 'next-intl';
import type { renderModeFor } from '@/services/social/kinds';
import UserAvatar from '@/components/ui/media/UserAvatar';
import NoteMenu from './NoteMenu';
import SavePostButton from './SavePostButton';
import { relativeTime } from '@/utils/format/relative-time';
import TextButton from '@/components/ui/buttons/TextButton';

/** Avatar, name, following badge, timestamp and the ⋯ menu. */
export default function NoteHeader({
  note,
  meta,
  displayName,
  mode,
  quoted,
  isFollowed,
  isMine,
  onDeleted,
  onOpenProfile,
  onOpenNote,
}: {
  note: NostrEvent;
  meta: AuthorIdentity;
  displayName: string;
  mode: ReturnType<typeof renderModeFor>;
  quoted: boolean;
  isFollowed: boolean;
  isMine: boolean;
  onDeleted?: (id: string) => void;
  onOpenProfile?: (pubkey: string) => void;
  onOpenNote?: (id: string) => void;
}) {
  const t = useTranslations();
  const locale = useLocale();

  const hasMetaRow = mode === 'article' || mode === 'highlight';

  const time = (
    <Text as="time" dateTime={new Date(note.created_at * 1000).toISOString()}>
      {relativeTime(note.created_at, t, locale, 'social.now')}
    </Text>
  );

  // Also the accessible route into the thread, and the only one a `nested`
  // card has: its body click belongs to the repost wrapper, but a keyboard
  // still needs a real control to land on.
  const timestamp: ReactNode = onOpenNote && !quoted ? (
    <TextButton tone="plain" className="hover:text-lc-white"
      onClick={() => onOpenNote(note.id)}
      title={t('social.openThread')}
      data-testid="note-open-thread"
    >
      {time}
    </TextButton>
  ) : time;

  return (
    <header className="mb-2 flex items-start gap-3">
      <Button variant="bare" type="button" className="shrink-0" onClick={() => onOpenProfile?.(note.pubkey)} aria-label={displayName}>
        <UserAvatar
          pubkey={note.pubkey}
          picture={meta.picture}
          size={quoted ? 8 : 10}
          name={displayName}
          alt={displayName}
        />
      </Button>
      <div className="min-w-0 flex-1 @container">
        <div className="flex min-w-0 items-center gap-1.5 @max-[240px]:grid @max-[240px]:grid-cols-[minmax(0,1fr)_auto] @max-[240px]:gap-y-0.5">
          <TextButton tone="plain" className="min-w-0 max-w-full justify-self-start truncate text-left text-[15px] font-semibold text-lc-white @max-[160px]:col-span-2"
            onClick={() => onOpenProfile?.(note.pubkey)}
          >
            {displayName}
          </TextButton>
          {/*
            In the Global feed every author looks the same as someone you
            follow, so there's no way to tell whose voice you chose and
            whose the relay handed you. The badge is deliberately quiet:
            it marks the familiar rather than shouting about strangers.
          */}
          {!quoted && isFollowed && !isMine && (
            <span
              className="shrink-0 justify-self-start rounded-full bg-lc-green/15 px-1.5 py-0.5 text-[10px] font-semibold text-lc-green @min-[160px]:@max-[240px]:col-span-2 @max-[240px]:row-start-2"
              data-testid="note-following-badge"
            >
              {t('social.followingBadge')}
            </span>
          )}
          {/*
            On a note with nothing else to say about itself, the timestamp
            rides the name row. It used to sit alone on a second line,
            leaving an empty indented band under every non-reply: a whole
            wasted row per card, which on a phone is most of the feed.
          */}
          {!hasMetaRow && (
            <span className="ml-auto shrink-0 pl-1 text-[11px] text-lc-muted @max-[240px]:col-start-2 @min-[160px]:@max-[240px]:row-start-1 @max-[160px]:row-start-2">{timestamp}</span>
          )}
        </div>
        {hasMetaRow && (
          <div className="flex items-center gap-2 text-[11px] text-lc-muted">
            {mode === 'article' && <span>{t('social.article')}</span>}
            {mode === 'highlight' && <span>{t('social.highlight')}</span>}
            {timestamp}
          </div>
        )}
      </div>
      {/*
        Top-right, where every client puts it and where it can't be
        confused with the interaction row: down there it was a sixth
        action competing with reply and zap for the same thumb.
      */}
      {!quoted && <SavePostButton note={note} />}
      {!quoted && <NoteMenu note={note} isMine={isMine} onDeleted={() => onDeleted?.(note.id)} />}
    </header>
  );
}
