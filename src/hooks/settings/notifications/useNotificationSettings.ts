'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { setPreference } from '@/services/preferences/preferences';
import type { Preferences } from '@/types/preferences/preferences';
import { usePreferences } from '@/hooks/preferences/usePreferences';
import { useMyLoginMethod, useMyPubkey } from '@/hooks/session/useSession';
import { useReadStateStore } from '@/store/read-state';
import { useGroupSync } from '@/store/read-state/group-sync';
import { useCurrentRelayUrl, useConfiguredRelays } from '@/services/nostr-bridge';
import { normalizeRelayUrl } from '@/utils/relay-url/normalize';
import { PINNED_RELAY_LIMIT } from '@/constants/nostr-bridge/relay';
import { desktopNotificationPermission, requestDesktopNotificationPermission } from '@/services/notifications/alert';
import { previewRingtone } from '@/services/notifications/sound';
import { watchNotificationPermission, type DesktopPermission } from '@/services/settings/notification-permission';

export type NotificationToggleKey = 'notificationSounds' | 'browserNotifications' | 'backgroundRelayWatch' | 'groupReads';

export interface NotificationRow {
  key: NotificationToggleKey;
  label: string;
  description: string;
  on: boolean;
  onToggle: () => void;
  disabled?: boolean;
}

/**
 * Sounds, OS popups and the background relay watch. Browser notifications
 * count as on only when the person wants them AND the browser allows them;
 * switching them on asks with the browser's popup when undecided.
 */
export function useNotificationSettings() {
  const t = useTranslations();
  const prefs = usePreferences();
  const me = useMyPubkey();
  const active = normalizeRelayUrl(useCurrentRelayUrl() || '');
  const native = useMyLoginMethod() === 'nsec';
  const sync = useGroupSync();
  const available = me && active && sync.owner === me && sync.relay === active && sync.run;
  const auto = useReadStateStore(s => s.groupSync?.[active] === 1);
  const syncHint = t('settings.preferences.notifications.reads.hint', { relay: active }) + ' '
    + t(`settings.preferences.notifications.reads.${sync.status}`);
  const configured = new Set(useConfiguredRelays().map(normalizeRelayUrl));
  const pins = me ? (prefs.relayPins[me] ?? []).filter(url => configured.has(url)) : [];
  const pinRows = me && prefs.backgroundRelayWatch ? [...new Set([...pins, active])]
    .filter(url => url && configured.has(url)).map(url => {
      const pinned = pins.includes(url);
      return {
        url, pinned, disabled: !pinned && pins.length >= PINNED_RELAY_LIMIT,
        toggle: () => setPreference('relayPins', { ...prefs.relayPins, [me]: pinned ? pins.filter(p => p !== url) : [...pins, url] }),
      };
    }) : [];
  const [permission, setPermission] = useState<DesktopPermission>('default');

  useEffect(() => watchNotificationPermission(setPermission), []);

  const browserOn = prefs.browserNotifications && permission === 'granted';

  const toggleDesktop = async () => {
    if (browserOn) {
      setPreference('browserNotifications', false);
      return;
    }
    const granted = await requestDesktopNotificationPermission();
    setPermission(desktopNotificationPermission());
    setPreference('browserNotifications', granted);
  };

  const rows: NotificationRow[] = [
    {
      key: 'notificationSounds',
      label: t('settings.preferences.notifications.sounds.label'),
      description: t('settings.preferences.notifications.sounds.description'),
      on: prefs.notificationSounds,
      onToggle: () => setPreference('notificationSounds', !prefs.notificationSounds),
    },
    {
      key: 'browserNotifications',
      label: t('settings.preferences.notifications.desktop.label'),
      description: permission === 'unsupported'
        ? t('settings.preferences.notifications.desktop.unsupported')
        : permission === 'denied'
          ? t('settings.preferences.notifications.desktop.denied')
          : t('settings.preferences.notifications.desktop.description'),
      on: browserOn,
      onToggle: () => { void toggleDesktop(); },
      disabled: permission === 'unsupported' || permission === 'denied',
    },
    {
      key: 'backgroundRelayWatch',
      label: t('settings.preferences.notifications.background.label'),
      description: t('settings.preferences.notifications.background.description'),
      on: prefs.backgroundRelayWatch,
      onToggle: () => setPreference('backgroundRelayWatch', !prefs.backgroundRelayWatch),
    },
  ];

  if (available && native) rows.push({
    key: 'groupReads', label: t('settings.preferences.notifications.reads.title'), description: syncHint,
    on: auto, onToggle: () => useReadStateStore.getState().setGroupSync(active, !auto),
  });

  // Picking a ringtone previews it: hearing is the only way to choose one.
  const pickRingtone = (id: Preferences['notificationRingtone']) => {
    setPreference('notificationRingtone', id);
    previewRingtone(id, 'mention');
  };

  return {
    sync: available && (!native || auto) ? { run: available, busy: sync.status === 'syncing', hint: native ? null : syncHint } : null,
    pinRows,
    rows,
    soundsOn: prefs.notificationSounds,
    ringtone: prefs.notificationRingtone,
    pickRingtone,
    testSound: () => previewRingtone(prefs.notificationRingtone, 'dm'),
  };
}
