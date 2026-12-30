'use client';

import { useCallback, useContext, useMemo, useState } from 'react';
import { TableSettings } from '@/contexts/games/table-settings';
import { useBoardSpace } from '@/hooks/games/table/useBoardSpace';
import type { GameSession } from '@/lib/games/session/session';
import { incomingFor, type MatchState } from '@/lib/games/stacker/match';
import { missingRun } from '@/lib/games/stacker/run-registry';
import { useStackerLoop } from '@/hooks/games/stacker/useStackerLoop';
import { useStackerCellSize } from '@/hooks/games/stacker/useStackerCellSize';
import { useTrackTitle } from '@/hooks/games/stacker/useTrackTitle';
import {
  clearBannerColor, garbageMeterPercent, miniCellSize, opponentRows, pickGarbageTarget, stackerMatchKey,
} from '@/utils/games/stacker/stacker-table-view';

/** A checkpoint as the table publishes it for one seat. */
export interface StackerCheckpoint {
  frame: number;
  attacksSent: number;
  linesCleared: number;
  stackHeight: number;
  inputs?: string;
  board: string;
}

export interface StackerTableInput {
  runScope?: string;
  session: GameSession;
  match: MatchState;
  /** Seats this client plays. One board per person, so one seat. */
  mySeats: string[];
  onAttack: (seat: string, target: string, lines: number, hole: number, nonce: number) => void;
  onCheckpoint: (seat: string, payload: StackerCheckpoint) => void;
  onTopOut: (seat: string) => void;
  /** Fullscreen gives the board the whole viewport. */
  fullscreen?: boolean;
}

/**
 * The Stacker table's view model: this client's seat, the local run (wired
 * to publish attacks, checkpoints and the top-out for that seat), the
 * opponents strip, the key panel toggle and the sizes the table draws at.
 */
export function useStackerTable({ session, match, mySeats, onAttack, onCheckpoint, onTopOut, fullscreen, runScope }: StackerTableInput) {
  const mySeat = mySeats[0] ?? null;
  const alive = match.alive;
  const matchKey = stackerMatchKey(runScope ? `${runScope}:${session.id}` : session.id, mySeat);
  const unavailable = !!mySeat && missingRun(matchKey, match, mySeat);
  const watching = !mySeat || unavailable;
  const iAmAlive = !!mySeat && alive.includes(mySeat) && !unavailable;

  const incoming = useMemo(
    () => (mySeat && !unavailable ? incomingFor(match, mySeat) : []),
    [match, mySeat, unavailable],
  );

  const settings = useContext(TableSettings);
  const { runner, stats, prefs, toggleMuted, toggleMusic, startSound, reloadKeys } = useStackerLoop({
    seed: match.seed,
    matchKey,
    matchOver: match.over,
    incoming,
    enabled: iAmAlive && !match.over,
    covered: settings.covered,
    onAttack: useCallback((lines: number, hole: number, nonce: number) => {
      if (!mySeat || !iAmAlive || match.over) return;
      const target = pickGarbageTarget(alive, mySeat);
      if (!target) return;
      onAttack(mySeat, target, lines, hole, nonce);
    }, [mySeat, alive, onAttack, iAmAlive, match.over]),
    onCheckpoint: useCallback((payload: StackerCheckpoint) => {
      if (mySeat && iAmAlive && !match.over) onCheckpoint(mySeat, payload);
    }, [mySeat, onCheckpoint, iAmAlive, match.over]),
    onTopOut: useCallback(() => {
      if (mySeat && iAmAlive && !match.over) onTopOut(mySeat);
    }, [mySeat, onTopOut, iAmAlive, match.over]),
  });

  const [keysOpen, setKeysOpen] = useState(false);
  // The credit line follows whatever the playlist moved on to.
  const track = useTrackTitle();
  const slot = useBoardSpace();
  const cell = useStackerCellSize(fullscreen, slot.width, slot.height);

  return {
    runner,
    stats,
    muted: prefs.muted,
    toggleMuted,
    music: prefs.music && !prefs.muted,
    toggleMusic,
    startSound,
    menu: settings.target,
    slot: slot.ref,
    track,
    cell,
    miniCell: watching ? Math.min(13, Math.max(8, Math.round(cell * 0.65))) : miniCellSize(cell),
    meterPercent: garbageMeterPercent(stats.incoming),
    banner: stats.lastClear,
    bannerColor: stats.lastClear ? clearBannerColor(stats.lastClear) : undefined,
    iAmAlive,
    unavailable,
    watching,
    dimmed: !iAmAlive || match.over,
    showDead: !!mySeat && !unavailable && (stats.dead || !iAmAlive),
    hasOpponents: watching || session.participants.some((s) => s !== mySeat),
    opponents: opponentRows(session.participants, watching ? null : mySeat, match.progress),
    keysOpen,
    openKeys: () => setKeysOpen(true),
    /** Closing the panel reloads the bindings, so new keys apply at once. */
    closeKeys: () => {
      setKeysOpen(false);
      reloadKeys();
    },
  };
}

export type StackerTableModel = ReturnType<typeof useStackerTable>;
