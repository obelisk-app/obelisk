import { useContext, useState, type MouseEvent } from 'react';
import { useTranslations } from 'next-intl';
import { ViewerLoginContext } from '@/contexts/social/viewer-login';
import { useMyPubkey } from '@/hooks/session/useSession';
import { useInterests } from '@/hooks/social/tags/useInterests';
import { useToastStore } from '@/store/feedback/toast';

/** Guests can request sign-in from the public tag page before their interests exist. */
export function useFollowTagButton(tag: string) {
  const t = useTranslations();
  const requestLogin = useContext(ViewerLoginContext);
  const myPubkey = useMyPubkey();
  const { isFollowing, toggle, ready } = useInterests();
  const [busy, setBusy] = useState(false);

  const onClick = async (event: MouseEvent) => {
    // The button sits inside clickable rows and links (a trending tag, a
    // tag page header): following must not also open the tag.
    event.stopPropagation();
    event.preventDefault();
    if (requestLogin) return requestLogin();
    if (!myPubkey || busy || !ready) return;
    setBusy(true);
    try {
      await toggle(tag);
    } catch {
      useToastStore.getState().pushToast({ title: t('social.actionFailed'), body: `#${tag}` });
    } finally {
      setBusy(false);
    }
  };

  return {
    visible: !!myPubkey || !!requestLogin,
    following: !requestLogin && isFollowing(tag),
    disabled: !requestLogin && (busy || !ready),
    onClick: (event: MouseEvent) => void onClick(event),
  };
}
