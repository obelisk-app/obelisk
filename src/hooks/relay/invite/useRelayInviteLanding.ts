'use client';

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { useRouter } from '@/i18n/navigation';
import { storeInvite } from '@/services/relay/relay-invite-storage';
import { androidInvite, cleanInviteCode } from '@/utils/relay/relay-invite';
import { relayHostLabel } from '@/utils/relay-url/relay-host';
import { useCopyToClipboard } from '@/hooks/common/useCopyToClipboard';

const noSubscription = () => () => {};
const androidLocation = () => /Android/i.test(navigator.userAgent) ? location.href : '';

/**
 * Wait for hydration before deciding whether Android can handle this invitation.
 * Only the browser path stores the code and enters the existing relay trust gate.
 */
export function useRelayInviteLanding(rawCode: string, relay: string) {
  const router = useRouter();
  const code = cleanInviteCode(rawCode);
  const href = useSyncExternalStore(noSubscription, androidLocation, () => null);
  const route = code && href ? androidInvite(href, code, relay) : null;
  const valid = code !== null && route !== 'invalid';
  const android = route === 'invalid' ? null : route;
  const autoContinue = valid && href !== null && !android;
  const [storageError, setStorageError] = useState(false);
  const { copied, copy, error } = useCopyToClipboard();
  const continueWeb = useCallback(() => {
    if (!code || !valid || href === null) return;
    if (!storeInvite(code, relay, Boolean(href))) {
      setStorageError(true);
      return;
    }
    router.replace(`/app?relay=${encodeURIComponent(relayHostLabel(relay))}`);
  }, [code, valid, href, relay, router]);

  useEffect(() => {
    if (!autoContinue) return;
    // A discarded hydration pass must not replace an invite or navigate twice.
    let current = true;
    queueMicrotask(() => { if (current) continueWeb(); });
    return () => { current = false; };
  }, [autoContinue, continueWeb]);

  return {
    valid, goToApp: () => router.replace('/app'), continueWeb, storageError,
    androidHost: android?.host, copied, copyError: error,
    copyInvite: () => { if (android) void copy(android.link); },
    openAndroid: () => { if (android) location.assign(android.intent); },
  };
}
