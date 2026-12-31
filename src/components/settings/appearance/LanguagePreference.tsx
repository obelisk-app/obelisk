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
    <div role="group" aria-label={t('settings.preferences.language.label')} className="settings-language flex flex-wrap rounded-2xl border border-lc-control bg-lc-black/60 p-1" data-testid="language-preference-control">
      {OPTIONS.map((option) => (
        <Button
          variant="bare"
          key={option.locale}
          lang={option.locale}
          type="button"
          onClick={() => switchLocale(option.locale)}
          aria-pressed={option.locale === locale}
          data-testid={`language-option-${option.locale}`}
          className={`flex-1 rounded-xl px-3 py-2 text-sm font-semibold transition-colors ${
            option.locale === locale ? 'bg-lc-green text-[var(--obelisk-accent-ink)]' : 'text-lc-white hover:bg-white/10'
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
      className="flex-wrap items-center rounded-xl border border-lc-border bg-lc-dark p-4"
      data-testid="language-preference"
    />
  );
}
