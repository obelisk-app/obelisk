'use client';

import { APPEARANCE_DEFAULTS } from '@/constants/preferences/appearance';
import Input from '@/components/ui/forms/Input';
import Button from '@/components/ui/buttons/Button';
import { RotateIcon } from '@/assets/icons';
import type { MessageKey, Translate } from '@/i18n/keys';
import { useColorPreferenceRow, type AppearanceColorKey } from '@/hooks/settings/appearance/useColorPreferenceRow';

export interface ColorControl { key: AppearanceColorKey; labelKey: MessageKey; descriptionKey: MessageKey; testId: string }

/** One appearance colour: a swatch picker and a hex box for the same preference. */
export default function ColorPreferenceRow({
  control,
  t,
  value,
  resetVersion,
  isMobile,
}: {
  control: ColorControl;
  t: Translate;
  value: string;
  resetVersion: number;
  isMobile: boolean;
}) {
  const { draft, commit } = useColorPreferenceRow(control.key, value, resetVersion);
  const resetLabel = t('settings.preferences.appearance.resetColor', { label: t(control.labelKey) });
  return (
    <div className="settings-pair settings-color">
      <div>
        <div>{t(control.labelKey)}</div>
        <div>{t(control.descriptionKey)}</div>
      </div>
      <div className="settings-swatch">
        <Input
          variant="bare"
          type="color"
          aria-label={t('settings.preferences.appearance.colorAria', { label: t(control.labelKey) })}
          value={value}
          onChange={(e) => commit(e.target.value)}
          className="size-11 cursor-pointer p-1"
        />
        <Input
          variant="bare"
          type="text"
          inputMode="text"
          spellCheck={false}
          value={draft}
          invalid={draft.toLowerCase() !== value.toLowerCase()}
          onChange={(e) => commit(e.target.value)}
          data-testid={control.testId}
          aria-label={t('settings.preferences.appearance.hexAria', { label: t(control.labelKey) })}
          className={isMobile
            ? 'appearance-hex-input'
            : 'w-24 rounded-md border border-lc-border bg-lc-dark px-2 py-1.5 font-mono text-xs text-lc-white outline-none focus:border-lc-green'}
          placeholder={APPEARANCE_DEFAULTS[control.key]}
        />
        <Button variant="ghost" size="icon-md" className="size-11" title={resetLabel} aria-label={resetLabel}
          disabled={draft === APPEARANCE_DEFAULTS[control.key]} onClick={() => commit(APPEARANCE_DEFAULTS[control.key])}>
          <RotateIcon size={18} />
        </Button>
      </div>
    </div>
  );
}
