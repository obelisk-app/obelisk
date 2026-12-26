'use client';

import Section from '@/components/ui/layout/Section';
import Card from '@/components/ui/layout/Card';
import { useTranslations } from 'next-intl';
import SettingRow from '@/components/ui/forms/SettingRow';
import Toggle from '@/components/ui/forms/Toggle';
import Button from '@/components/ui/buttons/Button';
import Heading from '@/components/ui/layout/Heading';
import { useNotificationSettings } from '@/hooks/settings/notifications/useNotificationSettings';
import RingtonePicker from './RingtonePicker';

/**
 * Sounds, OS popups, and the background relay watch. One component for both
 * shells: `mobile` switches to the phone's `settings-*` classes, same as
 * `SocialRelaySettings`. State and actions come from `useNotificationSettings`.
 */
export default function NotificationSettings({ mobile = false }: { mobile?: boolean }) {
  const t = useTranslations();
  const vm = useNotificationSettings();
  const sync = vm.sync && (
    <div className="space-y-2 px-3 py-2">
      {vm.sync.hint && <span className="block break-words text-sm text-lc-muted">{vm.sync.hint}</span>}
      <Button type="button" variant="outlinePill" size="sm" disabled={vm.sync.busy} onClick={vm.sync.run} data-testid="sync-reads">
        {t('settings.preferences.notifications.reads.now')}
      </Button>
    </div>
  );
  const pins = vm.pinRows.map(({ url, pinned, disabled, toggle }) => (
    <Button key={url} type="button" variant="bare" aria-pressed={pinned} onClick={toggle} disabled={disabled}
      className="flex min-h-11 w-full items-center justify-between gap-3 px-4 py-2 text-sm disabled:opacity-60" data-testid="notification-relay-pin">
      <span className="truncate text-lc-white">{url.replace(/^wss:\/\//, '')}</span>
      <span className="shrink-0 text-lc-green">{pinned ? t('settings.preferences.notifications.background.unpin') : t('settings.preferences.notifications.background.pin')}</span>
    </Button>
  ));

  if (mobile) {
    return (
      <Section variant="mobile" headingAs="h3" title={t('settings.preferences.notifications.title')} data-testid="notification-settings">
        {vm.rows.map((row) => (
          <Button
            variant="mobileRow"
            key={row.key}
            type="button"
           onClick={row.onToggle}
            disabled={row.disabled}
          >
            <span style={{ minWidth: 0, flex: 1 }}>
              <span style={{ display: 'block' }}>{row.label}</span>
              <span className="settings-row-meta muted" style={{ display: 'block', maxWidth: '100%', marginTop: 3 }}>
                {row.description}
              </span>
            </span>
            <span
              className={`toggle ${row.on ? 'on' : ''}`}
              role="switch"
              aria-checked={row.on}
             data-testid={`notif-toggle-${row.key}`}
            />
          </Button>
        ))}
        {sync}
        {pins}
        {vm.soundsOn && (
          <div className="settings-row !block"><RingtonePicker value={vm.ringtone} onPick={vm.pickRingtone} mobile /></div>
        )}
        <Button
          variant="mobileRow"
          type="button"
         onClick={vm.testSound}
         data-testid="notif-test-sound"
        >
          <span>{t('settings.preferences.notifications.test')}</span>
        </Button>
      </Section>
    );
  }

  return (
    <Card as="section" surface="subtle" radius="lg" className="space-y-3" data-testid="notification-settings">
      <div className="flex items-center justify-between gap-2">
        <Heading as="h3" variant="label">
          {t('settings.preferences.notifications.title')}
        </Heading>
        <Button
          variant="outlinePill"
          size="xs"
         onClick={vm.testSound}
         data-testid="notif-test-sound"
        >
          {t('settings.preferences.notifications.test')}
        </Button>
      </div>
      {vm.rows.map((row) => (
        <div key={row.key}>
        <SettingRow
          label={row.label}
          description={row.description}
          control={({ descriptionId }) => (
            <Toggle
              checked={row.on}
              onChange={() => row.onToggle()}
              aria-label={row.label}
              aria-describedby={descriptionId}
              disabled={row.disabled}
             data-testid={`notif-toggle-${row.key}`}
            />
          )}
        />
        {row.key === 'notificationSounds' && vm.soundsOn && (
          <div className="mt-3"><RingtonePicker value={vm.ringtone} onPick={vm.pickRingtone} mobile={false} /></div>
        )}
        </div>
      ))}
      {sync}
      {pins}
    </Card>
  );
}
