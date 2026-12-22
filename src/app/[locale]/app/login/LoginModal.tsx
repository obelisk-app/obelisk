'use client';

/**
 * Production login modal - thin wrapper around `@nostr-wot/ui`'s
 * `<LoginWidget>` from the vendored Obelisk fork.
 *
 * The SDK builds its own `NostrSigner` and now hands the bridging
 * material directly through `onLogin` (`nsec` for generate/import,
 * `bunkerUri` and its paired signer for nip46). We route each method to the existing bridge
 * entrypoint without touching the SDK's localStorage (`login/login-bridge.ts`):
 *   - nip07              → bridge.loginWithNip07(pubkey)
 *   - import / generate  → bridge.loginWithNsec(skHex, pkHex) using args.nsec
 *   - nip46              → bridge.loginWithBunker(args.bunkerUri)
 *
 * The bridge receives the final signer only after the generated-key backup,
 * profile, and public-profile sharing steps are complete, and a pasted nsec
 * only after the person has read why that is the least safe way in
 * (`login/PastedKeyNoticeStep.tsx`).
 *
 * The SDK modal runs inside its own `NostrSessionProvider` with in-memory
 * signer storage (`src/services/session/signer-storage.ts`), so the widget never writes a
 * pairing key or a "remembered" nsec to localStorage, and `autoRestore` is
 * off: the bridge, not the SDK, restores sessions.
 *
 * The fork's guide slots render localized steps directly. No key is read
 * from the DOM; the SDK retains the same account across setup steps.
 */

import { LoginModal as SdkLoginModal, Modal, NostrSessionProvider, SignInProgress, type LoginMethodId } from '@nostr-wot/ui';
import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { usePastedKeyStep } from '@/hooks/session/usePastedKeyStep';
import Link from '@/components/ui/navigation/Link';
import { OBELISK_NIP46_RELAYS } from '@/constants/nostr/nip46-relays';
import AccountSetup from './AccountSetup';
import { LoginStepHeader } from './LoginStepHeader';
import ObeliskTwoToneMark from '@/assets/brand/ObeliskTwoToneMark';
import { GeneratedNpubStep } from './GeneratedNpubStep';
import { PastedKeyNoticeStep } from './PastedKeyNoticeStep';
import { SessionNoticeBanner } from './SessionNoticeBanner';
import { loginSignerStorage } from '@/services/session/signer-storage';
import { copyText } from '@/services/common/clipboard';
import { signerAppHref } from '@/utils/nip46/signer-link';
import { useLoginFlow } from '@/hooks/session/useLoginFlow';
import { FileIcon, KeyIcon, LockIcon, ShieldIcon, SparklesIcon } from '@/assets/icons';
import './login.css';

const NIP46_METADATA = {
  name: 'Obelisk',
  url: 'https://obelisk.ar',
};

interface LoginModalProps {
  onSuccess?: () => void;
  /** When provided, restrict the SDK modal to these methods (forwarded as-is). */
  methods?: LoginMethodId[];
  /** Lets the host dismiss the modal. Defaults to a no-op when the modal is the
   * only visible UI (desktop AppShell). */
  onClose?: () => void;
  /** Passed through so a host can override the SDK's default copy. */
  title?: string;
  subtitle?: string;
  /** Optional node rendered above the title - e.g. the obelisk hero mark on mobile. */
  headerSlot?: ReactNode;
  /** A new account's key file is `<keyFilePrefix>-<npub>.txt`. Default "obelisk". */
  keyFilePrefix?: string;
}

