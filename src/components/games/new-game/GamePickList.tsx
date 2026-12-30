'use client';

import Button from '@/components/ui/buttons/Button';
import { gameCatalog, type GameInfo } from '@/lib/games/core/catalog';
import { gameDescription, gameSummary } from '@/utils/games/copy/game-copy';
import { useTranslations } from 'next-intl';
import { GameTypePreview } from './GamePreviews';

/** Step one: every playable game with a thumbnail, its description and its player count. */
export default function GamePickList({ onChoose }: {
  onChoose: (info: GameInfo) => void;
}) {
  const t = useTranslations();
  const catalog = gameCatalog();
  return (
    <div className="space-y-2" data-testid="game-list">
      {catalog.map((info) => (
        <Button
          variant="bare"
          key={info.type}
          type="button"
          onClick={() => onChoose(info)}
          className="flex w-full cursor-pointer items-center gap-3 rounded-xl border border-lc-border bg-lc-black/40 p-3 text-left transition-colors hover:border-lc-green/60 hover:bg-lc-border/30 focus-visible:ring-2 focus-visible:ring-lc-green"
          data-testid={`pick-${info.type}`}
        >
          <GameTypePreview type={info.type} size={56} icon={info.icon} />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-lc-white">
              {info.displayName}
            </span>
            <span className="mt-0.5 block text-xs text-lc-muted">{gameDescription(t, info.type)}</span>
            <span className="mt-1 block text-xs font-medium text-lc-green">{gameSummary(t, info)}</span>
          </span>
        </Button>
      ))}
    </div>
  );
}
