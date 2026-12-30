import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { bidValue, legalBids, type TrucoState, type Bid } from '@/lib/games/truco/definition';
import { envido, face, suit } from '@/lib/games/truco/cards';
import type { DuelProps } from '@/types/games/table/duel';

export function useTrucoTable({ session, mySeats, busy, seatLabel, onAction }: DuelProps) {
  const t = useTranslations();
  const s = session.state as TrucoState;
  const [open, setOpen] = useState(false);
  const shared = mySeats.length > 1;
  const me = shared ? s.turn : session.participants.indexOf(mySeats[0]);
  const seat = session.participants[me];
  const visible = me >= 0 && (!shared || (open && session.status === 'in_progress'));
  const acting = session.currentTurn === seat && session.status === 'in_progress' && visible;
  const bidding = s.bidding.length > 0 || s.raiseBy !== null;
  const name = (i: number) => seatLabel(session.participants[i]);
  const raises = ['raise', 'again', 'four'] as const;
  const previous = s.previous && !s.played[0].length && !s.played[1].length;
  const shown = previous ? s.previous! : s.played;
  const challenge = s.bidding.length ? s.bidding.map((k) => t(`games.truco.${k}`)).join(' + ')
    : t(`games.truco.${raises[s.stake - 1] ?? 'four'}`);
  return {
    rows: (me === 1 ? [0, 1] : [1, 0]).map((i) => ({
      name: name(i), i, turn: session.currentTurn === session.participants[i], lead: i === s.hand % 2, score: s.score[i],
      backs: [0, 1, 2].slice(s.played[i].length),
      cards: shown[i], wins: previous ? [] : s.tricks,
    })),
    s, previous, visible, shared, reveal: () => setOpen(!open), finished: session.status === 'finished',
    acting, waiting: t('games.header.seatTurn', { name: name(s.turn) }),
    viewer: me >= 0 ? name(me) : null,
    hand: visible ? s.hands[me].filter((c) => !s.played[me].includes(c)).map((card) => ({
      card, label: t('games.truco.play', { card: `${face(card)} · ${t(`games.truco.${suit(card)}`)}` }),
    })) : [],
    value: visible ? envido(s.hands[me]) : 0,
    call: bidding ? t('games.truco.answer', { bid: challenge, points: bidValue(s, true) }) : null,
    last: s.last && t('games.truco.won', { name: name(s.last.seat), points: s.last.points }),
    bids: acting ? legalBids(s).map((kind) => ({ kind, title: kind === 'raise'
      ? t(`games.truco.${raises[s.stake - 1 + Number(s.raiseBy !== null)]}`) : t(`games.truco.${kind}`) })) : [],
    bid: (kind: Bid) => onAction({ kind }, seat),
    canPlay: acting && !bidding && !busy,
    play: (card: number) => onAction({ kind: 'play', card }, seat),
  };
}
