'use client';

import Button from '@/components/ui/buttons/Button';
import { Modal } from '@nostr-wot/ui';
import { nip19 } from 'nostr-tools';
import { useTranslations } from 'next-intl';
import Heading from '@/components/ui/layout/Heading';
import Text from '@/components/ui/layout/Text';
import { CheckIcon, ChevronLeftIcon, CopyIcon, ShareIcon } from '@/assets/icons';
import { useCopyToClipboard } from '@/hooks/common/useCopyToClipboard';

type Props = {
  publishing: boolean;
  publishError: boolean;
  onRetryPublish: () => void;
  pubkey: string;
  onClose: () => void;
  onBack: () => void;
  shared: boolean;
  onShare: () => void;
  finishing: boolean;
  finishError: string;
  onFinish: () => void;
};

/** After generating a key: show the new npub, offer to copy or share it, then enter. */
export function GeneratedNpubStep({ publishing, publishError, onRetryPublish, pubkey, onClose, onBack, shared, onShare, finishing, finishError, onFinish }: Props) {
  const t = useTranslations();
  const npub = nip19.npubEncode(pubkey);
  const { copied, error, copy } = useCopyToClipboard();
  return (
    <Modal
      open
      closeOnOverlay={false}
      closeOnEscape={!finishing}
      showClose={false}
      onClose={onClose}
      aria-label={t('shell.login.shareProfile')}
      classes={{ modal: 'obelisk-login-modal obelisk-share-modal' }}
    >
      <Button variant="bare" type="button" className="login-back" aria-label={t('common.back')} onClick={onBack} disabled={finishing}>
        <ChevronLeftIcon size={22} />
      </Button>
      <div className="login-stack login-result" data-testid="generated-npub-step">
        <span className="login-progress">{t('shell.login.step', { step: 3 })}</span>
        <div className="nui-form-head">
          {!publishing && !publishError && <span className="login-medallion" aria-hidden="true"><CheckIcon size={32} /></span>}
          <Heading as="h3" className="nui-form-title">{publishing || publishError ? t('shell.loginRecovery.profilePending') : t('shell.login.profileReady')}</Heading>
          <Text as="p" className="nui-form-sub">{t('shell.login.npubHelp')}</Text>
        </div>
        <div className="nui-key-display">{npub}</div>
        <div className="obelisk-share-actions">
          <Button
            variant="bare"
            type="button"
            className="login-secondary"
            onClick={() => void copy(npub)}
          >
            <CopyIcon />{copied ? t('shell.login.signer.copied') : t('shell.login.copyNpub')}
          </Button>
          {/*
            An npub is the address; a link is what people can actually open.
            Same share path as a note, the Obelisk profile viewer, which
            renders OG metadata so the link previews wherever it's pasted,
            instead of landing the recipient on a third-party site.
          */}
          <Button
            variant="bare"
            type="button"
            className="login-secondary"
            onClick={onShare}
            data-testid="share-generated-profile"
          >
            <ShareIcon />{shared ? t('shell.login.linkCopied') : t('shell.login.shareMyProfile')}
          </Button>
        </div>
        {error && <Text as="p" role="alert">{t('shell.login.copyFailed')}</Text>}
        {publishing && <Text as="p" role="status">{t('shell.loginRecovery.publishing')}</Text>}
        {publishError && <Text as="p" role="alert">{t('shell.loginRecovery.publishFailed')}</Text>}
        {publishError && <Button onClick={onRetryPublish}>{t('shell.loginRecovery.retryPublish')}</Button>}
        {finishError && <Text as="p" className="nui-error" role="alert">{finishError}</Text>}
        <Button variant="bare" type="button" className="nui-login-button" disabled={finishing || publishing || publishError} onClick={onFinish}>
          {finishing ? t('shell.login.connecting') : t('shell.login.enter')}
        </Button>
      </div>
    </Modal>
  );
}
