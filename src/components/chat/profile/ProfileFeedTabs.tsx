'use client';

import type { ProfileFeedTab } from '@/services/social/profile-feed';
import { useTranslations } from 'next-intl';
import SegmentedControl from '@/components/ui/forms/SegmentedControl';

/** Shorter phone labels keep all four choices visible on a narrow screen. */
export function ProfileFeedTabs({ tab, onTab, mobile }: { tab: ProfileFeedTab; onTab: (tab: ProfileFeedTab) => void; mobile?: boolean }) {
  const t = useTranslations();
  return (
    <div className="profile-feed-tabs sticky top-0 z-[2] flex justify-center border-y border-lc-border bg-lc-black/95 px-4 py-2 backdrop-blur">
      <SegmentedControl
        aria-label={t('chat.profile.title')}
        fit="fill"
        className="max-w-md"
        value={tab}
        onChange={onTab}
        options={[
          { value: 'posts', label: mobile ? t('social.filter.notes') : t('social.profileFeed.posts'), testId: 'profile-tab-posts' },
          { value: 'replies', label: t('social.profileFeed.replies'), testId: 'profile-tab-replies' },
          { value: 'articles', label: t('social.profileFeed.articles'), testId: 'profile-tab-articles' },
          { value: 'media', label: mobile ? t('mobile.profile.media') : t('social.profileFeed.media'), testId: 'profile-tab-media' },
        ]}
      />
    </div>
  );
}
