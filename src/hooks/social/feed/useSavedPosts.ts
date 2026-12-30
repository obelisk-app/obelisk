'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useMyPubkey } from '@/hooks/session/useSession';
import { updateSavedPost, useSavedPostsStore } from '@/store/social/saved-posts';
import { useHiddenAuthors } from '@/hooks/social/profile/useHiddenAuthors';
import { useToastStore } from '@/store/feedback/toast';
import { useCachedNames } from '@/hooks/social/profile/useCachedNames';

/** Render the local index without announcing the list of authors to relays. */
export function useSavedPosts() {
  const t = useTranslations();
  const locale = useLocale();
  const owner = useMyPubkey();
  const entries = useSavedPostsStore(s => owner && s.owner === owner ? s.entries : null);
  const hidden = useHiddenAuthors();
  const [count, setCount] = useState(24);
  const visible = entries?.filter(row => !hidden.includes(row.author)) ?? [];
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'short' });
  const page = visible.slice(0, count);
  const nameOf = useCachedNames(page.map(row => row.author).join(','), true);
  const rows = page.map(row => ({ ...row, name: nameOf(row.author), date: date.format(row.time * 1000) }));
  const remove = (id: string) => {
    if (owner && updateSavedPost(owner, id) !== 'ok') useToastStore.getState().pushToast({ title: t('social.saveFailed'), body: '' });
  };
  return { rows, remove, more: count < visible.length, loadMore: () => setCount(n => n + 24) };
}
