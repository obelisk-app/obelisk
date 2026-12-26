import { useRef, useState } from 'react';
import { useHistoryDismiss } from '@/hooks/common/useHistoryDismiss';
import { useMyPubkey } from '@/hooks/session/useSession';
import { disconnect } from '@/services/shell/mobile/settings-actions';

/** Use the normal sign-in screen. A browser has one sealed session. */
export function useAccountSwitch() {
  const pubkey = useMyPubkey();
  const [owner, setOwner] = useState<string | null>(null);
  const confirmed = useRef(false);
  const open = !!owner && owner === pubkey;
  const close = useHistoryDismiss(open, () => {
    setOwner(null);
    if (confirmed.current && open) disconnect();
    confirmed.current = false;
  });
  return { pubkey, open, show: () => { confirmed.current = false; setOwner(pubkey); }, close,
    confirm: () => { if (!confirmed.current) { confirmed.current = true; close(); } } };
}
