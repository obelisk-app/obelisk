'use client';

/**
 * The DM stream runs at the app root. Channel reads need the mounted
 * timeline, so each shell attaches useMentionSeen to its own scroller.
 */

import { useEffect } from 'react';
import { useDirectMessages } from '@/services/nostr-bridge';
import { useDMStore } from '@/store/chat/dm';
import { useReadStateStore } from '@/store/read-state';
import { isUserWatchingDM } from '@/services/read-state/read-gates';

export function useAutoMarkRead(): void {
  const activeDm = useDMStore((s) => s.activeDMPubkey);
  const dmsByPeer = useDirectMessages();

  // ── DM cursor advance ──────────────────────────────────────────────
  useEffect(() => {
    if (!activeDm) return;

    const advance = () => {
      if (!isUserWatchingDM(activeDm)) return;
      const peerMsgs = dmsByPeer[activeDm];
      if (!peerMsgs || peerMsgs.length === 0) return;
      const latest = peerMsgs.findLast((message) => !message.outgoing);
      if (!latest) return;
      const latestSec = latest.createdAt;
      const tsMs = latestSec * 1000;
      useReadStateStore.getState().setDmCursor(activeDm, tsMs);
    };

    // Run once for the current state, then on visibility/focus changes.
    advance();
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', advance);
      window.addEventListener('focus', advance);
      window.addEventListener('blur', advance);
    }
    return () => {
      if (typeof document === 'undefined') return;
      document.removeEventListener('visibilitychange', advance);
      window.removeEventListener('focus', advance);
      window.removeEventListener('blur', advance);
    };
  }, [activeDm, dmsByPeer]);

}
