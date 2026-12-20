import { useTranslations } from 'next-intl';
import Button from '@/components/ui/buttons/Button';
import { CheckIcon, HashIcon, ListIcon, MicIcon, ServerIcon } from '@/assets/icons';
import type { FormState } from '@/hooks/common/useForm';
import type { CreateChannelValues } from '@/services/chat/channel/create-channel-form';

export function ChannelKindPicker({ form }: { form: FormState<CreateChannelValues, string> }) {
  const t = useTranslations();
  const kinds = [
    ['text', HashIcon, t('shell.desktop.channel.kindText')],
    ['forum', ListIcon, t('shell.desktop.channel.kindForum')],
    ['voice', MicIcon, t('voice.meshOrHost')],
    ['voice-sfu', ServerIcon, t('shell.desktop.channel.kindSfu')],
  ] as const;
  return (
    <div className="space-y-2">
      <div className="text-sm font-medium">{t('mobile.channel.type')}</div>
      <div className="grid gap-2 sm:grid-cols-2" role="group" aria-label={t('mobile.channel.type')} data-testid="create-channel-kind">
        {kinds.map(([kind, Icon, title]) => (
          <Button key={kind} variant="bare" type="button" aria-pressed={form.values.kind === kind}
            className="flex min-h-14 items-center gap-3 rounded-2xl border border-lc-border bg-lc-card/60 px-3 py-2 text-left text-sm font-medium leading-snug text-lc-white hover:border-lc-green/50 aria-pressed:border-lc-green aria-pressed:bg-lc-green/10 aria-pressed:text-lc-green sm:min-h-20"
            disabled={form.submitting} onClick={() => form.set('kind', kind)}>
            <Icon size={20} className="shrink-0" />
            <span className="flex-1">{title}</span>
            {form.values.kind === kind && <CheckIcon size={18} className="shrink-0" />}
          </Button>
        ))}
      </div>
      <div className="space-y-2 text-sm leading-relaxed text-lc-muted">
        {form.values.kind === 'voice' && <div>{t('shell.desktop.channel.voiceHint')}</div>}
        {form.values.kind === 'voice-sfu' && <div>{t('shell.desktop.channel.sfuHint')}</div>}
        <div>{t.rich('shell.channel.create.help', { settings: () => <strong>{t('shell.desktop.channel.settings')}</strong> })}</div>
      </div>
    </div>
  );
}
