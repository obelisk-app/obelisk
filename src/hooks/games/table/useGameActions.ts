'use client';

import { useCallback, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { GameSession } from '@/lib/games/session/session';
import { publishMove } from '@/services/games/transport';
import { errorText } from '@/utils/errors/error-text';
import { currentRelayVisit } from '@/services/common/reset';

/**
 * Publishing from the table: `run` wraps one relay publish with the busy
 * flag and the error line. Every button publishes one event and then does
 * nothing; the UI updates when the event comes back off the relay.
 */
export function useGameActions(session: GameSession | null | undefined) {
  const t = useTranslations();
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const visit = currentRelayVisit();

  const run = useCallback(async (fn: () => Promise<unknown>) => {
    if (pending.current || visit.aborted) return;
    pending.current = true;
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(errorText(t, err, 'games.relayRejected'));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }, [t, visit]);

  const onAction = useCallback(async (action: unknown, seat: string) => {
    if (!session || session.status !== 'in_progress') return;
    await run(() => publishMove(session.channelId, session.id, session.turnIndex, action, seat));
  }, [session, run]);

  return { busy, error, run, onAction, onSeatAction: onAction };
}
