'use client';

import Button from '@/components/ui/buttons/Button';
import Input from '@/components/ui/forms/Input';
import MobileSigningIndicator from '@/components/feedback/MobileSigningIndicator';
import { useTranslations } from 'next-intl';
import { type ScreenName } from '@/utils/shell/mobile/url-state';
import { useDmsListScreen } from '@/hooks/shell/mobile/screens/dm/useDmsListScreen';
import { DmUnlock } from '@/components/chat/dm/unlock/DmUnlock';
import { DmRow } from './DmRow';
import { LockIcon, PlusIcon, SearchIcon } from '@/assets/icons';
import Heading from '@/components/ui/layout/Heading';

/** The phone DMs tab: conversations with people you follow, and with everyone else. */
export function DmsListScreen({
  go,
  selectPeer,
  myFollows,
}: {
  go: (s: ScreenName) => void;
  selectPeer: (peer: string) => void;
  myFollows: ReadonlyArray<string>;
}) {
  const t = useTranslations();
  const { tab, setTab, shown, followsCount, othersCount, listRef, searching, query, setQuery, closeSearch, onSearchKey } = useDmsListScreen(myFollows);

  return (
    <div className="screen active" data-screen="dms-list">
      <div className="app-header lc-header-surface">
        <Heading as="h2">{t('dm.title')}</Heading>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <MobileSigningIndicator />
          <Button variant="mobileIcon" className="action-search" onClick={searching ? closeSearch : () => setQuery('')} aria-label={t('dm.searchConversations')} aria-expanded={searching} data-testid="dm-search">
            <SearchIcon size={20} strokeWidth={1.5} />
          </Button>
          <Button variant="mobileIcon" className="action-create" onClick={() => go('compose-dm')} aria-label={t('dm.newMessage')}>
            <PlusIcon size={20} strokeWidth={1.5} />
          </Button>
        </div>
      </div>
      <DmUnlock />

      {searching ? <div className="flex shrink-0 items-center gap-3 px-4 pb-3">
        <Input type="search" autoFocus autoComplete="off" spellCheck={false} aria-label={t('dm.searchConversations')}
          placeholder={t('dm.searchConversations')} value={query} onChange={e => setQuery(e.target.value)}
          onKeyDown={onSearchKey} data-testid="dm-search-field" />
        <Button variant="bare" className="shrink-0 text-sm text-lc-green" onClick={closeSearch}>{t('common.cancel')}</Button>
      </div> : <div className="dms-tabs native-scroll-x">
        <Button variant="bare" aria-pressed={tab === 'follows'} className={`filter-tab ${tab === 'follows' ? 'active' : ''}`} onClick={() => setTab('follows')}>
          {t('dm.follows')} · {followsCount}
        </Button>
        <Button variant="bare" aria-pressed={tab === 'others'} className={`filter-tab ${tab === 'others' ? 'active' : ''}`} onClick={() => setTab('others')}>
          {t('dm.others')} · {othersCount}
        </Button>
      </div>}

      <div className="dms-list-rows native-scroll-y" ref={listRef}>
        {shown.length === 0 && (
          <div className="empty-state">
            <LockIcon size={null} strokeWidth={1.5} />
            <div className="empty-state-title">{searching ? t('shell.search.noMatches') : t('dm.noConversations')}</div>
            {!searching && <div className="empty-state-desc">{t('dm.emptyMobileDescription')}</div>}
          </div>
        )}
        {shown.map((p) => (
          <DmRow key={p.peer} peer={p.peer} latest={p.latest} latestAt={p.latestAt} youPrefix={t('dm.youPrefix')} onClick={() => selectPeer(p.peer)} />
        ))}
      </div>
    </div>
  );
}
