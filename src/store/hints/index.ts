/**
 * Which discovery hints this account has already seen.
 *
 * Only an explicit opt-in enables dots and callouts. Skipping the offer
 * and muting during a tip both leave them off until a manual replay.
 */

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { quotaSafeLocalStorage } from '@/services/common/quota-safe-storage';
import { createEnsureForAccount } from '../common/multi-account';
import { stringArray, versionedPersist } from '../common/persist-version';

interface HintsState {
  seen: string[];
  mode: 'pending' | 'off' | 'on';
  isSeen: (id: string) => boolean;
  markSeen: (id: string) => void;
  /** Stop showing hints without marking every id, so a later reset restores them. */
  muteHints: () => void;
  /** Start the tips from the beginning, including after a skip. */
  resetHints: () => void;
}

type HintsPersisted = Pick<HintsState, 'seen' | 'mode'>;

/** Up to v1 tips were enabled by default, so only a mute was explicit. */
export const HINTS_STORE_VERSION = 2;

export function sanitizeHintsPersisted(raw: Record<string, unknown>): HintsPersisted {
  const mode = raw.mode === 'on' || raw.mode === 'off' ? raw.mode : 'pending';
  return { seen: stringArray(raw.seen), mode };
}

export const useHintsStore = create<HintsState>()(
  persist(
    (set, get) => ({
      seen: [],
      mode: 'pending',
      isSeen: (id) => get().seen.includes(id),
      markSeen: (id) => {
        const { seen } = get();
        if (seen.includes(id)) return;
        set({ seen: [...seen, id] });
      },
      muteHints: () => set({ mode: 'off' }),
      resetHints: () => set({ seen: [], mode: 'on' }),
    }),
    {
      name: 'obelisk:hints',
      storage: createJSONStorage(() => quotaSafeLocalStorage),
      partialize: (s): HintsPersisted => ({ seen: s.seen, mode: s.mode }),
      ...versionedPersist<HintsState, HintsPersisted>({
        version: HINTS_STORE_VERSION,
        upgrades: { 1: (raw) => ({ seen: raw.seen, mode: raw.muted === true ? 'off' : 'pending' }) },
        sanitize: sanitizeHintsPersisted,
      }),
    },
  ),
);

/**
 * Multi-account isolation: swaps the persist key to
 * `obelisk:hints:{pubkey}`. Without it, logging into a second account on the
 * same device would inherit the first one's "already seen" and explain
 * nothing to someone who has never used the app.
 *
 * The account that most needs the hints is the one with nothing stored yet,
 * which is exactly the case zustand's merging `rehydrate()` gets wrong. The
 * factory owns that fix (see `multi-account.ts`); this store used to carry
 * its own `setState` clear, which also wiped the OUTGOING account's saved
 * hints on every switch because `persist` writes every `setState` through.
 */
export const ensureHintsStoreForAccount = createEnsureForAccount('obelisk:hints', useHintsStore);
