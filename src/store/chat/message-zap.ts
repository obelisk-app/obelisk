'use client';

import { create } from 'zustand';
import type { ZapRecipient } from '@/types/wallet/zap';

export type ZapTarget = ZapRecipient & {
  /** Optional fallback when bridge metadata hasn't been fetched yet. */
  recipientLud16?: string | null;
  displayName: string;
  defaultAmountSats?: number;
  defaultComment?: string;
};

interface MessageZapState {
  target: ZapTarget | null;
  requestId: number;
  open: (target: ZapTarget) => void;
  close: (requestId?: number) => void;
}

export const useMessageZapStore = create<MessageZapState>((set) => ({
  target: null,
  requestId: 0,
  open: (target) => set(s => ({ target, requestId: s.requestId + 1 })),
  close: (id) => set(s => id == null || id === s.requestId ? { target: null } : s),
}));
