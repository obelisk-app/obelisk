import { useTranslations } from 'next-intl';
import Modal from '@/components/ui/overlays/Modal';
import ModalHeader from '@/components/ui/overlays/ModalHeader';
import Button from '@/components/ui/buttons/Button';
import { ChevronUpIcon, ChevronDownIcon, PlusIcon } from '@/assets/icons';
import { useRelayDeckRemoval } from '@/hooks/relay/rail/useRelayDeckRemoval';
import { useRelayDeck } from '@/hooks/relay/rail/useRelayDeck';
import { normalizeRelayUrl } from '@/utils/relay-url/normalize';
import RelayDeckCard from './RelayDeckCard';

export default function RelayDeck({ relays, activeRelay, onSelect, onClose, onFinish, onAdd }: {
  onFinish: (action: () => void) => void;
  relays: readonly string[]; activeRelay: string | null; onSelect: (url: string) => void; onClose: () => void; onAdd?: () => void;
}) {
  const t = useTranslations();
  const { deckRef, ...vm } = useRelayDeck(relays, activeRelay);
  const removal = useRelayDeckRemoval(relays, vm.front, onFinish);
  return <Modal onClose={onClose} aria-label={t('mobile.nav.servers')} layerClassName="z-50 relay-switcher"
    panelClassName="relay-switcher-panel w-full max-w-md overflow-y-auto overscroll-contain">
    <ModalHeader className="relay-switcher-header" closeClassName="relay-switcher-control" title={t('mobile.nav.servers')} onClose={onClose}>
      {relays.length > 1 && <span aria-live="polite" aria-atomic="true" className="text-sm font-semibold text-white/75 tabular-nums">{vm.front + 1} / {relays.length}</span>}
    </ModalHeader>
    <div ref={deckRef} data-no-swipe onKeyDown={vm.onKeyDown}>
      <div data-testid="relay-deck" className={`relative isolate touch-none overflow-hidden overscroll-contain ${relays.length > 1 ? 'relay-wheel' : 'h-[288px]'}`}
        onPointerDown={vm.onPointerDown} onPointerMove={vm.onPointerMove} onPointerUp={vm.onPointerUp} onPointerCancel={vm.onPointerUp}
        onClickCapture={vm.onClickCapture} onWheel={vm.onWheel}>
        {relays.map((url, index) => <RelayDeckCard key={url} url={url} index={index} count={relays.length} position={vm.position}
          front={index === vm.front} settled={vm.settled} active={normalizeRelayUrl(url) === normalizeRelayUrl(activeRelay ?? '')}
          onFocus={() => vm.focus(index)} onSelect={() => onSelect(url)}
          onRemove={removal.remove} removeLabel={removal.label} removeDisabled={removal.disabled} />)}
      </div>
      <div className="flex items-center justify-center gap-3 px-4 py-2">
        {relays.length > 1 && <Button variant="secondary" size="icon" className="relay-switcher-control" aria-label={t('common.previous')} onClick={() => vm.step(-1)}><ChevronUpIcon size={22} /></Button>}
        {onAdd && <Button variant="pill" size="sm" className="min-h-12 min-w-0 whitespace-normal" onClick={onAdd}><PlusIcon size={19} />{t('shell.rail.addRelay')}</Button>}
        {relays.length > 1 && <Button variant="secondary" size="icon" className="relay-switcher-control" aria-label={t('common.next')} onClick={() => vm.step(1)}><ChevronDownIcon size={22} /></Button>}
      </div>
    </div>
  </Modal>;
}
