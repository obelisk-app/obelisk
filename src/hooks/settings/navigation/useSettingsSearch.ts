import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { SettingsSection } from '@/services/settings/open-settings';

function fold(text: string) {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
}

/** Search only available sections, without loading their forms or asking a relay. */
export function useSettingsSearch<T extends { id: SettingsSection }, G extends { label: string; items: readonly T[] }>(
  groups: readonly G[], choose: (section: SettingsSection) => void,
) {
  const [query, setQuery] = useState('');
  const t = useTranslations();
  const q = fold(query);
  const matches = groups.map(group => ({ ...group, items: group.items.filter(({ id }) => !q ||
    fold(`${t(`settings.section.${id}.label`)} ${t(`settings.section.${id}.desc`)}`).includes(q)) }))
    .filter(group => group.items.length);
  const select = (id: SettingsSection) => { setQuery(''); choose(id); };
  return { query, setQuery, matches, select, keyDown: (event: React.KeyboardEvent) => {
    if (event.key === 'Enter' && !event.nativeEvent.isComposing && q && matches.length) {
      event.preventDefault(); select(matches[0].items[0].id);
    }
  } };
}
