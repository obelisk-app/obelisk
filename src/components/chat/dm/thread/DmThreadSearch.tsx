'use client';

import { useTranslations } from 'next-intl';
import { ChevronDownIcon, ChevronUpIcon, CloseIcon } from '@/assets/icons';
import Input from '@/components/ui/forms/Input';
import IconButton from '@/components/ui/buttons/IconButton';
import type { DmThread } from '@/hooks/chat/dm/thread/useDmThread';

export function DmThreadSearch({ search }: { search: DmThread['search'] }) {
  const t = useTranslations();
  if (!search.visible) return null;
  return (
    <div role="search" aria-label={t('dm.searchThread')} className="shrink-0 border-b border-lc-border bg-lc-dark px-3 py-1.5">
      <div className="flex items-center gap-1">
        <Input type="search" autoFocus autoComplete="off" autoCorrect="off" spellCheck={false}
          className="min-w-0 flex-1" value={search.query} placeholder={t('dm.searchThread')} aria-label={t('dm.searchThread')}
          data-testid="dm-thread-search-field" onChange={e => search.change(e.target.value)} onKeyDown={search.onKey} />
        {search.count > 0 && <>
          <span role="status" className="shrink-0 px-1 text-xs text-lc-white tabular-nums" data-testid="dm-thread-search-position">
            {t('dm.matchPosition', { position: search.position, count: search.count })}
          </span>
          <IconButton size="11" onClick={search.older} disabled={search.count < 2} aria-label={t('dm.olderMatch')} title={t('dm.olderMatch')} data-testid="dm-match-older">
            <ChevronUpIcon size={18} />
          </IconButton>
          <IconButton size="11" onClick={search.newer} disabled={search.count < 2} aria-label={t('dm.newerMatch')} title={t('dm.newerMatch')} data-testid="dm-match-newer">
            <ChevronDownIcon size={18} />
          </IconButton>
        </>}
        <IconButton size="11" onClick={search.close} aria-label={t('common.close')} data-testid="dm-thread-search-close"><CloseIcon size={18} /></IconButton>
      </div>
      {search.hasTerm && !search.count && <div role="status" className="px-1 pb-1 text-xs text-lc-white">{t('shell.search.noMatches')}</div>}
    </div>
  );
}
