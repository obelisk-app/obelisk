import { useRef, useState } from 'react';
import { useHistoryDismiss } from '@/hooks/common/useHistoryDismiss';

export function useRelayDeckPicker(onSelect: (url: string) => void, onAdd?: () => void) {
  const [mode, setMode] = useState<'closed' | 'phone' | 'standalone'>('closed');
  const afterClose = useRef<(() => void) | undefined>(undefined);
  const closing = useRef(false);
  // Consume the picker entry before changing the relay URL. Otherwise Back
  // could replay the old relay while the new one is connecting.
  const dismiss = useHistoryDismiss(mode === 'phone', () => {
    setMode('closed');
    closing.current = false;
    const next = afterClose.current;
    afterClose.current = undefined;
    next?.();
  });
  const finish = (next?: () => void) => {
    if (closing.current) return;
    closing.current = true;
    afterClose.current = next;
    dismiss();
  };
  return {
    open: mode !== 'closed',
    show: () => setMode(window.history.state?.phoneHistory ? 'phone' : 'standalone'),
    close: () => finish(),
    finish,
    select: (url: string) => finish(() => onSelect(url)),
    add: () => finish(onAdd),
  };
}
