'use client';

import { lazy, Suspense } from 'react';
import Skeleton from '@/components/ui/animations/Skeleton';
import Input from '@/components/ui/forms/Input';
import { useSettingsSearch } from '@/hooks/settings/navigation/useSettingsSearch';
import './settings.css';
import '../settings/sections.css';
import { createPortal } from 'react-dom';
import type { JsUserMetadata } from '@/services/nostr-bridge';
import UserAvatar from '@/components/ui/media/UserAvatar';
import LazyMediaLibraryModal from '@/components/media/library/LazyMediaLibraryModal';
import { useTranslations } from 'next-intl';
import Button from '@/components/ui/buttons/Button';
import CloseButton from '@/components/ui/buttons/CloseButton';
import {
  BellIcon,
  FileIcon,
  LogOutIcon,
  PaletteIcon,
  ServerIcon,
  GearIcon,
  SearchIcon,
  ChevronRightIcon,
  ShieldIcon,
  SmileIcon,
  SparklesIcon,
  UserIcon,
  UserPlusIcon,
  WrenchIcon,
  ZapIcon,
} from '@/assets/icons';
import type { SettingsSection } from '@/services/settings/open-settings';
import { GeneralSettingsSection } from '../settings/GeneralSettingsSection';
import { useCanInvite } from '@/hooks/settings/invite/useCanInvite';
import type { MessageKey } from '@/i18n/keys';
import Heading from '@/components/ui/layout/Heading';
import Text from '@/components/ui/layout/Text';

// The gear opens General. Loading the wallet, profile editor and relay tools
// should never hold up navigation or the language control.
const EditProfileForm = lazy(() => import('../settings/EditProfileForm').then(m => ({ default: m.EditProfileForm })));
const AdvancedSettingsSection = lazy(() => import('../settings/AdvancedSettingsSection').then(m => ({ default: m.AdvancedSettingsSection })));
const PrivacySettingsSection = lazy(() => import('../settings/PrivacySettingsSection').then(m => ({ default: m.PrivacySettingsSection })));
const ReleaseNotes = lazy(() => import('@/components/settings/releases/ReleaseNotes'));
const LocalDataPanel = lazy(() => import('@/components/settings/privacy/LocalDataPanel'));
const AppearancePreferenceControls = lazy(() => import('@/components/settings/appearance/AppearancePreferenceControls'));
const NotificationSettings = lazy(() => import('@/components/settings/notifications/NotificationSettings'));
const SocialRelaySettings = lazy(() => import('@/components/settings/social-relays/SocialRelaySettings'));
const WalletSettings = lazy(() => import('@/components/settings/wallet/WalletSettings'));
const RelayInviteSettings = lazy(() => import('@/components/settings/invite/RelayInviteSettings'));

type SettingsNavGroup = {
  label: MessageKey;
  items: ReadonlyArray<{ id: SettingsSection; Icon: (p: { size?: number }) => React.ReactElement }>;
};

const USER_NAV: SettingsNavGroup = { label: 'settings.group.user', items: [{ id: 'profile', Icon: UserIcon }] };
// A signed-in account can open this panel; the relay checks permissions on demand.
const USER_NAV_WITH_INVITES: SettingsNavGroup = {
  label: 'settings.group.user',
  items: [{ id: 'profile', Icon: UserIcon }, { id: 'invites', Icon: UserPlusIcon }],
};

const APP_NAV: SettingsNavGroup = {
  label: 'settings.group.app',
  items: [
    { id: 'general', Icon: GearIcon },
    { id: 'releases', Icon: SparklesIcon },
    { id: 'appearance', Icon: PaletteIcon },
    { id: 'notifications', Icon: BellIcon },
    { id: 'relays', Icon: ServerIcon },
    { id: 'privacy', Icon: ShieldIcon },
    { id: 'wallet', Icon: ZapIcon },
    { id: 'media', Icon: SmileIcon },
    { id: 'data', Icon: FileIcon },
    { id: 'advanced', Icon: WrenchIcon },
  ],
};

const shortcuts = [
  { id: 'appearance', Icon: PaletteIcon }, { id: 'notifications', Icon: BellIcon },
  { id: 'privacy', Icon: ShieldIcon }, { id: 'media', Icon: SmileIcon },
] as const;

type Props = {
  pubkey: string;
  meta: JsUserMetadata | null;
  displayName: string;
  settingsTab: SettingsSection;
  setSettingsTab: (tab: SettingsSection) => void;
  /** Leave the settings (and the panel). */
  onDone: () => void;
  onLogout: () => void;
};

