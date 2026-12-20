'use client';

import { useTranslations } from 'next-intl';
import Modal from '@/components/ui/overlays/Modal';
import ModalHeader from '@/components/ui/overlays/ModalHeader';
import Button from '@/components/ui/buttons/Button';
import UserRow from '@/components/ui/data/UserRow';
import Skeleton from '@/components/ui/animations/Skeleton';
import Text from '@/components/ui/layout/Text';
import { useProfileConnections } from '@/hooks/chat/profile/useProfileConnections';
import { ChevronRightIcon } from '@/assets/icons';

export default function ProfileConnections({ pubkey, list, onClose, onOpenProfile }: {
  pubkey: string; list: 'followers' | 'following'; onClose: () => void; onOpenProfile: (key: string) => void;
}) {
  const t = useTranslations();
  const { body, ...vm } = useProfileConnections(pubkey, list);
  const title = list === 'followers' ? t('social.followers') : t('social.following');
  return (
    <Modal onClose={onClose} aria-label={title} testId="profile-connections" layerClassName="z-[150]"
      panelClassName="mx-3 flex max-h-[82dvh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-lc-green/20 bg-lc-dark text-lc-white shadow-2xl">
      <ModalHeader title={title} onClose={onClose} />
      <div ref={body} tabIndex={-1} className="min-h-0 overflow-y-auto overscroll-contain p-3 outline-none" aria-busy={vm.loading}>
        {list === 'followers' && <Text as="p" size="xs" tone="muted" className="px-2 pb-3">{t('social.followerCoverage')}</Text>}
        {vm.people.map(person => (
          <Button key={person.pubkey} variant="bare" data-testid="profile-connection" className="block w-full rounded-xl py-1.5 hover:bg-lc-green/5 focus-visible:ring-2 focus-visible:ring-lc-green" onClick={() => onOpenProfile(person.pubkey)}>
            <UserRow pubkey={person.pubkey} name={person.label} meta={person.detail} picture={person.picture}
              trailing={<ChevronRightIcon size={16} className="text-lc-muted" />} />
          </Button>
        ))}
        {vm.loading && <div role="status" aria-label={t('common.loading')} className="space-y-3 p-2">
          <Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-4/5" /><Skeleton className="h-10 w-3/5" />
        </div>}
        {!vm.loading && (vm.error || !vm.people.length) && <Text as="p" variant="muted" className="p-4 text-center" role="status">
          {vm.error ? t('social.connectionsUnavailable') : t('social.connectionsEmpty')}
        </Text>}
        {!vm.loading && (vm.hasMore || !vm.people.length) && <Button variant="outlinePill" className="mt-2 min-h-11 w-full" onClick={vm.more}>
          {vm.error || !vm.people.length ? t('common.retry') : t('social.loadMore')}
        </Button>}
      </div>
    </Modal>
  );
}
