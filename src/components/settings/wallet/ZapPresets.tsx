'use client';

import { useTranslations } from 'next-intl';
import { useZapPresets } from '@/hooks/settings/wallet/useZapPresets';
import Form from '@/components/ui/forms/Form';
import FormActions from '@/components/ui/forms/FormActions';
import Input from '@/components/ui/forms/Input';
import Button from '@/components/ui/buttons/Button';
import Heading from '@/components/ui/layout/Heading';
import Text from '@/components/ui/layout/Text';
import { CloseIcon, PlusIcon } from '@/assets/icons';

export default function ZapPresets() {
  const t = useTranslations();
  const vm = useZapPresets();
  return (
    <Form form={vm.form} error={vm.form.error} layout="stack" className="settings-panel">
      <Heading as="h3" variant="panel">{t('settings.wallet.presets.title')}</Heading>
      <Text as="p" size="xs" tone="muted">{t('settings.wallet.presets.intro')}</Text>
      {vm.form.values.presets.map((preset, index) => (
        <div key={index} className="settings-preset">
          <Input label={t('settings.wallet.presets.emoji')} value={preset.emoji} disabled={index === 0}
            onChange={(e) => vm.change(index, 'emoji', e.target.value)} />
          <Input label={t('settings.wallet.presets.amount')} type="number" min={1} step={1} value={preset.amountSats}
            onChange={(e) => vm.change(index, 'amountSats', e.target.value)} />
          {index > 0 && <Button variant="ghost" tone="danger" className="settings-remove" onClick={() => vm.remove(index)}
            title={t('common.confirm.remove')} aria-label={`${t('common.confirm.remove')} ${preset.emoji || index + 1}`}><CloseIcon /></Button>}
        </div>
      ))}
      <div className="settings-actions justify-between pt-2">
        <Button variant="outline" onClick={vm.add} disabled={vm.form.values.presets.length >= 20}><PlusIcon />{t('settings.wallet.presets.add')}</Button>
        <FormActions variant="end" submitLabel={t('common.save')} busy={vm.form.submitting} />
      </div>
    </Form>
  );
}
