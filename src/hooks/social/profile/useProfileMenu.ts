import { useContext, useState } from 'react';
import { useTranslations } from 'next-intl';
import { ViewerLoginContext } from '@/contexts/social/viewer-login';
import { copyWithToast } from '@/services/common/clipboard';
import { profileUrl } from '@/services/social/note-links';
import { shareOrCopyLink } from '@/services/social/share-link';
import { usePreferences } from '@/hooks/preferences/usePreferences';
import { useModerationStore } from '@/store/moderation';
import { useToastStore } from '@/store/feedback/toast';
import { safeNpub } from '@/utils/identity/short-npub';

/**
 * The person menu's view model: open state, the links and identifiers it
 * hands out, and the actions, each of which closes the menu. The trigger's
 * ref stays in the component: it is read by the menu for positioning.
 */
export function useProfileMenu({
  pubkey,
  displayName,
  onZap,
  onBeforeAction,
  address,
}: {
  pubkey: string;
  displayName: string;
  onZap?: () => void;
  onBeforeAction?: () => void;
  address?: string | null;
}) {
  const t = useTranslations();
  const requestLogin = useContext(ViewerLoginContext);
  const relays = usePreferences().socialRelays;
  const [open, setOpen] = useState(false);
  const muted = useModerationStore((state) => state.mutedPubkeys.includes(pubkey));
  const blocked = useModerationStore((state) => state.blockedPubkeys.includes(pubkey));
  const toggleMute = useModerationStore((state) => state.toggleMute);
  const toggleBlock = useModerationStore((state) => state.toggleBlock);

  // Only use a handle resolved by the server, never one claimed in kind 0.
  const url = address && typeof window !== 'undefined' ? `${window.location.origin}/p/${address}` : profileUrl(pubkey, relays);
  const close = () => setOpen(false);

  const share = async () => {
    if (await shareOrCopyLink({ title: displayName, url })) {
      useToastStore.getState().pushToast({ title: t('social.profileFeed.profileShared'), body: displayName });
    }
    close();
  };

  return {
    open,
    toggle: () => setOpen((value) => !value),
    close,
    url,
    npub: safeNpub(pubkey),
    muted: !requestLogin && muted,
    blocked: !requestLogin && blocked,
    share: () => void share(),
    copy: (value: string, message: string) => {
      copyWithToast(value, message);
      close();
    },
    zap: () => {
      close();
      if (requestLogin) return requestLogin();
      onBeforeAction?.();
      onZap?.();
    },
    mute: () => {
      close();
      if (requestLogin) return requestLogin();
      toggleMute(pubkey);
    },
    block: () => {
      close();
      if (requestLogin) return requestLogin();
      toggleBlock(pubkey);
    },
  };
}
