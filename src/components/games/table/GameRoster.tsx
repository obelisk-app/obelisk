'use client';

import List from '@/components/ui/layout/List';

import PlayerAvatar from './PlayerAvatar';
import type { GameSession } from '@/lib/games/session/session';
import { SEAT_COLORS } from '@/constants/games/chain-reaction';
import { useTranslations } from 'next-intl';

/** Who is at a table that has not started: colour, avatar, name, you, host. */
export default function GameRoster({
  session,
  myPubkey,
  nameOf,
}: {
  session: GameSession;
  myPubkey: string | null;
  nameOf: (pubkey: string) => string;
}) {
  const t = useTranslations();
  const roster = session.status === 'waiting' ? session.joined : session.participants;
  return (
    <List marker="none" data-testid="game-roster">
      {roster.map((pk, i) => (
        <li key={pk} className="flex items-center gap-2">
          <span className="game-swatch" style={{ background: SEAT_COLORS[i]?.hex }}>
            <PlayerAvatar seat={pk} name={nameOf(pk)} />
          </span>
          <span className="truncate text-sm text-lc-white">{nameOf(pk)}</span>
          {pk === myPubkey && (
            <span className="text-[10px] text-lc-muted">{t('games.you')}</span>
          )}
          {pk === session.createdBy && (
            <span className="rounded-full border border-lc-border px-1.5 text-[10px] text-lc-muted">{t('games.host')}</span>
          )}
        </li>
      ))}
    </List>
  );
}
