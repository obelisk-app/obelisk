import Button from '@/components/ui/buttons/Button';
import type { RelayStatus } from '@/services/social/relay-status';
import { RELAY_STATE_DOT } from '@/constants/social/relay-status-rows';
import { RotateIcon } from '@/assets/icons';
import type { Translate } from '@/i18n/keys';

/**
 * The dot.
 *
 * Colour alone would be unreadable for anyone colour-blind and invisible to
 * a screen reader, so the state is also the accessible name and the title.
 */
export function RelayDot({ status, onRetry, t }: { status?: RelayStatus; onRetry?: () => void; t: Translate }) {
  const state = status?.state ?? 'unknown';
  const label = t(`mobile.connections.${state}`);
  // A failed relay is the one case where the dot should do something: the
  // fix is almost always "try again", and hunting for a separate button is
  // friction for a one-click action.
  if (state === 'failed' && onRetry) {
    const retry = `${label}: ${t('common.retry')}`;
    return (
      <Button
        variant="bare"
        type="button"
        onClick={onRetry}
        className="grid size-11 shrink-0 place-items-center rounded-xl border border-red-400/50 text-red-300 hover:bg-red-400/10"
        aria-label={retry}
        title={retry}
        data-testid="relay-dot"
        data-state={state}
      >
        <RotateIcon size={18} />
      </Button>
    );
  }

  return (
    <span
      className={`size-2.5 shrink-0 rounded-full ring-1 ring-white/25 ${RELAY_STATE_DOT[state]}`}
      role="img"
      aria-label={label}
      title={label}
      data-testid="relay-dot"
      data-state={state}
    />
  );
}
