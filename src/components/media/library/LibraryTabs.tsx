'use client';

import Button from '@/components/ui/buttons/Button';
import { useTranslations } from 'next-intl';
import type { MessageKey } from '@/i18n/keys';
import type { LibraryTab } from '@/types/media/library';

const tabClass = 'min-w-0 min-h-11 rounded-xl px-1 py-2 text-[13px] sm:text-sm font-semibold transition-colors';

export default function LibraryTabs({ tab, setTab, server, mobile = false }: {
  tab: LibraryTab;
  setTab: (tab: LibraryTab) => void;
  server: boolean;
  mobile?: boolean;
}) {
  const t = useTranslations();
  return <>{([
    ['discover', 'media.tabs.discover'],
    ['mine', 'media.tabs.mine'],
    server ? ['server', 'media.serverPacks'] : ['favorites', 'media.tabs.favorites'],
  ] as Array<[LibraryTab, MessageKey]>).map(([value, label]) => (
    <Button variant="bare" key={value} type="button" aria-pressed={tab === value} onClick={() => setTab(value)} className={`${mobile ? 'rounded-lg px-3 py-2 text-sm' : tabClass} ${tab === value ? 'bg-lc-green/15 text-lc-green' : 'text-lc-white hover:bg-white/10'}`}>
      {t(label)}
    </Button>
  ))}</>;
}
