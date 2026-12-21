import { useTranslations } from 'next-intl';
import { useCommunityHistory } from '@/hooks/social/note/useCommunityHistory';
import Button from '@/components/ui/buttons/Button';
import Text from '@/components/ui/layout/Text';
import Skeleton from '@/components/ui/animations/Skeleton';

export default function CommunityHistory({ revision, retry }: { revision: number; retry: () => void }) {
  const t = useTranslations();
  const vm = useCommunityHistory(revision);
  return <>
    <Text as="p" variant="caption" className="break-all">{vm.relay}</Text>
    {vm.loading && <Skeleton className="h-32 rounded-xl" />}
    {vm.failed && <Button variant="bare" onClick={retry}>{t('common.retry')}</Button>}
    {!vm.loading && !vm.failed && !vm.rows.length && <div className="empty-state">{t('mobile.inbox.emptySocial')}</div>}
    {vm.rows.map(row => <div key={row.id} className="border-b border-lc-border py-3">
      <Text as="p" tone="accent" weight="semibold" className="break-words">{row.label} · #{row.channel}</Text>
      <Text as="p" variant="caption">{row.author}</Text>
      <Text as="p" className="whitespace-pre-wrap break-words" dir="auto">{row.content}</Text>
    </div>)}
  </>;
}
