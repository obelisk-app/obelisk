import { useLayoutEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { MessageKey } from '@/i18n/keys';
import type { SettingsSection } from '@/services/settings/open-settings';

// Reuse the labels from the tools. Search must not import any of the panels.
const controlLabels: Partial<Record<SettingsSection, readonly MessageKey[]>> = {
  profile: ['shell.user.field.nip05', 'shell.user.field.website', 'shell.user.field.banner', 'shell.user.about'],
  invites: ['settings.invites.create', 'settings.invites.manage'],
  appearance: ['settings.preferences.appearance.bubbleMotion.label', 'settings.preferences.appearance.reset'],
  notifications: ['settings.preferences.notifications.reads.title', 'settings.preferences.notifications.background.label'],
  relays: ['settings.preferences.socialRelays.import', 'settings.preferences.socialRelays.suggested'],
  privacy: ['settings.calls.title', 'settings.calls.from.label', 'settings.calls.ip.label', 'settings.calls.relays', 'settings.moderation.title'],
  wallet: ['settings.wallet.presets.title', 'settings.wallet.presets.amount', 'settings.wallet.current.webln'],
  media: ['media.title', 'media.subtitle', 'media.createPack', 'media.upload'],
  data: ['common.analyticsConsent.title', 'settings.localData.removeAll.title'],
  advanced: ['settings.preferences.backup.action', 'settings.developer.relayLogs', 'settings.developer.signatureHelp'],
};

function fold(text: string) {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
}

/** Search only available sections, without loading their forms or asking a relay. */
export function useSettingsSearch<T extends { id: SettingsSection }, G extends { label: string; items: readonly T[] }>(
  groups: readonly G[], active: SettingsSection, choose: (section: SettingsSection) => void,
) {
  const [query, setQuery] = useState('');
  const activeLink = useRef<HTMLButtonElement>(null);
  const t = useTranslations();
  const q = fold(query);
  // The relay subscription can add Invitations before General after the first paint.
  // Keep the selection in view in both the horizontal strip and the sidebar.
  const linkCount = groups.reduce((total, group) => total + group.items.length, 0);
  useLayoutEffect(() => {
    if (!q) activeLink.current?.scrollIntoView?.({ block: 'nearest', inline: 'center' });
  }, [active, linkCount, q]);
  const matches = groups.map(group => ({
    ...group,
    items: group.items.filter(({ id }) => !q || fold(t(`settings.section.${id}.label`)).includes(q) ||
      fold(t(`settings.section.${id}.desc`)).includes(q) || controlLabels[id]?.some(key => fold(t(key)).includes(q))),
  })).filter(group => group.items.length);
  const select = (id: SettingsSection) => { setQuery(''); choose(id); };
  const keyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Enter' && !event.nativeEvent.isComposing && q && matches.length) {
      event.preventDefault();
      // "Relays" is a section and is also mentioned by other sections.
      const exact = matches.flatMap(group => group.items).find(({ id }) => fold(t(`settings.section.${id}.label`)) === q);
      select(exact?.id ?? matches[0].items[0].id);
    }
  };
  return { query, setQuery, matches, select, keyDown, activeLink };
}
