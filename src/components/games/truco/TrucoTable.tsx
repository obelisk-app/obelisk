import { useTranslations } from 'next-intl';
import Button from '@/components/ui/buttons/Button';
import { EyeOffIcon } from '@/assets/icons';
import type { DuelProps } from '@/types/games/table/duel';
import { useTrucoTable } from '@/hooks/games/truco/useTrucoTable';
import SpanishCard from './SpanishCard';
import PlayerAvatar from '../table/PlayerAvatar';
import './truco.css';

export default function TrucoTable(props: DuelProps) {
  const t = useTranslations();
  const vm = useTrucoTable(props);
  return (
    <div className="truco-room" data-testid="truco-table" data-hidden={!vm.visible}>
      {vm.rows.map((row, index) => (
        <div key={row.i} className="truco-player" data-active={row.turn} data-home={index === 1}>
          <div className="truco-identity">
            <PlayerAvatar seat={props.session.participants[row.i]} name={row.name} />
            <div className="truco-person">
              <span className="truncate" title={row.name}>{row.name}</span>
              {row.lead && <span className="truco-lead">{t('games.truco.lead')}</span>}
            </div>
          </div>
          <span className="truco-score">{row.score}<span> / 15</span></span>
          <span className="truco-progress" aria-hidden="true"><span style={{ width: `${row.score / 15 * 100}%` }} /></span>
        </div>
      ))}
      <div className="truco-rival" aria-hidden="true">
        {vm.rows[0].backs.map(i => <span className="truco-back" key={i} />)}
      </div>
      <div className="truco-middle">
        <div className="truco-deal">{t('games.truco.hand', { n: vm.s.hand + 1, stake: vm.s.stake })}</div>
        <div className="truco-tricks" data-previous={!!vm.previous}>
          {vm.rows.map((row) => (
            <div key={row.i} className="truco-line" aria-label={row.name}>
              {[0, 1, 2].map((j) => (
                <div key={j} className="truco-slot" data-won={row.wins[j] === row.i} data-tied={row.wins[j] === -1}>
                  {row.cards[j] !== undefined ? <SpanishCard card={row.cards[j]} small /> : <span aria-hidden="true">{j + 1}</span>}
                </div>
              ))}
            </div>
          ))}
          <div className="truco-result" data-call={!!vm.call} role="status">
            {vm.call ?? <>{vm.last} {vm.s.last?.values?.join(' : ')}</>}
          </div>
        </div>
      </div>
      <div className="truco-stats">
        {vm.visible && <span>{t('games.truco.envido')} <strong>{vm.value}</strong></span>}
        {vm.shared && vm.visible && <Button variant="bare" onClick={vm.reveal} data-testid="truco-reveal" aria-label={t('games.truco.hide')}><EyeOffIcon size={19}/></Button>}
      </div>
      <div className="truco-hand" data-count={vm.hand.length}>
        {vm.visible ? vm.hand.map(({ card, label }) => (
          <Button key={card} variant="bare" className="truco-play" onClick={() => vm.play(card)}
            disabled={!vm.canPlay} aria-label={label} data-testid={`play-${card}`}><SpanishCard card={card} /></Button>
        )) : vm.rows[1].backs.map(i => <span key={i} className="truco-back" aria-hidden="true"/>)}
      </div>
      <div className="truco-calls" data-count={vm.bids.length}>
        {vm.shared && !vm.visible && vm.viewer && !vm.finished ? (
          <Button onClick={vm.reveal} data-testid="truco-reveal" className="truco-show">{t('games.truco.show', { name: vm.viewer })}</Button>
        ) : vm.bids.length ? vm.bids.map(({ kind, title }) => (
          <Button key={kind} disabled={props.busy} variant={kind === 'accept' || kind === 'raise' ? 'primary' : 'outline'} size="sm" data-bid={kind}
            onClick={() => vm.bid(kind)} data-testid={`bid-${kind}`}>{title}</Button>
        )) : <span className="truco-wait" role="status">{vm.finished ? t('games.header.over') : vm.waiting}</span>}
      </div>
    </div>
  );
}
