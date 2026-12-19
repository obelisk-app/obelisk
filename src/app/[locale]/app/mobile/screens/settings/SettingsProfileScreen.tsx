'use client';

import { useMyPubkey } from '@/hooks/session/useSession';
import NostrProfile from '@/components/chat/profile/NostrProfile';
import { useTranslations } from 'next-intl';
import { type ScreenName } from '@/utils/shell/mobile/url-state';
import Heading from '@/components/ui/layout/Heading';

export function SettingsProfileScreen({ go, onOpenProfile }: { go: (s: ScreenName) => void; onOpenProfile?: (key: string) => void }) {
  const t = useTranslations();
  const myPubkey = useMyPubkey();

  return (
    <div className="screen active" data-screen="settings-profile">
      <Heading as="h2" className="sr-only">{t('settings.you')}</Heading>
      <div className="min-h-0 flex-1">
        {myPubkey && (
          <NostrProfile
            mobile
            mainView
            onOpenProfile={onOpenProfile}
            pubkey={myPubkey}
            onClose={() => {}}
            settingsMode
            onEditProfile={() => go("profile-edit")}
            onOpenSettings={() => go("settings-prefs")}
          />
        )}
      </div>
    </div>
  );
}

// ───────────────────────────────────────────────────────────────────────────
// 16b - settings · profile · edit
