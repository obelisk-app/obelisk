'use client';

import Button from '@/components/ui/buttons/Button';
import type { GameSession } from '@/lib/games/session/session';
import { useTranslations } from 'next-intl';
import type { CSSVars } from '@/types/games/chain-reaction/css-vars';
import { useChainReactionBoard } from '@/hooks/games/chain-reaction/useChainReactionBoard';
import Orbs from './Orbs';
import Explosion from './Explosion';
import PlayerAvatar from '../table/PlayerAvatar';

interface Props {
  game: GameSession;
  busy?: boolean;
  /**
   * Seats this client may play. Usually one; several when the table is being
   * played at this keyboard, in which case the board follows whichever of
   * them is on move.
   */
  mySeats: string[];
  onAction: (action: { cell: number }, seat: string) => Promise<void>;
  /** Cap on the rendered board width: the modal gives it more room than a card. */
  maxWidth?: number;
  /**
   * Cap on the rendered board height. Only fullscreen passes it, and passing
   * it is what lets a cell grow past `CELL_DEFAULT_MAX`: without a height to
   * fit into, a bigger cell would just push the bottom of the board off the
   * screen. A 6×9 board at the old fixed cap came out 264px wide in the middle
   * of a 1440px window, which is what "fullscreen" used to mean here.
   */
  maxHeight?: number;
  /** Names seats for the legend; two local players must read as two people. */
  seatLabel?: (seatId: string) => string;
  /**
   * Fired while the board is playing back a cascade.
   *
   * The table above uses it to hold the result splash: the winning move is the
   * biggest chain in the game, and the splash used to cover it the instant the
   * log said the match was over, so the one explosion worth watching was the
   * one nobody ever saw.
   */
  onRevealChange?: (animating: boolean) => void;
}

export default function ChainReactionBoard({ maxWidth = 320, ...props }: Props) {
  const t = useTranslations();
  const { measure, ...vm } = useChainReactionBoard({ maxWidth, ...props });

  return (
    <div className="cr-play">
      <div className="cr-space" ref={measure}>
      <div
        className="cr-matrix grid mx-auto rounded-md"
        data-sideways={vm.sideways}
        style={{
          gridTemplateColumns: `repeat(${vm.cols}, minmax(0, 1fr))`,
          width: `${vm.boardWidth}px`,
          '--cr-turn': vm.matrixHex,
          '--cr-orb': `${vm.orb}px`,
        } as CSSVars}
      >
        {vm.cells.map((cell, i) => (
          <Button
            variant="bare"
            key={i}
            type="button"
            onClick={() => vm.click(i)}
            disabled={!cell.canClick}
            className={`
                cr-cell relative aspect-square
                ${cell.canClick ? 'cursor-pointer' : 'cursor-not-allowed'}
                transition-colors
              `}
            style={cell.hex ? { color: cell.hex } : undefined}
            aria-label={t('games.chainReaction.cell', { index: i })}
            aria-description={`${cell.count}/${cell.capacity} ${cell.critical ? t('games.guide.danger') : ''}`}
            title={cell.critical ? t('games.guide.danger') : `${cell.count}/${cell.capacity}`}
          >
            {cell.critical && <span className="pointer-events-none absolute inset-0.5 rounded border border-dashed border-current opacity-80" />}
            {cell.hex && <Orbs count={cell.count} hex={cell.hex} orbit={cell.count >= 2} orb={vm.orb} />}
            {cell.burst && <Explosion key={cell.burst.id} hex={cell.burst.hex} />}
          </Button>
        ))}
      </div>
      </div>
      <div className="cr-players" style={{ '--cr-seats': String(vm.legend.length) } as CSSVars}>
        {vm.legend.map((entry) => (
          <span
            key={entry.pubkey}
            className={`cr-player ${entry.out ? 'opacity-40 line-through' : ''}`}
            aria-current={entry.turn || undefined}
          >
            <span className={`game-swatch ${entry.dot}`}>
              <PlayerAvatar seat={entry.pubkey} name={entry.label} />
            </span>
            <span title={entry.label} className="truncate">
              {entry.isMe && props.mySeats.length === 1 ? t('games.menu.self') : entry.label}
            </span>
            <strong aria-label={t('games.score.orbs', { count: entry.orbs })}>{entry.orbs}</strong>
          </span>
        ))}
      </div>
    </div>
  );
}
