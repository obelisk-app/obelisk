'use client';

import Button from '@/components/ui/buttons/Button';
import { useLocale, useTranslations } from 'next-intl';
import { useSwitchLocale } from '@/hooks/i18n/useSwitchLocale';
import type { Locale } from '@/i18n/index';
import SettingRow from '@/components/ui/forms/SettingRow';

/** Each language named as its own speakers name it. */
const OPTIONS: Array<{ locale: Locale; label: string }> = [
  { locale: 'en', label: 'English' },
  { locale: 'es', label: 'Español' },
  { locale: 'pt', label: 'Português' },
];

interface Props {
  variant?: 'desktop' | 'mobile';
}

export default function LanguagePreference({ variant = 'desktop' }: Props) {
  const t = useTranslations();
  const locale = useLocale();
  const switchLocale = useSwitchLocale();

  const controls = (
    <div role="group" aria-label={t('settings.preferences.language.label')} className="flex shrink-0 overflow-hidden rounded-full border border-lc-border bg-lc-black/60 p-0.5" data-testid="language-preference-control">
      {OPTIONS.map((option) => (
        <Button
          variant="bare"
          key={option.locale}
          lang={option.locale}
          type="button"
          onClick={() => switchLocale(option.locale)}
          aria-pressed={option.locale === locale}
          data-testid={`language-option-${option.locale}`}
          className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
            option.locale === locale ? 'bg-lc-green text-lc-black' : 'text-lc-muted hover:text-lc-white'
          }`}
        >
          {option.label}
        </Button>
      ))}
    </div>
  );

  if (variant === 'mobile') {
    return (
      <div className="settings-row language-row" data-testid="language-preference">
        <span>{t('settings.preferences.language.label')}</span>
        {controls}
      </div>
    );
  }

  return (
    <SettingRow
      label={t('settings.preferences.language.label')}
      description={t('settings.preferences.language.description')}
      control={controls}
      className="rounded-lg border border-lc-border bg-lc-black/30 p-3"
      data-testid="language-preference"
    />
  );
}
