'use client';

import { useTranslations } from 'next-intl';
import Skeleton from '@/components/ui/animations/Skeleton';
import { useProfileCounts } from '@/hooks/chat/profile/useProfileCounts';

export default function ProfileCounts({ pubkey }: { pubkey: string }) {
  const t = useTranslations();
  const { ref, loading, following, followers } = useProfileCounts(pubkey);
  return (
    <div ref={ref} data-testid="profile-counts" aria-busy={loading}
      className="profile-counts flex shrink-0 flex-wrap items-center gap-x-5 gap-y-1 px-5 py-2 text-sm font-medium text-lc-white/80 tabular-nums">
      <span className="inline-flex items-center gap-1.5">
        {loading ? <Skeleton className="h-5 w-7" /> : <strong className="text-base leading-5 text-lc-green">{following}</strong>}
        {t('social.following')}
      </span>
      <span className="inline-flex items-center gap-1.5" title={t('social.followerEstimate')}>
        {loading ? <Skeleton className="h-5 w-7" /> : <strong className="text-base leading-5 text-lc-green">{followers}</strong>}
        {t('social.followers')}
        <span className="sr-only">{t('social.followerEstimate')}</span>
      </span>
    </div>
  );
}
