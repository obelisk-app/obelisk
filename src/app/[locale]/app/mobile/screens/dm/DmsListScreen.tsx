'use client';

import Button from '@/components/ui/buttons/Button';
import Input from '@/components/ui/forms/Input';
import MobileSigningIndicator from '@/components/feedback/MobileSigningIndicator';
import { useTranslations } from 'next-intl';
import { type ScreenName } from '@/utils/shell/mobile/url-state';
import { useDmsListScreen } from '@/hooks/shell/mobile/screens/dm/useDmsListScreen';
import { DmUnlock } from '@/components/chat/dm/unlock/DmUnlock';
import { DmRow } from './DmRow';
import { DmTabLabel } from '../../../dm/DmTabLabel';
import { LockIcon, PlusIcon, SearchIcon } from '@/assets/icons';
import Heading from '@/components/ui/layout/Heading';

/** The phone DMs tab: conversations with people you follow, and with everyone else. */
export function DmsListScreen({
  go,
  selectPeer,
  myFollows,
  active = true,
}: {
  go: (s: ScreenName) => void;
  selectPeer: (peer: string) => void;
  myFollows: ReadonlyArray<string>;
  active?: boolean;
}) {
  const t = useTranslations();
  const { tab, tabs, setTab, shown, ready, hasConversations, listRef, searching, query, setQuery, closeSearch, onSearchKey } = useDmsListScreen(myFollows, active);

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
      {searching ? <div className="flex shrink-0 items-center gap-3 px-4 pb-3">
        <Input type="search" autoFocus autoComplete="off" spellCheck={false} aria-label={t('dm.searchConversations')}
          placeholder={t('dm.searchConversations')} value={query} onChange={e => setQuery(e.target.value)}
          onKeyDown={onSearchKey} data-testid="dm-search-field" />
        <Button variant="bare" className="shrink-0 text-sm text-lc-green" onClick={closeSearch}>{t('common.cancel')}</Button>
      </div> : <div className="dms-tabs native-scroll-x" role="group" aria-label={t('dm.title')}>
        {tabs.map(({ id, count, active }) => (
          <Button key={id} variant="bare" aria-pressed={active} className={`filter-tab ${active ? 'active' : ''}`} onClick={() => setTab(id)} data-testid={`dm-tab-${id}`}>
            <DmTabLabel tab={id} count={count} active={active} />
          </Button>
        ))}
      </div>}

      {!searching && <DmUnlock />}
      <div className="dms-list-rows native-scroll-y" ref={listRef}>
        {shown.length === 0 && (searching || ready) && (
          <div className="empty-state">
            <LockIcon size={null} strokeWidth={1.5} />
            <div className="empty-state-title">{searching ? t('shell.search.noMatches') : !hasConversations ? t('dm.noConversations') : tab === 'unread' ? t('dm.allRead') : tab === 'follows' ? t('dm.noFollows') : t('dm.everyoneInFollows')}</div>
            {!searching && !hasConversations && <div className="empty-state-desc">{t('dm.emptyMobileDescription')}</div>}
          </div>
        )}
        {shown.map((p) => (
            <DmRow key={p.pubkey} peer={p.pubkey} latest={p.last} latestAt={p.sortKey} searching={searching} youPrefix={t('dm.youPrefix')} onClick={() => selectPeer(p.pubkey)} />
        ))}
      </div>
    </div>
  );
}
