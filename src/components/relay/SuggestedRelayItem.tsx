'use client';

import { useTranslations } from 'next-intl';
import Text from '@/components/ui/layout/Text';
import { useSuggestedRelayItem } from '@/hooks/relay/rail/useSuggestedRelayItem';
import Button from '@/components/ui/buttons/Button';
import ErrorState from '@/components/ui/feedback/ErrorState';
import RemoteImage from '@/components/ui/media/RemoteImage';
import { RelayHorizon } from '@/assets/illustrations/relay/RelayHorizon';
import { CheckIcon } from '@/assets/icons';

/** One suggested relay in the add-relay dialog: icon, name, URL, description and Add. */
export function SuggestedRelayItem({
  url,
  alreadyAdded,
  onAdded,
}: {
  url: string;
  alreadyAdded: boolean;
  onAdded: () => void;
}) {
  const t = useTranslations();
  const item = useSuggestedRelayItem(url, alreadyAdded, onAdded);
  return (
    <li data-testid={`suggested-community-${item.host}`} className="relative isolate overflow-hidden rounded-2xl border border-white/15 bg-black p-3 text-white">
      <RelayHorizon accent={item.accent} />
      <div className="absolute inset-0 bg-gradient-to-t from-black/90 to-black/40" />
      <div className="relative flex items-center gap-2">
      <div
        className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl text-base font-bold text-white"
        style={{ background: item.icon ? '#000' : item.accent }}
      >
        {item.icon ? (
          <RemoteImage
            src={item.icon}
            alt=""
            onError={item.onIconError}
            className="h-full w-full object-cover"
          />
        ) : (
          <span>{item.initials}</span>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <Text as="div" weight="semibold" className="break-words leading-tight text-white">{item.name}</Text>
        {item.name !== item.host && <Text as="div" size="xs" className="mt-1 break-all text-white/80">{item.host}</Text>}
      </div>
      <Button variant={alreadyAdded ? 'outlinePill' : 'pill'} size="sm" onClick={() => void item.add()} disabled={alreadyAdded || item.busy} className="min-h-11 shrink-0 disabled:opacity-90">
        {alreadyAdded && <CheckIcon size={15} />}
        {alreadyAdded ? t('shell.rail.addModal.added') : item.busy ? t('shell.rail.addModal.adding') : t('shell.rail.addModal.add')}
      </Button>
      </div>
      {item.description && <Text as="div" size="sm" className="relative mt-3 line-clamp-3 break-words text-white/90">{item.description}</Text>}
      {item.error && <ErrorState as="div" className="relative mt-1">{item.error}</ErrorState>}
    </li>
  );
}
