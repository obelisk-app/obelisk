'use client';

import type { GenerateMethodProps } from '@nostr-wot/ui';
import { useTranslations } from 'next-intl';
import { DiceIcon, DownloadIcon, ShieldCheckIcon } from '@/assets/icons';
import Button from '@/components/ui/buttons/Button';
import Input from '@/components/ui/forms/Input';
import Form from '@/components/ui/forms/Form';
import Checkbox from '@/components/ui/forms/Checkbox';
import Text from '@/components/ui/layout/Text';
import { useAccountSetup } from '@/hooks/session/useAccountSetup';
import { BLOSSOM_IMAGE_HOSTS } from '@/constants/media/blossom';
import type { GeneratedProfileDraft } from '@/types/session/login';
import { LoginStepHeader } from './LoginStepHeader';
import SecretKey from './SecretKey';
import MediaPicker from './MediaPicker';

type Controls = Parameters<NonNullable<GenerateMethodProps['renderSetup']>>[0];

export default function AccountSetup({ controls: c, onDraftChange }: {
  controls: Controls; onDraftChange: (draft: GeneratedProfileDraft) => void;
}) {
  const t = useTranslations('shell.login');
  const vm = useAccountSetup(c.nsec, onDraftChange, c.finish);
  if (!vm.profile) return <div className="login-stack">
    <LoginStepHeader step={1} title={t('sdk.generated.title')} detail={t('backupHelp')} onBack={c.back} />
    <div className="login-backup">
      <ShieldCheckIcon size={32} />
      <Text as="p" role="status">{c.downloaded ? t('backupCheck') : t('sdk.generated.downloadHint')}</Text>
      <Button variant="bare" className="nui-login-button nui-key-download" data-done={c.downloaded} onClick={c.download}>
        <DownloadIcon />
        {c.downloaded ? t('sdk.generated.downloadedFile') : t('sdk.generated.downloadFile')}
      </Button>
    </div>
    <Checkbox label={t('sdk.generated.acknowledge')} className="login-ack" disabled={!c.downloaded} checked={c.acknowledged} onChange={e => c.acknowledge(e.target.checked)} />
    <Button variant="bare" className="nui-login-button" disabled={!c.downloaded || !c.acknowledged} onClick={() => vm.setProfile(true)}>
      {t('sdk.generated.continue')}
    </Button>
    <SecretKey nsec={c.nsec} />
  </div>;
  return <Form className="login-stack login-profile" form={vm.form}>
    <LoginStepHeader step={2} title={t('sdk.profile.title')} detail={t('profile.help')} busy={vm.busy} onBack={() => vm.setProfile(false)} />
    <Text as="p" size="xs" tone="muted" className="break-words">{t('profile.imageHosts', { hosts: BLOSSOM_IMAGE_HOSTS })}</Text>
    <div className="login-media-row"><MediaPicker vm={vm} kind="banner" /><MediaPicker vm={vm} kind="picture" /></div>
    {vm.uploading && <Text as="p" role="status">{t('profile.uploading')}</Text>}
    {vm.form.error && <Text as="p" className="nui-error" role="alert">{vm.form.error}</Text>}
    <Input data-obelisk-name="true" label={t('sdk.profile.displayName')} className="nui-input login-name" placeholder={vm.suggestion}
      {...vm.form.field('name')} autoComplete="nickname"
      suffix={!vm.draft.name?.trim() && <Button variant="bare" className="login-dice" aria-label={t('profile.suggestName')} onClick={vm.suggest}><DiceIcon size={20} /></Button>} />
    <Input label={t('profile.aboutOptional')} className="nui-input" placeholder={t('sdk.profile.aboutPlaceholder')}
      {...vm.form.field('about')} />
    <Button variant="bare" type="submit" className="nui-login-button" disabled={vm.busy}>{t('sdk.profile.save')}</Button>
  </Form>;
}
