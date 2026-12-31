'use client';

import Button from '@/components/ui/buttons/Button';
import { CheckIcon } from '@/assets/icons';
import { useTranslations } from 'next-intl';
import { RINGTONES } from '@/services/notifications/sound';
import type { Preferences } from '@/types/preferences/preferences';
import { useSegmentedControl } from '@/hooks/common/useSegmentedControl';

const options = RINGTONES.map(value => ({ value }));

/** The ringtones as radio buttons, each with its hint; picking one plays it. */
export default function RingtonePicker({ value, onPick }: {
  value: Preferences['notificationRingtone'];
  onPick: (id: Preferences['notificationRingtone']) => void;
}) {
  const t = useTranslations();
  const { onKeyDown, tabRef } = useSegmentedControl(options, value, onPick);
  return (
    <div data-testid="ringtone-picker" role="radiogroup" onKeyDown={onKeyDown} aria-label={t('settings.preferences.notifications.ringtone.label')}>
      <div className="mb-2 text-sm font-medium">{t('settings.preferences.notifications.ringtone.label')}</div>
      <div className="settings-columns">
        {RINGTONES.map((id, index) => (
          <Button variant="bare" key={id} role="radio" aria-checked={value === id} onClick={() => onPick(id)}
            ref={tabRef(index)} tabIndex={value === id ? 0 : -1}
            data-testid={`ringtone-${id}`} className="settings-choice text-left">
            <span className="flex items-center justify-between gap-2 font-semibold">
              {t(`settings.preferences.notifications.ringtone.${id}.label`)}
              {value === id && <CheckIcon size={17} />}
            </span>
            <span className="settings-hint block">{t(`settings.preferences.notifications.ringtone.${id}.hint`)}</span>
          </Button>
        ))}
      </div>
    </div>
  );
}
