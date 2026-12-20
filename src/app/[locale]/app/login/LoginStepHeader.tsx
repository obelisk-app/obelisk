import { useTranslations } from 'next-intl';
import { ChevronLeftIcon } from '@/assets/icons';
import Button from '@/components/ui/buttons/Button';
import Heading from '@/components/ui/layout/Heading';
import Text from '@/components/ui/layout/Text';

export function LoginStepHeader({ title, detail, onBack, step, busy }: {
  title: string; detail?: string; onBack: () => void; step?: number; busy?: boolean;
}) {
  const t = useTranslations();
  return <div className="login-step-header">
    <Button variant="bare" className="login-back" aria-label={t('common.back')} disabled={busy} onClick={onBack}>
      <ChevronLeftIcon size={22} />
    </Button>
    {step && <span className="login-progress">{t('shell.login.step', { step })}</span>}
    <Heading as="h2" tabIndex={-1} className="nui-widget-title">{title}</Heading>
    {detail && <Text as="p" className="nui-widget-subtitle">{detail}</Text>}
  </div>;
}
