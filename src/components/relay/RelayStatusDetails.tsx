import { createPortal } from 'react-dom';
import { useTranslations } from 'next-intl';
import { KeyIcon, ServerIcon } from '@/assets/icons';
import TextButton from '@/components/ui/buttons/TextButton';
import Heading from '@/components/ui/layout/Heading';
import Text from '@/components/ui/layout/Text';
import Sheet from '@/components/ui/overlays/Sheet';
import SheetHeader from '@/components/ui/overlays/SheetHeader';
import { RELAY_STATE_DOT } from '@/constants/social/relay-status-rows';
import type { useMobileRelayStatus } from '@/hooks/relay/status/useMobileRelayStatus';
import type { useRelayStatusPill } from '@/hooks/relay/status/useRelayStatusPill';
import { shortHost } from '@/utils/relay-url/url-host';
import { accessDotClass } from '@/utils/relay/relay-status-pill';
import { relayLatencyLabel } from '@/utils/social/relay-status-rows';

type Props = {
  activeRelay?: string | null;
  vm: ReturnType<typeof useRelayStatusPill>;
  signing: ReturnType<typeof useMobileRelayStatus>;
};

export default function RelayStatusDetails({ activeRelay, vm, signing }: Props) {
  const t = useTranslations();
  return createPortal(
    <div className="obelisk-mobile connection-overlay">
      <Sheet screen="relay-status" label={t('mobile.connections.title')} onClose={vm.close} testId="relay-status-popover">
        <SheetHeader title={t('mobile.connections.title')} onClose={vm.close} />
        <div className="connection-body native-scroll-y">
          {activeRelay && (
            <div className="flex items-center gap-3 py-3" data-testid="relay-status-active" data-access={vm.access}>
              <span className="connection-symbol"><ServerIcon size={22} /></span>
              <div className="min-w-0">
                <Text as="p" weight="bold" size="base">{shortHost(activeRelay)}</Text>
                <div className="mt-1 flex items-center gap-2 text-[13px] text-lc-white/75">
                  <span className={`size-2 shrink-0 rounded-full ${accessDotClass(vm.access)}`} aria-hidden="true" />
                  <div><span data-testid="relay-status-connection">{vm.connectionLabel}</span> · <span data-testid="relay-status-auth">{t(`social.auth.${vm.access}`)}</span></div>
                </div>
              </div>
            </div>
          )}
          <div className="border-b border-white/10 py-3" data-testid="mobile-signing-details" role="status">
            <div className="flex items-center gap-2 text-sm">
              <KeyIcon size={18} className="shrink-0 text-lc-white/70" />
              <Text weight="medium">{t('mobile.signing.title')}</Text>
              <span className={`ml-auto size-2 shrink-0 rounded-full ${signing.dotClass}`} aria-hidden="true" />
              <span className="text-right text-[13px]">{signing.statusText}</span>
            </div>
            {signing.title && <Text as="p" size="sm" className="mt-2">{signing.title}</Text>}
            {signing.detail && <Text as="p" size="13" className="text-lc-white/75">{signing.detail}</Text>}
          </div>
          <div className="mt-2 flex min-h-11 items-center gap-2">
            <Heading as="h3" className="text-sm font-semibold">{t('social.relaySettings')}</Heading>
            {!!vm.summary.total && <span className="text-xs tabular-nums text-lc-white/70" aria-label={t('social.relaysConnected', vm.summary)}>{vm.summary.connected}/{vm.summary.total}</span>}
            {vm.manage && <TextButton onClick={vm.manage} className="ml-auto min-h-11 text-sm font-semibold" data-testid="relay-status-manage">{t('mobile.connections.manage')}</TextButton>}
          </div>
          {!vm.rows.length && <Text as="p" variant="muted">{t('mobile.connections.empty')}</Text>}
          {vm.rows.map(({ relay, status, state }) => (
            <div key={relay} className="flex min-h-11 items-center gap-2.5 text-sm" data-testid="relay-status-row" data-state={state}>
              <span className={`size-2 shrink-0 rounded-full ${RELAY_STATE_DOT[state]}`} aria-hidden="true" />
              <span className="min-w-0 flex-1">{shortHost(relay)}</span>
              <span className="text-right text-xs tabular-nums text-lc-white/70">
                {state === 'connected' && status?.latencyMs != null ? relayLatencyLabel(status) : t(`mobile.connections.${state}`)}
                {state === 'connected' && !!status?.notes && <span className="block">{t('mobile.connections.notes', { count: status.notes })}</span>}
              </span>
              {state === 'failed' && <TextButton className="min-h-11 text-[13px] font-semibold" onClick={() => vm.retry(relay)} data-testid="relay-retry">{t('common.retry')}</TextButton>}
            </div>
          ))}
        </div>
      </Sheet>
    </div>, document.body,
  );
}
