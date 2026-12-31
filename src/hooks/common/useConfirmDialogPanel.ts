'use client';

import { useEffect, useRef } from 'react';
import { settleConfirm, type PendingConfirm } from '@/services/common/confirm-dialog';

/**
 * The confirm dialog's view model: its look from the request, its ids, and
 * the answer handlers. Focus lands on Cancel, not on the destructive button,
 * so an Enter pressed out of habit deletes nothing; it goes back to whatever
 * opened the dialog when it closes.
 */
export function useConfirmDialogPanel(pending: PendingConfirm) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const cancel = cancelRef.current;
    const dialog = cancel?.closest<HTMLElement>('[role="alertdialog"]');
    // The two answers are the only tab stops until the question is settled.
    const cycle = (event: KeyboardEvent) => {
      if (event.key !== 'Tab' || event.altKey || event.ctrlKey || event.metaKey) return;
      const buttons = dialog?.querySelectorAll<HTMLButtonElement>('button:enabled');
      if (!buttons?.length) return;
      const first = buttons[0];
      const last = buttons[buttons.length - 1];
      if (document.activeElement !== (event.shiftKey ? first : last)) return;
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    };
    dialog?.addEventListener('keydown', cycle);
    cancel?.focus();
    return () => {
      dialog?.removeEventListener('keydown', cycle);
      opener?.focus?.({ preventScroll: true });
    };
  }, []);
  const tone = pending.tone ?? 'danger';
  return {
    cancelRef,
    danger: tone === 'danger',
    icon: pending.icon ?? (tone === 'danger' ? 'trash' : 'none'),
    titleId: `confirm-dialog-title-${pending.id}`,
    messageId: `confirm-dialog-message-${pending.id}`,
    cancel: () => settleConfirm(false),
    confirm: () => settleConfirm(true),
  };
}
