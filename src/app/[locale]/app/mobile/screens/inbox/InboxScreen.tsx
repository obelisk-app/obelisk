'use client';

import Button from '@/components/ui/buttons/Button';
import { lazy, Suspense } from 'react';
import InlineReader from '@/components/social/article/InlineReader';
import Skeleton from '@/components/ui/animations/Skeleton';
import { NotificationCard } from './NotificationCard';
import InteractionHistory from '@/components/social/note/InteractionHistory';
import { type JsGroup } from '@/services/nostr-bridge';
import { useTranslations } from 'next-intl';
import { type ScreenName } from '@/utils/shell/mobile/url-state';
import { useInboxScreen } from '@/hooks/shell/mobile/screens/inbox/useInboxScreen';
import { MentionInboxCard } from './MentionInboxCard';
import { DmInboxCard } from './DmInboxCard';
import { LockedDmsCard } from './LockedDmsCard';
import { BellIcon, ChevronLeftIcon, CheckIcon } from '@/assets/icons';
import { historyBack } from '@/services/shell/mobile/history';
import Heading from '@/components/ui/layout/Heading';

const NoteThread = lazy(() => import('@/components/social/note/NoteThread'));
export function InboxScreen({
  go,
  selectGroup,
  selectPeer,
}: {
  go: (s: ScreenName) => void;
  selectGroup: (groupId: string, kind: JsGroup['kind']) => void;
  selectPeer: (peer: string) => void;
}) {
  const t = useTranslations();
  const { scroll, ...vm } = useInboxScreen(selectGroup);
  if (vm.target) return <div className="screen active" data-screen="inbox">
    <InlineReader hostOwnsHistory title={t('social.thread')} onBack={vm.closeTarget}>
      <Suspense fallback={<Skeleton className="h-32" />}><NoteThread noteId={vm.target} onOpenNote={vm.setTarget} /></Suspense>
    </InlineReader>
  </div>;

  return (
    <div className="screen active" data-screen="inbox">
      <div className="app-header">
        <Button variant="bare" className="back-btn" aria-label={t('common.back')} onClick={historyBack}><ChevronLeftIcon size={20} /></Button>
        <Heading as="h2">{t('shell.inbox.title')}</Heading>
        {vm.tab !== 'mine' && <Button variant="bare" className="mark-all-read" aria-label={t('shell.inbox.markAllRead')} title={t('shell.inbox.markAllRead')} onClick={vm.markAllRead}><CheckIcon size={20} /></Button>}
      </div>
      <div className="filter-tabs native-scroll-x" data-tour="inbox-tabs">
        <Button
          variant="bare"
          className={`filter-tab ${vm.tab === 'mentions' ? 'active' : ''}`}
          data-testid="inbox-tab-mentions"
          aria-pressed={vm.tab === 'mentions'}
          onClick={() => vm.setTab('mentions')}
        >
          {t('shell.inbox.tab.mentions')}{vm.unreadMentions > 0 ? ` · ${vm.unreadMentions}` : ''}
        </Button>
        <Button
          variant="bare"
          className={`filter-tab ${vm.tab === 'dms' ? 'active' : ''}`}
          data-testid="inbox-tab-dms"
          aria-pressed={vm.tab === 'dms'}
          onClick={() => vm.setTab('dms')}
        >
          {t('shell.inbox.tab.dms')}{vm.unreadDms > 0 ? ` · ${vm.unreadDms}` : ''}
        </Button>
        <Button variant="bare" className={`filter-tab ${vm.tab === 'social' ? 'active' : ''}`} aria-pressed={vm.tab === 'social'} onClick={() => vm.setTab('social')} data-testid="inbox-tab-social">
          {t('mobile.inbox.social')}{vm.activity.unread > 0 ? ` · ${vm.activity.unread}` : ''}
        </Button>
        <Button variant="bare" className={`filter-tab ${vm.tab === 'mine' ? 'active' : ''}`} aria-pressed={vm.tab === 'mine'} onClick={() => vm.setTab('mine')} data-testid="inbox-tab-mine">{t('mobile.inbox.mine')}</Button>
      </div>
      {vm.tab === 'mine' ? <InteractionHistory /> : vm.tab === 'social' ? <div className="activity-list native-scroll-y" ref={scroll} data-testid="social-activity">
        {vm.activity.loading && <Skeleton className="h-32 rounded-xl" />}
        {vm.activity.failed && <Button variant="bare" onClick={vm.activity.retry}>{t('common.retry')}</Button>}
        {!vm.activity.loading && !vm.activity.failed && !vm.activity.items.length && <div className="empty-state">{t('mobile.inbox.emptySocial')}</div>}
        {vm.activity.groups.map(({event, reason, target, ids, people, read}) => (
          <NotificationCard publicActivity key={event.id} senderPubkey={event.pubkey} createdAt={event.created_at * 1000}
            label={people > 1 ? t('mobile.inbox.group', { action: t(`mobile.inbox.type.${reason}`), count: people }) : t(`mobile.inbox.type.${reason}`)} typeClass="mention" isRead={read}
            preview={reason === 'repost' ? '' : event.content.slice(0, 240)}
            onJump={() => vm.openSocial(ids, target)} />
        ))}
      </div> : <div className="activity-list native-scroll-y">
        {vm.isEmpty && (
          <div className="empty-state" style={{ padding: '40px 24px' }}>
            <BellIcon size={null} strokeWidth={1.5} />
            <div className="empty-state-title">{t('mobile.inbox.caughtUp')}</div>
            <div className="empty-state-desc">
              {vm.tab === 'mentions'
                ? t('mobile.inbox.emptyMentions')
                : t('mobile.inbox.emptyDms')}
            </div>
          </div>
        )}
        {vm.tab === 'mentions'
          ? vm.mentions.map((m) => (
            <MentionInboxCard key={m.id} mention={m} onJump={() => vm.jumpToMention(m)} />
          ))
          : (
            <>
              {vm.lockedDms > 0 && <LockedDmsCard count={vm.lockedDms} onJump={() => go('dms-list')} />}
              {vm.dmNotifications.map((d) => (
                <DmInboxCard key={d.id} dm={d} onJump={() => selectPeer(d.senderPubkey)} />
              ))}
            </>
          )}
      </div>}
    </div>
  );
}
