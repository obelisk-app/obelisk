'use client';

import { useTranslations } from 'next-intl';
import { lazy, Suspense } from 'react';
import Skeleton from '@/components/ui/animations/Skeleton';
import {
  BellIcon, ChatIcon, FileIcon, HelpCircleIcon, LogOutIcon, PaletteIcon, PhoneIcon,
  ServerIcon, ShieldIcon, SmileIcon, SparklesIcon, TerminalIcon, UserPlusIcon, ZapIcon,
} from '@/assets/icons';
import Section from '@/components/ui/layout/Section';
import Heading from '@/components/ui/layout/Heading';
import Button from '@/components/ui/buttons/Button';
import BackButton from '@/components/ui/buttons/BackButton';
import LanguagePreference from '@/components/settings/appearance/LanguagePreference';
import LazyMediaLibraryModal from '@/components/media/library/LazyMediaLibraryModal';
import AccountBackupExport from '@/components/settings/account/AccountBackupExport';
import { useSettingsPrefsScreen } from '@/hooks/shell/mobile/screens/settings/useSettingsPrefsScreen';
import type { ScreenName } from '@/utils/shell/mobile/url-state';
import { DisconnectConfirmSheet } from '../../sheets/account/DisconnectConfirmSheet';
import { SettingsSubScreen } from './SettingsSubScreen';
import { PreferenceRow } from './PreferenceRow';
import '../../../settings/sections.css';

const ReleaseNotes = lazy(() => import('@/components/settings/releases/ReleaseNotes'));
const AppearancePreferenceControls = lazy(() => import('@/components/settings/appearance/AppearancePreferenceControls'));
const NotificationSettings = lazy(() => import('@/components/settings/notifications/NotificationSettings'));
const SocialRelaySettings = lazy(() => import('@/components/settings/social-relays/SocialRelaySettings'));
const MutedAndBlocked = lazy(() => import('@/components/settings/privacy/MutedAndBlocked'));
const CallSettings = lazy(() => import('@/components/settings/notifications/CallSettings'));
const WalletSettings = lazy(() => import('@/components/settings/wallet/WalletSettings'));
const DeveloperSignatureTest = lazy(() => import('@/components/settings/account/DeveloperSignatureTest'));
const LocalDataPanel = lazy(() => import('@/components/settings/privacy/LocalDataPanel'));
const RelayInviteSettings = lazy(() => import('@/components/settings/invite/RelayInviteSettings'));

