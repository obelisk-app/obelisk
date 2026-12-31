'use client';

import { ChevronRightIcon } from '@/assets/icons';
import Button from '@/components/ui/buttons/Button';
import { memo } from 'react';
import { gameName } from '@/lib/games/core/catalog';
import { GameTypePreview } from '../new-game/GamePreviews';
import { useTranslations } from 'next-intl';
import { useGameCard } from '@/hooks/games/card/useGameCard';
import WinnerLabel from './WinnerLabel';
import Skeleton from '@/components/ui/animations/Skeleton';
import './game-card.css';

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
      <span className="chat-table-card" data-testid="game-card-loading">
        <Skeleton as="span" className="block h-14 w-full rounded-xl" />
        <Skeleton as="span" className="block h-9 w-3/4 rounded" />
      </span>
    );
  }

  return (
    <Button
      variant="bare"
      type="button"
      onClick={open}
      className="chat-table-card"
      data-testid="game-card"
    >
      <span className="chat-table-art" aria-hidden><GameTypePreview type={session.game} size={56} /></span>
      <span className="chat-table-copy">
        <span className="chat-table-caption">{t('games.card.shared')}
          <span className="flex flex-wrap gap-1" aria-hidden>
            {dots.map(dot => <span key={dot.pubkey} className="h-2 w-2 rounded-full" style={{ background: dot.hex }} />)}
          </span>
        </span>
        <strong data-testid="game-card-name">{gameName(session.game)}</strong>
        <bdi>
          {status.winner === null ? status.text : <WinnerLabel session={session} winner={status.winner} />}
        </bdi>
      </span>
      <span className="chat-table-arrow"><span>{actionLabel}</span><ChevronRightIcon size={17} /></span>
    </Button>
  );
}

// A card re-renders for its own table and nothing else. MessageContent re-renders
// on plenty a card does not care about.
export default memo(GameCard);
