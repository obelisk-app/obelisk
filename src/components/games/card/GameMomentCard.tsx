'use client';

import { memo } from 'react';
import { ChevronRightIcon } from '@/assets/icons';
import Button from '@/components/ui/buttons/Button';
import { GameTypePreview } from '../new-game/GamePreviews';
import { gameName } from '@/lib/games/core/catalog';
import { useGameMomentCard } from '@/hooks/games/card/useGameMomentCard';
import type { GameMoment } from '@/utils/games/card/game-moments';

function GameMomentCard({ row, phone = false }: { row: GameMoment; phone?: boolean }) {
  const vm = useGameMomentCard(row, phone);
  return (
    <Button type="button" variant="bare" onClick={vm.open} data-testid={row.result ? 'game-result' : 'game-start'}
      className="my-2 flex w-full max-w-sm shrink-0 items-center gap-3 rounded-2xl border border-lc-border bg-lc-dark p-3 text-left text-lc-white hover:border-lc-green/60">
      <span className="shrink-0" aria-hidden><GameTypePreview type={row.game} size={54} /></span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center justify-between gap-x-2 text-[11px]">
          <span className="font-semibold text-lc-green">{vm.title}</span>
          <span className="tabular-nums text-lc-muted">{vm.time}</span>
        </span>
        <span className="block text-base font-bold">{gameName(row.game)}</span>
        <bdi className="block truncate text-xs text-lc-muted">{vm.detail}</bdi>
      </span>
      <ChevronRightIcon size={18} />
    </Button>
  );
}

export default memo(GameMomentCard);
