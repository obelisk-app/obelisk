import { CheckIcon, ChevronRightIcon, TrashIcon } from '@/assets/icons';
import { RelayHorizon } from '@/assets/illustrations/relay/RelayHorizon';
import { shortHost } from '@/utils/relay-url/url-host';
import Button from '@/components/ui/buttons/Button';
import RemoteImage from '@/components/ui/media/RemoteImage';
import Text from '@/components/ui/layout/Text';
import Skeleton from '@/components/ui/animations/Skeleton';
import { useTranslations } from 'next-intl';
import { useRelayDeckCard } from '@/hooks/relay/rail/useRelayDeckCard';
import { relayDeckFrame } from '@/utils/relay/deck-frame';
import { colorFor } from '@/utils/relay-url/relay-tile-style';

export default function RelayDeckCard({ url, index, position, count, front, active, settled, onFocus, onSelect, onRemove, removeLabel, removeDisabled }: {
  url: string; index: number; position: number; count: number; front: boolean; active: boolean; settled: boolean;
  onFocus: () => void; onSelect: () => void;
  onRemove: () => void; removeLabel: string; removeDisabled: boolean;
}) {
  const t = useTranslations();
  const vm = useRelayDeckCard(url, active);
  const frame = relayDeckFrame(index, position, count);
  return (
    <div
      data-testid="relay-deck-card" data-front={front}
      style={frame.style}
      className="absolute inset-x-[18px] top-1/2 -mt-[120px] h-[240px] select-none overflow-hidden rounded-3xl border border-white/20 bg-lc-black text-left shadow-xl">
      {!vm.banner && <RelayHorizon accent={colorFor(shortHost(url))} />}
      {vm.banner && <RemoteImage src={vm.banner} alt="" onError={vm.onBannerError} className="pointer-events-none absolute inset-0 h-full w-full object-cover" />}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black via-black/55 to-black/30" />
      <Button variant="bare" className="absolute inset-0 rounded-3xl focus-visible:ring-inset" onClick={front && settled ? onSelect : onFocus}
        tabIndex={front ? 0 : -1} aria-label={vm.name} aria-description={vm.unread ? t('shell.rail.backgroundUnread', { count: String(vm.unread) }) : url} aria-current={active ? 'true' : undefined} />
      <div style={frame.contentStyle} className="pointer-events-none relative flex h-full flex-col p-5 text-white">
        <span className="mr-11 truncate text-[clamp(16px,5vw,20px)] font-bold tracking-tight drop-shadow-md">{vm.name}</span>
        <Text as="div" className="mr-11 truncate text-xs text-white/85">{url}</Text>
        {vm.unread > 0 && <span className="mt-2 self-start rounded-full bg-lc-green px-2 py-1 text-xs text-lc-black">{t('shell.rail.backgroundUnread', { count: String(vm.unread) })}</span>}
        <div className="flex-1" />
        {!vm.loaded && <Skeleton className="mb-2 h-4 w-32" />}
        {vm.description && <Text as="div" className="mb-3 line-clamp-2 text-sm leading-5 text-white">{vm.description}</Text>}
        <span className={`flex min-h-11 items-center justify-center gap-2 rounded-full px-2 text-center text-sm font-semibold ${active ? 'bg-black/60 text-lc-green ring-1 ring-white/20' : 'bg-lc-green text-lc-black'}`}>
          {active ? <><CheckIcon size={18} />{t('shell.rail.currentServer')}</> : <>{t('mobile.rail.openServer')}<ChevronRightIcon size={18} /></>}
        </span>
      </div>
      <span aria-hidden="true" style={frame.peekStyle} className="relay-peek pointer-events-none absolute left-5 right-5 truncate font-bold text-white">{vm.name}</span>
      {front && settled && <Button variant="ghost" tone="danger" size="icon" className="relay-switcher-remove absolute right-3 top-3"
        aria-label={removeLabel} title={removeLabel} disabled={removeDisabled} onClick={onRemove}><TrashIcon size={17} /></Button>}
    </div>
  );
}