export function SettingsPrefsScreen({ go }: { go: (s: ScreenName, dir?: 'forward' | 'back') => void }) {
  const t = useTranslations();
  const { listRef, ...vm } = useSettingsPrefsScreen();
  const titles = {
    releases: t('settings.section.releases.label'),
    appearance: t('settings.preferences.appearance.title'),
    invites: t('settings.section.invites.label'),
    data: t('settings.section.data.label'),
    notifications: t('settings.preferences.notifications.title'),
    relays: t('settings.preferences.socialRelays.title'),
    calls: t('settings.calls.title'),
    wallet: t('settings.wallet.title'),
    privacy: t('settings.moderation.title'),
    developer: t('settings.developer.title'),
  };

  if (vm.view !== 'main') return (
    <SettingsSubScreen key={vm.view} screen={`settings-${vm.view}`} title={titles[vm.view]} onBack={vm.closeView}
      backTestId={vm.view === 'invites' ? 'relay-invites-back' : vm.view === 'data' ? 'local-data-back' : 'prefs-detail-back'}>
      <Suspense fallback={<Skeleton className="h-32 rounded-xl" role="status" aria-label={t('common.loading')} />}>
        {vm.view === 'appearance' && <AppearancePreferenceControls variant="mobile" />}
        {vm.view === 'releases' && <ReleaseNotes />}
        {vm.view === 'invites' && <RelayInviteSettings mobile />}
        {vm.view === 'data' && <LocalDataPanel mobile />}
        {vm.view === 'notifications' && <NotificationSettings mobile />}
        {vm.view === 'relays' && <SocialRelaySettings mobile />}
        {vm.view === 'calls' && <CallSettings mobile />}
        {vm.view === 'wallet' && <WalletSettings mobile />}
        {vm.view === 'privacy' && <MutedAndBlocked mobile />}
        {vm.view === 'developer' && <DeveloperSignatureTest mobile />}
      </Suspense>
    </SettingsSubScreen>
  );

  return (
    <>
      <div className="screen active preferences-screen" data-screen="settings-prefs">
        <div className="app-header">
          <BackButton onClick={() => go('settings-profile', 'back')} data-testid="prefs-back" />
          <Heading as="h2">{t('settings.preferencesTitle')}</Heading>
        </div>
        <div className="settings-body native-scroll-y" ref={listRef}>
          <Section variant="mobile" headingAs="h3" title={t('settings.preferences.mobile.app')} contentClassName="preference-group">
            <LanguagePreference variant="mobile" />
            <PreferenceRow icon={<SparklesIcon />} label={titles.releases} onClick={() => vm.openView('releases')} testId="mobile-releases-submenu" />
            <PreferenceRow icon={<PaletteIcon />} label={titles.appearance} onClick={() => vm.openView('appearance')} testId="mobile-appearance-submenu" />
            <PreferenceRow icon={<SmileIcon />} label={t('mobile.settings.packs')} onClick={vm.openMediaLibrary} testId="mobile-media-library" />
            <PreferenceRow icon={<HelpCircleIcon />} label={t('shell.hints.replay')} onClick={vm.replayHints} testId="mobile-replay-hints" action />
          </Section>
          <Section variant="mobile" headingAs="h3" title={t('mobile.settings.communication')} contentClassName="preference-group">
            <PreferenceRow icon={<ChatIcon />} label={t('settings.preferences.directMessages.label')}
              description={t('settings.preferences.directMessages.mobileDescription')} checked={vm.dmOptInEnabled}
              onClick={vm.toggleDms} testId="mobile-dm-opt-in-toggle" />
            <PreferenceRow icon={<BellIcon />} label={titles.notifications} onClick={() => vm.openView('notifications')} testId="mobile-notifications-submenu" />
            <PreferenceRow icon={<PhoneIcon />} label={titles.calls} onClick={() => vm.openView('calls')} testId="mobile-calls-submenu" />
            <PreferenceRow icon={<ServerIcon />} label={titles.relays} onClick={() => vm.openView('relays')} testId="mobile-relays-submenu" />
          </Section>
          <Section variant="mobile" headingAs="h3" title={t('mobile.settings.account')} contentClassName="preference-group">
            {vm.canInvite && <PreferenceRow icon={<UserPlusIcon />} label={titles.invites} onClick={() => vm.openView('invites')} testId="mobile-invites-submenu" />}
            <PreferenceRow icon={<ZapIcon />} label={titles.wallet} onClick={() => vm.openView('wallet')} testId="mobile-wallet-submenu" />
            <PreferenceRow icon={<ShieldIcon />} label={titles.privacy} onClick={() => vm.openView('privacy')} testId="mobile-privacy-submenu" />
            <PreferenceRow icon={<FileIcon />} label={titles.data} onClick={() => vm.openView('data')} testId="mobile-local-data-submenu" />
          </Section>
          <Section variant="mobile" headingAs="h3" title={t('settings.preferences.backup.advanced')} contentClassName="preference-group">
            <AccountBackupExport mobile />
            <PreferenceRow icon={<TerminalIcon />} label={titles.developer} onClick={() => vm.openView('developer')} testId="mobile-developer-submenu" />
          </Section>
          <Button variant="mobileDanger" onClick={vm.askLogout} data-testid="disconnect-btn">
            <LogOutIcon size={null} strokeWidth={2} />{t('mobile.settings.disconnect')}
          </Button>
        </div>
      </div>
      {vm.mediaLibraryOpen && <LazyMediaLibraryModal fromSettings onClose={vm.closeMediaLibrary} />}
      {vm.confirmingLogout && <DisconnectConfirmSheet onConfirm={vm.confirmLogout} onCancel={vm.cancelLogout} />}
    </>
  );
}
