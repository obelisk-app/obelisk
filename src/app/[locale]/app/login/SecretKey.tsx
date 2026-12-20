import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { CopyIcon, EyeIcon, EyeOffIcon } from '@/assets/icons';
import Button from '@/components/ui/buttons/Button';
import Text from '@/components/ui/layout/Text';
import { useCopyToClipboard } from '@/hooks/common/useCopyToClipboard';

export default function SecretKey({ nsec }: { nsec: string }) {
  const t = useTranslations('shell.login');
  const [visible, setVisible] = useState(false);
  const { copied, error, copy } = useCopyToClipboard();
  return <div className="login-secret">
    <Button variant="bare" className="login-secondary" aria-expanded={visible} onClick={() => setVisible(!visible)}>
      {visible ? <EyeOffIcon /> : <EyeIcon />}{visible ? t('hideKey') : t('showKey')}
    </Button>
    {visible && <>
      <Text as="p">{t('sdk.generated.nsecLabel')}</Text>
      <div className="nui-key-display">{nsec}</div>
      <Button variant="bare" className="login-secondary" onClick={() => void copy(nsec)}>
        <CopyIcon />{copied ? t('signer.copied') : t('sdk.generated.copyNsec')}
      </Button>
      {error && <Text role="alert">{t('copyFailed')}</Text>}
    </>}
  </div>;
}
