import { useTranslations } from 'next-intl';
import { face, suit } from '@/lib/games/truco/cards';
import SpanishSuit from '@/assets/illustrations/games/SpanishSuit';

const ink = { espada: '#174a88', basto: '#13663e', copa: '#9d2938', oro: '#935000' };

export default function SpanishCard({ card, small = false }: { card: number; small?: boolean }) {
  const t = useTranslations();
  return (
    <span className="truco-card" data-small={small}
      style={{ color: ink[suit(card)] }} title={`${face(card)} · ${t(`games.truco.${suit(card)}`)}`}>
      <span className="truco-index">{face(card)}</span>
      <span className="truco-pip"><SpanishSuit kind={suit(card)} /></span>
      {!small && <span className="truco-suit">{t(`games.truco.${suit(card)}`)}</span>}
      <span className="truco-index" aria-hidden="true">{face(card)}</span>
    </span>
  );
}
