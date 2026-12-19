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
      className="profile-counts flex shrink-0 flex-wrap items-center gap-x-5 gap-y-1 px-5 py-2 text-sm font-medium text-lc-white/80 tabular-nums">
      <Button variant="bare" className="inline-flex items-center gap-1.5 hover:underline focus-visible:ring-2 focus-visible:ring-lc-green after:absolute after:inset-x-0 after:-inset-y-3 relative"
        aria-haspopup="dialog" onClick={() => setList('following')} data-testid="profile-following">
        {loading ? <Skeleton className="h-5 w-7" /> : <strong className="text-base leading-5 text-lc-green">{following}</strong>}
        {t('social.following')}
      </Button>
      <Button variant="bare" className="inline-flex items-center gap-1.5 hover:underline focus-visible:ring-2 focus-visible:ring-lc-green after:absolute after:inset-x-0 after:-inset-y-3 relative"
        title={t('social.followerEstimate')} aria-haspopup="dialog" onClick={() => setList('followers')} data-testid="profile-followers">
        {loading ? <Skeleton className="h-5 w-7" /> : <strong className="text-base leading-5 text-lc-green">{followers}</strong>}
        {t('social.followers')}
        <span className="sr-only">{t('social.followerEstimate')}</span>
      </Button>
      {list && <ProfileConnections pubkey={pubkey} list={list} onClose={close} onOpenProfile={openPerson} />}
    </div>
  );
}
