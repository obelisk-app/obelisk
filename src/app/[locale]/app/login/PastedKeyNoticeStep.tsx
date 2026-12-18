'use client';

import { Modal } from '@nostr-wot/ui';
import Button from '@/components/ui/buttons/Button';
import { useTranslations } from 'next-intl';
import Heading from '@/components/ui/layout/Heading';
import Text from '@/components/ui/layout/Text';
import { ShieldIcon } from '@/assets/icons';

type Props = {
  onClose: () => void;
  /** Back to the method list, dropping the pasted key. */
  onBack: () => void;
  onContinue: () => void;
  busy: boolean;
  error: string;
};

/** After pasting an nsec: one line on why that is the least safe way in, before the bridge sees the key. */
export function PastedKeyNoticeStep({ onClose, onBack, onContinue, busy, error }: Props) {
  const t = useTranslations();
  return (
    <Modal open onClose={onClose} closeLabel={t('common.close')} showClose={!busy} closeOnOverlay={false} closeOnEscape={!busy} aria-label={t('shell.login.pastedKey.title')} classes={{ modal: 'obelisk-login-modal' }}>
      <div className="login-stack login-result" data-testid="pasted-key-notice">
        <span className="login-medallion"><ShieldIcon size={32} /></span>
        <div className="nui-form-head">
          <Heading as="h3" className="nui-form-title">{t('shell.login.pastedKey.title')}</Heading>
          <Text as="p" className="nui-form-sub">{t('shell.login.pastedKey.body')}</Text>
        </div>
        {error && <Text as="p" className="nui-error" role="alert">{error}</Text>}
        <Button variant="bare" className="nui-login-button" disabled={busy} loading={busy} onClick={onContinue}>
          {t('shell.login.pastedKey.continue')}
        </Button>
        <Button variant="bare" className="login-secondary" disabled={busy} onClick={onBack}>
          {t('shell.login.pastedKey.useSigner')}
        </Button>
      </div>
    </Modal>
  );
}
