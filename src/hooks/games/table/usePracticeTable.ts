import { advancePractice, type Practice } from '@/lib/games/session/practice';
import { acquireRun } from '@/lib/games/stacker/run-registry';
import { stackerMatchKey } from '@/utils/games/stacker/stacker-table-view';

export interface PracticeTableInput {
  practice: Practice;
  onChange: (next: Practice) => void;
  onEnd: () => void;
  onBack: () => void;
  touchOnly?: boolean;
}

export function usePracticeTable({ practice, onChange, onEnd, onBack }: PracticeTableInput) {
  const { session } = practice;
  const finished = session.status === 'finished';
  const seatLabel = (id: string) => session.seats.find(s => s.id === id)?.label ?? '';
  const onAction = async (action: unknown, seat: string) => {
    const next = advancePractice(practice, seat, { op: 'move', action });
    if (next !== practice) onChange(next);
  };
  const topOut = (seat: string) => {
    if (!session.match || finished) return;
    const key = stackerMatchKey(`${session.startId}:${session.id}`, seat);
    const { frame, stackHeight, linesCleared, attacksSent } = acquireRun(key, session.match.seed).runner.stats();
    onChange(advancePractice(practice, seat, { op: 'topout', frame, stackHeight, linesCleared, attacksSent }));
  };
  return {
    finished, topOut, close: finished ? onEnd : onBack,
    board: { session, seatLabel, mySeats: session.participants, busy: false, onAction },
  };
}
