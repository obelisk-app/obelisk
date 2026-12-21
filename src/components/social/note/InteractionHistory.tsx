'use client';

import { useTranslations } from 'next-intl';
import { useInteractionHistory } from '@/hooks/social/note/useInteractionHistory';
import Button from '@/components/ui/buttons/Button';
import Text from '@/components/ui/layout/Text';
import Skeleton from '@/components/ui/animations/Skeleton';
import NoteCard from './NoteCard';
import CommunityHistory from './CommunityHistory';
import NoteThread from './NoteThread';
import InlineReader from '../article/InlineReader';
import ArticleReader from '../article/ArticleReader';

export default function InteractionHistory({ hostOwnsHistory = false }: { hostOwnsHistory?: boolean }) {
  const t = useTranslations();
  const { ref, ...vm } = useInteractionHistory();
  return <>
    {vm.reader && <InlineReader hostOwnsHistory={hostOwnsHistory} title={t(typeof vm.reader === 'string' ? 'social.thread' : 'social.article')} onBack={() => vm.setReader(undefined)}>
      {typeof vm.reader === 'string' ? <NoteThread noteId={vm.reader} onOpenNote={vm.setReader} /> : <ArticleReader note={vm.reader} />}
    </InlineReader>}
    <div className="activity-list native-scroll-y min-h-0 h-full flex-1 overflow-y-auto px-3" style={vm.reader ? { display: 'none' } : undefined} ref={ref} data-testid="interaction-history">
    <div className="flex flex-wrap gap-2 pb-3">
      {(['likes', 'emoji', 'zaps', 'community'] as const).map(type => <Button key={type} variant={vm.type === type ? 'pill' : 'pillSecondary'} size="sm" aria-pressed={vm.type === type}
        onClick={() => vm.setType(type)}>{t(`mobile.inbox.${type}`)}</Button>)}
    </div>
    {vm.type === 'zaps' && <Text as="p" variant="caption">{t('mobile.inbox.zapHint')}</Text>}
    {vm.loading && <Skeleton className="h-32 rounded-xl" />}
    {vm.failed && <Button variant="bare" onClick={vm.retry}>{t('common.retry')}</Button>}
    {vm.type === 'community' && <CommunityHistory revision={vm.revision} retry={vm.retry} />}
    {vm.type !== 'community' && !vm.loading && !vm.failed && !vm.rows.length && <div className="empty-state">{t('mobile.inbox.emptySocial')}</div>}
    {vm.rows.map(row => <div key={`${row.target}:${row.reaction}`} className="border-b border-lc-border py-2">
      {row.reaction && <Text as="p" className="px-3">{row.reaction}</Text>}
      {row.note ? <NoteCard note={row.note} onOpenNote={vm.setReader} onOpenArticle={vm.setReader} /> : <Button variant="bare" onClick={() => vm.setReader(row.target)}>{t('social.noteNotFound')}</Button>}
    </div>)}
  </div></>;
}
