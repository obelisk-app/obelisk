'use client';

import { useAppearancePreferenceControls } from '@/hooks/settings/appearance/useAppearancePreferenceControls';
import { useTranslations } from 'next-intl';
import Button from '@/components/ui/buttons/Button';
import Card from '@/components/ui/layout/Card';
import { RotateIcon } from '@/assets/icons';
import ColorPreferenceRow, { type ColorControl } from './ColorPreferenceRow';
import BubbleAnimationRow from './BubbleAnimationRow';

interface AppearancePreferenceControlsProps {
  variant?: 'desktop' | 'mobile';
}

const CONTROLS: ColorControl[] = [
  {
    key: 'accentColor',
    labelKey: 'settings.preferences.appearance.accent.label',
    descriptionKey: 'settings.preferences.appearance.accent.description',
    testId: 'appearance-accent-color',
  },
  {
    key: 'backgroundColor',
    labelKey: 'settings.preferences.appearance.background.label',
    descriptionKey: 'settings.preferences.appearance.background.description',
    testId: 'appearance-background-color',
  },
  {
    key: 'buttonColor',
    labelKey: 'settings.preferences.appearance.buttons.label',
    descriptionKey: 'settings.preferences.appearance.buttons.description',
    testId: 'appearance-button-color',
  },
  {
    key: 'bubbleColor',
    labelKey: 'settings.preferences.appearance.bubbles.label',
    descriptionKey: 'settings.preferences.appearance.bubbles.description',
    testId: 'appearance-bubble-color',
  },
];

export default function AppearancePreferenceControls({ variant = 'desktop' }: AppearancePreferenceControlsProps) {
  const t = useTranslations();
  const { prefs, reset, resetVersion } = useAppearancePreferenceControls();
  const isMobile = variant === 'mobile';

  return (
    <div
      data-testid="appearance-controls"
      className={isMobile ? 'settings-section settings-appearance' : 'settings-appearance'}
    >
      <Card as="section" aria-label={t('settings.preferences.appearance.title')} className="settings-panel settings-rows">
        {CONTROLS.map((control) => (
          <ColorPreferenceRow
            key={control.key}
            control={control}
            t={t}
            value={prefs[control.key]}
            resetVersion={resetVersion}
            isMobile={isMobile}
          />
        ))}
        <BubbleAnimationRow value={prefs.bubbleAnimation} isMobile={isMobile} t={t} />
      </Card>
      <div className="settings-actions mt-4 justify-end">
        <Button variant="outline" onClick={reset}>
          <RotateIcon />
          {t('settings.preferences.appearance.reset')}
        </Button>
      </div>
    </div>
  );
}
