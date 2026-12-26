'use client';

import type { JsUserMetadata } from '@/services/nostr-bridge';
import { useTranslations } from 'next-intl';
import ProfileMenu from '@/components/social/profile/ProfileMenu';
import UserAvatar from '@/components/ui/media/UserAvatar';
import RemoteImage from '@/components/ui/media/RemoteImage';
import Button from '@/components/ui/buttons/Button';
import { ChevronDownIcon, ChevronLeftIcon, CloseIcon, CopyIcon, EditIcon, GearIcon } from '@/assets/icons';
import { profileShortNpub } from '@/utils/identity/profile-labels';
import { copyWithToast } from '@/services/common/clipboard';
import IconButton from '@/components/ui/buttons/IconButton';
import Heading from '@/components/ui/layout/Heading';

type Meta = Partial<JsUserMetadata> | null | undefined;

/**
 * Close control, banner, avatar row and name block of a profile page.
 * Everything above the bio.
 */
export function ProfileHeader({
  pubkey,
  meta,
  displayName,
  isMe,
  mobile,
  settingsMode,
  hideClose,
  publicPage,
  address,
  onClose,
  onEditProfile,
  onOpenSettings,
  onSwitchAccount,
  onCopyNpub,
  onExpandMedia,
}: {
  pubkey: string;
  meta: Meta;
  displayName: string;
  isMe: boolean;
  mobile: boolean;
  settingsMode: boolean;
  hideClose: boolean;
  publicPage?: boolean;
  address?: string | null;
  onClose: () => void;
  onEditProfile?: () => void;
  onOpenSettings?: () => void;
  onSwitchAccount?: () => void;
  onCopyNpub: () => void;
  onExpandMedia: (url: string) => void;
}) {
  const t = useTranslations();
  const handle = address || meta?.nip05;
  const phone = mobile && !publicPage;
  const owner = settingsMode && isMe;
  const menu = <ProfileMenu pubkey={pubkey} displayName={displayName} canModerate={!isMe} publicPage={publicPage} address={address} cover={phone} />;
  const back = !settingsMode && !publicPage && (
    <IconButton tone="overlay" size="11" onClick={onClose} className={phone ? 'back-btn' : 'back-btn md:hidden'} aria-label={t('common.back')}>
      <ChevronLeftIcon size={18} strokeWidth={2} />
    </IconButton>
  );
  return (
    <>
      {!phone && !settingsMode && !hideClose && (
        <div className="sticky top-3 z-10 hidden h-0 shrink-0 md:flex md:justify-end" data-testid="profile-explore-close-sticky">
          <IconButton
            tone="overlay"
            onClick={onClose}
            className="mr-3"
            aria-label={t('common.close')}
            data-testid="profile-explore-close"
          >
            <CloseIcon size={18} />
          </IconButton>
        </div>
      )}

      {phone && (
        <div className="profile-view-topbar">
          {back}
          {owner && onOpenSettings && (
            <IconButton tone="overlay" size="11" onClick={onOpenSettings} aria-label={t('settings.preferencesTitle')}
              title={t('settings.preferencesTitle')} data-testid="profile-settings-gear"><GearIcon size={22} /></IconButton>
          )}
          {owner && onSwitchAccount && (
            <Button variant="bare" className="profile-account-switch" onClick={onSwitchAccount} aria-haspopup="dialog"
              aria-label={`${t('mobile.profile.switchAccount')}: ${displayName}`} data-testid="profile-account-switch">
              <span className="min-w-0 truncate">{displayName}</span><ChevronDownIcon size={18} strokeWidth={2} className="shrink-0" />
            </Button>
          )}
          {menu}
        </div>
      )}

      <div
        className="profile-view-banner relative h-36 shrink-0 bg-gradient-to-br from-lc-olive to-lc-black"
        data-testid="nostr-profile-banner"
      >
        {/* An <img>, not a CSS background, so the banner gets the same
            no-referrer fetch as every other image someone else chose. */}
        {meta?.banner && (
          <Button variant="bare" type="button" className="absolute inset-0" aria-label={t('social.profileFeed.media')} onClick={() => onExpandMedia(meta.banner!)}>
            <RemoteImage src={meta.banner} alt="" className="h-full w-full object-cover" />
          </Button>
        )}
        {!phone && !publicPage && (
          <div className="absolute inset-x-3 top-3 z-10 flex">
            {back}
            {owner && onEditProfile && (
              <Button variant="pillSecondary" size="xs" className="ml-auto" onClick={onEditProfile} data-testid="edit-profile-btn">
                {t('mobile.settings.editProfile')}
              </Button>
            )}
          </div>
        )}
      </div>

      <div className="profile-identity-row relative z-10 -mt-14 flex shrink-0 items-end justify-between gap-3 px-5">
        <Button variant="bare" type="button" disabled={!meta?.picture} aria-label={t('social.profileFeed.media')} onClick={() => onExpandMedia(meta!.picture!)}>
          <UserAvatar
            pubkey={pubkey}
            picture={meta?.picture}
            size={28}
            name={displayName}
            alt={displayName}
            className="profile-view-avatar border-4 border-lc-black"
            initialClassName="text-3xl"
          />
        </Button>
        {phone && owner && onEditProfile && (
          <Button variant="bare" className="profile-edit-pill" onClick={onEditProfile} data-testid="edit-profile-btn">
            <EditIcon size={17} strokeWidth={2} className="shrink-0" />
            {t('mobile.settings.editProfile')}
          </Button>
        )}
        {!phone && <div className="profile-identity-actions mb-2 flex items-center gap-2">
          {menu}
          {onOpenSettings && (
            <IconButton
              tone="outline"
              size="11"
              onClick={onOpenSettings}
              className="active:scale-95"
              aria-label={t('settings.preferencesTitle')}
              title={t('settings.preferencesTitle')}
              data-testid="profile-settings-gear"
            >
              <GearIcon size={20} />
            </IconButton>
          )}
        </div>}
      </div>

      <div className="profile-view-meta shrink-0 px-5 pb-1 pt-3">
        {publicPage ? <Heading as="h1" className="profile-view-name">{displayName}</Heading>
          : <div className="profile-view-name text-xl font-extrabold text-lc-white">{displayName}</div>}
        {handle && (mobile || publicPage ? (
          <Button variant="bare" className="profile-view-nip05" data-testid="copy-nip05"
            aria-label={t('common.copy', { label: handle })}
            onClick={() => copyWithToast(handle, t('common.copied'), handle)}>
            <span>{handle}</span><CopyIcon size={15} className="shrink-0" />
          </Button>
        ) : <div className="profile-view-nip05 mt-1 text-xs text-lc-green">{handle}</div>)}
        {!mobile && !publicPage && <div className="mt-1 flex min-w-0 items-center gap-2" data-testid="profile-npub-row">
          <div className="profile-view-npub min-w-0 truncate font-mono text-[10px] text-lc-muted">{profileShortNpub(pubkey)}</div>
          {settingsMode && (
            <Button
              variant="secondary"
              size="xs"
              className="shrink-0"
              onClick={onCopyNpub}
              data-testid="copy-npub"
            >
              {t('social.profileFeed.copyNpub')}
            </Button>
          )}
        </div>}
      </div>
    </>
  );
}
