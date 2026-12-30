import { useTranslations } from 'next-intl';
import { useFormat } from '@/hooks/common/useFormat';
import { timeOfDay } from '@/utils/shell/mobile/labels';
import { useGamesStore } from '@/store/games';
import { useCachedNames } from '@/hooks/social/profile/useCachedNames';
import { seatDisplayLabel } from '@/lib/games/core/seat-label';
import type { GameMoment } from '@/utils/games/card/game-moments';

export function useGameMomentCard(row: GameMoment, phone: boolean) {
  const t = useTranslations();
  const { locale, formatTime } = useFormat();
  const open = useGamesStore(s => s.setOpenGame);
  const nameOf = useCachedNames(row.winner ?? '', true);
  const name = row.winner ? seatDisplayLabel(row.label, nameOf(row.winner)) : '';
  return {
    time: phone ? timeOfDay(row.at, locale) : formatTime(row.at),
    title: t(row.result ? 'games.finalResult' : 'games.card.started'),
    detail: !row.result ? t('games.summary.players', { count: row.count })
      : row.winner ? t('games.header.won', { name }) : t(row.count === 1 ? 'games.header.over' : 'games.header.draw'),
    open: () => open(row.id),
  };
}
