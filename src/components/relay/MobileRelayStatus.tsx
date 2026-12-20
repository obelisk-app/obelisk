import { useMobileRelayStatus } from '@/hooks/relay/status/useMobileRelayStatus';
import RelayStatusPill from './RelayStatusPill';

/** One mobile status square opens both signing and relay diagnostics. */
export default function MobileRelayStatus({ relays, activeRelay, onOpenSettings }: {
  relays: readonly string[]; activeRelay: string | null; onOpenSettings: () => void;
}) {
  const vm = useMobileRelayStatus();
  return <RelayStatusPill relays={relays} activeRelay={activeRelay} onOpenSettings={onOpenSettings}
    compact indicate="active" mobileSigning={vm} />;
}
