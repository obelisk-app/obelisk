'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useRouter } from '@/i18n/navigation';
import { useTranslations } from 'next-intl';
import { profileUrl } from '@/services/social/note-links';
import { useSessionActions } from '@/hooks/session/useSession';
import type { GeneratedProfileDraft, LoginArgs } from '@/types/session/login';
import { isTransientNip46Error } from '@/utils/nip46/signer-link';
import { installLoginTrace } from '@/services/session/login-trace-sdk';
import { traceLogin, traceLoginFailure } from '@/services/session/login-trace';
import { errorText } from '@/utils/errors/error-text';
import { copyText } from '@/services/common/clipboard';
import { SDK_LOGIN_COPY } from '@/constants/session/sdk-login-copy';



/**
 * The login modal's flow: route an SDK login to the bridge, hold a generated
 * key back until its owner has seen and shared their npub, and quietly
 * retry the NIP-46 QR when the SDK reports the transient "closed before
 * connected" error.
 */
export function useLoginFlow({ onSuccess, onClose }: { onSuccess?: () => void; onClose?: () => void }) {
  useLayoutEffect(installLoginTrace, []);
  const { login, publishGeneratedProfile } = useSessionActions();
  const router = useRouter();
  const t = useTranslations();
  const [generatedLogin, setGeneratedLogin] = useState<LoginArgs | null>(null);
  const [profilePublishing, setProfilePublishing] = useState(false);
  const [profilePublishError, setProfilePublishError] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [finishError, setFinishError] = useState('');
  const [shared, setShared] = useState(false);
  // Snapshot the entire draft at submit, including images, for publication retries.
  const generatedProfile = useRef<GeneratedProfileDraft>({});
  const profileAttempt = useRef({ generation: 0, pending: false });
  const [nip46Retry, setNip46Retry] = useState(0);
  const [hideTransientError, setHideTransientError] = useState(false);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeLogin = useCallback(() => {
    if (onClose) onClose();
    else router.push('/');
  }, [onClose, router]);
  const updateGeneratedProfile = useCallback((draft: GeneratedProfileDraft) => {
    generatedProfile.current = draft;
  }, []);
  useEffect(() => () => {
    if (retryTimer.current) clearTimeout(retryTimer.current);
    profileAttempt.current.generation += 1;
    profileAttempt.current.pending = false;
  }, []);

  const handleSdkError = (message: string) => {
    traceLogin('modal.sdk-error', { reason: traceLoginFailure(message), retry: isTransientNip46Error(message) });
    if (!isTransientNip46Error(message)) return;
    setHideTransientError(true);
    if (retryTimer.current) clearTimeout(retryTimer.current);
    retryTimer.current = setTimeout(() => {
      traceLogin('modal.qr-auto-retry', { retry: nip46Retry + 1 });
      setNip46Retry((current) => current + 1);
      setHideTransientError(false);
    }, Math.min(5_000, 250 * 2 ** nip46Retry));
  };

  const onLogin = async ({ pubkey, method, nsec, bunkerUri, clientNsec, signer }: LoginArgs) => {
    traceLogin('modal.sdk-login', { method, pairedSigner: Boolean(signer), clientKeyPresent: Boolean(clientNsec) });
    const args: LoginArgs = {
      method,
      pubkey,
      ...(nsec ? { nsec } : {}),
      ...(bunkerUri ? { bunkerUri } : {}),
      ...(clientNsec ? { clientNsec } : {}),
      ...(signer ? { signer } : {}),
    };
    if (method === 'generate') {
      setGeneratedLogin(args);
      if (nsec) await publishProfile(nsec);
      return;
    }
    traceLogin('session.login.start', { method });
    try {
      await login(args);
      traceLogin('session.login.success', { method });
      onSuccess?.();
    } catch (error) {
      traceLogin('session.login.failure', { method, reason: traceLoginFailure(error) });
      throw error;
    }
  };

  const publishProfile = async (nsec: string) => {
    if (profileAttempt.current.pending) return;
    const generation = ++profileAttempt.current.generation;
    profileAttempt.current.pending = true;
    setProfilePublishing(true);
    setProfilePublishError(false);
    try {
      await publishGeneratedProfile(nsec, generatedProfile.current);
    } catch {
      if (profileAttempt.current.generation === generation) setProfilePublishError(true);
    } finally {
      if (profileAttempt.current.generation === generation) {
        profileAttempt.current.pending = false;
        setProfilePublishing(false);
      }
    }
  };

  /** Finish a generated-key signup: only now does the bridge get the signer. */
  const finish = async () => {
    if (!generatedLogin || profileAttempt.current.pending || profilePublishing || profilePublishError) return;
    setFinishing(true);
    setFinishError('');
    try {
      await login(generatedLogin);
      onSuccess?.();
    } catch (error) {
      setFinishError(errorText(t, error, 'shell.login.finishFailed'));
      setFinishing(false);
    }
  };

  const shareProfile = async () => {
    if (!generatedLogin) return;
    const link = profileUrl(generatedLogin.pubkey);
    try {
      if (navigator.share) {
        await navigator.share({ title: t('shell.login.shareTitle'), url: link });
      } else {
        setShared(await copyText(link));
      }
    } catch {
      // Share sheet dismissed, or the clipboard is unavailable: neither is
      // an error worth putting in front of someone mid-signup.
    }
  };

  return {
    translate: (source: string) => Object.hasOwn(SDK_LOGIN_COPY, source) ? t(SDK_LOGIN_COPY[source]) : t('shell.login.loginFailed'),
    generatedLogin,
    profilePublishing,
    profilePublishError,
    retryProfilePublish: () => generatedLogin?.nsec && publishProfile(generatedLogin.nsec),
    backFromGenerated: () => {
      profileAttempt.current.generation += 1;
      profileAttempt.current.pending = false;
      generatedProfile.current = {};
      setShared(false);
      setFinishError('');
      setGeneratedLogin(null);
    },
    finishing,
    finishError,
    shared,
    finish,
    shareProfile,
    nip46Retry,
    cancelRetry: () => {
      if (retryTimer.current) clearTimeout(retryTimer.current);
      setHideTransientError(false);
    },
    hideTransientError,
    closeLogin,
    updateGeneratedProfile,
    handleSdkError,
    onLogin,
  };
}