/** Keep navigation and the section heading mounted while individual tools load. */
export function UserSettingsModal({ pubkey, meta, displayName, settingsTab, setSettingsTab, onDone, onLogout }: Props) {
  const t = useTranslations();
  const user = useCanInvite() ? USER_NAV_WITH_INVITES : USER_NAV;
  const nav = useSettingsSearch([user, APP_NAV], settingsTab, setSettingsTab);
  return createPortal(
    <div
      className="fixed inset-0 z-[100] grid place-items-center bg-black/75"
      data-testid="user-edit-modal"
      role="dialog" aria-modal="true" aria-label={t('shell.user.settings')}
    >
      <div className="settings-frame">
        {/* The neutral dismiss every dialog uses (ModalHeader's), not a red "destructive" circle. */}
        <CloseButton
          onClick={onDone}
          className="settings-close absolute right-4 top-4 z-10"
          title={`${t('common.close')} (Esc)`}
          data-testid="user-settings-close"
        />
        <aside className="settings-side">
          <div className="settings-identity">
            <div className="flex items-center gap-3 min-w-0">
              <UserAvatar pubkey={pubkey} picture={meta?.picture ?? null} size={8} name={displayName} initialClassName="text-sm" />
              <div className="min-w-0">
                <Text as="div" size="sm" weight="semibold" tone="default" className="truncate">{displayName}</Text>
                <div className="text-xs text-lc-green truncate">{meta?.nip05 || t('shell.user.settings')}</div>
              </div>
            </div>
          </div>
          <div className="settings-search">
            <SearchIcon size={17} />
            <Input type="search" variant="bare" autoFocus={settingsTab === 'general'}
              aria-label={t('settings.searchSections')} placeholder={t('settings.searchSections')}
              value={nav.query} onChange={e => nav.setQuery(e.target.value)} onKeyDown={nav.keyDown} />
          </div>
          <nav className="settings-nav" aria-label={t('shell.user.settings')}>
            {!nav.matches.length && <Text as="div" variant="muted" className="p-3" role="status">{t('settings.noSections')}</Text>}
            {nav.matches.map((group) => (
              <div key={group.label}>
                <Text as="div" variant="label" size="10" tone="muted" weight="semibold" className="settings-nav-label">
                  {t(group.label)}
                </Text>
                <div className="space-y-0.5">
                  {group.items.map(({ id, Icon }) => (
                    <Button
                      variant="bare"
                      key={id}
                      ref={settingsTab === id ? nav.activeLink : undefined}
                      type="button"
                      onClick={() => nav.select(id)}
                      aria-current={settingsTab === id ? 'page' : undefined}
                      className="settings-link"
                      data-testid={id === 'media' ? 'desktop-media-library' : `settings-nav-${id}`}
                    >
                      <span className="shrink-0 text-lc-green" aria-hidden="true"><Icon size={16} /></span>
                      <span>{t(`settings.section.${id}.label`)}</span>
                    </Button>
                  ))}
                </div>
              </div>
            ))}
          </nav>
          <div className="settings-signout">
            <Button
              variant="bare"
              type="button"
              onClick={onLogout}
              aria-haspopup="dialog"
              aria-label={t('shell.user.logOut')}
              className="flex w-full items-center gap-2.5 rounded-md bg-red-500/20 px-3 py-2 text-sm font-semibold text-red-300 hover:bg-red-500/30"
              data-testid="desktop-logout"
            >
              <LogOutIcon size={16} />
              <span>{t('shell.user.logOut')}</span>
            </Button>
          </div>
        </aside>
        <main key={settingsTab} className="settings-content" data-media={settingsTab === 'media'}>
          {settingsTab === 'media' ? (
            <LazyMediaLibraryModal embedded onClose={() => setSettingsTab('profile')} />
          ) : (
            <div className="settings-detail" data-testid={`settings-section-${settingsTab}`}>
              <div className="settings-intro">
                <Heading as="h2" className="text-lc-white text-2xl font-semibold">{t(`settings.section.${settingsTab}.label`)}</Heading>
              </div>
              <div className={settingsTab === 'general' ? 'settings-scroll' : 'settings-scroll settings-tools'}>
                <Text as="p" variant="muted" className="settings-summary">{t(`settings.section.${settingsTab}.desc`)}</Text>
                <Suspense fallback={
                  <div role="status" aria-label={t('common.loading')} className="space-y-3">
                    <Skeleton className="h-20 rounded-xl" />
                    <Skeleton className="h-20 rounded-xl" />
                  </div>
                }>
                  {settingsTab === 'profile' && (
                    <EditProfileForm pubkey={pubkey} initial={meta} onCancel={onDone} onSaved={onDone} />
                  )}
                  {settingsTab === 'invites' && <RelayInviteSettings />}
                  {settingsTab === 'general' && <>
                    <GeneralSettingsSection />
                    <Heading as="h3" variant="panel" className="mt-7 mb-3">{t('settings.quickAccess')}</Heading>
                    <div className="settings-shortcuts">
                      {shortcuts.map(({ id, Icon }) => (
                        <Button key={id} variant="bare" onClick={() => nav.select(id)}>
                          <span className="settings-shortcut-icon"><Icon size={20} /></span>
                          <span>{t(`settings.section.${id}.label`)}</span><ChevronRightIcon size={16} />
                        </Button>
                      ))}
                    </div>
                  </>}
                  {settingsTab === 'releases' && <ReleaseNotes />}
                  {settingsTab === 'appearance' && <AppearancePreferenceControls />}
                  {settingsTab === 'notifications' && <NotificationSettings />}
                  {settingsTab === 'relays' && <SocialRelaySettings />}
                  {settingsTab === 'privacy' && <PrivacySettingsSection />}
                  {settingsTab === 'wallet' && <WalletSettings />}
                  {settingsTab === 'data' && <LocalDataPanel />}
                  {settingsTab === 'advanced' && <AdvancedSettingsSection />}
                </Suspense>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>,
    document.body,
  );
}
