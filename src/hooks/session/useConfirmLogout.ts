'use client';

import { useLayoutEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';
import { confirmDialog } from '@/services/common/confirm-dialog';
import { shortNpubLabel } from '@/utils/identity/short-npub';
import { useIsLoggedIn, useMyPubkey, useSessionActions, useSessionGeneration } from './useSession';

/** A confirmation belongs to the account and session that opened it. */
export function useConfirmLogout(onClose?: () => void, onLogout?: () => void) {
  const t = useTranslations();
  const pubkey = useMyPubkey();
  const generation = useSessionGeneration();
  const signedIn = useIsLoggedIn();
  const { logout } = useSessionActions();
  const request = useRef(0);
  useLayoutEffect(() => () => { request.current++; }, [pubkey, generation, signedIn]);

  return async () => {
    if (!signedIn || !pubkey) return;
    const id = ++request.current;
    const confirmed = await confirmDialog({
      title: t('shell.user.confirmLogout'),
      message: `${t('shell.user.logoutAccount', { account: shortNpubLabel(pubkey) })}\n\n${t('mobile.profile.switchHint')}`,
      confirmLabel: t('shell.user.logOut'),
      icon: 'leave',
    });
    if (!confirmed || id !== request.current) return;
    onClose?.();
    if (onLogout) onLogout();
    else await logout();
  };
}
