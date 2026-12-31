'use client';

import { useId } from 'react';
import { useTranslations } from 'next-intl';
import { PlayIcon } from '@/assets/icons';
import Card from '@/components/ui/layout/Card';
import Label from '@/components/ui/forms/Label';
import Toggle from '@/components/ui/forms/Toggle';
import Button from '@/components/ui/buttons/Button';
import { useNotificationSettings } from '@/hooks/settings/notifications/useNotificationSettings';
import RingtonePicker from './RingtonePicker';

/** Keep conditional controls with their own switch, including on phones. */
export default function NotificationSettings({ mobile = false }: { mobile?: boolean }) {
  const t = useTranslations();
  const vm = useNotificationSettings();
  const id = useId();
  return (
    <Card as="section" className="settings-panel settings-rows" data-testid="notification-settings"
      aria-label={t('settings.preferences.notifications.title')}>
      {vm.rows.map((row) => (
        <div key={row.key} className="space-y-3">
          <Label className="settings-pair cursor-pointer">
            <span className="block">
              <span className="block">{row.label}</span>
              <span className="block" id={`${id}-${row.key}`}>{row.description}</span>
            </span>
            <Toggle checked={row.on} onChange={row.onToggle} disabled={row.disabled}
              className={mobile ? 'settings-phone-switch' : undefined} aria-label={row.label}
              aria-describedby={`${id}-${row.key}`} data-testid={`notif-toggle-${row.key}`} />
          </Label>
          {row.key === 'notificationSounds' && (
            <>
              {vm.soundsOn && <RingtonePicker value={vm.ringtone} onPick={vm.pickRingtone} />}
              <Button variant="outline" onClick={vm.testSound} data-testid="notif-test-sound">
                <PlayIcon />{t('settings.preferences.notifications.test')}
              </Button>
            </>
          )}
          {row.key === 'backgroundRelayWatch' && vm.pinRows.map(({ url, pinned, disabled, toggle }) => (
            <Button key={url} variant="bare" aria-pressed={pinned} onClick={toggle} disabled={disabled}
              className="settings-choice flex w-full items-center justify-between gap-3 disabled:opacity-60" data-testid="notification-relay-pin">
              <span className="truncate text-lc-white">{url.replace(/^wss:\/\//, '')}</span>
              <span className="shrink-0 font-semibold text-lc-green">{pinned ? t('settings.preferences.notifications.background.unpin') : t('settings.preferences.notifications.background.pin')}</span>
            </Button>
          ))}
          {row.key === 'groupReads' && vm.sync && (
            <Button variant="outline" disabled={vm.sync.busy} onClick={vm.sync.run} data-testid="sync-reads">
              {t('settings.preferences.notifications.reads.now')}
            </Button>
          )}
        </div>
      ))}
    </Card>
  );
}
