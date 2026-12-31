'use client';

import Text from '@/components/ui/layout/Text';
import Button from '@/components/ui/buttons/Button';
import UserPanel from '../../user-panel/UserPanel';
import { GearIcon, LogOutIcon } from '@/assets/icons';
import { useTranslations } from 'next-intl';
import UserAvatar from '@/components/ui/media/UserAvatar';
import { useSidebarMe } from '@/hooks/shell/panes/sidebar/useSidebarMe';

/** Profile and account actions at the foot of the sidebar. */
export function SidebarMe({ collapsible = false }: { collapsible?: boolean }) {
  const t = useTranslations();
  const vm = useSidebarMe();

  if (!vm.myPubkey) return null;
  // Reveal on the PARENT's hover (`group/me`), not this element's, so the
  // whole bar is one target - expanding only when the pointer happens to
  // land on the avatar would feel broken.
  const revealed = collapsible
    ? 'hidden group-hover/me:flex group-focus-within/me:flex'
    : 'flex';
  // Keep the buttons focusable when the confirmation moves focus off the card.
  // Escape can then return to the opener and expand the card again.
  const controls = collapsible ? 'sr-only group-hover/me:not-sr-only group-focus-within/me:not-sr-only' : '';
  const action = 'size-11 shrink-0 rounded-xl transition-colors [&>svg]:mx-auto';
  return (
    <div className="relative flex w-full items-center gap-1">
      <Button
        variant="bare"
        type="button"
        onClick={vm.openProfile}
        className="flex min-w-0 flex-1 items-center gap-2 rounded text-left hover:bg-lc-card/50"
        title={t('shell.desktop.me.profile')}
        data-testid="sidebar-profile-button"
        data-tour="profile-button"
      >
        {/* The same avatar and fallback letter as the settings header and the profile editor. */}
        <UserAvatar pubkey={vm.myPubkey} picture={vm.meta?.picture ?? null} size={8} name={vm.name ?? undefined} initialClassName="text-sm" />
        <div className={`min-w-0 flex-1 flex-col ${revealed}`}>
          <Text as="div" size="sm" tone="default" weight="semibold" className="truncate">
            {vm.name || t('shell.desktop.me.you')}
          </Text>
          {/* NIP-05 when there is one, else a short npub - never raw hex. */}
          <Text as="div" size="11" tone="muted" className="truncate" data-testid="sidebar-profile-handle">
            {vm.handle}
          </Text>
        </div>
      </Button>
      <div className={`flex shrink-0 gap-1 ${controls}`}>
        <Button
          variant="bare"
          onClick={vm.openPreferences}
          onPointerEnter={vm.preloadSettings}
          onFocus={vm.preloadSettings}
          className={`${action} text-lc-white hover:bg-lc-green/15 hover:text-lc-green`}
          title={t('settings.openPreferences')}
          aria-label={t('settings.openPreferences')}
          data-testid="user-settings-button"
        >
          <GearIcon size={18} />
        </Button>
        <Button
          variant="bare"
          onClick={vm.logout}
          className={`${action} text-red-300 hover:bg-red-500/15 focus-visible:bg-red-500/15`}
          title={t('shell.user.logOut')}
          aria-label={t('shell.user.logOut')}
          aria-haspopup="dialog"
          data-testid="sidebar-logout"
        >
          <LogOutIcon size={18} />
        </Button>
      </div>
      {vm.editing && (
        <UserPanel
          pubkey={vm.myPubkey}
          isMe
          initialEditing
          initialTab={vm.initialTab}
          onClose={vm.closePanel}
        />
      )}
    </div>
  );
}

