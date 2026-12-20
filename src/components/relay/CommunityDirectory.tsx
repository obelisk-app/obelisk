import { useTranslations } from 'next-intl';
import { useAddRelay } from '@/hooks/relay/rail/useAddRelay';
import Heading from '@/components/ui/layout/Heading';
import List from '@/components/ui/layout/List';
import { SuggestedRelayItem } from './SuggestedRelayItem';
import { JoinCommunityForm } from './JoinCommunityForm';

export default function CommunityDirectory({ onClose }: { onClose: () => void }) {
  const t = useTranslations('shell.rail.addModal');
  const vm = useAddRelay();
  return (
    <>
      <section className="space-y-2">
        <Heading as="h3" className="text-sm font-semibold text-lc-green">{t('suggested')}</Heading>
        <List marker="none" className="max-h-[36dvh] overflow-y-auto overscroll-contain">
          {vm.communities.map(({ url }) => (
            <SuggestedRelayItem key={url} url={url} alreadyAdded={vm.isConfigured(url)} onAdded={onClose} />
          ))}
        </List>
      </section>
      <JoinCommunityForm onClose={onClose} />
    </>
  );
}
