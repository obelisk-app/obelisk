'use client';

import { memo } from 'react';
import { ChevronRightIcon } from '@/assets/icons';
import Button from '@/components/ui/buttons/Button';
import { GameTypePreview } from '../new-game/GamePreviews';
import { gameName } from '@/lib/games/core/catalog';
import { useGameMomentCard } from '@/hooks/games/card/useGameMomentCard';
import type { GameMoment } from '@/utils/games/card/game-moments';
import './game-card.css';

function GameMomentCard({ row, phone = false }: { row: GameMoment; phone?: boolean }) {
  const vm = useGameMomentCard(row, phone);
  return (
    <div className="chat-table-row" data-phone={phone}>
      <Button type="button" variant="bare" onClick={vm.open} data-testid={row.result ? 'game-result' : 'game-start'}
        className="chat-table-card" data-result={row.result}>
        <span className="chat-table-art" aria-hidden><GameTypePreview type={row.game} size={56} /></span>
        <span className="chat-table-copy">
          <span className="chat-table-caption">{vm.title}<span className="font-normal tabular-nums text-lc-muted">{vm.time}</span></span>
          <strong>{gameName(row.game)}</strong>
          <bdi title={vm.detail}>{vm.detail}</bdi>
        </span>
        <span className="chat-table-arrow" aria-hidden><ChevronRightIcon size={17} /></span>
      </Button>
    </div>
  );
}

export default memo(GameMomentCard);
