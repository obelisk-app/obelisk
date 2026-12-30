import type { GameState } from 'vesta';
import { useTranslations } from 'next-intl';
import { usePracticeTable, type PracticeTableInput } from '@/hooks/games/table/usePracticeTable';
import EndPracticeButton from './EndPracticeButton';
import ChainReactionBoard from '../chain-reaction/ChainReactionBoard';
import GameResults from '../results/GameResults';
import DuelSurface from './DuelSurface';
import { LazyDuelTable, LazyStackerTable, LazyVestaTable } from './LazyTables';
import GameModalStatus from './GameModalStatus';

/** Never mount channel actions, a timeout enforcer or a voice client in practice. */
export default function PracticeTable(props: PracticeTableInput) {
  const t = useTranslations();
  const { board, topOut, finished, close } = usePracticeTable(props);
  const { session, mySeats, seatLabel } = board;
  return (
    <DuelSurface game={session.game} onClose={close}
      status={session.match && !finished ? t('games.menu.practice') : <GameModalStatus session={session}
        mySeats={mySeats} nameOf={seatLabel} seatLabelFor={seatLabel} secondsLeft={null} />}
      result={finished && <GameResults session={session} seatLabel={seatLabel} myPubkey={null} />}
      actions={!finished && <EndPracticeButton onEnd={props.onEnd} />}>
      {session.match ? <LazyStackerTable {...board} match={session.match} runScope={session.startId} fullscreen
        touchOnly={props.touchOnly} onAttack={() => {}} onCheckpoint={() => {}} onTopOut={topOut} />
        : session.game === 'chain-reaction' ? <ChainReactionBoard {...board} game={session} />
        : session.game === 'vesta' ? <LazyVestaTable {...board} state={session.state as GameState} />
        : <LazyDuelTable key={`${session.turnIndex}:${session.status}`} {...board} />}
    </DuelSurface>
  );
}
