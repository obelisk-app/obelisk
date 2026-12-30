import type { GameSession } from '@/lib/games/session/session';
import { useTableCall } from '@/hooks/games/table/useTableCall';
import TableCallControls from './TableCallControls';

/** Own the call outside the keyed board so a turn cannot hang up. */
export default function TableCall({ session }: { session: GameSession }) {
  const vm = useTableCall(session);
  return vm.allowed ? <TableCallControls {...vm} /> : null;
}
