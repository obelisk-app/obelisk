'use client';

import type { GameSession } from '@/lib/games/session/session';
import { useTranslations } from 'next-intl';

/** Name the seat on a shared device; for a single seat the turn is unambiguous. */
export default function GameModalStatus({
  session,
  mySeats,
  secondsLeft,
  nameOf,
  seatLabelFor,
}: {
  session: GameSession;
  mySeats: string[];
  secondsLeft: number | null;
  nameOf: (pubkey: string) => string;
  seatLabelFor: (seatId: string) => string;
}) {
  const t = useTranslations();
  return (
    <span className="game-status">
      <span className="truncate">
      {session.status === 'waiting'
        && t('games.header.waiting', { joined: session.joined.length, max: session.maxPlayers })}
      {session.status === 'in_progress' && (
        session.match
          ? t('games.header.standing', { count: session.match.alive.length })
          : session.currentTurn && mySeats.includes(session.currentTurn)
            ? <span className="font-semibold text-lc-green" role="status">{mySeats.length > 1
              ? t('games.header.seatTurn', { name: seatLabelFor(session.currentTurn) }) : t('games.header.yourTurn')}</span>
            : t('games.header.seatTurn', { name: seatLabelFor(session.currentTurn ?? '') })
      )}
      {session.status === 'finished' && (
        session.draw
          ? t('games.header.draw')
          : session.winner ? t('games.header.won', { name: nameOf(session.winner) }) : t('games.header.over')
      )}
      {session.status === 'cancelled' && t('games.header.cancelled')}
      </span>
      {session.status === 'in_progress' && secondsLeft !== null
        && <span className={secondsLeft <= 10 ? 'shrink-0 font-bold text-amber-300 tabular-nums' : 'shrink-0 tabular-nums'}>{t('games.header.secondsLeft', { seconds: secondsLeft })}</span>}
    </span>
  );
}
