'use client';

import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { useRouter } from '@/i18n/navigation';
import { storeInvite } from '@/services/relay/relay-invite-storage';
import { androidInvite, cleanInviteCode } from '@/utils/relay/relay-invite';
import { relayHostLabel } from '@/utils/relay-url/relay-host';
import { useCopyToClipboard } from '@/hooks/common/useCopyToClipboard';

const noSubscription = () => () => {};
const browserOrigin = () => /Android/i.test(navigator.userAgent) ? location.origin : '';

/**
 * The `/invite/<code>` landing: keep the code for `relay`, then open the app
 * with `?relay=`, so the app's deep-link gate decides the switch (silently for
 * a relay the person already has or the default, with a question for a new
 * one). The redeeming, and the key if there is none, happen in the app
 * (`useRelayInviteRedeemer`).
 */
export function useRelayInviteLanding(rawCode: string, relay: string) {
  const router = useRouter();
  const code = cleanInviteCode(rawCode);
  const origin = useSyncExternalStore(noSubscription, browserOrigin, () => null);
  const android = code && origin ? androidInvite(code, relay, origin) : null;
  const { copied, copy, error } = useCopyToClipboard();

  const continueWeb = useCallback(() => {
    if (!code) return;
    storeInvite(code, relay);
    router.replace(`/app?relay=${encodeURIComponent(relayHostLabel(relay))}`);
  }, [code, relay, router]);

  useEffect(() => {
    if (origin !== null && !android) continueWeb();
  }, [origin, android, continueWeb]);

  return {
    valid: code !== null, goToApp: () => router.replace('/app'), continueWeb,
    androidHost: android?.host, copied, copyError: error,
    copyInvite: () => { if (android) void copy(android.link); },
    openAndroid: () => { if (android) window.location.assign(android.intent); },
  };
}
