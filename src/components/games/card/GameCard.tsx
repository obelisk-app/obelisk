'use client';

import Text from '@/components/ui/layout/Text';

import Button from '@/components/ui/buttons/Button';
import { memo } from 'react';
import { gameName } from '@/lib/games/core/catalog';
import { GameTypePreview } from '../new-game/GamePreviews';
import { useTranslations } from 'next-intl';
import { useGameCard } from '@/hooks/games/card/useGameCard';
import WinnerLabel from './WinnerLabel';
import Skeleton from '@/components/ui/animations/Skeleton';

/**
 * In-channel card for a table, rendered from the `[[game:<id>]]` marker the
 * host posts as an ordinary chat message. The card is a pointer, not a copy:
 * status comes from replaying the table's own event log, so a message from an
 * hour ago shows the match as it stands now. How it gets that log is
 * `useGameCard`'s business.
 */
function GameCard({ gameId }: { gameId: string }) {
  const t = useTranslations();
  const { session, status, actionLabel, dots, open } = useGameCard(gameId);

  if (!session) {
    return (
      <span className="mt-1 block max-w-sm rounded-lg border border-lc-border bg-lc-dark p-3" data-testid="game-card-loading">
        <Skeleton as="span" className="block h-4 w-32 rounded" />
      </span>
    );
  }

  return (
    <Button
      variant="bare"
      type="button"
      onClick={open}
      className="mt-1 flex w-full max-w-sm items-center gap-2 rounded-2xl border border-lc-border bg-lc-dark p-3 text-left transition-colors hover:border-lc-green/60"
      data-testid="game-card"
    >
      <span className="shrink-0" aria-hidden><GameTypePreview type={session.game} size={42} /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-[11px] font-semibold text-lc-green">{t('games.card.shared')}</span>
        <Text size="sm" weight="semibold" tone="default" className="block" data-testid="game-card-name">
          {gameName(session.game)}
        </Text>
        <span className="block text-[11px] break-words text-lc-muted">
          {status.winner === null ? status.text : <WinnerLabel session={session} winner={status.winner} />}
        </span>
      </span>
      <span className="flex shrink-0 flex-col items-center gap-2">
        <span className="flex max-w-10 flex-wrap justify-center gap-0.5">
          {dots.map((dot) => (
            <span key={dot.pubkey} className="h-2 w-2 rounded-full" style={{ background: dot.hex }} />
          ))}
        </span>
        <span className="rounded-full border border-lc-border px-2 py-0.5 text-[10px] text-lc-white">
          {actionLabel}
        </span>
      </span>
    </Button>
  );
}

// A card re-renders for its own table and nothing else. MessageContent re-renders
// on plenty a card does not care about.
export default memo(GameCard);
