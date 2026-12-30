'use client';

import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { useConnectionState, useCurrentRelayUrl } from '@/services/nostr-bridge';
import { useGamesStore } from '@/store/games';
import type { GameSession } from '@/lib/games/session/session';
import { seedGameFromCache } from '@/services/games/cache';
import { requestGameLoad } from '@/services/games/resolve';

/**
 * Same two fallbacks the card has, minus the grace period: the user is
 * looking at this table, so the bytes are justified immediately. The cache
 * seeds before paint; the relay load runs while there is still no session.
 */
export function useGameLoad(gameId: string, session: GameSession | null, me: string | null) {
  const relay = useCurrentRelayUrl();
  const connected = useConnectionState() === 'Connected';
  const cached = useGamesStore(s => !!s.cached[gameId]);
  const missingStart = useGamesStore(s => session?.status === 'waiting' &&
    s.logs[gameId]?.some(e => e.channelId === session.channelId && ['move', 'topout', 'attack', 'checkpoint'].includes(e.op)));
  const channel = session?.channelId;
  const realtime = session?.game === 'stacker' && session.status === 'in_progress';
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: object; ok: boolean }>();
  // A reconnect to the same URL needs its own confirmation. Do not even
  // briefly remount a previous simulation while awaiting the new EOSE.
  const start = session?.startId;
  const key = useMemo(() => ({ gameId, channel, me, relay, start, attempt, connected }),
    [gameId, channel, me, relay, start, attempt, connected]);
  const needsRead = !!session && (cached || missingStart || realtime || session.turnDeadline !== null);
  useLayoutEffect(() => {
    if (!session) seedGameFromCache(gameId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameId]);

  useEffect(() => {
    if (!session) requestGameLoad(gameId);
  }, [gameId, session]);

  useEffect(() => {
    if (!needsRead || !me || !channel || !connected || !relay) return;
    const controller = new AbortController();
    void import('@/services/games/confirm-table')
      .then(({ readTable }) => readTable(gameId, channel, me, relay, controller.signal))
      .then(table => { if (!controller.signal.aborted) setResult({ key, ok: !!table }); })
      .catch(() => { if (!controller.signal.aborted) setResult({ key, ok: false }); });
    return () => controller.abort();
  }, [gameId, channel, needsRead, me, relay, connected, key]);

  const failed = needsRead && (!me || !connected || !relay || (key === result?.key && !result.ok));
  return { session: needsRead && (failed || key !== result?.key) ? null : session, failed,
    retry: () => setAttempt(a => a + 1), runScope: JSON.stringify([relay, me, session?.startId]) };
}
