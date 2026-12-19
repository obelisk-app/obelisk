'use client';

import { useTranslations } from 'next-intl';
import Skeleton from '@/components/ui/animations/Skeleton';
import { useProfileCounts } from '@/hooks/chat/profile/useProfileCounts';

export default function ProfileCounts({ pubkey }: { pubkey: string }) {
  const t = useTranslations();
  const { ref, loading, following, followers } = useProfileCounts(pubkey);
  return (
    <div ref={ref} data-testid="profile-counts" aria-busy={loading}
      className="profile-counts flex shrink-0 flex-wrap items-center gap-x-5 gap-y-1 px-5 py-2 text-sm text-lc-muted tabular-nums">
      <span className="inline-flex items-center gap-1.5">
        {loading ? <Skeleton className="h-4 w-7" /> : <strong className="text-lc-white">{following}</strong>}
        {t('social.following')}
      </span>
      <span className="inline-flex items-center gap-1.5" title={t('social.followerEstimate')}>
        {loading ? <Skeleton className="h-4 w-7" /> : <strong className="text-lc-white">{followers}</strong>}
        {t('social.followers')}
        <span className="sr-only">{t('social.followerEstimate')}</span>
      </span>
    </div>
  );
}
