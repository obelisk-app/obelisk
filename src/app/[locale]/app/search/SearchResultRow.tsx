'use client';

import { Fragment } from 'react';
import { MentionName } from '@/components/chat/mentions/MentionName';
import { FilterIcon } from '@/assets/icons';
import IconButton from '@/components/ui/buttons/IconButton';
import type { SearchTerm } from '@/utils/chat/search/search-query';

import Text from '@/components/ui/layout/Text';
import Button from '@/components/ui/buttons/Button';
import type { JsSearchHit } from '@/services/nostr-bridge';
import { useSearchResultRow } from '@/hooks/shell/search/useSearchResultRow';
import type { Translate } from '@/i18n/keys';

/** The whole card opens the message. Filtering by author is a separate control. */
export function SearchResultRow({ id, active, msg, groupName, t, onJump, onAuthor, terms }: {
  id?: string;
  active?: boolean;
  msg: JsSearchHit;
  terms: readonly SearchTerm[];
  groupName: string | null;
  t: Translate;
  onJump: () => void;
  onAuthor?: (pk: string) => void;
}) {
  const row = useSearchResultRow(msg, groupName, terms);
  return (
    <div className="relative mx-1 my-1">
      <Button variant="bare" id={id} role={id ? 'option' : undefined} aria-selected={active}
        disabled={!msg.groupId} onClick={onJump} data-testid={id ? 'search-result-row' : 'mobile-search-message-row'}
        className={'block w-full min-w-0 rounded-lg border px-3 py-2.5 text-left transition-colors hover:bg-lc-card focus-visible:ring-1 focus-visible:ring-lc-green ' +
          (active ? 'border-lc-green/50 bg-lc-green/5' : 'border-transparent')}>
        <span className={'flex min-w-0 items-baseline gap-1.5 text-xs ' + (onAuthor ? 'pr-7' : '')}>
          <span className="truncate font-semibold text-lc-white">{row.name}</span>
          <span className="shrink-0 text-lc-muted">{t('shell.search.in')}</span>
          <span className="truncate text-lc-green">#{row.channel}</span>
          <Text size="10" tone="muted" className="ml-auto shrink-0">{row.time}</Text>
        </span>
        <span className="mt-1 line-clamp-3 text-sm leading-5 text-lc-white/90 [overflow-wrap:anywhere]">
          {row.excerpt.map((part, i) => <Fragment key={i}>
            {part.type === 'mention' ? <MentionName pubkey={part.pubkey} />
              : part.type === 'match' ? <mark className="rounded-sm bg-lc-green/20 text-lc-green">{part.text}</mark> : part.text}
          </Fragment>)}
        </span>
      </Button>
      {onAuthor && <IconButton size="7" className="absolute top-1 right-1.5" onClick={() => onAuthor(msg.pubkey)}
        aria-label={t('shell.search.filterAuthor', { name: row.name })} title={t('shell.search.filterAuthor', { name: row.name })}>
        <FilterIcon size={14} />
      </IconButton>}
    </div>
  );
}
