import { useTranslations } from 'next-intl';
import Select from '@/components/ui/forms/Select';
import type { FieldBinding } from '@/hooks/common/useForm';

export function ChannelKindPicker({ field }: { field: FieldBinding }) {
  const t = useTranslations();
  return (
    <Select {...field} aria-label={t('mobile.channel.type')} data-testid="create-channel-kind"
      hint={field.value === 'voice' ? t('shell.desktop.channel.voiceHint') : field.value === 'voice-sfu' ? t('shell.desktop.channel.sfuHint') : undefined}>
      <option value="text">{t('shell.desktop.channel.kindText')}</option>
      <option value="voice">{t('voice.meshOrHost')}</option>
      <option value="voice-sfu">{t('shell.desktop.channel.kindSfu')}</option>
      <option value="forum">{t('shell.desktop.channel.kindForum')}</option>
    </Select>
  );
}
