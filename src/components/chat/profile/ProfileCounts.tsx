'use client';

import { useTranslations } from 'next-intl';
import Button from '@/components/ui/buttons/Button';
import Skeleton from '@/components/ui/animations/Skeleton';
import { useProfileCounts } from '@/hooks/chat/profile/useProfileCounts';
import ProfileConnections from './ProfileConnections';

export default function ProfileCounts({ pubkey, onOpenProfile }: { pubkey: string; onOpenProfile?: (key: string) => void }) {
  const t = useTranslations();
  const { ref, list, setList, close, openPerson, loading, followers, following } = useProfileCounts(pubkey, onOpenProfile);
  return (
    <div ref={ref} data-testid="profile-counts" aria-busy={loading}
      className="profile-counts col-start-2 row-start-1 mt-16 grid w-full max-w-64 grid-cols-2 text-center text-[13px] font-medium text-lc-white/80 tabular-nums sm:text-sm">
      <Button variant="bare" className="group flex min-h-11 min-w-0 flex-col items-center justify-center rounded-xl hover:bg-lc-green/5 focus-visible:ring-2 focus-visible:ring-lc-green"
        title={t('social.followerEstimate')} aria-haspopup="dialog" onClick={() => setList('followers')} data-testid="profile-followers">
        {loading ? <Skeleton className="h-6 w-9" /> : <strong className="text-xl leading-6 text-lc-green">{followers}</strong>}
        <span className="group-hover:text-lc-white">{t('social.followers')}</span>
        <span className="sr-only">{t('social.followerEstimate')}</span>
      </Button>
      <Button variant="bare" className="group flex min-h-11 min-w-0 flex-col items-center justify-center rounded-xl hover:bg-lc-green/5 focus-visible:ring-2 focus-visible:ring-lc-green"
        aria-haspopup="dialog" onClick={() => setList('following')} data-testid="profile-following">
        {loading ? <Skeleton className="h-6 w-9" /> : <strong className="text-xl leading-6 text-lc-green">{following}</strong>}
        <span className="group-hover:text-lc-white">{t('social.following')}</span>
      </Button>
      {list && <ProfileConnections pubkey={pubkey} list={list} onClose={close} onOpenProfile={openPerson} />}
    </div>
  );
}
