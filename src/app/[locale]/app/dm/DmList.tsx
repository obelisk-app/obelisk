'use client';

import Row from '@/components/ui/layout/Row';
import { useTranslations } from 'next-intl';
import { useDmList } from '@/hooks/shell/dm/useDmList';
import type { DmListTab } from '@/utils/shell/desktop/dm-list';
import IconButton from '@/components/ui/buttons/IconButton';
import TextButton from '@/components/ui/buttons/TextButton';
import SegmentedControl from '@/components/ui/forms/SegmentedControl';
import Input from '@/components/ui/forms/Input';
import { DmUnlock } from '@/components/chat/dm/unlock/DmUnlock';
import ComposeDm from './ComposeDm';
import { DmListRow } from './DmListRow';
import { DmTabLabel } from './DmTabLabel';
import { HelpCircleIcon, PlusIcon, SearchIcon, CloseIcon } from '@/assets/icons';
import Heading from '@/components/ui/layout/Heading';
import Text from '@/components/ui/layout/Text';

export default function DmList({
  activePeer,
  onPick,
}: {
  activePeer: string | null;
  onPick: (peer: string) => void;
}) {
  const t = useTranslations();
  const vm = useDmList(onPick);

  return (
    <aside
      className="relative flex h-full w-full flex-col overflow-hidden bg-lc-dark"
      data-tour="dm-list"
    >
      {/* Same fixed height as the thread header beside it (`DmPanel`), so the
          two bottom borders form one line across the whole surface. */}
      <div className="lc-header-surface flex h-[60px] shrink-0 items-center justify-between gap-1 border-b border-lc-border px-3" data-testid="dm-list-header">
        <Heading as="h3" variant="panel" className="min-w-0 leading-tight">{t('dm.title')}</Heading>
        <Row gap="1" align="center" className="shrink-0">
          <IconButton
            size="8"
            onClick={vm.explainCache}
            title={t('dm.clearCacheTitle')}
            aria-label={t('dm.clearCacheTitle')}
          >
            <HelpCircleIcon size={18} strokeWidth={2} />
          </IconButton>
          <IconButton size="8" onClick={vm.toggleSearch} aria-expanded={vm.searching} title={t('dm.searchConversations')}
            aria-label={t('dm.searchConversations')} data-testid="dm-search">
            <SearchIcon size={18} />
          </IconButton>
          <IconButton
            size="8"
            tone="primary"
            onClick={vm.toggleComposing}
            title={t('dm.new')}
            aria-label={t('dm.new')}
            aria-pressed={vm.composing}
          >
            <PlusIcon size={18} strokeWidth={2} />
          </IconButton>
        </Row>
      </div>

      {vm.composing && (
        <ComposeDm
          onClose={vm.closeComposer}
          onPicked={vm.pickFromComposer}
        />
      )}

      <div className="shrink-0 border-b border-lc-border p-2">
        {vm.searching ? (
          <div className="flex items-center gap-1">
            <Input type="search" autoFocus autoComplete="off" spellCheck={false} aria-label={t('dm.searchConversations')}
              placeholder={t('dm.searchConversations')} value={vm.query} onChange={e => vm.setQuery(e.target.value)}
              onKeyDown={vm.onSearchKey} data-testid="dm-search-field" className="min-w-0" />
            <IconButton size="8" onClick={vm.closeSearch} aria-label={t('common.cancel')}><CloseIcon size={16} /></IconButton>
          </div>
        ) : <SegmentedControl<DmListTab>
          fit="fill"
          className="dm-list-filters"
          aria-label={t('dm.title')}
          value={vm.activeTab}
          onChange={vm.setTab}
          options={vm.tabs.map((tab) => ({
            value: tab.id,
            testId: `dm-tab-${tab.id}`,
            label: <DmTabLabel tab={tab.id} count={tab.count} active={tab.active} />,
          }))}
        />}
      </div>

      {!vm.composing && !vm.searching && <DmUnlock className="shrink-0 border-b border-lc-border" />}
      {/*
        Same reservation as the channel list: `FloatingUserPanel` is absolute
        over the bottom of this column too, and this scroller had none - so
        the last conversation sat permanently behind the "You" pill.
      */}
      <div key={vm.searching ? 'search' : vm.activeTab} className="flex-1 overflow-y-auto overscroll-contain pb-2 md:pb-[calc(var(--floating-user-panel-clearance,7rem)+0.5rem)]">
        {!vm.visible.length && vm.searching ? (
          <Text as="p" variant="muted" className="p-4 text-center" role="status">{t('shell.search.noMatches')}</Text>
        ) : !vm.visible.length && !vm.ready ? null : !vm.hasConversations ? (
          <div className="p-4 text-center">
            <Text as="p" variant="muted">{t('dm.noConversations')}</Text>
            <TextButton
              onClick={vm.startComposing}
              className="mt-2 text-xs"
            >
              {t('dm.startConversation')}
            </TextButton>
          </div>
        ) : vm.visible.length === 0 ? (
          <div className="p-4 text-center">
            <Text as="p" variant="muted">
              {vm.activeTab === 'unread' ? t('dm.allRead') : vm.activeTab === 'follows'
                ? t('dm.noFollows')
                : t('dm.everyoneInFollows')}
            </Text>
          </div>
        ) : (
          vm.visible.map((p) => (
            <DmListRow
              key={p.pubkey}
              pubkey={p.pubkey}
              last={p.last}
              latestAt={p.sortKey}
              youPrefix={t('dm.youPrefix')}
              active={activePeer === p.pubkey}
              searching={vm.searching}
              onClick={() => onPick(p.pubkey)}
            />
          ))
        )}
      </div>
    </aside>
  );
}
