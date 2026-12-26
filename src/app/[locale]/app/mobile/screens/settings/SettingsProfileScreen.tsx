'use client';

import { useAccountSwitch } from '@/hooks/shell/mobile/screens/settings/useAccountSwitch';
import Sheet from '@/components/ui/overlays/Sheet';
import SheetHeader from '@/components/ui/overlays/SheetHeader';
import SheetActions from '@/components/ui/overlays/SheetActions';
import { profileShortNpub } from '@/utils/identity/profile-labels';
import NostrProfile from '@/components/chat/profile/NostrProfile';
import { useTranslations } from 'next-intl';
import { type ScreenName } from '@/utils/shell/mobile/url-state';
import Heading from '@/components/ui/layout/Heading';

export function SettingsProfileScreen({ go, onOpenProfile }: { go: (s: ScreenName) => void; onOpenProfile?: (key: string) => void }) {
  const t = useTranslations();
  const account = useAccountSwitch();
  const myPubkey = account.pubkey;

  return (
    <div className="screen active" data-screen="settings-profile">
      <Heading as="h2" className="sr-only">{t('settings.you')}</Heading>
      <div className="min-h-0 flex-1" inert={account.open}>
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
            onSwitchAccount={account.show}
          />
        )}
      </div>
      {account.open && myPubkey && (
        <Sheet screen="switch-account" label={t('mobile.profile.switchAccount')} onClose={account.close} zIndex={60}>
          <SheetHeader title={t('mobile.profile.switchAccount')} subtitle={t('mobile.profile.switchHint')} />
          <div className="text-center font-mono text-sm text-lc-green">{profileShortNpub(myPubkey)}</div>
          <SheetActions primary={{ label: t('mobile.profile.switchConfirm'), onClick: account.confirm, testId: 'confirm-account-switch' }} onCancel={account.close} />
        </Sheet>
      )}
    </div>
  );
}

// ───────────────────────────────────────────────────────────────────────────
// 16b - settings · profile · edit
