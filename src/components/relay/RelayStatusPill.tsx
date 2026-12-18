'use client';

/**
 * Relay connectivity, in the header, where the other state indicators live.
 *
 * The status store has been live for a while, but the only surfaces reading
 * it were the relay settings panel (the place you open *after* you already
 * suspect something is wrong) and briefly a box in the feed's side column.
 * An empty feed and a feed whose relays all dropped looked identical.
 *
 * It sits in the header alongside the connection/signer state, and it also
 * starts the watcher, so status is live from the moment the app mounts
 * rather than from the moment you go looking for it.
 *
 * Clicking opens the per-relay breakdown rather than routing into settings:
 * the question behind the click is "which one is down", and that answer fits
 * in a popover.
 *
 * That popover is portalled (`AnchoredMenu`). Absolutely positioned inside
 * the header it painted *underneath* the bar: the header and the surfaces
 * below it establish their own stacking contexts, so a z-index on the panel
 * only ranked it within the header. Fixed coordinates on `document.body`
 * rank it against the page instead.
 */

import Row from '@/components/ui/layout/Row';
import Button from '@/components/ui/buttons/Button';
import { useRef } from 'react';
import AnchoredMenu from '@/components/common/AnchoredMenu';
import type { useMobileRelayStatus } from '@/hooks/relay/status/useMobileRelayStatus';
import { useTranslations } from 'next-intl';
import RelayStatusDetails from './RelayStatusDetails';
import { useRelayStatusPill } from '@/hooks/relay/status/useRelayStatusPill';
import { shortHost } from '@/utils/relay-url/url-host';
import { relayLatencyLabel } from '@/utils/social/relay-status-rows';
import { RELAY_STATE_DOT } from '@/constants/social/relay-status-rows';
import { accessDotClass } from '@/utils/relay/relay-status-pill';
import Text from '@/components/ui/layout/Text';
import { MenuDivider } from '@/components/ui/overlays/menu';
import TextButton from '@/components/ui/buttons/TextButton';

export default function RelayStatusPill({
  relays,
  activeRelay,
  onOpenSettings,
  compact = false,
  indicate = 'social',
  mobileSigning,
}: {
  mobileSigning?: ReturnType<typeof useMobileRelayStatus>;
  relays: readonly string[];
  /**
   * The NIP-29 relay this session is bound to. It's a different question
   * from "are my social relays up" (it's the one that has to be connected
   * AND authenticated for the chat to work at all) so the popover answers
   * both rather than making people guess which relay a red dot refers to.
   */
  activeRelay?: string | null;
  /** Where "manage these" goes, when the host has somewhere to send it. */
  onOpenSettings?: () => void;
  /** Dot only: for a header with no room for the count. */
  compact?: boolean;
  /**
   * Which relay tier the button itself reports.
   *
   * The popover always answers both questions, but the *button* has to be
   * about the surface behind it. Mounted in the chat header it reported the
   * social relay count (a tier a chat screen never reads) so it sat at a
   * red `0/4` while chat was perfectly healthy and the popover's own
   * active-relay dot was green. `'active'` reports the NIP-29 relay this
   * session is bound to, which is the one that has to work for chat.
   */
  indicate?: 'social' | 'active';
}) {
  const t = useTranslations();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const vm = useRelayStatusPill({ relays, activeRelay, onOpenSettings, compact, indicate });

  return (
    <>
      <Button
        variant="bare"
        ref={triggerRef}
        type="button"
        onClick={vm.toggle}
        className={`flex shrink-0 items-center gap-1.5 rounded-lg text-[11px] font-medium text-lc-white/70 transition-colors hover:bg-lc-border/40 hover:text-lc-white ${
          mobileSigning ? 'icon-btn action-sign justify-center' : compact ? 'h-7 w-7 justify-center' : 'px-2 py-1'
        }`}
        title={vm.label}
        aria-label={mobileSigning ? `${vm.label} · ${mobileSigning.label}` : vm.label}
        aria-expanded={vm.open}
        aria-haspopup={mobileSigning ? 'dialog' : 'menu'}
        data-testid="relay-status-pill"
        data-tour="relay-status"
        data-state={vm.dotState}
        data-signing-status={mobileSigning?.status}
        data-indicate={vm.reportsActive ? 'active' : 'social'}
      >
        <span className={`shrink-0 rounded-full ${mobileSigning ? 'h-3 w-3' : 'h-1.5 w-1.5'} ${mobileSigning?.status === 'error' || vm.dotState === 'failed' || vm.dotState === 'offline' ? 'bg-red-500' : mobileSigning?.status === 'pending' || vm.dotState === 'connecting' ? 'bg-amber-400 animate-pulse' : RELAY_STATE_DOT[vm.dotState]}`} aria-hidden="true" />
        {vm.showCount && <span className="tabular-nums">{vm.summary.connected}/{vm.summary.total}</span>}
      </Button>

      {mobileSigning && vm.open && <RelayStatusDetails activeRelay={activeRelay} vm={vm} signing={mobileSigning} />}
      {!mobileSigning && <AnchoredMenu open={vm.open} onClose={vm.close} anchorRef={triggerRef} width={272} testId="relay-status-popover">
        <div className="p-1">
          {activeRelay && (
            <>
              <Text as="p" size="10" weight="semibold" variant="label" tone="muted" className="px-2.5 pb-1 pt-2">
                {t('social.thisRelay')}
              </Text>
              <div className="px-2.5 py-1.5" data-testid="relay-status-active" data-access={vm.access}>
                <Row gap="2" align="center">
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${accessDotClass(vm.access)}`}
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1 truncate text-[11px] text-lc-white">
                    {shortHost(activeRelay)}
                  </span>
                  <span className="shrink-0 text-[10px] text-lc-muted" data-testid="relay-status-connection">{vm.connectionLabel}</span>
                </Row>
                {/* AUTH is the difference between "connected" and "can read
                    this relay's groups": a relay can be up and still hand
                    back nothing until the challenge is answered. */}
                <Text as="p" size="10" tone="muted" className="pl-4 pt-0.5" data-testid="relay-status-auth">
                  {t(`social.auth.${vm.access}`)}
                </Text>
              </div>
              <MenuDivider />
            </>
          )}
          <Text as="p" size="10" weight="semibold" variant="label" tone="muted" className="px-2.5 pb-1 pt-2">
            {t('social.relays')}
          </Text>
          {vm.rows.map(({ relay, status, state }) => (
            <div
              key={relay}
              className="flex items-center gap-2 px-2.5 py-1.5"
              data-testid="relay-status-row"
              data-state={state}
            >
              <span className={`h-2 w-2 shrink-0 rounded-full ${RELAY_STATE_DOT[state]}`} aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate text-[11px] text-lc-white">
                {shortHost(relay)}
              </span>
              {/* Latency says it answers; the count says it's earning its slot. */}
              <span className="shrink-0 font-mono text-[10px] text-lc-muted">
                {relayLatencyLabel(status)}
                {status && status.notes > 0 && ` · ${status.notes}`}
              </span>
              {state === 'failed' && (
                <TextButton
                  onClick={() => vm.retry(relay)} className="shrink-0 px-1.5 py-0.5 text-[10px]"
                  data-testid="relay-retry"
                >
                  {t('common.retry')}
                </TextButton>
              )}
            </div>
          ))}
          {vm.manage && (
            <TextButton
              onClick={vm.manage} className="mt-1 w-full px-2.5 py-2 text-left text-[11px]"
              data-testid="relay-status-manage"
            >
              {t('social.relaySettings')}
            </TextButton>
          )}
        </div>
      </AnchoredMenu>}
    </>
  );
}