export default function LoginModal({
  onSuccess,
  methods,
  onClose,
  title,
  subtitle,
  headerSlot,
  keyFilePrefix = 'obelisk',
}: LoginModalProps = {}) {
  const t = useTranslations();
  const flow = useLoginFlow({ onSuccess, onClose });
  const pasted = usePastedKeyStep(flow.onLogin);

  // These two confirmations finish outside LoginWidget. Keep its single status
  // during the bridge handshake and restore the same step if the relay fails.
  if (flow.finishing || pasted.busy) {
    return (
      <Modal open showClose={false} closeOnEscape={false} closeOnOverlay={false} onClose={flow.closeLogin}
        aria-label={t('shell.login.title')} classes={{ modal: 'obelisk-login-modal' }}>
        <SignInProgress>{t('shell.login.sdk.signingIn')}</SignInProgress>
      </Modal>
    );
  }

  if (flow.generatedLogin) {
    return (
      <GeneratedNpubStep
        publishing={flow.profilePublishing}
        publishError={flow.profilePublishError}
        onRetryPublish={() => void flow.retryProfilePublish()}
        pubkey={flow.generatedLogin.pubkey}
        onClose={onClose ?? flow.backFromGenerated}
        onBack={flow.backFromGenerated}
        shared={flow.shared}
        onShare={() => void flow.shareProfile()}
        finishError={flow.finishError}
        onFinish={() => void flow.finish()}
      />
    );
  }

  if (pasted.pending) {
    return (
      <PastedKeyNoticeStep
        onClose={onClose ?? pasted.back}
        onBack={pasted.back}
        onContinue={() => void pasted.confirm()}
        error={pasted.error}
      />
    );
  }

  return (
      <NostrSessionProvider autoRestore={false} signerStorage={loginSignerStorage} theme="la-crypta">
        <SdkLoginModal
          open
          onClose={flow.closeLogin}
          closeOnSuccess={false}
          title={title ?? t('shell.login.title')}
          subtitle={subtitle ?? t('shell.login.subtitle')}
          // New people start with a new account; an existing one comes in by the
          // extension (only when one is installed), the key or its file, or a signer.
          layout="create-first"
          existingAccountLabel={t('shell.login.existingAccount')}
          hideUnavailableNip07
          // A new key is only kept if its file was saved, which the import step reads back.
          requireKeyDownload
          keyFilePrefix={keyFilePrefix}
          showRememberToggle={false}
          guide={{
            dialogLabel: title ?? t('shell.login.title'), closeLabel: t('common.close'),
            translate: flow.translate, errorMessage: flow.translate, fileIcon: <FileIcon size={21} />,
            retryQr: flow.nip46Retry, cancelRetry: flow.cancelRetry,
            methods: {
              generate: { label: t('shell.login.sdk.methods.generate'), hint: t('shell.login.sdk.methods.generateHint') },
              nip46: { label: t('shell.login.sdk.methods.bunker'), hint: t('shell.login.sdk.methods.bunkerHint') },
              nip07: { label: t('shell.login.sdk.methods.extension'), hint: t('shell.login.sdk.methods.extensionHint') },
              import: { label: t('shell.login.sdk.methods.importOrFile'), hint: t('shell.login.sdk.methods.importOrFileHint') },
            },
            setup: controls => <AccountSetup controls={controls} onDraftChange={flow.updateGeneratedProfile} />,
            stepHeader: (method, back) => <LoginStepHeader onBack={back}
              title={method === 'import' ? t('shell.login.importTitle') : t('shell.login.sdk.methods.bunker')}
              detail={method === 'nip46' ? t('shell.login.signer.help') : undefined} />,
          }}
          noExtensionCta={<Link className="login-extension" href="https://nostr-wot.com/download" target="_blank" rel="noopener noreferrer">
            {t('shell.login.sdk.noExtension.title')} ↗
          </Link>}
          nip46Relays={OBELISK_NIP46_RELAYS}
          nip46Connection={{
            signerHref: signerAppHref,
            copyUri: copyText,
            copyOnOpen: true,
            labels: {
              openSigner: t('shell.login.signer.openApp'),
              regenerate: t('shell.login.signer.regenerate'),
              qrCopy: t('shell.login.signer.qrCopy'),
              signerHint: t('shell.login.sdk.bunker.qrHint'),
              pasteUri: t('shell.login.signer.useBunkerUri'),
              copyUri: t('shell.login.signer.copyUri'),
              copied: t('shell.login.signer.copied'),
              copyFailed: t('shell.login.signer.copyFailed'),
              fallbackHint: t('shell.login.signer.fallbackHint'),
            },
          }}
          nip46Metadata={NIP46_METADATA}
          methods={methods ?? ['generate', 'nip07', 'nip46', 'import']}
          modalClasses={{ modal: 'obelisk-login-modal' }}
          {...(flow.hideTransientError ? { styles: { error: { display: 'none' } } } : {})}
          onError={flow.handleSdkError}
          methodIcons={{
            nip07: <LockIcon size={20} strokeWidth={2} />,
            nip46: <ShieldIcon size={20} strokeWidth={2} />,
            generate: <SparklesIcon size={20} strokeWidth={2} />,
            import: <KeyIcon size={20} strokeWidth={2} />,
          }}
          slots={{ header: headerSlot ?? <ObeliskTwoToneMark className="login-mark" fill="currentColor" aria-hidden="true" />, beforeMethods: <SessionNoticeBanner /> }}
          onLogin={pasted.intercept}
        />
      </NostrSessionProvider>
  );
}
