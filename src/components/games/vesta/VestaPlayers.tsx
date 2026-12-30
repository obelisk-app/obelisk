'use client';

import Row from '@/components/ui/layout/Row';
import type { GameState } from 'vesta';
import { VESTA_PLAYER_COLORS } from '@/constants/games/vesta';
import type { VestaTurn } from '@/hooks/games/vesta/useVestaTurn';
import { useVestaPlayers } from '@/hooks/games/vesta/useVestaPlayers';
import { useTranslations } from 'next-intl';
import PlayerAvatar from '../table/PlayerAvatar';

/** One tile per seat (colour, name, points, cards) and the status line under them. */
export default function VestaPlayers({ state, mySeats, seatLabel, turn }: {
  state: GameState;
  mySeats: string[];
  seatLabel: (seatId: string) => string;
  turn: Pick<VestaTurn, 'participants' | 'turnIdx' | 'turnSeat' | 'isSetup'>;
}) {
  const t = useTranslations();
  const { tiles, status, acting } = useVestaPlayers({ state, mySeats, turn });
  return (
    <>
      {/* Players */}
      <div className="grid grid-cols-2 gap-2">
        {tiles.map((tile) => (
          <div
            key={tile.seat}
            className={`vesta-player min-w-0 rounded-xl border bg-lc-black/40 p-2 ${tile.onMove ? 'border-lc-green/70' : 'border-lc-border'}`}
            data-testid={`vesta-player-${tile.index}`}
          >
            <Row gap="1.5" align="center">
              <span className="game-swatch" style={{ background: VESTA_PLAYER_COLORS[tile.index] }}>
                <PlayerAvatar seat={tile.seat} name={seatLabel(tile.seat)} />
              </span>
              <span className={`truncate text-[11px] ${tile.mine ? 'text-lc-white' : 'text-lc-muted'}`}>
                {seatLabel(tile.seat)}
              </span>
            </Row>
            <div className="mt-1 flex items-center justify-between text-[10px] text-lc-muted">
              <span>{t('games.score.vp', { count: tile.vp })}</span>
              <span>{tile.cards}</span>
            </div>
          </div>
        ))}
      </div>

      {/* Status line */}
      <div className="order-first wrap-anywhere text-center text-sm font-medium text-lc-white">
        {status.kind === 'won'
          ? t('games.vestaTable.wins', { name: seatLabel(status.seat) })
          : status.kind === 'setup'
            ? acting ? t(status.step === 'road' ? 'games.vestaTable.yourRoad' : 'games.vestaTable.yourSettlement')
              : t(status.step === 'road' ? 'games.vestaTable.setupRoad' : 'games.vestaTable.setupSettlement', {
              name: seatLabel(status.seat),
            })
            : status.kind === 'dice'
              ? `🎲 ${status.dice[0]} + ${status.dice[1]} = ${status.total}`
              : acting ? t('games.vestaTable.yourRoll') : t('games.vestaTable.toRoll', { name: seatLabel(status.seat) })}
      </div>
    </>
  );
}
